import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Role } from '@prisma/client';
import { buildApp } from '../../app.js';
import {
  CircuitBreaker,
  CircuitOpenError,
  redisCircuitBreaker,
} from '../circuitBreaker.js';
import { SlidingWindowRateLimiter } from '../rateLimiter.js';
import { runWithTimeout, prisma } from '../prisma.js';
import { redis } from '../redis.js';

describe('Sprint 27: System Hardening, Circuit Breakers, Rate Limiting & Timeouts', () => {
  const app = buildApp();

  after(async () => {
    redisCircuitBreaker.reset();
    await app.close();
    await prisma.$disconnect();
    redis.disconnect();
  });

  test('CircuitBreaker trips OPEN when failure rate exceeds 50% and recovers via HALF_OPEN canary', async () => {
    const breaker = new CircuitBreaker({
      name: 'test-breaker',
      windowMs: 10_000,
      cooldownMs: 60,
      failureThresholdRatio: 0.5,
      minimumRequests: 4,
    });

    assert.equal(breaker.getState(), 'CLOSED');

    await breaker.execute(async () => 'ok');
    for (let i = 0; i < 3; i++) {
      await assert.rejects(
        () =>
          breaker.execute(async () => {
            throw new Error('boom');
          }),
        /boom/
      );
    }

    assert.equal(breaker.getState(), 'OPEN');

    await assert.rejects(
      () => breaker.execute(async () => 'blocked'),
      (err: unknown) => err instanceof CircuitOpenError && err.retryAfterSeconds >= 1
    );

    await new Promise((resolve) => setTimeout(resolve, 75));
    assert.equal(breaker.getState(), 'HALF_OPEN');

    const recovered = await breaker.execute(async () => 'canary-ok');
    assert.equal(recovered, 'canary-ok');
    assert.equal(breaker.getState(), 'CLOSED');
  });

  test('SlidingWindowRateLimiter throttles requests exceeding window cap', () => {
    const limiter = new SlidingWindowRateLimiter({ windowMs: 10_000, maxRequests: 3 });
    try {
      assert.equal(limiter.check('10.0.0.1').allowed, true);
      assert.equal(limiter.check('10.0.0.1').allowed, true);
      assert.equal(limiter.check('10.0.0.1').allowed, true);

      const blocked = limiter.check('10.0.0.1');
      assert.equal(blocked.allowed, false);
      assert.ok(blocked.retryAfterSeconds >= 1);

      assert.equal(limiter.check('10.0.0.2').allowed, true);
    } finally {
      limiter.close();
    }
  });

  test('runWithTimeout rejects slow database operations cleanly', async () => {
    await assert.rejects(
      () =>
        runWithTimeout(
          () => new Promise((resolve) => setTimeout(() => resolve('late'), 200)),
          30
        ),
      /timed out after 30ms/
    );

    const fast = await runWithTimeout(async () => 'fast', 100);
    assert.equal(fast, 'fast');
  });

  test('Open redisCircuitBreaker returns HTTP 503 with Retry-After on POST /api/v1/telemetry/ping', async () => {
    await app.ready();
    const busId = randomUUID();
    const driverToken = app.jwt.sign({
      userId: randomUUID(),
      email: 'hardening.driver@college.edu',
      role: Role.DRIVER,
      assignedBusId: busId,
      assignedRouteId: randomUUID(),
    });

    for (let i = 0; i < 6; i++) {
      redisCircuitBreaker.recordFailure();
    }
    assert.equal(redisCircuitBreaker.getState(), 'OPEN');

    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/telemetry/ping',
        headers: { authorization: `Bearer ${driverToken}` },
        payload: {
          busId,
          latitude: 17.9045,
          longitude: 83.4215,
          speed: 25,
          heading: 90,
          accuracy: 8,
          timestamp: Date.now(),
        },
      });

      assert.equal(res.statusCode, 503);
      assert.ok(Number(res.headers['retry-after']) >= 1);
      const body = JSON.parse(res.payload);
      assert.equal(body.error, 'Service Unavailable');
    } finally {
      redisCircuitBreaker.reset();
    }
  });

  test('GET /healthz returns alive and serverTimestamp', async () => {
    const res = await app.inject({ method: 'GET', url: '/healthz' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.status, 'alive');
    assert.equal(typeof body.serverTimestamp, 'number');
  });
});
