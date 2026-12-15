import { ServerResponse } from 'node:http';
import { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { TelemetryPing } from './telemetry.schemas.js';
import { VehicleRouteProgress } from '../routes/routes.schemas.js';

export interface GeoJSONFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number]; // [lng, lat]
  };
  properties: {
    busId: string;
    plateNumber?: string;
    busNumber?: string;
    routeId: string;
    routeName?: string;
    capacity?: number;
    speed: number;
    heading: number;
    passengerCount?: number;
    status: string;
    lastSeen: number;
    progress?: VehicleRouteProgress;
    driverName?: string;
    driverPhone?: string;
    isDelegated?: boolean;
    isOffRoute?: boolean;
    deviationMeters?: number;
  };
}

export interface GeoJSONFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJSONFeature[];
}

export interface SSEClient {
  id: string;
  routeId?: string;
  res: ServerResponse;
}

export class SSEHub {
  private static instance: SSEHub;
  private clients: Map<string, SSEClient> = new Map();
  private activeBuses: Map<string, TelemetryPing> = new Map();
  private subscriberRedis: Redis;
  private batchTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;

  private isTestEnv(): boolean {
    return (
      env.NODE_ENV === 'test' ||
      process.env.NODE_ENV === 'test' ||
      process.env.npm_lifecycle_event === 'test' ||
      process.execArgv.includes('--test') ||
      process.argv.includes('--test')
    );
  }

