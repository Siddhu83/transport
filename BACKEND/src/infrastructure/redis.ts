import { Redis, RedisOptions } from 'ioredis';
import { env } from '../config/env.js';

const isTest =
  env.NODE_ENV === 'test' ||
  process.env.NODE_ENV === 'test' ||
  process.env.npm_lifecycle_event === 'test' ||
  process.execArgv.includes('--test') ||
  process.argv.includes('--test');

/**
 * Shared ioredis options supporting fast-fail hot path and TLS (rediss://) connections (e.g. Aiven Valkey).
 */
export function createRedisOptions(lazyConnect: boolean, redisUrl: string = env.REDIS_URL): RedisOptions {
  return {
    maxRetriesPerRequest: 1, // Fail fast on errors
    enableReadyCheck: false,
    lazyConnect,
    enableOfflineQueue: false, // ZERO hanging commands when Redis is down: fail immediately to trigger in-memory fallbacks
    ...(redisUrl.startsWith('rediss://') ? { tls: { rejectUnauthorized: false } } : {}),
    retryStrategy(times) {
      if (isTest) {
        return null; // Stop reconnecting immediately in offline unit tests
      }
      return Math.min(times * 100, 3000); // Auto-recover in runtime if Redis restarts transiently
    },
  };
}

export const redis = new Redis(env.REDIS_URL, createRedisOptions(isTest));

/**
 * Awaits an in-progress Redis handshake (or starts one from 'wait') without hanging offline tests.
 */
export async function ensureRedisConnected(timeoutMs = 2000): Promise<void> {
  if (redis.status === 'ready' || redis.status === 'connect') return;

  if (redis.status === 'wait') {
    await redis.connect();
    return;
  }

  if (redis.status === 'connecting') {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('Redis connection timed out'));
      }, timeoutMs);

      const onReady = () => {
        cleanup();
        resolve();
      };
      const onEnd = () => {
        cleanup();
        reject(new Error('Redis connection closed'));
      };
      const cleanup = () => {
        clearTimeout(timer);
        redis.off('ready', onReady);
        redis.off('end', onEnd);
      };

      redis.once('ready', onReady);
      redis.once('end', onEnd);
    });
  }
}

redis.on('connect', () => {
  console.info('⚡ Connected to Redis');
});

redis.on('error', (err) => {
  if (!isTest) {
    console.error('❌ Redis Connection Error:', err.message);
  }
});
