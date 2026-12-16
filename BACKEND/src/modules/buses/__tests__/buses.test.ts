import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { BusStatus, PassengerBand, Role, SosIncidentStatus, SosReason } from '@prisma/client';
import { buildApp } from '../../../app.js';
import { prisma } from '../../../infrastructure/prisma.js';
import { redis, ensureRedisConnected } from '../../../infrastructure/redis.js';
import { sosQueue } from '../../sos/sos.queue.js';

describe('Sprint 23: Fleet Lifecycle, Dual-Crew Onboarding & Bus CRUD API', () => {
  const app = buildApp();
  const suffix = randomUUID().slice(0, 8);
  const routeId1 = randomUUID();
  const routeId2 = randomUUID();
  const driverEmail = `driver.s23.${suffix}@college.edu`;
  const inchargeEmail = `incharge.s23.${suffix}@college.edu`;
  const studentEmail = `student.s23.${suffix}@college.edu`;
  const busNumber = `BUS-S23-${suffix}`;
  const licensePlate = `AP-39-S23-${suffix}`;

  let adminToken: string;
  let driverToken: string;
  let inchargeToken: string;
  let studentToken: string;
  let createdBusId: string | null = null;
  let createdDriverId: string | null = null;
  let createdInchargeId: string | null = null;
  const createdUserIds: string[] = [];

  before(async () => {
    await ensureRedisConnected().catch(() => {});
    await app.ready();

    await prisma.route.createMany({
      data: [
        { id: routeId1, routeNumber: `R-S23A-${suffix}`, name: `Sprint 23 Corridor A ${suffix}` },
        { id: routeId2, routeNumber: `R-S23B-${suffix}`, name: `Sprint 23 Corridor B ${suffix}` },
      ],
    });

    adminToken = app.jwt.sign({
      userId: randomUUID(),
      email: `admin.s23.${suffix}@college.edu`,
      role: Role.SUPER_ADMIN,
    });

    studentToken = app.jwt.sign({
      userId: randomUUID(),
      email: studentEmail,
      role: Role.STUDENT,
    });
  });

  after(async () => {
    try {
      if (createdBusId) {
        await prisma.sosIncident.deleteMany({ where: { busId: createdBusId } });
        await prisma.shift.deleteMany({ where: { busId: createdBusId } });
        await prisma.bus.deleteMany({ where: { id: createdBusId } });
        await redis.zrem('buses:live', createdBusId);
        await redis.del(`bus:${createdBusId}:state`, `bus:${createdBusId}:progress`, `bus:${createdBusId}:detour`);
      }
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      await prisma.route.deleteMany({ where: { id: { in: [routeId1, routeId2] } } });
    } catch {}
    try {
      await sosQueue.close();
    } catch {}
    await app.close();
    await prisma.$disconnect();
    redis.disconnect();
  });

  test('POST /api/v1/buses atomically creates Bus with Route, Driver, and Bus In-Charge', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/buses',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        busNumber,
        licensePlate: licensePlate.toLowerCase(),
        capacity: 54,
        status: BusStatus.ACTIVE,
        currentRouteId: routeId1,
        driver: {
          name: 'Captain Ravi Teja',
          email: driverEmail,
          phoneNumber: '+91 98480 11223',
          password: 'DriverPass123!',
        },
        incharge: {
          name: 'Prof. Lakshmi',
          email: inchargeEmail,
          phoneNumber: '+91 98480 44556',
          password: 'InchargePass123!',
        },
      },
    });

    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.payload);
    assert.equal(body.bus.busNumber, busNumber);
    assert.equal(body.bus.licensePlate, licensePlate.toUpperCase());
    assert.equal(body.bus.capacity, 54);
    assert.equal(body.bus.currentRouteId, routeId1);
    assert.equal(body.bus.currentRoute.routeNumber, `R-S23A-${suffix}`);
    assert.equal(body.bus.driver.email, driverEmail);
    assert.equal(body.bus.driver.phoneNumber, '+91 98480 11223');
    assert.equal(body.bus.incharge.email, inchargeEmail);
    assert.equal(body.bus.incharge.phoneNumber, '+91 98480 44556');

    createdBusId = body.bus.id;
    createdDriverId = body.bus.driver.id;
    createdInchargeId = body.bus.incharge.id;
    createdUserIds.push(createdDriverId!, createdInchargeId!);
  });

  test('Provisioned Driver and Bus In-Charge login and /auth/me return enriched bus & phone metadata', async () => {
    const drvLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: driverEmail, password: 'DriverPass123!' },
    });
    assert.equal(drvLogin.statusCode, 200);
    const drvData = JSON.parse(drvLogin.payload);
    driverToken = drvData.token;
    assert.equal(drvData.user.assignedBusId, createdBusId);
    assert.equal(drvData.user.busNumber, busNumber);
    assert.equal(drvData.user.licensePlate, licensePlate.toUpperCase());
    assert.equal(drvData.user.capacity, 54);
    assert.equal(drvData.user.phoneNumber, '+91 98480 11223');
    assert.equal(drvData.user.routeNumber, `R-S23A-${suffix}`);

    const incLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: inchargeEmail, password: 'InchargePass123!' },
    });
    assert.equal(incLogin.statusCode, 200);
    const incData = JSON.parse(incLogin.payload);
    inchargeToken = incData.token;
    assert.equal(incData.user.assignedBusId, createdBusId);
    assert.equal(incData.user.phoneNumber, '+91 98480 44556');

    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${driverToken}` },
    });
    assert.equal(meRes.statusCode, 200);
    const meData = JSON.parse(meRes.payload);
    assert.equal(meData.user.bus.busNumber, busNumber);
    assert.equal(meData.user.phoneNumber, '+91 98480 11223');
  });

  test('POST /api/v1/buses rejects duplicate licensePlate with 409 Conflict', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/buses',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        busNumber: `BUS-DUP-${suffix}`,
        licensePlate,
        capacity: 50,
      },
    });
    assert.equal(res.statusCode, 409);
  });

  test('RBAC guards restrict fleet reads to ADMIN/INCHARGE and mutations to SUPER_ADMIN', async () => {
    const stuGet = await app.inject({
      method: 'GET',
      url: '/api/v1/buses',
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(stuGet.statusCode, 403);

    const drvGet = await app.inject({
      method: 'GET',
      url: '/api/v1/buses',
      headers: { authorization: `Bearer ${driverToken}` },
    });
    assert.equal(drvGet.statusCode, 403);

    const incGet = await app.inject({
      method: 'GET',
      url: `/api/v1/buses?search=${encodeURIComponent(busNumber)}`,
      headers: { authorization: `Bearer ${inchargeToken}` },
    });
    assert.equal(incGet.statusCode, 200);
    const incBody = JSON.parse(incGet.payload);
    assert.equal(incBody.buses.length, 1);

    const incCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/buses',
      headers: { authorization: `Bearer ${inchargeToken}` },
      payload: { busNumber: `BUS-NO-${suffix}`, licensePlate: `AP-00-${suffix}` },
    });
    assert.equal(incCreate.statusCode, 403);
  });

  test('PATCH /api/v1/buses/:id updates bus, remaps route, clears Redis cache, and updates crew email/phone', async () => {
    assert.ok(createdBusId);
    assert.ok(createdDriverId);
    assert.ok(createdInchargeId);
    if (redis.status === 'ready') {
      await redis.hset(`bus:${createdBusId}:state`, { status: 'ACTIVE', routeId: routeId1 });
      await redis.hset(`bus:${createdBusId}:progress`, { currentStopOrder: '2' });
    }

    const updatedDriverEmail = `driver.updated.${suffix}@college.edu`;
    const updatedInchargeEmail = `incharge.updated.${suffix}@college.edu`;

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/buses/${createdBusId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        capacity: 60,
        status: BusStatus.MAINTENANCE,
        currentRouteId: routeId2,
        driver: {
          userId: createdDriverId,
          email: updatedDriverEmail,
          phoneNumber: '+91 90000 11111',
        },
        incharge: {
          userId: createdInchargeId,
          email: updatedInchargeEmail,
        },
      },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.bus.capacity, 60);
    assert.equal(body.bus.status, BusStatus.MAINTENANCE);
    assert.equal(body.bus.currentRouteId, routeId2);
    assert.equal(body.bus.currentRoute.routeNumber, `R-S23B-${suffix}`);
    assert.equal(body.bus.driver.email, updatedDriverEmail);
    assert.equal(body.bus.driver.phoneNumber, '+91 90000 11111');
    assert.equal(body.bus.incharge.email, updatedInchargeEmail);

    const collisionRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/buses/${createdBusId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        driver: {
          userId: createdDriverId,
          email: updatedInchargeEmail,
        },
      },
    });
    assert.equal(collisionRes.statusCode, 409);

    if (redis.status === 'ready') {
      const progress = await redis.hgetall(`bus:${createdBusId}:progress`);
      assert.deepEqual(progress, {}, 'Changing route must clear stale Redis progress cache');
    }
  });

  test('DELETE /api/v1/buses/:id blocks active SOS (409), then deletes bus, detaches crew, and purges Redis', async () => {
    assert.ok(createdBusId);
    assert.ok(createdDriverId);

    const activeIncident = await prisma.sosIncident.create({
      data: {
        busId: createdBusId,
        routeId: routeId2,
        driverId: createdDriverId,
        status: SosIncidentStatus.OPEN,
        reason: SosReason.MECHANICAL_BREAKDOWN,
        strandedPassengerBand: PassengerBand.BAND_B_15_TO_30,
      },
    });

    const blockedRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/buses/${createdBusId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(blockedRes.statusCode, 409);

    await prisma.sosIncident.update({
      where: { id: activeIncident.id },
      data: { status: SosIncidentStatus.RESOLVED, resolvedAt: new Date() },
    });

    if (redis.status === 'ready') {
      await redis.geoadd('buses:live', 83.4215, 17.9045, createdBusId);
      await redis.hset(`bus:${createdBusId}:state`, { status: 'ACTIVE' });
    }

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/buses/${createdBusId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delRes.statusCode, 200);
    const delBody = JSON.parse(delRes.payload);
    assert.equal(delBody.deletedBusId, createdBusId);

    const detachedDriver = await prisma.user.findUnique({ where: { id: createdDriverId } });
    const detachedIncharge = await prisma.user.findUnique({ where: { id: createdInchargeId! } });
    assert.equal(detachedDriver?.assignedBusId, null);
    assert.equal(detachedIncharge?.assignedBusId, null);

    if (redis.status === 'ready') {
      const pos = await redis.geopos('buses:live', createdBusId);
      assert.equal(pos?.[0], null);
      const state = await redis.hgetall(`bus:${createdBusId}:state`);
      assert.deepEqual(state, {});
    }

    createdBusId = null;
  });
});