  private constructor() {
    const isTest = this.isTestEnv();
    this.subscriberRedis = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
      lazyConnect: true,
      enableOfflineQueue: false,
      retryStrategy(times) {
        if (isTest) {
          return null; // Stop reconnecting immediately in offline tests when Redis is not running
        }
        return Math.min(times * 100, 3000);
      },
    });

    // Suppress unhandled error crash when Redis is offline in test/dev
    this.subscriberRedis.on('error', (err) => {
      if (!isTest) {
        console.warn('⚠️ SSEHub Redis subscriber error:', err.message);
      }
    });

    this.initPubSub(isTest);
    this.startMicroBatchFlusher();
    this.startHeartbeatEmitter();
  }

  public static getInstance(): SSEHub {
    if (!SSEHub.instance) {
      SSEHub.instance = new SSEHub();
    }
    return SSEHub.instance;
  }

  private subscribeToBroadcastChannel() {
    this.subscriberRedis.subscribe('telemetry:broadcast', (err) => {
      if (err) {
        console.error('❌ Failed to subscribe to telemetry:broadcast Redis channel:', err);
      } else {
        console.info('📡 Subscribed to Redis telemetry:broadcast Pub/Sub channel');
      }
    });
  }

  private initPubSub(isTest: boolean) {
    // Subscribe only once the Redis socket is writable (and automatically re-subscribe after reconnects)
    this.subscriberRedis.on('ready', () => {
      this.subscribeToBroadcastChannel();
    });

    this.subscriberRedis.on('message', (channel, message) => {
      if (channel === 'telemetry:broadcast') {
        try {
          const payload = JSON.parse(message) as Partial<TelemetryPing> & { type?: string; busId?: string };

          if (payload.type === 'SOS_RESOLVED' && payload.busId) {
            const existing = this.activeBuses.get(payload.busId);
            if (existing && (existing.status === 'SOS' || (existing.status as string) === 'EMERGENCY')) {
              this.activeBuses.set(payload.busId, { ...existing, status: 'ACTIVE' });
            }
            return;
          }

          if (payload.type === 'RELIEF_DISPATCHED') {
            return;
          }

          if (!payload.busId || typeof payload.latitude !== 'number' || typeof payload.longitude !== 'number') {
            return;
          }

          const ping = payload as TelemetryPing;
          if (ping.status === 'OFF_DUTY') {
            this.activeBuses.delete(ping.busId);
          } else {
            this.activeBuses.set(ping.busId, ping);
          }
        } catch (err) {
          console.error('Failed to parse telemetry Pub/Sub frame:', err);
        }
      }
    });

    this.subscriberRedis.connect().catch((err) => {
      if (!isTest) {
        console.warn('⚠️ SSEHub initial Redis subscriber connect failed:', err instanceof Error ? err.message : err);
      }
    });
  }

  /**
   * Builds live GeoJSON features (and route-indexed lists), pruning stale buses (>35s)
   */
  private buildSnapshots(now: number): {
    allFeatures: GeoJSONFeature[];
    routeFeatureMap: Map<string, GeoJSONFeature[]>;
  } {
    for (const [busId, ping] of this.activeBuses.entries()) {
      const pingTime = typeof ping.timestamp === 'number' ? ping.timestamp : new Date(ping.timestamp).getTime();
      if (now - pingTime > 35000) {
        this.activeBuses.delete(busId);
      }
    }

    const allFeatures: GeoJSONFeature[] = [];
    const routeFeatureMap: Map<string, GeoJSONFeature[]> = new Map();

    for (const [busId, ping] of this.activeBuses.entries()) {
      const routeId = ping.routeId || '';
      const timestampMs = typeof ping.timestamp === 'number' ? ping.timestamp : new Date(ping.timestamp).getTime();

      const progressObj = (ping as any).progress as VehicleRouteProgress | undefined;
      const isOffRoute = Boolean((ping as any).isOffRoute ?? progressObj?.isOffRoute);
      const deviationMeters = Number((ping as any).deviationMeters ?? progressObj?.deviationMeters ?? 0);

      const feature: GeoJSONFeature = {
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [ping.longitude, ping.latitude],
        },
        properties: {
          busId,
          plateNumber: (ping as any).plateNumber || (ping as any).busNumber,
          busNumber: (ping as any).busNumber,
          routeId,
          routeName: (ping as any).routeName || progressObj?.window?.currentStop?.name,
          capacity: (ping as any).capacity,
          speed: ping.speed,
          heading: ping.heading,
          passengerCount: ping.passengerCount ?? 0,
          status: ping.status || 'ACTIVE',
          lastSeen: timestampMs,
          progress: progressObj,
          driverName: (ping as any).driverName,
          driverPhone: (ping as any).driverPhone,
          isDelegated: Boolean((ping as any).isDelegated),
          isOffRoute,
          deviationMeters,
        },
      };

      allFeatures.push(feature);

      if (routeId) {
        if (!routeFeatureMap.has(routeId)) {
          routeFeatureMap.set(routeId, []);
        }
        routeFeatureMap.get(routeId)!.push(feature);
      }
    }

    return { allFeatures, routeFeatureMap };
  }

  private writeClientSnapshot(
    client: SSEClient,
    now: number,
    allFeatures: GeoJSONFeature[],
    routeFeatureMap: Map<string, GeoJSONFeature[]>
  ) {
    let featuresToSend = allFeatures;
    if (client.routeId && routeFeatureMap.has(client.routeId)) {
      featuresToSend = routeFeatureMap.get(client.routeId)!;
    } else if (client.routeId) {
      featuresToSend = [];
    }

    const payload: GeoJSONFeatureCollection = {
      type: 'FeatureCollection',
      features: featuresToSend,
    };

    const frame = `event: fleet-snapshot\nid: ${now}\ndata: ${JSON.stringify(payload)}\n\n`;
    try {
      client.res.write(frame);
    } catch {}
  }

  /**
   * Starts 500ms Micro-Batch Debounce Flusher (Flushes GeoJSON snapshots twice per second)
   */
  private startMicroBatchFlusher() {
    this.batchTimer = setInterval(() => {
      if (this.clients.size === 0) return;

      const now = Date.now();
      const { allFeatures, routeFeatureMap } = this.buildSnapshots(now);

      for (const client of this.clients.values()) {
        this.writeClientSnapshot(client, now, allFeatures, routeFeatureMap);
      }
    }, 500);

    if (this.batchTimer && typeof this.batchTimer.unref === 'function') {
      this.batchTimer.unref();
    }
  }

  /**
   * Starts 15-second heartbeat ping to prevent HTTP proxy connection timeouts
   */
  private startHeartbeatEmitter() {
    this.heartbeatTimer = setInterval(() => {
      if (this.clients.size === 0) return;
      for (const client of this.clients.values()) {
        client.res.write(': heartbeat\n\n');
      }
    }, 15000);

    if (this.heartbeatTimer && typeof this.heartbeatTimer.unref === 'function') {
      this.heartbeatTimer.unref();
    }
  }

  /**
   * Returns the current in-memory GeoJSON FeatureCollection snapshot (zero DB reads)
   */
  public getFeatureCollection(routeId?: string): GeoJSONFeatureCollection {
    const now = Date.now();
    const { allFeatures, routeFeatureMap } = this.buildSnapshots(now);
    let features = allFeatures;
    if (routeId) {
      features = routeFeatureMap.get(routeId) ?? [];
    }
    return {
      type: 'FeatureCollection',
      features,
    };
  }

  /**
   * Registers a new SSE client connection and immediately flushes current active fleet snapshot
   */
  public addClient(client: SSEClient) {
    this.clients.set(client.id, client);
    console.info(`🟢 SSE Client connected (${client.id}). Total listeners: ${this.clients.size}`);
    if (this.activeBuses.size > 0) {
      const now = Date.now();
      const { allFeatures, routeFeatureMap } = this.buildSnapshots(now);
      this.writeClientSnapshot(client, now, allFeatures, routeFeatureMap);
    }
  }

  /**
   * Removes an SSE client connection on disconnect
   */
  public removeClient(id: string) {
    if (this.clients.has(id)) {
      this.clients.delete(id);
      console.info(`🔴 SSE Client disconnected (${id}). Remaining listeners: ${this.clients.size}`);
    }
  }

  public getClientCount(): number {
    return this.clients.size;
  }

  public close() {
    if (this.batchTimer) {
      clearInterval(this.batchTimer);
      this.batchTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    try {
      this.subscriberRedis.disconnect();
    } catch {}
    for (const client of this.clients.values()) {
      try {
        client.res.end();
      } catch {}
    }
    this.clients.clear();
  }
}

export const sseHub = SSEHub.getInstance();
