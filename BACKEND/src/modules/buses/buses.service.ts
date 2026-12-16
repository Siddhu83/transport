import { BusStatus, Prisma, Role, SosIncidentStatus } from '@prisma/client';
import { prisma } from '../../infrastructure/prisma.js';
import { redis } from '../../infrastructure/redis.js';
import { hashPassword } from '../auth/crypto.utils.js';
import { BusListQuery, CreateBusInput, CrewMemberInput, UpdateBusInput } from './buses.schemas.js';

export class BusServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly error: string,
    message: string
  ) {
    super(message);
    this.name = 'BusServiceError';
  }
}

const CREW_SELECT = {
  id: true,
  name: true,
  email: true,
  phoneNumber: true,
  role: true,
} as const;

const BUS_INCLUDE = {
  currentRoute: {
    select: {
      id: true,
      routeNumber: true,
      name: true,
    },
  },
  driver: { select: CREW_SELECT },
  incharge: { select: CREW_SELECT },
} as const;

type HydratedBusRecord = Prisma.BusGetPayload<{ include: typeof BUS_INCLUDE }>;

export interface BusResponseView {
  id: string;
  busNumber: string;
  licensePlate: string;
  capacity: number;
  status: BusStatus;
  currentRouteId: string | null;
  currentRoute: { id: string; routeNumber: string; name: string } | null;
  driverId: string | null;
  driver: { id: string; name: string; email: string; phoneNumber: string | null; role: Role } | null;
  inchargeId: string | null;
  incharge: { id: string; name: string; email: string; phoneNumber: string | null; role: Role } | null;
  createdAt: string;
  updatedAt: string;
}

function toBusResponseView(bus: HydratedBusRecord): BusResponseView {
  return {
    id: bus.id,
    busNumber: bus.busNumber,
    licensePlate: bus.licensePlate,
    capacity: bus.capacity,
    status: bus.status,
    currentRouteId: bus.currentRouteId,
    currentRoute: bus.currentRoute,
    driverId: bus.driverId,
    driver: bus.driver,
    inchargeId: bus.inchargeId,
    incharge: bus.incharge,
    createdAt: bus.createdAt.toISOString(),
    updatedAt: bus.updatedAt.toISOString(),
  };
}

function handlePrismaError(err: unknown): never {
  if (err instanceof BusServiceError) {
    throw err;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'unique field';
    throw new BusServiceError(409, 'Conflict', `Duplicate value violates uniqueness constraint (${target})`);
  }
  throw err;
}

async function purgeBusHotState(busId: string): Promise<void> {
  if (redis.status !== 'ready' && redis.status !== 'connect') return;
  try {
    const pipeline = redis.pipeline();
    pipeline.zrem('buses:live', busId);
    pipeline.del(`bus:${busId}:state`);
    pipeline.del(`bus:${busId}:progress`);
    pipeline.del(`bus:${busId}:detour`);
    await pipeline.exec();
  } catch (err) {
    console.warn(`[BusService] Failed to purge Redis keys for bus ${busId}:`, err);
  }
}

interface SyncCrewArgs {
  role: Role;
  roleLabel: string;
  busId: string;
  routeId: string | null;
  previousUserId: string | null;
  input: CrewMemberInput | null | undefined;
}

/**
 * Resolves, provisions, updates, or unlinks either a Bus Driver or Bus In-Charge
 * inside the active Prisma transaction.
 */
