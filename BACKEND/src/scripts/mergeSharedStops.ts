import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { haversineKm } from '../modules/routes/routes.service.js';
import { redis } from '../infrastructure/redis.js';

function compactStopName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(jn|junction)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function levenshteinDistance(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost);
    }
  }
  return dp[a.length]![b.length]!;
}

function areNamesSimilar(a: string, b: string): boolean {
  const ca = compactStopName(a);
  const cb = compactStopName(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  if (ca.length >= 5 && cb.length >= 5 && (ca.includes(cb) || cb.includes(ca))) {
    return true;
  }
  // Allow minor transliteration spelling variants (e.g. -varam vs -ram) on long stop names
  if (Math.min(ca.length, cb.length) >= 8 && levenshteinDistance(ca, cb) <= 2) {
    return true;
  }
  return false;
}

async function main() {
  const args = process.argv.slice(2);
  const applyChanges = args.includes('--apply');
  const keepRouteNumber =
    args.find((a) => a.startsWith('--keep='))?.slice('--keep='.length) || 'Sklm-2';
  const mergeRouteNumber =
    args.find((a) => a.startsWith('--merge='))?.slice('--merge='.length) || 'Srikakulam-1';
  const spatialMaxMeters = Number(
    args.find((a) => a.startsWith('--spatial-m='))?.slice('--spatial-m='.length) || 120
  );
  const namedMaxMeters = Number(
    args.find((a) => a.startsWith('--named-m='))?.slice('--named-m='.length) || 600
  );

  const urlArg = args.find((a) => a.startsWith('--url='))?.slice('--url='.length);
  const targetUrl = urlArg || process.env.DATABASE_URL;
  if (!targetUrl) {
    throw new Error('DATABASE_URL is not configured (or pass --url=...)');
  }
  const parsedUrl = new URL(targetUrl);
  const targetLabel = `${parsedUrl.protocol}//${parsedUrl.hostname}${parsedUrl.port ? `:${parsedUrl.port}` : ''}${parsedUrl.pathname}`;

  const prisma = new PrismaClient({
    datasources: { db: { url: targetUrl } },
  });

  try {
    const [keepRoute, mergeRoute] = await Promise.all([
      prisma.route.findUnique({
        where: { routeNumber: keepRouteNumber },
        include: { routeStops: { include: { stop: true }, orderBy: { stopOrder: 'asc' } } },
      }),
      prisma.route.findUnique({
        where: { routeNumber: mergeRouteNumber },
        include: { routeStops: { include: { stop: true }, orderBy: { stopOrder: 'asc' } } },
      }),
    ]);

    if (!keepRoute) throw new Error(`Route '${keepRouteNumber}' not found`);
    if (!mergeRoute) throw new Error(`Route '${mergeRouteNumber}' not found`);

    const keepStops = keepRoute.routeStops.map((rs) => ({
      stop: rs.stop,
      order: rs.stopOrder,
    }));
    const usedKeepStopIds = new Set<string>(
      mergeRoute.routeStops.map((rs) => rs.stopId)
    );

    const matchedPairs: Array<{
      mergeRouteStopId: string;
      fromStopId: string;
      fromCode: string;
      fromName: string;
      toStopId: string;
      toCode: string;
      toName: string;
      distanceMeters: number;
      reason: string;
    }> = [];

    const skippedNearNameMatches: Array<{
      fromName: string;
      toName: string;
      distanceMeters: number;
    }> = [];

    for (const rs of mergeRoute.routeStops) {
      const fromStop = rs.stop;

      // Skip if already pointing to a stop shared with keepRoute
      const alreadyKeep = keepStops.find((k) => k.stop.id === fromStop.id);
      if (alreadyKeep) continue;

      let best: {
        stop: (typeof keepStops)[number]['stop'];
        distM: number;
        reason: string;
      } | null = null;

      let closestSimilarByName: { name: string; distM: number } | null = null;

      for (const cand of keepStops) {
        if (usedKeepStopIds.has(cand.stop.id)) continue;

        const distM = Math.round(
          haversineKm(fromStop.latitude, fromStop.longitude, cand.stop.latitude, cand.stop.longitude) * 1000
        );
        const nameSim = areNamesSimilar(fromStop.name, cand.stop.name);

        if (nameSim && (!closestSimilarByName || distM < closestSimilarByName.distM)) {
          closestSimilarByName = { name: cand.stop.name, distM };
        }

        const qualifies =
          distM <= spatialMaxMeters || (nameSim && distM <= namedMaxMeters);
        if (!qualifies) continue;

        const reason =
          distM <= spatialMaxMeters && nameSim
            ? `name + <=${spatialMaxMeters}m`
            : distM <= spatialMaxMeters
            ? `spatial <=${spatialMaxMeters}m`
            : `similar name <=${namedMaxMeters}m`;

        if (!best || distM < best.distM) {
          best = { stop: cand.stop, distM, reason };
        }
      }

      if (best) {
        usedKeepStopIds.add(best.stop.id);
        matchedPairs.push({
          mergeRouteStopId: rs.id,
          fromStopId: fromStop.id,
          fromCode: fromStop.code,
          fromName: fromStop.name,
          toStopId: best.stop.id,
          toCode: best.stop.code,
          toName: best.stop.name,
          distanceMeters: best.distM,
          reason: best.reason,
        });
      } else if (closestSimilarByName) {
        skippedNearNameMatches.push({
          fromName: fromStop.name,
          toName: closestSimilarByName.name,
          distanceMeters: closestSimilarByName.distM,
        });
      }
    }

    console.info(
      JSON.stringify(
        {
          mode: applyChanges ? 'APPLY' : 'DRY_RUN',
          targetDb: targetLabel,
          keepRoute: `${keepRoute.routeNumber} (${keepRoute.routeStops.length} stops)`,
          mergeRoute: `${mergeRoute.routeNumber} (${mergeRoute.routeStops.length} stops)`,
          matchedCount: matchedPairs.length,
          matchedPairs: matchedPairs.map((p) => ({
            from: `${p.fromName} [${p.fromCode}]`,
            keep: `${p.toName} [${p.toCode}]`,
            distanceMeters: p.distanceMeters,
            reason: p.reason,
          })),
          skippedFarSameNamePairs: skippedNearNameMatches,
        },
        null,
        2
      )
    );

    if (!applyChanges) {
      console.info('DRY_RUN_COMPLETE: Re-run with --apply to execute merge in PostgreSQL.');
      return;
    }

    await prisma.$transaction(async (tx) => {
      for (const pair of matchedPairs) {
        await tx.routeStop.update({
          where: { id: pair.mergeRouteStopId },
          data: { stopId: pair.toStopId },
        });
      }

      const oldStopIds = matchedPairs.map((p) => p.fromStopId);
      if (oldStopIds.length > 0) {
        await tx.stop.deleteMany({
          where: {
            id: { in: oldStopIds },
            routeStops: { none: {} },
          },
        });
      }
    });

    if (redis.status === 'ready' || redis.status === 'connect') {
      await redis.del(`route:${keepRoute.id}:manifest`, `route:${mergeRoute.id}:manifest`).catch(() => {});
    }

    const remainingStops = await prisma.stop.count();
    console.info('MERGE_COMPLETE:', { mergedCount: matchedPairs.length, remainingTotalStops: remainingStops });
  } finally {
    await prisma.$disconnect();
    redis.disconnect();
  }
}

main().catch((err) => {
  console.error('MERGE_FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
