import { FastifyInstance } from 'fastify';
import { Role } from '@prisma/client';
import { authenticate, requireRoles } from '../auth/rbac.middleware.js';
import { isDelegationRevoked } from '../auth/delegation.service.js';
import {
  SosTriggerSchema,
  SosDispatchSchema,
  SosResolveSchema,
} from './sos.schemas.js';
import {
  triggerSosIncident,
  getActiveSosIncidents,
  acknowledgeSosIncident,
  dispatchReliefBus,
  resolveSosIncident,
  resolveSosByBusId,
} from './sos.service.js';

interface IncidentParams {
  id: string;
}

interface BusParams {
  busId: string;
}

async function ensureActiveDelegation(request: any, reply: any): Promise<boolean> {
  if (request.user.role === 'DELEGATED_DRIVER') {
    const isRevoked = await isDelegationRevoked(request.user.jti);
    if (isRevoked) {
      reply.code(401).send({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Delegated driver session has been revoked or expired',
      });
      return false;
    }
  }
  return true;
}

export async function sosRoutes(fastify: FastifyInstance) {
  /**
   * POST /api/v1/sos/trigger
   * Emergency breakdown trigger initiated by Captain or Bus In-Charge
   * Protected: DRIVER, BUS_INCHARGE, SUPER_ADMIN, DELEGATED_DRIVER
   */
  fastify.post(
    '/trigger',
    { preHandler: [authenticate, requireRoles(Role.DRIVER, Role.BUS_INCHARGE, Role.SUPER_ADMIN, 'DELEGATED_DRIVER')] },
    async (request, reply) => {
      if (!(await ensureActiveDelegation(request, reply))) return;

      const parseResult = SosTriggerSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid SOS trigger payload',
          details: parseResult.error.format(),
        });
      }

      const driverId = request.user.parentDriverId || request.user.userId;

      try {
        const result = await triggerSosIncident(parseResult.data, driverId);

        return reply.code(202).send({
          statusCode: 202,
          message: 'Emergency SOS Broadcast queued in high-priority dispatcher channel',
          incident: result.incident,
          candidateReliefBuses: result.candidateReliefBuses,
        });
      } catch (err: any) {
        fastify.log.error(err, 'Failed to trigger SOS incident');
        return reply.code(500).send({
          statusCode: 500,
          error: 'Internal Server Error',
          message: 'Failed to record emergency breakdown incident',
        });
      }
    }
  );

  /**
   * GET /api/v1/sos/active
   * Retrieve all currently active or open emergency incidents
   * Protected: SUPER_ADMIN, BUS_INCHARGE, DRIVER, DELEGATED_DRIVER
   */
  fastify.get(
    '/active',
    { preHandler: [authenticate, requireRoles(Role.SUPER_ADMIN, Role.BUS_INCHARGE, Role.DRIVER, 'DELEGATED_DRIVER')] },
    async (_request, reply) => {
      try {
        const incidents = await getActiveSosIncidents();
        return reply.code(200).send({
          statusCode: 200,
          incidents,
        });
      } catch (err: any) {
        fastify.log.error(err, 'Failed to fetch active SOS incidents');
        return reply.code(500).send({
          statusCode: 500,
          error: 'Internal Server Error',
          message: 'Failed to retrieve active incidents',
        });
      }
    }
  );

  /**
   * POST /api/v1/sos/:id/ack
   * Acknowledge an active SOS incident by Admin or Fleet In-Charge
   */
  fastify.post<{ Params: IncidentParams }>(
    '/:id/ack',
    { preHandler: [authenticate, requireRoles(Role.SUPER_ADMIN, Role.BUS_INCHARGE)] },
    async (request, reply) => {
      const { id } = request.params;
      const adminId = request.user.userId;

      const updated = await acknowledgeSosIncident(id, adminId);
      if (!updated) {
        return reply.code(404).send({
          statusCode: 404,
          error: 'Not Found',
          message: `SOS Incident '${id}' not found`,
        });
      }

      return reply.code(200).send({
        statusCode: 200,
        message: 'SOS Incident acknowledged by Fleet Authority',
        incident: updated,
      });
    }
  );

  /**
   * POST /api/v1/sos/:id/dispatch
   * Authorize and assign a relief bus to a disabled breakdown vehicle
   */
  fastify.post<{ Params: IncidentParams }>(
    '/:id/dispatch',
    { preHandler: [authenticate, requireRoles(Role.SUPER_ADMIN, Role.BUS_INCHARGE)] },
    async (request, reply) => {
      const { id } = request.params;
      const parseResult = SosDispatchSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid relief bus dispatch payload',
          details: parseResult.error.format(),
        });
      }

      const adminId = request.user.userId;
      const updated = await dispatchReliefBus(id, parseResult.data.reliefBusId, adminId);
      if (!updated) {
        return reply.code(404).send({
          statusCode: 404,
          error: 'Not Found',
          message: `SOS Incident '${id}' not found`,
        });
      }

      return reply.code(200).send({
        statusCode: 200,
        message: 'Relief bus dispatched successfully',
        incident: updated,
      });
    }
  );

  /**
   * POST /api/v1/sos/:id/resolve
   * Resolve an emergency incident once all passengers are transferred or vehicle is recovered
   */
  fastify.post<{ Params: IncidentParams }>(
    '/:id/resolve',
    { preHandler: [authenticate, requireRoles(Role.SUPER_ADMIN, Role.BUS_INCHARGE, Role.DRIVER, 'DELEGATED_DRIVER')] },
    async (request, reply) => {
      if (!(await ensureActiveDelegation(request, reply))) return;

      const { id } = request.params;
      const parseResult = SosResolveSchema.safeParse(request.body || {});
      const notes = parseResult.success ? parseResult.data.resolutionNotes : undefined;

      const updated = await resolveSosIncident(id, notes);
      if (!updated) {
        return reply.code(404).send({
          statusCode: 404,
          error: 'Not Found',
          message: `SOS Incident '${id}' not found`,
        });
      }

      return reply.code(200).send({
        statusCode: 200,
        message: 'SOS Incident resolved successfully',
        incident: updated,
      });
    }
  );

  /**
   * POST /api/v1/sos/bus/:busId/resolve
   * Resolve all open SOS incidents and reset EMERGENCY state for a given bus
   */
  fastify.post<{ Params: BusParams }>(
    '/bus/:busId/resolve',
    { preHandler: [authenticate, requireRoles(Role.SUPER_ADMIN, Role.BUS_INCHARGE, Role.DRIVER, 'DELEGATED_DRIVER')] },
    async (request, reply) => {
      if (!(await ensureActiveDelegation(request, reply))) return;

      const { busId } = request.params;
      const isDriverRole = request.user.role === Role.DRIVER || request.user.role === 'DELEGATED_DRIVER';
      if (isDriverRole && request.user.assignedBusId && request.user.assignedBusId !== busId) {
        return reply.code(403).send({
          statusCode: 403,
          error: 'Forbidden',
          message: `Driver is assigned to bus '${request.user.assignedBusId}' and cannot resolve SOS for bus '${busId}'`,
        });
      }

      const parseResult = SosResolveSchema.safeParse(request.body || {});
      const notes = parseResult.success ? parseResult.data.resolutionNotes : undefined;

      const result = await resolveSosByBusId(busId, notes);
      if (!result) {
        return reply.code(404).send({
          statusCode: 404,
          error: 'Not Found',
          message: `Bus '${busId}' not found`,
        });
      }

      return reply.code(200).send({
        statusCode: 200,
        message: 'Bus SOS state resolved successfully',
        ...result,
      });
    }
  );
}
