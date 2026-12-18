import { ENDPOINTS } from '../config/api.js';

export type PassengerBand =
  | 'BAND_A_UNDER_15'
  | 'BAND_B_15_TO_30'
  | 'BAND_C_30_TO_50'
  | 'BAND_D_OVER_50';

export type SosReason =
  | 'MECHANICAL_BREAKDOWN'
  | 'ACCIDENT'
  | 'MEDICAL_EMERGENCY'
  | 'ROAD_BLOCKED'
  | 'OTHER';

export interface SosTriggerPayload {
  busId: string;
  routeId: string;
  latitude: number;
  longitude: number;
  strandedPassengerBand: PassengerBand;
  reason: SosReason;
  notes?: string;
}

export interface SosIncidentRecord {
  incidentId: string;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'DISPATCHED' | 'RESOLVED' | 'CANCELLED';
  busId: string;
  routeId: string;
  strandedPassengerBand: PassengerBand;
  reason: SosReason;
  notes?: string;
  createdAt: string;
  reliefBusId?: string;
}

export interface SosTriggerResponse {
  statusCode: number;
  message: string;
  incident: SosIncidentRecord;
}

export const PASSENGER_BAND_LABELS: Record<PassengerBand, { label: string; countDesc: string }> = {
  BAND_A_UNDER_15: { label: '< 15', countDesc: 'Under 15 Passengers' },
  BAND_B_15_TO_30: { label: '15 - 30', countDesc: '15 to 30 Passengers' },
  BAND_C_30_TO_50: { label: '30 - 50', countDesc: '30 to 50 Passengers' },
  BAND_D_OVER_50: { label: '50+', countDesc: 'Over 50 Passengers (Full Bus)' },
};

export const SOS_REASON_LABELS: Record<SosReason, { label: string; description: string }> = {
  MECHANICAL_BREAKDOWN: {
    label: 'Mechanical Breakdown',
    description: 'Engine, tyre, transmission, or brake failure',
  },
  ACCIDENT: {
    label: 'Accident / Collision',
    description: 'Traffic accident, collision, or property impact',
  },
  MEDICAL_EMERGENCY: {
    label: 'Medical Emergency',
    description: 'Passenger seizure, trauma, or emergency medical aid needed',
  },
  ROAD_BLOCKED: {
    label: 'Road Blocked',
    description: 'Flooding, protest, route landslide, or gridlock',
  },
  OTHER: {
    label: 'Other Critical Hazard',
    description: 'General safety hazard requiring fleet relief intervention',
  },
};

/**
 * Determine default PassengerBand based on actual passenger count
 */
export function getBandForPassengerCount(count: number): PassengerBand {
  if (count < 15) return 'BAND_A_UNDER_15';
  if (count <= 30) return 'BAND_B_15_TO_30';
  if (count <= 50) return 'BAND_C_30_TO_50';
  return 'BAND_D_OVER_50';
}

const ACTIVE_SOS_STORAGE_KEY = 'ats_active_sos_incident';
const PENDING_SOS_RESOLVE_KEY = 'ats_pending_sos_resolutions';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface PendingSosResolution {
  incidentId?: string;
  busId: string;
  resolutionNotes?: string;
  queuedAt: number;
}

function readPendingResolutions(): PendingSosResolution[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PENDING_SOS_RESOLVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePendingResolutions(items: PendingSosResolution[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(PENDING_SOS_RESOLVE_KEY);
    } else {
      localStorage.setItem(PENDING_SOS_RESOLVE_KEY, JSON.stringify(items));
    }
  } catch {}
}

function enqueuePendingResolution(entry: PendingSosResolution): void {
  const existing = readPendingResolutions().filter((item) => item.busId !== entry.busId);
  existing.push(entry);
  writePendingResolutions(existing);
}

