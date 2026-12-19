import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';
import { dbCircuitBreaker } from './circuitBreaker.js';

const connectionUrl = env.DATABASE_URL || env.DATABASE_URL_POOLED;
const QUERY_TIMEOUT_MS = 5000;

const isTest =
  env.NODE_ENV === 'test' ||
  process.env.NODE_ENV === 'test' ||
  process.env.npm_lifecycle_event === 'test' ||
  process.execArgv.includes('--test') ||
  process.argv.includes('--test');

const basePrisma = new PrismaClient({
  datasources: {
    db: {
      url: connectionUrl,
    },
  },
  log: env.NODE_ENV === 'development' ? ['query', 'warn', 'error'] : ['error'],
});

export function runWithTimeout<T>(operation: () => Promise<T>, timeoutMs = QUERY_TIMEOUT_MS): Promise<T> {
  let timer: NodeJS.Timeout | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Database operation timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  });

  return Promise.race([operation(), timeoutPromise]).finally(() => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  });
}

// Enforce hard 5,000ms query timeout and circuit breaker tracking across all Prisma operations
export const prisma = basePrisma.$extends({
  query: {
    $allModels: {
      async $allOperations({ args, query }) {
        if (isTest) {
          return runWithTimeout(() => query(args), QUERY_TIMEOUT_MS);
        }
        return dbCircuitBreaker.execute(() => runWithTimeout(() => query(args), QUERY_TIMEOUT_MS));
      },
    },
  },
}) as unknown as PrismaClient;
