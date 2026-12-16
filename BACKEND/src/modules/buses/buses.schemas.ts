import { z } from 'zod';
import { BusStatus } from '@prisma/client';

export const CrewMemberInputSchema = z.object({
  userId: z.string().uuid('Crew userId must be a valid UUID').optional(),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
  email: z.string().trim().email('Invalid crew email format').optional(),
  phoneNumber: z.string().trim().min(5).max(24).nullable().optional(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100).optional(),
  unlink: z.boolean().optional(),
});

export const CreateBusSchema = z.object({
  busNumber: z.string().trim().min(2, 'Bus number is required').max(32),
  licensePlate: z.string().trim().min(4, 'License plate is required').max(32),
  capacity: z.coerce.number().int().min(10).max(120).default(50),
  status: z.nativeEnum(BusStatus).default(BusStatus.ACTIVE),
  currentRouteId: z.string().uuid('currentRouteId must be a valid UUID').nullable().optional(),
  driver: CrewMemberInputSchema.nullable().optional(),
  incharge: CrewMemberInputSchema.nullable().optional(),
});

export const UpdateBusSchema = z.object({
  busNumber: z.string().trim().min(2).max(32).optional(),
  licensePlate: z.string().trim().min(4).max(32).optional(),
  capacity: z.coerce.number().int().min(10).max(120).optional(),
  status: z.nativeEnum(BusStatus).optional(),
  currentRouteId: z.string().uuid('currentRouteId must be a valid UUID').nullable().optional(),
  driver: CrewMemberInputSchema.nullable().optional(),
  incharge: CrewMemberInputSchema.nullable().optional(),
});

export const BusListQuerySchema = z.object({
  search: z.string().trim().optional(),
  status: z.nativeEnum(BusStatus).optional(),
});

export const BusIdParamsSchema = z.object({
  id: z.string().uuid('Bus ID must be a valid UUID'),
});

export type CrewMemberInput = z.infer<typeof CrewMemberInputSchema>;
export type CreateBusInput = z.infer<typeof CreateBusSchema>;
export type UpdateBusInput = z.infer<typeof UpdateBusSchema>;
export type BusListQuery = z.infer<typeof BusListQuerySchema>;
