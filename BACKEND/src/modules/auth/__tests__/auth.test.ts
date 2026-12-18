import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../../../app.js';
import { prisma } from '../../../infrastructure/prisma.js';
import { redis } from '../../../infrastructure/redis.js';

describe('Delegation Deep-Link Bridge & Admin Password Reset API', () => {
  const app = buildApp();

  before(async () => {
    await app.ready();
  });

  after(async () => {
    await app.close();
    await prisma.$disconnect();
    redis.disconnect();
  });

  it('GET /delegate renders Driver APK deep link and blocks invalid XSS ticket params', async () => {
    const validRes = await app.inject({
      method: 'GET',
      url: '/delegate?ticket=del_test_pass_123',
    });
    assert.equal(validRes.statusCode, 200);
    assert.ok(validRes.body.includes('anitsdriver://delegate?ticket=del_test_pass_123'));
    assert.ok(validRes.body.includes('del_test_pass_123'));

    const invalidRes = await app.inject({
      method: 'GET',
      url: '/delegate?ticket=%3Cscript%3Ealert(1)%3C/script%3E',
    });
    assert.equal(invalidRes.statusCode, 200);
    assert.ok(invalidRes.body.includes('Invalid or missing handover ticket'));
    assert.ok(!invalidRes.body.includes('alert(1)'));
  });

  it('POST /api/v1/auth/admin/reset-password validates input, rejects bad recovery key, and rate-limits retries', async () => {
    const shortPwdRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/admin/reset-password',
      payload: {
        email: 'admin@transport.college.edu',
        recoveryKey: '21102006',
        newPassword: 'short',
      },
    });
    assert.equal(shortPwdRes.statusCode, 400);

    for (let i = 0; i < 5; i++) {
      const badKeyRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/admin/reset-password',
        payload: {
          email: 'ratelimit.test@transport.college.edu',
          recoveryKey: '00000000',
          newPassword: 'NewStrongPassword123!',
        },
      });
      assert.equal(badKeyRes.statusCode, 403);
    }

    const lockedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/admin/reset-password',
      payload: {
        email: 'ratelimit.test@transport.college.edu',
        recoveryKey: '21102006',
        newPassword: 'NewStrongPassword123!',
      },
    });
    assert.equal(lockedRes.statusCode, 429);
  });
});