async function syncCrewAssignment(
  tx: Prisma.TransactionClient,
  { role, roleLabel, busId, routeId, previousUserId, input }: SyncCrewArgs
): Promise<string | null> {
  if (input === undefined) {
    if (previousUserId && routeId !== undefined) {
      await tx.user.update({
        where: { id: previousUserId },
        data: { assignedRouteId: routeId },
      });
    }
    return previousUserId;
  }

  if (input === null || input.unlink) {
    if (previousUserId) {
      await tx.user.update({
        where: { id: previousUserId },
        data: { assignedBusId: null, assignedRouteId: null },
      });
    }
    return null;
  }

  const detachPreviousIfChanged = async (nextUserId: string) => {
    if (previousUserId && previousUserId !== nextUserId) {
      await tx.user.update({
        where: { id: previousUserId },
        data: { assignedBusId: null, assignedRouteId: null },
      });
    }
  };

  const clearOtherBusLink = async (userId: string) => {
    if (role === Role.DRIVER) {
      await tx.bus.updateMany({
        where: { driverId: userId, id: { not: busId } },
        data: { driverId: null },
      });
    } else {
      await tx.bus.updateMany({
        where: { inchargeId: userId, id: { not: busId } },
        data: { inchargeId: null },
      });
    }
  };

  // Case A: Reassign/update by explicit userId
  if (input.userId) {
    const existing = await tx.user.findUnique({ where: { id: input.userId } });
    if (!existing) {
      throw new BusServiceError(404, 'Not Found', `${roleLabel} account '${input.userId}' not found`);
    }
    if (existing.role !== role) {
      throw new BusServiceError(
        409,
        'Conflict',
        `User '${existing.email}' has role '${existing.role}', expected '${role}'`
      );
    }

    const normalizedEmail = input.email?.trim().toLowerCase();
    let emailUpdate: string | undefined;
    if (normalizedEmail && normalizedEmail !== existing.email.toLowerCase()) {
      const existingByEmail = await tx.user.findUnique({ where: { email: normalizedEmail } });
      if (existingByEmail && existingByEmail.id !== existing.id) {
        if (existingByEmail.role !== role) {
          throw new BusServiceError(
            409,
            'Conflict',
            `Email '${normalizedEmail}' is already registered under role '${existingByEmail.role}'`
          );
        }
        throw new BusServiceError(
          409,
          'Conflict',
          `Email '${normalizedEmail}' is already assigned to another ${roleLabel} account (${existingByEmail.name}). Unlink first to switch accounts.`
        );
      }
      emailUpdate = normalizedEmail;
    }

    await detachPreviousIfChanged(existing.id);
    await clearOtherBusLink(existing.id);

    const passwordHash = input.password ? await hashPassword(input.password) : undefined;
    await tx.user.update({
      where: { id: existing.id },
      data: {
        assignedBusId: busId,
        assignedRouteId: routeId,
        ...(emailUpdate ? { email: emailUpdate } : {}),
        ...(input.name ? { name: input.name } : {}),
        ...(input.phoneNumber !== undefined ? { phoneNumber: input.phoneNumber } : {}),
        ...(passwordHash ? { passwordHash } : {}),
      },
    });
    return existing.id;
  }

  // Case B: Provision or update in place using supplied email or existing assigned crew record
  const email = input.email?.toLowerCase();
  if (!email) {
    if (!previousUserId) {
      throw new BusServiceError(400, 'Bad Request', `${roleLabel} email or userId is required`);
    }
    const passwordHash = input.password ? await hashPassword(input.password) : undefined;
    await tx.user.update({
      where: { id: previousUserId },
      data: {
        assignedBusId: busId,
        assignedRouteId: routeId,
        ...(input.name ? { name: input.name } : {}),
        ...(input.phoneNumber !== undefined ? { phoneNumber: input.phoneNumber } : {}),
        ...(passwordHash ? { passwordHash } : {}),
      },
    });
    return previousUserId;
  }

  const existingByEmail = await tx.user.findUnique({ where: { email } });
  if (existingByEmail) {
    if (existingByEmail.role !== role) {
      throw new BusServiceError(
        409,
        'Conflict',
        `Email '${email}' is already registered under role '${existingByEmail.role}'`
      );
    }
    await detachPreviousIfChanged(existingByEmail.id);
    await clearOtherBusLink(existingByEmail.id);

    const passwordHash = input.password ? await hashPassword(input.password) : undefined;
    await tx.user.update({
      where: { id: existingByEmail.id },
      data: {
        assignedBusId: busId,
        assignedRouteId: routeId,
        ...(input.name ? { name: input.name } : {}),
        ...(input.phoneNumber !== undefined ? { phoneNumber: input.phoneNumber } : {}),
        ...(passwordHash ? { passwordHash } : {}),
      },
    });
    return existingByEmail.id;
  }

  if (!input.name || !input.password) {
    throw new BusServiceError(
      400,
      'Bad Request',
      `Creating a new ${roleLabel} account requires name, email, and password (min 6 chars)`
    );
  }

  const passwordHash = await hashPassword(input.password);
  const created = await tx.user.create({
    data: {
      email,
      name: input.name,
      phoneNumber: input.phoneNumber ?? null,
      passwordHash,
      role,
      assignedBusId: busId,
      assignedRouteId: routeId,
    },
  });
  await detachPreviousIfChanged(created.id);
  return created.id;
}

