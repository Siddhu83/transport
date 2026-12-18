import { Capacitor } from '@capacitor/core';

/**
 * Application API Gateway Configuration
 * Supports build-time VITE_API_BASE_URL defaults, Vite dev proxy ('/api/v1'),
 * and runtime overrides persisted in localStorage so native APK installs can
 * switch backend URLs without rebuilding or reinstalling.
 */

const STORAGE_KEY = 'ats_backend_api_url';
const DEFAULT_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || '/api/v1';
const DRIVER_WEB_URL = (import.meta.env.VITE_DRIVER_WEB_URL || '').trim().replace(/\/+$/, '');

export function normalizeApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';

  // Allow relative dev paths like /api/v1 directly
  if (trimmed.startsWith('/')) {
    return trimmed;
  }

  // Ensure protocol when user pastes bare hostname (e.g. my-app.onrender.com)
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  // Append /api/v1 automatically if only the origin was provided
  return withProtocol.endsWith('/api/v1')
    ? withProtocol
    : `${withProtocol}/api/v1`;
}

export function getDefaultApiBaseUrl(): string {
  return DEFAULT_API_BASE_URL;
}

export function getStoredApiOverride(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredApiOverride(rawUrl: string): string {
  const normalized = normalizeApiBaseUrl(rawUrl);
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        localStorage.setItem(STORAGE_KEY, normalized);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {}
  }
  return getApiBaseUrl();
}

export function getApiBaseUrl(): string {
  return getStoredApiOverride() || DEFAULT_API_BASE_URL;
}

/**
 * Resolves a shareable delegation claim URL without emitting Capacitor's internal https://localhost origin.
 */
export function resolveDelegationClaimUrl(ticketId: string): string {
  const encodedTicket = encodeURIComponent(ticketId);

  if (DRIVER_WEB_URL) {
    return `${DRIVER_WEB_URL}/?ticket=${encodedTicket}`;
  }

  if (typeof window !== 'undefined' && !Capacitor.isNativePlatform()) {
    const { hostname, origin, pathname } = window.location;
    if (hostname && hostname !== 'localhost' && hostname !== '127.0.0.1') {
      return `${origin}${pathname}?ticket=${encodedTicket}`;
    }
  }

  const apiBase = getApiBaseUrl();
  if (/^https?:\/\//i.test(apiBase)) {
    const backendOrigin = apiBase.replace(/\/api\/v1\/?$/, '');
    return `${backendOrigin}/delegate?ticket=${encodedTicket}`;
  }

  return `anitsdriver://delegate?ticket=${encodedTicket}`;
}

export const ENDPOINTS = {
  get TELEMETRY_PING() {
    return `${getApiBaseUrl()}/telemetry/ping`;
  },
  get TELEMETRY_BATCH_DRAIN() {
    return `${getApiBaseUrl()}/telemetry/batch-drain`;
  },
  get TELEMETRY_STREAM() {
    return `${getApiBaseUrl()}/telemetry/stream`;
  },
  ROUTE_MANIFEST: (id: string) => `${getApiBaseUrl()}/routes/${id}/manifest`,
  get AUTH_LOGIN() {
    return `${getApiBaseUrl()}/auth/login`;
  },
  get SOS_TRIGGER() {
    return `${getApiBaseUrl()}/sos/trigger`;
  },
  get SOS_ACTIVE() {
    return `${getApiBaseUrl()}/sos/active`;
  },
  SOS_RESOLVE: (incidentId: string) => `${getApiBaseUrl()}/sos/${incidentId}/resolve`,
  SOS_BUS_RESOLVE: (busId: string) => `${getApiBaseUrl()}/sos/bus/${busId}/resolve`,
  get DELEGATION_CREATE() {
    return `${getApiBaseUrl()}/auth/delegation/create`;
  },
  get DELEGATION_CLAIM() {
    return `${getApiBaseUrl()}/auth/delegation/claim`;
  },
  get DELEGATION_REVOKE() {
    return `${getApiBaseUrl()}/auth/delegation/revoke`;
  },
  get DELEGATION_ACTIVE() {
    return `${getApiBaseUrl()}/auth/delegation/active`;
  },
  get ROUTES_STUDIO() {
    return `${getApiBaseUrl()}/routes/studio`;
  },
  get ROUTES_IMPORT_FILE() {
    return `${getApiBaseUrl()}/routes/import-file`;
  },
} as const;

export type ApiEndpoints = typeof ENDPOINTS;
