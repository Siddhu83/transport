import { z } from 'zod';
import { VehicleRouteProgress } from '../routes/routes.schemas.js';

export const TelemetryPingSchema = z.object({
  busId: z.string().uuid().or(z.string().min(1)),
  routeId: z.string().uuid().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  speed: z.number().min(0).max(140),          // Speed in km/h
  heading: z.number().min(0).max(359),        // Degrees relative to true north (0-359)
  accuracy: z.number().min(0).max(500).optional().default(5),       // GPS accuracy radius in meters
  passengerCount: z.number().min(0).max(55).optional().default(0), // On-board passenger count
  status: z.enum(['ACTIVE', 'OFF_DUTY', 'SOS', 'DELAYED', 'DETOUR']).optional().default('ACTIVE'),
  timestamp: z.union([z.number(), z.string()]), // Epoch milliseconds or ISO String
});

export type TelemetryPing = z.infer<typeof TelemetryPingSchema>;

export interface BroadcastTelemetryPayload extends TelemetryPing {
  progress?: VehicleRouteProgress;
}

export const BatchDrainSchema = z.object({
  pings: z.array(TelemetryPingSchema).min(1).max(50),
});

export type BatchDrain = z.infer<typeof BatchDrainSchema>;

export enum IngestionStatus {
  SUCCESS = 'SUCCESS',
  OFF_DUTY_CLEANED = 'OFF_DUTY_CLEANED',
  LOW_ACCURACY_DROPPED = 'LOW_ACCURACY_DROPPED',
  SPEED_SPIKE_DROPPED = 'SPEED_SPIKE_DROPPED',
  CLOCK_DRIFT_REJECTED = 'CLOCK_DRIFT_REJECTED',
}

export interface IngestionResult {
  status: IngestionStatus;
  message: string;
  busId: string;
  isOffRoute?: boolean;
  deviationMeters?: number;
  currentStopOrder?: number;
  targetStopOrder?: number;
}
