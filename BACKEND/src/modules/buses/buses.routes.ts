import { FastifyInstance, FastifyReply } from 'fastify';
import { Role } from '@prisma/client';
import { authenticate, requireRoles } from '../auth/rbac.middleware.js';
import {
  BusIdParamsSchema,
  BusListQuerySchema,
  CreateBusSchema,
  UpdateBusSchema,
} from './buses.schemas.js';
import {
  BusServiceError,
  createBus,
  deleteBus,
  getBusById,
  listBuses,
  updateBus,
} from './buses.service.js';

function sendServiceError(reply: FastifyReply, err: unknown) {
  if (err instanceof BusServiceError) {
    return reply.code(err.statusCode).send({
      statusCode: err.statusCode,
      error: err.error,
      message: err.message,
    });
  }
  throw err;
}

export async function busesRoutes(fastify: FastifyInstance) {
  /**
   * GET /api/v1/buses
   * List fleet vehicles with optional search & status filter
   */
  fastify.get(
    '/',
    { preHandler: [authenticate, requireRoles(Role.SUPER_ADMIN, Role.BUS_INCHARGE)] },
    async (request, reply) => {
      const parseQuery = BusListQuerySchema.safeParse(request.query);
      if (!parseQuery.success) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid fleet query parameters',
          details: parseQuery.error.format(),
        });
      }

      const buses = await listBuses(parseQuery.data);
      return reply.code(200).send({
        statusCode: 200,
        buses,
        count: buses.length,
      });
    }
  );

  /**
   * GET /api/v1/buses/:id
   * Fetch single bus manifest including route, driver, and in-charge metadata
   */
  fastify.get(
    '/:id',
    { preHandler: [authenticate, requireRoles(Role.SUPER_ADMIN, Role.BUS_INCHARGE)] },
    async (request, reply) => {
      const parseParams = BusIdParamsSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid bus ID parameter',
          details: parseParams.error.format(),
        });
      }

      try {
        const bus = await getBusById(parseParams.data.id);
        return reply.code(200).send({ statusCode: 200, bus });
      } catch (err) {
        return sendServiceError(reply, err);
      }
    }
  );

  /**
   * POST /api/v1/buses
   * Atomically creates a Bus, binds optional Route, and provisions/assigns Driver & In-Charge
   */
  fastify.post(
    '/',
    { preHandler: [authenticate, requireRoles(Role.SUPER_ADMIN)] },
    async (request, reply) => {
      const parseBody = CreateBusSchema.safeParse(request.body);
      if (!parseBody.success) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid bus creation payload',
          details: parseBody.error.format(),
        });
      }

      try {
        const bus = await createBus(parseBody.data);
        return reply.code(201).send({
          statusCode: 201,
          message: `Bus '${bus.busNumber}' created successfully`,
          bus,
        });
      } catch (err) {
        return sendServiceError(reply, err);
      }
    }
  );

  /**
   * PATCH /api/v1/buses/:id
   * Updates vehicle details, assigned route, and Driver / Bus In-Charge credentials
   */
  fastify.patch(
    '/:id',
    { preHandler: [authenticate, requireRoles(Role.SUPER_ADMIN)] },
    async (request, reply) => {
      const parseParams = BusIdParamsSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid bus ID parameter',
          details: parseParams.error.format(),
        });
      }

      const parseBody = UpdateBusSchema.safeParse(request.body);
      if (!parseBody.success) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid bus update payload',
          details: parseBody.error.format(),
        });
      }

      try {
        const bus = await updateBus(parseParams.data.id, parseBody.data);
        return reply.code(200).send({
          statusCode: 200,
          message: `Bus '${bus.busNumber}' updated successfully`,
          bus,
        });
      } catch (err) {
        return sendServiceError(reply, err);
      }
    }
  );

  /**
   * DELETE /api/v1/buses/:id
   * Detaches assigned crew, deletes bus, and cleans Redis telemetry keys
   */
  fastify.delete(
    '/:id',
    { preHandler: [authenticate, requireRoles(Role.SUPER_ADMIN)] },
    async (request, reply) => {
      const parseParams = BusIdParamsSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid bus ID parameter',
          details: parseParams.error.format(),
        });
      }

      try {
        const result = await deleteBus(parseParams.data.id);
        return reply.code(200).send({
          statusCode: 200,
          message: `Bus '${result.busNumber}' deleted cleanly`,
          ...result,
        });
      } catch (err) {
        return sendServiceError(reply, err);
      }
    }
  );
}
