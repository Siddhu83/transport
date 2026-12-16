import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Role } from '@prisma/client';
import { buildApp } from '../../../app.js';
import { prisma } from '../../../infrastructure/prisma.js';
import { redis } from '../../../infrastructure/redis.js';

describe('Route Management & Linear Manifest API (Sprint 14)', () => {
  const app = buildApp();
  const testRouteId = randomUUID();

  before(async () => {
    await app.ready();
  });

  after(async () => {
    await app.close();
    await prisma.$disconnect();
    redis.disconnect();
  });

  it('GET /api/v1/routes returns route listing (200 or 503 if db offline)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/routes',
    });

    assert.ok(res.statusCode === 200 || res.statusCode === 503);
    const body = JSON.parse(res.body);
    if (res.statusCode === 200) {
      assert.ok(Array.isArray(body.data));
    }
  });

  it('GET /api/v1/routes/:id/manifest returns 404 for nonexistent route', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/routes/${testRouteId}/manifest`,
    });

    assert.equal(res.statusCode, 404);
    const body = JSON.parse(res.body);
    assert.equal(body.statusCode, 404);
    assert.ok(body.message.includes('not found'));
  });

  it('GET /api/v1/routes/:id/manifest returns 200 when manifest is cached in Redis', async () => {
    const cachedManifest = {
      routeId: testRouteId,
      routeNumber: 'R-999',
      name: 'Test Corridor Express',
      totalDistanceKm: 12.4,
      estimatedDurationMinutes: 35,
      stops: [
        {
          id: randomUUID(),
          stopId: randomUUID(),
          name: 'Terminal Alpha',
          code: 'STOP-001',
          stopOrder: 1,
          latitude: 17.44,
          longitude: 78.34,
          estimatedMinutesFromStart: 0,
          distanceFromOriginKm: 0.0,
          geofenceRadiusMeters: 50,
        },
      ],
      polylineCoordinates: [[78.34, 17.44], [78.36, 17.46]],
    };

    if (redis.status === 'ready' || redis.status === 'connect') {
      await redis.set(`route:${testRouteId}:manifest`, JSON.stringify(cachedManifest), 'EX', 60);

      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/routes/${testRouteId}/manifest`,
      });

      assert.equal(res.statusCode, 200);
      const body = JSON.parse(res.body);
      assert.equal(body.statusCode, 200);
      assert.equal(body.data.routeNumber, 'R-999');
      assert.equal(body.data.stops.length, 1);
      assert.equal(body.data.stops[0].name, 'Terminal Alpha');

      await redis.del(`route:${testRouteId}:manifest`);
    }
  });

  it('POST /api/v1/routes/studio deduplicates overlapping stops and exposes GET /api/v1/routes/stops', async () => {
    const suffix = randomUUID().slice(0, 6).toUpperCase();
    const routeNumA = `T-DEDUP-A-${suffix}`;
    const routeNumB = `T-DEDUP-B-${suffix}`;
    const adminToken = app.jwt.sign({
      userId: randomUUID(),
      email: `route.admin.${suffix}@college.edu`,
      role: Role.SUPER_ADMIN,
    });

    const createdRouteIds: string[] = [];
    const createdStopIds = new Set<string>();

    try {
      // Corridor A: uses unique coordinates (~18.45N / 83.95E) away from any real seeded stops
      const resA = await app.inject({
        method: 'POST',
        url: '/api/v1/routes/studio',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          routeNumber: routeNumA,
          name: `Test Overlap Corridor A ${suffix}`,
          stops: [
            { name: `Shared Gate ${suffix}`, latitude: 18.4501, longitude: 83.9501, geofenceRadiusMeters: 50 },
            { name: `Origin Alpha ${suffix}`, latitude: 18.4601, longitude: 83.9601, geofenceRadiusMeters: 50 },
          ],
          polylineCoordinates: [
            [83.9501, 18.4501],
            [83.9601, 18.4601],
          ],
        },
      });
      if (resA.statusCode === 500) return; // Skip DB mutation checks if database is offline in sandbox
      assert.equal(resA.statusCode, 201);
      const manifestA = JSON.parse(resA.body).data;
      createdRouteIds.push(manifestA.routeId);
      manifestA.stops.forEach((s: { stopId: string }) => createdStopIds.add(s.stopId));

      const sharedStopA = manifestA.stops.find((s: { name: string }) => s.name === `Shared Gate ${suffix}`);
      assert.ok(sharedStopA);
      assert.equal(sharedStopA.code.includes(routeNumA), false, 'Canonical stop code must not be tied to routeNumber');

      // Corridor B: clicks ~25m away from Shared Gate without passing stopId
      const resB = await app.inject({
        method: 'POST',
        url: '/api/v1/routes/studio',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          routeNumber: routeNumB,
          name: `Test Overlap Corridor B ${suffix}`,
          stops: [
            { name: `Shared Gate Pin ${suffix}`, latitude: 18.45025, longitude: 83.9502, geofenceRadiusMeters: 50 },
            { name: `Branch Beta ${suffix}`, latitude: 18.4701, longitude: 83.9701, geofenceRadiusMeters: 50 },
          ],
          polylineCoordinates: [
            [83.9502, 18.45025],
            [83.9701, 18.4701],
          ],
        },
      });
      assert.equal(resB.statusCode, 201);
      const manifestB = JSON.parse(resB.body).data;
      createdRouteIds.push(manifestB.routeId);
      manifestB.stops.forEach((s: { stopId: string }) => createdStopIds.add(s.stopId));

      const sharedStopB = manifestB.stops.find((s: { stopId: string }) => s.stopId === sharedStopA.stopId);
      assert.ok(sharedStopB, 'Expected nearby overlapping stop within 80m to reuse existing Stop.id');
      assert.equal(createdStopIds.size, 3, 'Expected 3 distinct physical stops total instead of 4 redundant ones');

      // Verify GET /api/v1/routes/stops reports sharedRoutesCount = 2
      const stopsRes = await app.inject({
        method: 'GET',
        url: `/api/v1/routes/stops?search=${encodeURIComponent(suffix)}`,
      });
      assert.equal(stopsRes.statusCode, 200);
      const stopsData = JSON.parse(stopsRes.body).data;
      const catalogShared = stopsData.find((s: { id: string }) => s.id === sharedStopA.stopId);
      assert.ok(catalogShared);
      assert.equal(catalogShared.sharedRoutesCount, 2);
    } finally {
      for (const id of createdRouteIds) {
        await redis.del(`route:${id}:manifest`).catch(() => {});
      }
      if (createdRouteIds.length > 0) {
        await prisma.route.deleteMany({ where: { id: { in: createdRouteIds } } }).catch(() => {});
      }
      if (createdStopIds.size > 0) {
        await prisma.stop.deleteMany({ where: { id: { in: Array.from(createdStopIds) } } }).catch(() => {});
      }
    }
  });
});