export async function listBuses(query: BusListQuery = {}): Promise<BusResponseView[]> {
  const search = query.search?.trim();
  const buses = await prisma.bus.findMany({
    where: {
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { busNumber: { contains: search, mode: 'insensitive' } },
              { licensePlate: { contains: search, mode: 'insensitive' } },
              { currentRoute: { is: { routeNumber: { contains: search, mode: 'insensitive' } } } },
              { currentRoute: { is: { name: { contains: search, mode: 'insensitive' } } } },
              { driver: { is: { name: { contains: search, mode: 'insensitive' } } } },
              { incharge: { is: { name: { contains: search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    },
    include: BUS_INCLUDE,
    orderBy: { busNumber: 'asc' },
  });

  return buses.map(toBusResponseView);
}

export async function getBusById(busId: string): Promise<BusResponseView> {
  const bus = await prisma.bus.findUnique({
    where: { id: busId },
    include: BUS_INCLUDE,
  });
  if (!bus) {
    throw new BusServiceError(404, 'Not Found', `Bus '${busId}' not found`);
  }
  return toBusResponseView(bus);
}

export async function createBus(input: CreateBusInput): Promise<BusResponseView> {
  try {
    if (input.currentRouteId) {
      const routeExists = await prisma.route.findUnique({
        where: { id: input.currentRouteId },
        select: { id: true },
      });
      if (!routeExists) {
        throw new BusServiceError(404, 'Not Found', `Route '${input.currentRouteId}' not found`);
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      // Insert Bus before linking Users to satisfy bidirectional FK order
      const bus = await tx.bus.create({
        data: {
          busNumber: input.busNumber,
          licensePlate: input.licensePlate.toUpperCase(),
          capacity: input.capacity,
          status: input.status,
          currentRouteId: input.currentRouteId ?? null,
        },
      });

      const driverId = await syncCrewAssignment(tx, {
        role: Role.DRIVER,
        roleLabel: 'Driver',
        busId: bus.id,
        routeId: bus.currentRouteId,
        previousUserId: null,
        input: input.driver,
      });

      const inchargeId = await syncCrewAssignment(tx, {
        role: Role.BUS_INCHARGE,
        roleLabel: 'Bus In-Charge',
        busId: bus.id,
        routeId: bus.currentRouteId,
        previousUserId: null,
        input: input.incharge,
      });

      return tx.bus.update({
        where: { id: bus.id },
        data: { driverId, inchargeId },
        include: BUS_INCLUDE,
      });
    });

    return toBusResponseView(created);
  } catch (err) {
    handlePrismaError(err);
  }
}

export async function updateBus(busId: string, input: UpdateBusInput): Promise<BusResponseView> {
  try {
    const existing = await prisma.bus.findUnique({ where: { id: busId } });
    if (!existing) {
      throw new BusServiceError(404, 'Not Found', `Bus '${busId}' not found`);
    }

    if (input.currentRouteId) {
      const routeExists = await prisma.route.findUnique({
        where: { id: input.currentRouteId },
        select: { id: true },
      });
      if (!routeExists) {
        throw new BusServiceError(404, 'Not Found', `Route '${input.currentRouteId}' not found`);
      }
    }

    const nextRouteId =
      input.currentRouteId !== undefined ? input.currentRouteId : existing.currentRouteId;

    const updated = await prisma.$transaction(async (tx) => {
      const nextDriverId = await syncCrewAssignment(tx, {
        role: Role.DRIVER,
        roleLabel: 'Driver',
        busId,
        routeId: nextRouteId,
        previousUserId: existing.driverId,
        input: input.driver,
      });

      const nextInchargeId = await syncCrewAssignment(tx, {
        role: Role.BUS_INCHARGE,
        roleLabel: 'Bus In-Charge',
        busId,
        routeId: nextRouteId,
        previousUserId: existing.inchargeId,
        input: input.incharge,
      });

      return tx.bus.update({
        where: { id: busId },
        data: {
          ...(input.busNumber !== undefined ? { busNumber: input.busNumber } : {}),
          ...(input.licensePlate !== undefined
            ? { licensePlate: input.licensePlate.toUpperCase() }
            : {}),
          ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.currentRouteId !== undefined ? { currentRouteId: input.currentRouteId } : {}),
          driverId: nextDriverId,
          inchargeId: nextInchargeId,
        },
        include: BUS_INCLUDE,
      });
    });

    if (input.currentRouteId !== undefined && input.currentRouteId !== existing.currentRouteId) {
      await purgeBusHotState(busId);
    }

    return toBusResponseView(updated);
  } catch (err) {
    handlePrismaError(err);
  }
}

export async function deleteBus(busId: string): Promise<{ deletedBusId: string; busNumber: string }> {
  try {
    const existing = await prisma.bus.findUnique({ where: { id: busId } });
    if (!existing) {
      throw new BusServiceError(404, 'Not Found', `Bus '${busId}' not found`);
    }

    const activeSosCount = await prisma.sosIncident.count({
      where: {
        busId,
        status: {
          in: [SosIncidentStatus.OPEN, SosIncidentStatus.ACKNOWLEDGED, SosIncidentStatus.DISPATCHED],
        },
      },
    });
    if (activeSosCount > 0) {
      throw new BusServiceError(
        409,
        'Conflict',
        `Cannot delete bus '${existing.busNumber}' while ${activeSosCount} active SOS incident(s) remain open`
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.updateMany({
        where: { assignedBusId: busId },
        data: { assignedBusId: null, assignedRouteId: null },
      });

      await tx.sosIncident.updateMany({
        where: { reliefBusId: busId },
        data: { reliefBusId: null },
      });

      await tx.sosIncident.deleteMany({ where: { busId } });
      await tx.shift.deleteMany({ where: { busId } });
      await tx.bus.delete({ where: { id: busId } });
    });

    await purgeBusHotState(busId);

    return { deletedBusId: existing.id, busNumber: existing.busNumber };
  } catch (err) {
    handlePrismaError(err);
  }
}
