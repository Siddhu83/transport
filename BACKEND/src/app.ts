import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import { env } from './config/env.js';
import { CircuitOpenError } from './infrastructure/circuitBreaker.js';
import { SlidingWindowRateLimiter } from './infrastructure/rateLimiter.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { telemetryRoutes } from './modules/telemetry/telemetry.routes.js';
import { sosRoutes } from './modules/sos/sos.routes.js';
import { routeManagementRoutes } from './modules/routes/routes.routes.js';
import { busesRoutes } from './modules/buses/buses.routes.js';
import { sseHub } from './modules/telemetry/sseHub.js';

export function buildApp() {
  const app = Fastify({
    logger: env.NODE_ENV === 'development'
      ? {
          transport: {
            target: 'pino-pretty',
            options: { translateTime: 'HH:MM:ss Z', ignore: 'pid,hostname' },
          },
        }
      : true,
  });

  // Register CORS
  app.register(cors, {
    origin: true,
    credentials: true,
    exposedHeaders: ['X-Server-Time'],
  });

  // General API rate limiter (high-frequency telemetry stream/ping & health probes exempt)
  const apiRateLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 240,
  });

  app.addHook('onRequest', async (request, reply) => {
    const rawUrl = request.url;
    if (
      rawUrl.startsWith('/healthz') ||
      rawUrl.startsWith('/readyz') ||
      rawUrl.startsWith('/api/v1/telemetry/')
    ) {
      return;
    }

    const clientKey = request.ip || 'unknown';
    const check = apiRateLimiter.check(clientKey);
    if (!check.allowed) {
      reply.header('Retry-After', String(check.retryAfterSeconds));
      return reply.code(429).send({
        statusCode: 429,
        error: 'Too Many Requests',
        message: `Rate limit exceeded. Retry in ${check.retryAfterSeconds}s.`,
      });
    }
  });

  // Global error handler: converts open circuit breakers to 503 and sanitizes internal stack traces
  app.setErrorHandler((err: any, request, reply) => {
    if (err instanceof CircuitOpenError) {
      reply.header('Retry-After', String(err.retryAfterSeconds));
      return reply.code(503).send({
        statusCode: 503,
        error: 'Service Unavailable',
        message: err.message,
      });
    }

    const statusCode = typeof err?.statusCode === 'number' && err.statusCode >= 400 ? err.statusCode : 500;
    if (statusCode >= 500) {
      request.log.error(err, 'Unhandled backend error');
      return reply.code(statusCode).send({
        statusCode,
        error: 'Internal Server Error',
        message: env.NODE_ENV === 'production' ? 'An unexpected server error occurred' : err?.message || 'Internal Server Error',
      });
    }

    return reply.code(statusCode).send({
      statusCode,
      error: err?.name || 'Request Error',
      message: err?.message || 'Invalid request',
    });
  });

  // Register JWT
  app.register(jwt, {
    secret: env.JWT_SECRET,
  });

  // Register Health Routes
  app.register(healthRoutes);

  // Delegation Handover Deep-Link Bridge (launches Driver APK from WhatsApp / camera scans)
  app.get('/delegate', async (request, reply) => {
    const rawTicket = String((request.query as { ticket?: string })?.ticket || '').trim();
    const safeTicket = /^[a-zA-Z0-9_-]{4,80}$/.test(rawTicket) ? rawTicket : '';
    const appDeepLink = safeTicket
      ? `anitsdriver://delegate?ticket=${encodeURIComponent(safeTicket)}`
      : 'anitsdriver://delegate';

    return reply.type('text/html; charset=utf-8').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ANITS Captain Shift Handover</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0b0f17; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; padding: 16px; }
    .card { width: 100%; max-width: 380px; background: #151d2a; border: 1px solid #334155; border-radius: 20px; padding: 24px; text-align: center; box-sizing: border-box; }
    h1 { font-size: 18px; margin: 0 0 8px; }
    p { font-size: 13px; color: #cbd5e1; line-height: 1.5; margin: 0 0 18px; }
    .btn { display: block; padding: 14px 16px; border-radius: 12px; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; }
    .code { margin-top: 16px; padding: 10px 12px; border-radius: 10px; background: #0b0f17; border: 1px solid #1e293b; font-size: 12px; color: #93c5fd; word-break: break-all; }
  </style>
</head>
<body>
  <div class="card">
    <h1>ANITS Shift Handover Pass</h1>
    <p>${safeTicket ? 'Tap below to open the ANITS Driver Kiosk app and claim this shift.' : 'Invalid or missing handover ticket parameter.'}</p>
    ${safeTicket ? `<a class="btn" href="${appDeepLink}">Open Driver App</a><div class="code">Pass Code: <strong>${safeTicket}</strong></div>` : ''}
  </div>
  ${safeTicket ? `<script>setTimeout(function(){ window.location.href = ${JSON.stringify(appDeepLink)}; }, 120);</script>` : ''}
</body>
</html>`);
  });

  // Register API Modular Routes
  app.register(authRoutes, { prefix: '/api/v1/auth' });
  app.register(telemetryRoutes, { prefix: '/api/v1/telemetry' });
  app.register(sosRoutes, { prefix: '/api/v1/sos' });
  app.register(routeManagementRoutes, { prefix: '/api/v1/routes' });
  app.register(busesRoutes, { prefix: '/api/v1/buses' });

  // Lifecycle Hook: Cleanup background telemetry broadcasters and rate limiter on server close
  app.addHook('onClose', async () => {
    apiRateLimiter.close();
    sseHub.close();
  });

  return app;
}