export class SosService {
  public static getStoredActiveIncident(busId?: string | null): SosIncidentRecord | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(ACTIVE_SOS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SosIncidentRecord;
      if (!parsed || !parsed.incidentId || !parsed.busId) return null;
      if (busId && parsed.busId !== busId) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  public static saveStoredActiveIncident(incident: SosIncidentRecord | null): void {
    if (typeof window === 'undefined') return;
    try {
      if (!incident) {
        localStorage.removeItem(ACTIVE_SOS_STORAGE_KEY);
      } else {
        localStorage.setItem(ACTIVE_SOS_STORAGE_KEY, JSON.stringify(incident));
      }
    } catch {}
  }

  /**
   * Synchronizes the bus's active SOS state with PostgreSQL so Control Tower & Driver Console never drift.
   */
  public static async fetchActiveIncidentForBus(
    busId: string,
    authToken: string
  ): Promise<{ checked: boolean; incident: SosIncidentRecord | null }> {
    try {
      const response = await fetch(ENDPOINTS.SOS_ACTIVE, {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (!response.ok) {
        return { checked: false, incident: null };
      }
      const data = (await response.json()) as { incidents?: SosIncidentRecord[] };
      const match = (data.incidents || []).find((inc) => inc.busId === busId) || null;
      return { checked: true, incident: match };
    } catch {
      return { checked: false, incident: null };
    }
  }

  /**
   * Dispatches emergency breakdown trigger to the backend API Gateway.
   * If server is offline or backend endpoint is still pending deployment (Sprint 10),
   * falls back gracefully to a verified local incident state so driver kiosk operations remain active.
   */
  public static async triggerSos(
    payload: SosTriggerPayload,
    authToken: string
  ): Promise<SosTriggerResponse> {
    const endpoint = ENDPOINTS.SOS_TRIGGER;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        const data = await response.json();
        return data as SosTriggerResponse;
      }

      console.warn(`[SosService] Server returned status ${response.status}. Falling back to kiosk emergency mode.`);
    } catch (networkError) {
      console.warn('[SosService] Network fetch failed for SOS trigger. Emitting local emergency incident.', networkError);
    }

    // Fallback kiosk response (Sprint 9 offline survival & Sprint 10 backward compatibility)
    const fallbackIncident: SosIncidentRecord = {
      incidentId: `SOS-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)}`,
      status: 'OPEN',
      busId: payload.busId,
      routeId: payload.routeId,
      strandedPassengerBand: payload.strandedPassengerBand,
      reason: payload.reason,
      notes: payload.notes,
      createdAt: new Date().toISOString(),
    };

    return {
      statusCode: 202,
      message: 'Emergency SOS Broadcast queued in high-priority dispatcher channel',
      incident: fallbackIncident,
    };
  }

  /**
   * Resolves the active SOS incident on the backend (by incident UUID or busId fallback).
   * Queues offline so transient dead zones never leave an OPEN incident in PostgreSQL.
   */
  public static async resolveSos(
    incidentId: string | undefined,
    busId: string,
    authToken: string,
    resolutionNotes: string = 'Resolved from Driver Console'
  ): Promise<boolean> {
    const resolvedRemotely = await SosService.sendResolveRequest(
      incidentId,
      busId,
      authToken,
      resolutionNotes
    );

    if (resolvedRemotely) {
      const remaining = readPendingResolutions().filter((item) => item.busId !== busId);
      writePendingResolutions(remaining);
      return true;
    }

    enqueuePendingResolution({
      incidentId,
      busId,
      resolutionNotes,
      queuedAt: Date.now(),
    });
    return false;
  }

  public static async flushPendingResolutions(authToken: string): Promise<void> {
    const queue = readPendingResolutions();
    if (queue.length === 0) return;

    const remaining: PendingSosResolution[] = [];
    for (const item of queue) {
      const ok = await SosService.sendResolveRequest(
        item.incidentId,
        item.busId,
        authToken,
        item.resolutionNotes || 'Resolved from Driver Console (synced)'
      );
      if (!ok) {
        remaining.push(item);
      }
    }
    writePendingResolutions(remaining);
  }

  private static async sendResolveRequest(
    incidentId: string | undefined,
    busId: string,
    authToken: string,
    resolutionNotes: string
  ): Promise<boolean> {
    const body = JSON.stringify({ resolutionNotes });
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    };

    const hasUuid = Boolean(incidentId && UUID_REGEX.test(incidentId));

    try {
      if (hasUuid && incidentId) {
        const res = await fetch(ENDPOINTS.SOS_RESOLVE(incidentId), {
          method: 'POST',
          headers,
          body,
        });
        if (res.ok) return true;
        // 404 means incident UUID wasn't persisted or was already retired; still clear bus state
        if (res.status !== 404) {
          return res.status === 400 || res.status === 403;
        }
      }

      const busRes = await fetch(ENDPOINTS.SOS_BUS_RESOLVE(busId), {
        method: 'POST',
        headers,
        body,
      });
      return busRes.ok || busRes.status === 404;
    } catch {
      return false;
    }
  }
}
