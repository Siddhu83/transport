import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

const SUPPORTED_TABLES = new Set([
  'Route',
  'Stop',
  'RouteStop',
  'Bus',
  'User',
  'Shift',
  'SosIncident',
]);

interface ParsedInsert {
  table: string;
  rawSql: string;
  valuesSql: string;
}

/**
 * Decodes SQL dump files written either as UTF-8 (with/without BOM) or PowerShell UTF-16LE.
 */
function readDumpFile(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le');
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2));
    swapped.swap16();
    return swapped.toString('utf16le');
  }
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

/**
 * Parses top-level comma-separated SQL literals inside an INSERT VALUES (...) tuple,
 * preserving escaped single quotes ('') and JSON strings intact.
 */
export function splitSqlTuple(tupleContent: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < tupleContent.length; i++) {
    const ch = tupleContent[i]!;
    if (inQuotes) {
      current += ch;
      if (ch === "'") {
        if (tupleContent[i + 1] === "'") {
          current += "'";
          i++;
        } else {
          inQuotes = false;
        }
      }
      continue;
    }

    if (ch === "'") {
      inQuotes = true;
      current += ch;
    } else if (ch === ',') {
      tokens.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }

  if (current.trim().length > 0) {
    tokens.push(current.trim());
  }
  return tokens;
}

function withExplicitColumns(table: string, columns: string[], cols: string[]): string {
  const quotedCols = columns.map((c) => `"${c}"`).join(', ');
  return `INSERT INTO public."${table}" (${quotedCols}) VALUES (${cols.join(', ')}) ON CONFLICT ("id") DO NOTHING;`;
}

function buildStopInsertSql(valuesSql: string): string {
  const cols = splitSqlTuple(valuesSql);
  if (cols.length !== 8) {
    throw new Error(`Unexpected "Stop" tuple column count (${cols.length}, expected 8)`);
  }
  // pg_dump from altered schemas puts geofenceRadiusMeters at index 7 instead of index 5.
  const isDumpOrderWithRadiusLast = /^\d+$/.test(cols[7]!) && !/^\d+$/.test(cols[5]!);
  const stopColumns = isDumpOrderWithRadiusLast
    ? ['id', 'name', 'code', 'latitude', 'longitude', 'createdAt', 'updatedAt', 'geofenceRadiusMeters']
    : ['id', 'name', 'code', 'latitude', 'longitude', 'geofenceRadiusMeters', 'createdAt', 'updatedAt'];
  return withExplicitColumns('Stop', stopColumns, cols);
}

function buildRouteInsertSql(valuesSql: string): string {
  const cols = splitSqlTuple(valuesSql);
  if (cols.length !== 6) {
    throw new Error(`Unexpected "Route" tuple column count (${cols.length}, expected 6)`);
  }
  return withExplicitColumns(
    'Route',
    ['id', 'routeNumber', 'name', 'polylineGeoJson', 'createdAt', 'updatedAt'],
    cols
  );
}

function buildRouteStopInsertSql(valuesSql: string): string {
  const cols = splitSqlTuple(valuesSql);
  if (cols.length !== 6) {
    throw new Error(`Unexpected "RouteStop" tuple column count (${cols.length}, expected 6)`);
  }
  return withExplicitColumns(
    'RouteStop',
    ['id', 'routeId', 'stopId', 'stopOrder', 'estimatedMinutesFromStart', 'distanceFromOriginKm'],
    cols
  );
}

function buildUserInsertSql(valuesSql: string): string {
  const cols = splitSqlTuple(valuesSql);
  if (cols.length !== 10) {
    throw new Error(`Unexpected "User" tuple column count (${cols.length}, expected 10)`);
  }
  return withExplicitColumns(
    'User',
    [
      'id',
      'email',
      'passwordHash',
      'name',
      'role',
      'assignedBusId',
      'assignedRouteId',
      'createdAt',
      'updatedAt',
      'phoneNumber',
    ],
    cols
  );
}

export function parseAivenSeedInserts(sqlText: string): ParsedInsert[] {
  const inserts: ParsedInsert[] = [];
  const lines = sqlText.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('--')) continue;

    const match = /^INSERT INTO public\."([^"]+)" VALUES \((.+)\);$/i.exec(line);
    if (!match) continue;

    const table = match[1]!;
    if (!SUPPORTED_TABLES.has(table)) continue;

    inserts.push({
      table,
      rawSql: line,
      valuesSql: match[2]!,
    });
  }

  return inserts;
}

