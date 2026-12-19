import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { Role } from '@prisma/client';
import { buildApp } from '../app.js';
import { prisma } from '../infrastructure/prisma.js';
import { redis } from '../infrastructure/redis.js';

/**
 * Sprint 28 Fleet Concurrency & Sub-200ms Hot-Path Load Verification Harness.
 * Simulates 100 concurrent buses emitting telemetry pings + snapshot fanout checks.
 */
async function runLoadTest() {
  const BUS_COUNT = Number(process.env.LOAD_BUS_COUNT || 100);
  const ROUNDS = Number(process.env.LOAD_ROUNDS || 3);

  const app = buildApp();
  await app.ready();

  const routeId = randomUUID();
  const fleet = Array.from({ length: BUS_COUNT }, (_, idx) => {
    const busId = randomUUID();
    const token = app.jwt.sign({
      userId: randomUUID(),
      email: `load.driver.${idx}@college.edu`,
      role: Role.DRIVER,
      assignedBusId: busId,
      assignedRouteId: routeId,
    });
    return {
      busId,
      token,
      lat: 17.9045 + (idx % 20) * 0.001,
      lng: 83.4215 + Math.floor(idx / 20) * 0.001,
    };
  });

  const pingLatenciesMs: number[] = [];
  const snapshotLatenciesMs: number[] = [];
  let failures = 0;

  const overallStart = performance.now();

  for (let round = 0; round < ROUNDS; round++) {
    const timestamp = Date.now();
    await Promise.all(
      fleet.map(async (bus) => {
        const t0 = performance.now();
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/telemetry/ping',
          headers: { authorization: `Bearer ${bus.token}` },
          payload: {
            busId: bus.busId,
            latitude: Number((bus.lat + round * 0.0002).toFixed(6)),
            longitude: Number((bus.lng + round * 0.0002).toFixed(6)),
            speed: 36,
            heading: 90,
            accuracy: 6,
            passengerCount: 38,
            status: 'ACTIVE',
            timestamp,
          },
        });
        pingLatenciesMs.push(performance.now() - t0);
        if (res.statusCode !== 200) {
          failures++;
        }
      })
    );

    const snapStart = performance.now();
    const snapRes = await app.inject({
      method: 'GET',
      url: '/api/v1/telemetry/snapshot',
    });
    snapshotLatenciesMs.push(performance.now() - snapStart);
    if (snapRes.statusCode !== 200) {
      failures++;
    }
  }

  const elapsedMs = performance.now() - overallStart;
  pingLatenciesMs.sort((a, b) => a - b);

  const percentile = (arr: number[], p: number) => {
    if (arr.length === 0) return 0;
    const idx = Math.min(arr.length - 1, Math.floor((p / 100) * arr.length));
    return Number(arr[idx]!.toFixed(2));
  };

  const p50 = percentile(pingLatenciesMs, 50);
  const p95 = percentile(pingLatenciesMs, 95);
  const p99 = percentile(pingLatenciesMs, 99);
  const rps = Math.round(((BUS_COUNT * ROUNDS) / elapsedMs) * 1000);

  console.info(
    JSON.stringify(
      {
        busesSimulated: BUS_COUNT,
        rounds: ROUNDS,
        totalPings: BUS_COUNT * ROUNDS,
        failures,
        throughputRps: rps,
        pingLatencyMs: { p50, p95, p99 },
        snapshotMaxMs: Number(Math.max(...snapshotLatenciesMs).toFixed(2)),
      },
      null,
      2
    )
  );

  if (redis.status === 'ready' || redis.status === 'connect') {
    try {
      const busIds = fleet.map((b) => b.busId);
      const pipeline = redis.pipeline();
      pipeline.zrem('buses:live', ...busIds);
      for (const busId of busIds) {
        pipeline.del(`bus:${busId}:state`);
        pipeline.del(`bus:${busId}:progress`);
      }
      await pipeline.exec();
    } catch {}
  }

  await app.close();
  await prisma.$disconnect();
  redis.disconnect();

  if (failures > 0 || p95 > 200) {
    process.exitCode = 1;
  }
}

runLoadTest().catch((err) => {
  console.error('Load test crashed:', err);
  process.exit(1);
});
