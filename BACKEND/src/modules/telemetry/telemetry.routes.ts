import { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { Role } from '@prisma/client';
import { authenticate, requireRoles } from '../auth/rbac.middleware.js';
import { isDelegationRevoked, isBusDelegationActive } from '../auth/delegation.service.js';
import { TelemetryPingSchema, BatchDrainSchema, IngestionStatus } from './telemetry.schemas.js';
import { processTelemetryPing } from './telemetry.service.js';
import { sseHub } from './sseHub.js';

interface StreamQueryParams {
  routeId?: string;
}

export async function telemetryRoutes(fastify: FastifyInstance) {
  /**
   * GET /api/v1/telemetry/stream
   * Real-time Server-Sent Events (SSE) telemetry stream broadcaster
   * Query Parameters: ?routeId=<UUID> (Optional route filtering)
   */
  fastify.get<{ Querystring: StreamQueryParams }>('/stream', async (request, reply) => {
    const clientId = randomUUID();
    const routeId = request.query.routeId;
    const res = reply.raw;

    // Disable Nagle coalescing and idle socket timeout for immediate SSE delivery
    request.raw.socket?.setTimeout(0);
    request.raw.socket?.setNoDelay(true);

    const origin = request.headers.origin;
    const corsHeaders: Record<string, string> = origin
      ? {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Credentials': 'true',
          Vary: 'Origin',
        }
      : { 'Access-Control-Allow-Origin': '*' };

    // Set SSE + explicit CORS headers (reply.hijack skips @fastify/cors onSend hooks)
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no', // Disable proxy buffering for sub-second delivery
      ...corsHeaders,
    });
    res.flushHeaders?.();

    // Send initial heartbeat + 2KB comment padding so tunnel/carrier proxies flush immediately
    res.write(`: heartbeat\n: ${' '.repeat(2048)}\n\n`);

    // Register client connection with SSE Hub
    sseHub.addClient({
      id: clientId,
      routeId,
      res,
    });

    // Cleanup client connection on socket close (listen on both raw req and res for Node/proxy compatibility)
    const cleanupClient = () => sseHub.removeClient(clientId);
    request.raw.on('close', cleanupClient);
    res.on('close', cleanupClient);

    // Hi-jack Fastify default reply handling to maintain open HTTP/2 stream
    return reply.hijack();
  });

  /**
   * GET /api/v1/telemetry/snapshot
   * Fast in-memory GeoJSON snapshot fallback for mobile networks/tunnels that buffer SSE
   */
  fastify.get<{ Querystring: StreamQueryParams }>('/snapshot', async (request, reply) => {
    reply.header('Cache-Control', 'no-store, no-cache');
    return reply.code(200).send(sseHub.getFeatureCollection(request.query.routeId));
  });

  /**
   * POST /api/v1/telemetry/ping
   * High-frequency ingestion endpoint for driver GPS telemetry
   * Protected: Required Role = DRIVER or DELEGATED_DRIVER
   */
  fastify.post(
    '/ping',
    { preHandler: [authenticate, requireRoles(Role.DRIVER, 'DELEGATED_DRIVER')] },
    async (request, reply) => {
      // Hot-path in-memory verification for delegated sessions (<0.1ms)
      if (request.user.role === 'DELEGATED_DRIVER') {
        const isRevoked = await isDelegationRevoked(request.user.jti);
        if (isRevoked) {
          return reply.code(401).send({
            statusCode: 401,
            error: 'Unauthorized',
            message: 'Delegated driver session has been revoked or expired',
          });
        }
      }

      const parseResult = TelemetryPingSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid telemetry ping payload',
          details: parseResult.error.format(),
        });
      }

      const rawPing = parseResult.data;
      const ping = {
        ...rawPing,
        timestamp: typeof rawPing.timestamp === 'number' ? rawPing.timestamp : new Date(rawPing.timestamp).getTime(),
        routeId: rawPing.routeId || '00000000-0000-0000-0000-000000000000',
        accuracy: rawPing.accuracy ?? 5,
      };

      // Driver Claim Enforcement: Ensure driver only emits for their assigned bus
      if (request.user.assignedBusId && request.user.assignedBusId !== ping.busId) {
        return reply.code(403).send({
          statusCode: 403,
          error: 'Forbidden',
          message: `Driver is assigned to bus '${request.user.assignedBusId}' and cannot emit coordinates for bus '${ping.busId}'`,
        });
      }

      // Concurrency Lock: Prevent parent driver from emitting telemetry while a substitute driver is active
      if (request.user.role === Role.DRIVER) {
        const isDelegatedActive = await isBusDelegationActive(ping.busId, request.user.userId);
        if (isDelegatedActive) {
          return reply.code(409).send({
            statusCode: 409,
            error: 'Conflict',
            message: 'Shift is currently delegated to an active substitute driver. Telemetry transmission is paused for primary driver.',
          });
        }
      }

      // Populate live driver metadata for student map & dialer
      const isDelegated = request.user.role === 'DELEGATED_DRIVER';
      const driverName = isDelegated
        ? (request.user.delegateName || request.user.name || 'Substitute Captain')
        : (request.user.name || 'Fleet Captain');
      const driverPhone = isDelegated
        ? (request.user.delegatePhone || '')
        : (request.user.phone || request.user.phoneNumber || '+91 98480 00000');

      const result = await processTelemetryPing(ping, {
        driverName,
        driverPhone,
        isDelegated,
        plateNumber: request.user.licensePlate || request.user.busNumber || undefined,
        busNumber: request.user.busNumber || undefined,
        routeName: request.user.routeName || undefined,
        capacity: request.user.capacity ?? undefined,
      });

      reply.header('X-Server-Time', String(Date.now()));

      switch (result.status) {
        case IngestionStatus.CLOCK_DRIFT_REJECTED:
          return reply.code(400).send({
            statusCode: 400,
            error: 'Bad Request',
            message: result.message,
            serverTimestamp: Date.now(),
          });

        case IngestionStatus.LOW_ACCURACY_DROPPED:
        case IngestionStatus.SPEED_SPIKE_DROPPED:
          return reply.code(204).send();

        case IngestionStatus.SUCCESS:
        default:
          return reply.code(200).send({
            statusCode: 200,
            message: result.message,
            busId: result.busId,
            isOffRoute: result.isOffRoute ?? false,
            deviationMeters: result.deviationMeters ?? 0,
            currentStopOrder: result.currentStopOrder ?? null,
            targetStopOrder: result.targetStopOrder ?? null,
          });
      }
    }
  );

  /**
   * POST /api/v1/telemetry/batch-drain
   * Cellular Dead-Zone Batch Drain Ingestion Endpoint
   * Flushes offline buffered coordinates upon network recovery
   * Applies LERP guard: processes latest ping for live Redis update and broadcasts via SSE
   */
  fastify.post(
    '/batch-drain',
    { preHandler: [authenticate, requireRoles(Role.DRIVER, 'DELEGATED_DRIVER')] },
    async (request, reply) => {
      // Hot-path in-memory verification for delegated sessions (<0.1ms)
      if (request.user.role === 'DELEGATED_DRIVER') {
        const isRevoked = await isDelegationRevoked(request.user.jti);
        if (isRevoked) {
          return reply.code(401).send({
            statusCode: 401,
            error: 'Unauthorized',
            message: 'Delegated driver session has been revoked or expired',
          });
        }
      }

      const parseResult = BatchDrainSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid batch drain payload',
          details: parseResult.error.format(),
        });
      }

      const { pings } = parseResult.data;

      // Sort pings chronologically ascending by timestamp
      const sortedPings = [...pings].sort((a, b) => {
        const timeA = typeof a.timestamp === 'number' ? a.timestamp : new Date(a.timestamp).getTime();
        const timeB = typeof b.timestamp === 'number' ? b.timestamp : new Date(b.timestamp).getTime();
        return timeA - timeB;
      });

      const latest = sortedPings[sortedPings.length - 1];
      if (!latest) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Empty batch drain array',
        });
      }

      // Driver Claim Enforcement: Ensure driver only emits for their assigned bus
      if (request.user.assignedBusId) {
        const unauthorizedPing = sortedPings.find((p) => p.busId !== request.user.assignedBusId);
        if (unauthorizedPing) {
          return reply.code(403).send({
            statusCode: 403,
            error: 'Forbidden',
            message: `Driver is assigned to bus '${request.user.assignedBusId}' and cannot emit coordinates for bus '${unauthorizedPing.busId}'`,
          });
        }
      }

      // Concurrency Lock: Prevent parent driver from emitting telemetry while a substitute driver is active
      if (request.user.role === Role.DRIVER) {
        const isDelegatedActive = await isBusDelegationActive(latest.busId, request.user.userId);
        if (isDelegatedActive) {
          return reply.code(409).send({
            statusCode: 409,
            error: 'Conflict',
            message: 'Shift is currently delegated to an active substitute driver. Telemetry transmission is paused for primary driver.',
          });
        }
      }

      const formattedPing = {
        busId: latest.busId,
        latitude: latest.latitude,
        longitude: latest.longitude,
        speed: latest.speed,
        heading: latest.heading,
        accuracy: latest.accuracy ?? 5,
        passengerCount: latest.passengerCount ?? 0,
        status: latest.status || 'ACTIVE',
        timestamp: typeof latest.timestamp === 'number' ? latest.timestamp : new Date(latest.timestamp).getTime(),
        routeId: latest.routeId || '00000000-0000-0000-0000-000000000000',
      };

      const isDelegated = request.user.role === 'DELEGATED_DRIVER';
      const driverName = isDelegated
        ? (request.user.delegateName || request.user.name || 'Substitute Captain')
        : (request.user.name || 'Fleet Captain');
      const driverPhone = isDelegated
        ? (request.user.delegatePhone || '')
        : (request.user.phone || request.user.phoneNumber || '+91 98480 00000');

      const result = await processTelemetryPing(formattedPing, {
        driverName,
        driverPhone,
        isDelegated,
        plateNumber: request.user.licensePlate || request.user.busNumber || undefined,
        busNumber: request.user.busNumber || undefined,
        routeName: request.user.routeName || undefined,
        capacity: request.user.capacity ?? undefined,
      });

      return reply.code(200).send({
        statusCode: 200,
        message: `Processed batch of ${pings.length} telemetry pings. Live state updated with latest coordinate.`,
        ingestedCount: pings.length,
        busId: result.busId,
        isOffRoute: result.isOffRoute ?? false,
        deviationMeters: result.deviationMeters ?? 0,
        currentStopOrder: result.currentStopOrder ?? null,
        targetStopOrder: result.targetStopOrder ?? null,
      });
    }
  );
}
