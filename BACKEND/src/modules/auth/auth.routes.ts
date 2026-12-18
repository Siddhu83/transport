import { FastifyInstance } from 'fastify';
import { prisma } from '../../infrastructure/prisma.js';
import { env } from '../../config/env.js';
import { AdminResetPasswordSchema, LoginSchema, RegisterUserSchema } from './auth.schemas.js';
import { hashPassword, verifyConstantTimeSecret, verifyPassword } from './crypto.utils.js';
import { authenticate, requireRoles } from './rbac.middleware.js';
import { delegationRoutes } from './delegation.routes.js';
import { Role } from '@prisma/client';

const MAX_RESET_FAILURES = 5;
const RESET_WINDOW_MS = 15 * 60 * 1000;
const resetFailureMap = new Map<string, { count: number; resetAt: number }>();

function getResetBucketKey(ip: string, email: string): string {
  return `${ip}:${email.trim().toLowerCase()}`;
}

function isResetRateLimited(key: string): boolean {
  const entry = resetFailureMap.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    resetFailureMap.delete(key);
    return false;
  }
  return entry.count >= MAX_RESET_FAILURES;
}

function recordResetFailure(key: string): void {
  const now = Date.now();
  const entry = resetFailureMap.get(key);
  if (!entry || now > entry.resetAt) {
    resetFailureMap.set(key, { count: 1, resetAt: now + RESET_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

interface UserWithTransitRelations {
  id: string;
  email: string;
  name: string;
  role: Role;
  phoneNumber: string | null;
  assignedBusId: string | null;
  assignedRouteId: string | null;
  createdAt?: Date;
  assignedBus: {
    id: string;
    busNumber: string;
    licensePlate: string;
    capacity: number;
    status: string;
    currentRouteId: string | null;
    currentRoute: { id: string; routeNumber: string; name: string } | null;
  } | null;
  assignedRoute: { id: string; routeNumber: string; name: string } | null;
}

function buildAuthUserView(user: UserWithTransitRelations) {
  const effectiveRouteId = user.assignedRouteId || user.assignedBus?.currentRouteId || null;
  const effectiveRoute = user.assignedRoute || user.assignedBus?.currentRoute || null;
  const busNumber = user.assignedBus?.busNumber ?? null;
  const licensePlate = user.assignedBus?.licensePlate ?? null;
  const capacity = user.assignedBus?.capacity ?? null;
  const routeNumber = effectiveRoute?.routeNumber ?? null;
  const routeName = effectiveRoute?.name ?? null;

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    phoneNumber: user.phoneNumber ?? null,
    assignedBusId: user.assignedBusId,
    assignedRouteId: effectiveRouteId,
    busNumber,
    licensePlate,
    capacity,
    routeNumber,
    routeName,
    bus: user.assignedBus
      ? {
          id: user.assignedBus.id,
          busNumber: user.assignedBus.busNumber,
          licensePlate: user.assignedBus.licensePlate,
          capacity: user.assignedBus.capacity,
          status: user.assignedBus.status,
          currentRouteId: user.assignedBus.currentRouteId,
          routeNumber,
          routeName,
        }
      : null,
    ...(user.createdAt ? { createdAt: user.createdAt } : {}),
  };
}

export async function authRoutes(fastify: FastifyInstance) {
  // Register Ephemeral Shift Delegation Sub-Plugin (Sprint 16)
  fastify.register(delegationRoutes, { prefix: '/delegation' });

  /**
   * POST /api/v1/auth/login
   * Authenticates user and issues JWT signed token with role claims
   */
  fastify.post('/login', async (request, reply) => {
    const parseResult = LoginSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.code(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Invalid input payload',
        details: parseResult.error.format(),
      });
    }

    const { email, password } = parseResult.data;

    // Fetch user with assigned relationships
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        assignedBus: {
          include: {
            currentRoute: {
              select: { id: true, routeNumber: true, name: true },
            },
          },
        },
        assignedRoute: {
          select: { id: true, routeNumber: true, name: true },
        },
      },
    });

    if (!user) {
      return reply.code(401).send({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Invalid email or password',
      });
    }

    const isPasswordValid = await verifyPassword(password, user.passwordHash);
    if (!isPasswordValid) {
      return reply.code(401).send({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Invalid email or password',
      });
    }

    const userView = buildAuthUserView(user);

    // Sign JWT token
    const token = fastify.jwt.sign({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      phone: user.phoneNumber ?? undefined,
      phoneNumber: user.phoneNumber ?? null,
      assignedBusId: userView.assignedBusId,
      assignedRouteId: userView.assignedRouteId,
      busNumber: userView.busNumber,
      licensePlate: userView.licensePlate,
      capacity: userView.capacity,
      routeNumber: userView.routeNumber,
      routeName: userView.routeName,
    });

    return reply.code(200).send({
      statusCode: 200,
      message: 'Login successful',
      token,
      user: userView,
    });
  });

  /**
   * POST /api/v1/auth/register
   * Restricted to SUPER_ADMIN role for creating platform accounts
   */
  fastify.post(
    '/register',
    { preHandler: [authenticate, requireRoles(Role.SUPER_ADMIN)] },
    async (request, reply) => {
      const parseResult = RegisterUserSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.code(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid registration payload',
          details: parseResult.error.format(),
        });
      }

      const { email, password, name, role, assignedBusId, assignedRouteId, phoneNumber } = parseResult.data;

      const existingUser = await prisma.user.findUnique({
        where: { email },
      });

      if (existingUser) {
        return reply.code(409).send({
          statusCode: 409,
          error: 'Conflict',
          message: 'User with this email already exists',
        });
      }

      const passwordHash = await hashPassword(password);

      const newUser = await prisma.user.create({
        data: {
          email,
          passwordHash,
          name,
          phoneNumber,
          role,
          assignedBusId,
          assignedRouteId,
        },
      });

      return reply.code(201).send({
        statusCode: 201,
        message: 'User created successfully',
        user: {
          id: newUser.id,
          email: newUser.email,
          name: newUser.name,
          phoneNumber: newUser.phoneNumber,
          role: newUser.role,
          assignedBusId: newUser.assignedBusId,
          assignedRouteId: newUser.assignedRouteId,
        },
      });
    }
  );

  /**
   * POST /api/v1/auth/admin/reset-password
   * Resets a SUPER_ADMIN password using the server-configured recovery key.
   */
  fastify.post('/admin/reset-password', async (request, reply) => {
    const parseResult = AdminResetPasswordSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.code(400).send({
        statusCode: 400,
        error: 'Bad Request',
        message: parseResult.error.issues[0]?.message || 'Invalid password reset payload',
        details: parseResult.error.format(),
      });
    }

    const { email, recoveryKey, newPassword } = parseResult.data;
    const bucketKey = getResetBucketKey(request.ip, email);

    if (isResetRateLimited(bucketKey)) {
      return reply.code(429).send({
        statusCode: 429,
        error: 'Too Many Requests',
        message: 'Too many failed recovery attempts. Please wait 15 minutes before trying again.',
      });
    }

    if (!verifyConstantTimeSecret(recoveryKey, env.ADMIN_RECOVERY_KEY)) {
      recordResetFailure(bucketKey);
      return reply.code(403).send({
        statusCode: 403,
        error: 'Forbidden',
        message: 'Invalid admin recovery key.',
      });
    }

    const adminUser = await prisma.user.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
        role: Role.SUPER_ADMIN,
      },
      select: { id: true },
    });

    if (!adminUser) {
      recordResetFailure(bucketKey);
      return reply.code(404).send({
        statusCode: 404,
        error: 'Not Found',
        message: 'No Super Admin account found for that email address.',
      });
    }

    const passwordHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: adminUser.id },
      data: { passwordHash },
    });

    resetFailureMap.delete(bucketKey);
    return reply.code(200).send({
      statusCode: 200,
      message: 'Admin password updated successfully. You may now sign in.',
    });
  });

  /**
   * GET /api/v1/auth/me
   * Returns details of currently authenticated user token holder
   */
  fastify.get('/me', { preHandler: [authenticate] }, async (request, reply) => {
    // If delegated session, return in-memory claims directly without hitting cold database
    if (request.user.role === 'DELEGATED_DRIVER') {
      return reply.code(200).send({
        statusCode: 200,
        user: {
          id: request.user.userId,
          email: request.user.email,
          name: request.user.delegateName || request.user.name || 'Relief Driver',
          role: request.user.role,
          assignedBusId: request.user.assignedBusId,
          assignedRouteId: request.user.assignedRouteId,
          isDelegated: true,
          parentDriverId: request.user.parentDriverId,
          parentDriverName: request.user.parentDriverName,
        },
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: request.user.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        phoneNumber: true,
        assignedBusId: true,
        assignedRouteId: true,
        createdAt: true,
        assignedBus: {
          select: {
            id: true,
            busNumber: true,
            licensePlate: true,
            capacity: true,
            status: true,
            currentRouteId: true,
            currentRoute: {
              select: { id: true, routeNumber: true, name: true },
            },
          },
        },
        assignedRoute: {
          select: { id: true, routeNumber: true, name: true },
        },
      },
    });

    if (!user) {
      return reply.code(404).send({
        statusCode: 404,
        error: 'Not Found',
        message: 'User account not found',
      });
    }

    return reply.code(200).send({
      statusCode: 200,
      user: buildAuthUserView(user),
    });
  });
}