function redactDatabaseTarget(dbUrl: string): string {
  const parsed = new URL(dbUrl);
  const portPart = parsed.port ? `:${parsed.port}` : '';
  return `${parsed.protocol}//${parsed.hostname}${portPart}${parsed.pathname}`;
}

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes('--dry-run');
  const fileArg = args.find((a) => a.startsWith('--file='))?.slice('--file='.length);
  const urlArg = args.find((a) => a.startsWith('--url='))?.slice('--url='.length);

  const seedPath = path.resolve(fileArg || path.join(process.cwd(), 'aiven_seed.sql'));
  if (!fs.existsSync(seedPath)) {
    throw new Error(`Seed SQL file not found at ${seedPath}`);
  }

  const targetUrl = urlArg || process.env.CLOUD_DATABASE_URL || process.env.DATABASE_URL;
  if (!targetUrl) {
    throw new Error('DATABASE_URL is not configured in BACKEND/.env (or pass --url=...)');
  }

  const sqlText = readDumpFile(seedPath);
  const inserts = parseAivenSeedInserts(sqlText);
  if (inserts.length === 0) {
    throw new Error(`No supported INSERT statements found in ${seedPath}`);
  }

  const byTable = new Map<string, ParsedInsert[]>();
  for (const item of inserts) {
    const list = byTable.get(item.table) || [];
    list.push(item);
    byTable.set(item.table, list);
  }

  const summaryCounts = Object.fromEntries(
    Array.from(byTable.entries()).map(([table, rows]) => [table, rows.length])
  );
  console.info(`Target DB: ${redactDatabaseTarget(targetUrl)}`);
  console.info(`Parsed statements from ${path.basename(seedPath)}:`, summaryCounts);

  const routeSql = (byTable.get('Route') || []).map((row) => buildRouteInsertSql(row.valuesSql));
  const stopSql = (byTable.get('Stop') || []).map((row) => buildStopInsertSql(row.valuesSql));
  const routeStopSql = (byTable.get('RouteStop') || []).map((row) => buildRouteStopInsertSql(row.valuesSql));
  const userSql = (byTable.get('User') || []).map((row) => buildUserInsertSql(row.valuesSql));

  // Split Bus inserts into pass 1 (NULL driverId/inchargeId) + pass 2 (UPDATE crew FKs)
  // to break the circular Bus <-> User foreign key cycle without requiring superuser.
  const busRows = byTable.get('Bus') || [];
  const busPass1Sql: string[] = [];
  const busPass2Sql: string[] = [];

  for (const row of busRows) {
    const cols = splitSqlTuple(row.valuesSql);
    if (cols.length < 10) {
      throw new Error(`Unexpected "Bus" tuple column count (${cols.length}, expected >= 10)`);
    }
    const busId = cols[0]!;
    const driverId = cols[5]!;
    const inchargeId = cols[9]!;

    const pass1Cols = [...cols];
    pass1Cols[5] = 'NULL';
    pass1Cols[9] = 'NULL';
    busPass1Sql.push(
      withExplicitColumns(
        'Bus',
        [
          'id',
          'busNumber',
          'licensePlate',
          'capacity',
          'status',
          'driverId',
          'currentRouteId',
          'createdAt',
          'updatedAt',
          'inchargeId',
        ],
        pass1Cols
      )
    );

    if (driverId !== 'NULL' || inchargeId !== 'NULL') {
      busPass2Sql.push(
        `UPDATE public."Bus" SET "driverId" = ${driverId}, "inchargeId" = ${inchargeId} WHERE "id" = ${busId};`
      );
    }
  }

  if (isDryRun) {
    console.info('DRY_RUN_OK: FK-safe SQL batch validated without writing to database.');
    return;
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: targetUrl } },
  });

  try {
    const tableCheck = await prisma.$queryRawUnsafe<Array<{ reg: string | null }>>(
      `SELECT to_regclass('public."Route"')::text AS reg;`
    );
    if (!tableCheck[0]?.reg) {
      console.info('Schema tables not found on target DB. Running prisma migrate deploy...');
      execSync('npx prisma migrate deploy', {
        cwd: process.cwd(),
        env: { ...process.env, DATABASE_URL: targetUrl },
        stdio: 'inherit',
      });
    }

    await prisma.$transaction(
      async (tx) => {
        for (const sql of routeSql) {
          await tx.$executeRawUnsafe(sql);
        }
        for (const sql of stopSql) {
          await tx.$executeRawUnsafe(sql);
        }
        for (const sql of routeStopSql) {
          await tx.$executeRawUnsafe(sql);
        }
        for (const sql of busPass1Sql) {
          await tx.$executeRawUnsafe(sql);
        }
        for (const sql of userSql) {
          await tx.$executeRawUnsafe(sql);
        }
        for (const sql of busPass2Sql) {
          await tx.$executeRawUnsafe(sql);
        }
        for (const row of byTable.get('Shift') || []) {
          await tx.$executeRawUnsafe(`${row.rawSql.trim().replace(/;$/, '')} ON CONFLICT ("id") DO NOTHING;`);
        }
        for (const row of byTable.get('SosIncident') || []) {
          await tx.$executeRawUnsafe(`${row.rawSql.trim().replace(/;$/, '')} ON CONFLICT ("id") DO NOTHING;`);
        }
      },
      { maxWait: 15000, timeout: 60000 }
    );

    const [routes, stops, buses, users] = await Promise.all([
      prisma.route.count(),
      prisma.stop.count(),
      prisma.bus.count(),
      prisma.user.count(),
    ]);
    console.info('CLOUD_EXPORT_COMPLETE:', { routes, stops, buses, users });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('CLOUD_EXPORT_FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
