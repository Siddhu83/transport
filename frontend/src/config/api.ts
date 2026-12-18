/**
 * Application API Gateway Configuration
 * Supports environment variables (VITE_API_BASE_URL) for production deployment
 * and dynamic relative paths for Vite LAN proxying during Wi-Fi field tests.
 */

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || '/api/v1';

export const ENDPOINTS = {
  AUTH_LOGIN: `${API_BASE_URL}/auth/login`,
  AUTH_ADMIN_RESET_PASSWORD: `${API_BASE_URL}/auth/admin/reset-password`,
  AUTH_ME: `${API_BASE_URL}/auth/me`,
  TELEMETRY_STREAM: `${API_BASE_URL}/telemetry/stream`,
  TELEMETRY_SNAPSHOT: `${API_BASE_URL}/telemetry/snapshot`,
  TELEMETRY_PING: `${API_BASE_URL}/telemetry/ping`,
  TELEMETRY_BATCH_DRAIN: `${API_BASE_URL}/telemetry/batch-drain`,
  ROUTE_MANIFEST: (id: string) => `${API_BASE_URL}/routes/${id}/manifest`,
  ROUTES_LIST: `${API_BASE_URL}/routes`,
  ROUTES_STOPS: `${API_BASE_URL}/routes/stops`,
  ROUTES_STUDIO: `${API_BASE_URL}/routes/studio`,
  ROUTES_IMPORT_FILE: `${API_BASE_URL}/routes/import-file`,
  BUSES_LIST: `${API_BASE_URL}/buses`,
  BUS_DETAIL: (id: string) => `${API_BASE_URL}/buses/${id}`,
  BUS_CREATE: `${API_BASE_URL}/buses`,
  BUS_UPDATE: (id: string) => `${API_BASE_URL}/buses/${id}`,
  BUS_DELETE: (id: string) => `${API_BASE_URL}/buses/${id}`,
  SOS_ACTIVE: `${API_BASE_URL}/sos/active`,
  SOS_TRIGGER: `${API_BASE_URL}/sos/trigger`,
  SOS_DISPATCH: (id: string) => `${API_BASE_URL}/sos/${id}/dispatch`,
  SOS_RESOLVE: (id: string) => `${API_BASE_URL}/sos/${id}/resolve`,
  SOS_BUS_RESOLVE: (busId: string) => `${API_BASE_URL}/sos/bus/${busId}/resolve`,
} as const;

export type ApiEndpoints = typeof ENDPOINTS;
