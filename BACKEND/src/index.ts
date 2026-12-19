import { buildApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './infrastructure/prisma.js';
import { redis } from './infrastructure/redis.js';

const app = buildApp();
let isShuttingDown = false;

async function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.info(`🛑 Received ${signal}. Closing API Gateway gracefully...`);

  try {
    await app.close();
  } catch (err) {
    console.error('Error closing Fastify server:', err);
  }

  try {
    await prisma.$disconnect();
  } catch (err) {
    console.error('Error disconnecting Prisma:', err);
  }

  try {
    redis.disconnect();
  } catch {}

  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

async function startServer() {
  try {
    await app.listen({ port: env.PORT, host: env.HOST });
    console.info(`🚀 Transport Backend API Gateway running at http://${env.HOST}:${env.PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

startServer();
