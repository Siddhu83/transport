/**
 * Native Android Foreground Tracking Daemon Service
 * Maintains continuous GPS location updates when screen is locked or app is minimized.
 * Features Web Worker Timer, Screen Wake Lock API, Passenger Count Sync, and Off-Duty Cleanup.
 */

import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Network } from '@capacitor/network';
import { TelemetryBuffer, TelemetryPingData } from './telemetryBuffer.js';
import { ENDPOINTS } from '../config/api.js';
import { backgroundTimer } from './timerWorker.js';
import { DriverTelemetry, isNativeAndroidPlatform } from './nativeBridge.js';

export interface TrackingDaemonConfig {
  busId: string;
  routeId: string;
  driverId: string;
  authToken: string;
  pingIntervalMs?: number; // Default 5000ms (5s)
  apiEndpoint?: string;
  batchDrainEndpoint?: string;
  forceSimulatedGps?: boolean;
  passengerCount?: number;
}

export interface TrackingDaemonState {
  isRunning: boolean;
  busId: string | null;
  lastPingTimestamp: number | null;
  totalPingsEmitted: number;
  bufferedPingsCount: number;
  isOnline: boolean;
  locationProvider: 'HARDWARE_GPS' | 'SIMULATED_ROUTE' | 'INSECURE_ORIGIN_SIMULATED';
  lastKnownLatitude: number | null;
  lastKnownLongitude: number | null;
  currentSpeed: number;
  currentHeading: number;
  passengerCount: number;
  notificationChannel: string;
  status: 'IDLE' | 'ACTIVE_FOREGROUND' | 'PAUSED' | 'ERROR';
  isEmergency: boolean;
  isOffRoute: boolean;
  deviationMeters: number;
  targetStopOrder: number | null;
  wakeLockActive: boolean;
  isTabBackgrounded: boolean;
  lastError: string | null;
}

function normalizeSpeedKmH(rawMs: number | null | undefined): number {
  if (typeof rawMs !== 'number' || !Number.isFinite(rawMs) || rawMs < 0) return 0;
  return Math.min(140, Math.round(rawMs * 3.6));
}

function normalizeHeadingDeg(rawDeg: number | null | undefined): number {
  if (typeof rawDeg !== 'number' || !Number.isFinite(rawDeg)) return 0;
  return ((Math.round(rawDeg) % 360) + 360) % 360;
}

function sanitizePing(ping: TelemetryPingData): TelemetryPingData {
  const speed = typeof ping.speed === 'number' && Number.isFinite(ping.speed)
    ? Math.max(0, Math.min(140, Math.round(ping.speed)))
    : 0;
  const heading = normalizeHeadingDeg(ping.heading);
  const passengerCount = typeof ping.passengerCount === 'number' && Number.isFinite(ping.passengerCount)
    ? Math.max(0, Math.min(55, Math.round(ping.passengerCount)))
    : 0;
  return { ...ping, speed, heading, passengerCount };
}

const ACTIVE_SHIFT_STORAGE_KEY = 'ats_active_shift';
const NOTIFICATION_CHANNEL_ID = 'transit_driver_tracking_channel';

// Realistic College Bus Route Waypoints
const ROUTE_WAYPOINTS = [
  { lat: 12.971598, lng: 77.594566, heading: 45, speed: 38 },
  { lat: 12.975200, lng: 77.598900, heading: 60, speed: 42 },
  { lat: 12.980100, lng: 77.604500, heading: 75, speed: 35 },
  { lat: 12.985400, lng: 77.611200, heading: 90, speed: 48 },
  { lat: 12.990200, lng: 77.618900, heading: 110, speed: 40 },
  { lat: 12.994500, lng: 77.625500, heading: 135, speed: 32 },
  { lat: 12.989000, lng: 77.620000, heading: 240, speed: 44 },
  { lat: 12.982000, lng: 77.612000, heading: 255, speed: 36 },
];

export class ForegroundTrackingDaemon {
  private config: TrackingDaemonConfig | null = null;
  private isRunning = false;
  private totalPings = 0;
  private lastPingTime: number | null = null;
  private currentStatus: 'IDLE' | 'ACTIVE_FOREGROUND' | 'PAUSED' | 'ERROR' = 'IDLE';
  private telemetryBuffer = new TelemetryBuffer(20);
  private isOnline = navigator.onLine;

  private locationProvider: 'HARDWARE_GPS' | 'SIMULATED_ROUTE' | 'INSECURE_ORIGIN_SIMULATED' = 'HARDWARE_GPS';
  private simIndex = 0;
  private lastLat: number | null = null;
  private lastLng: number | null = null;
  private lastGpsFixAt = 0;
  private watchId: number | null = null;
  private capacitorWatchId: string | null = null;
  private isNativeServiceActive = false;
  private nativeBufferedCount = 0;
  private serverClockOffsetMs = 0;
  private currentSpeed = 0;
  private currentHeading = 0;
  private currentPassengerCount = 38;
  private wakeLockSentinel: any = null;
  private wakeLockActive = false;
  private isTabBackgrounded = false;
  private isEmergency = false;
  private isOffRoute = false;
  private deviationMeters = 0;
  private targetStopOrder: number | null = null;
  private lastError: string | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.isTabBackgrounded = document.visibilityState === 'hidden';
      window.addEventListener('online', () => this.handleNetworkRecovery());
      window.addEventListener('offline', () => {
        this.isOnline = false;
        console.warn('📶 Cellular network disconnected. Telemetry switching to FIFO buffer.');
      });

      if (Capacitor.isNativePlatform()) {
        Network.getStatus()
          .then((status) => {
            this.isOnline = status.connected;
          })
          .catch(() => {});

        Network.addListener('networkStatusChange', (status) => {
          const wasOffline = !this.isOnline;
          this.isOnline = status.connected;
          if (status.connected && (wasOffline || !this.telemetryBuffer.isEmpty())) {
            if (this.isNativeServiceActive) {
              DriverTelemetry.flushNow().catch(() => {});
            } else {
              this.handleNetworkRecovery();
            }
          }
        }).catch(() => {});
      }

      // Handle Page Visibility changes to re-acquire wake lock, flush buffered pings & emit immediately on wake
      document.addEventListener('visibilitychange', async () => {
        this.isTabBackgrounded = document.visibilityState === 'hidden';
        if (document.visibilityState === 'visible' && this.isRunning) {
          await this.flushAndSyncNow();
        }
      });
    }
  }

  public getPersistedShift(): { busId: string; routeId: string; driverId: string; passengerCount: number } | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(ACTIVE_SHIFT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed?.busId && parsed?.driverId ? parsed : null;
    } catch {
      return null;
    }
  }

  public clearPersistedShift(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(ACTIVE_SHIFT_STORAGE_KEY);
    } catch {}
  }

  private persistShift(config: TrackingDaemonConfig): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(
        ACTIVE_SHIFT_STORAGE_KEY,
        JSON.stringify({
          busId: config.busId,
          routeId: config.routeId,
          driverId: config.driverId,
          passengerCount: this.currentPassengerCount,
        })
      );
    } catch {}
  }

  public async startTracking(config: TrackingDaemonConfig): Promise<boolean> {
    this.config = config;
    this.isRunning = true;
    this.lastError = null;
    this.currentStatus = 'ACTIVE_FOREGROUND';
    if (config.passengerCount !== undefined) {
      this.currentPassengerCount = config.passengerCount;
    }

    if (config.forceSimulatedGps) {
      this.locationProvider = 'SIMULATED_ROUTE';
    }

    this.persistShift(config);

    console.info(
      `🚀 Starting Foreground Tracking [${NOTIFICATION_CHANNEL_ID}] for Bus: ${config.busId}`
    );

    // Dual-Mode Switch: Delegate lock-screen survival GPS & HTTP loop to native Android ForegroundService
    if (isNativeAndroidPlatform() && !config.forceSimulatedGps) {
      try {
        await DriverTelemetry.ensureLocationReady();
      } catch (err) {
        console.warn('Native location readiness prompt skipped/failed:', err);
      }

      try {
        const pingEndpoint = config.apiEndpoint || ENDPOINTS.TELEMETRY_PING;
        const batchDrainEndpoint = config.batchDrainEndpoint || ENDPOINTS.TELEMETRY_BATCH_DRAIN;
        await DriverTelemetry.startService({
          busId: config.busId,
          routeId: config.routeId,
          busLabel: config.busId,
          authToken: config.authToken,
          pingEndpoint,
          batchDrainEndpoint,
          passengerCount: this.currentPassengerCount,
          isEmergency: this.isEmergency,
        });
        this.isNativeServiceActive = true;
        this.locationProvider = 'HARDWARE_GPS';
        this.wakeLockActive = true;
        DriverTelemetry.setKeepAwake({ enabled: true }).catch(() => {});
        await this.refreshFromNative();
        return true;
      } catch (err) {
        console.warn('Native TrackingService fallback to WebView daemon:', err);
        this.isNativeServiceActive = false;
      }
    }

    // Browser / PWA Path: acquire Wake Lock, warm Geolocation watch, and Web Worker timer
    await this.requestScreenWakeLock();

    if (!config.forceSimulatedGps) {
      if (Capacitor.isNativePlatform()) {
        try {
          await Geolocation.requestPermissions();
        } catch (err) {
          console.warn('Capacitor location permission prompt skipped/failed:', err);
        }
      }
      this.startGpsWatch();
    }

    const interval = config.pingIntervalMs || 5000;
    backgroundTimer.start(interval, () => {
      this.pollAndEmitLocation();
    });

    await this.pollAndEmitLocation();
    return true;
  }

  public async stopTracking(): Promise<void> {
    if (this.isNativeServiceActive) {
      this.isNativeServiceActive = false;
      this.clearPersistedShift();
      DriverTelemetry.setKeepAwake({ enabled: false }).catch(() => {});
      try {
        await DriverTelemetry.stopService();
      } catch (err) {
        console.warn('Native stopService error:', err);
      }
      this.wakeLockActive = false;
      this.isRunning = false;
      this.currentStatus = 'IDLE';
      this.isOffRoute = false;
      this.deviationMeters = 0;
      this.targetStopOrder = null;
      this.lastGpsFixAt = 0;
      this.nativeBufferedCount = 0;
      this.lastError = null;
      console.info(`⏹️ Native Foreground Tracking [${NOTIFICATION_CHANNEL_ID}] Stopped`);
      return;
    }

    // Release Web Worker timer & persistent shift flag
    backgroundTimer.stop();
    this.stopGpsWatch();
    this.clearPersistedShift();

    // Release Screen Wake Lock
    if (this.wakeLockSentinel) {
      try {
        await this.wakeLockSentinel.release();
      } catch {}
      this.wakeLockSentinel = null;
    }
    this.wakeLockActive = false;

    // Send explicit OFF_DUTY telemetry signal to clean up bus pointer from student map & Redis
    if (this.config && (this.lastLat !== null || this.simIndex > 0)) {
      const offDutyPing: TelemetryPingData = {
        busId: this.config.busId,
        routeId: this.config.routeId,
        latitude: this.lastLat || 12.971598,
        longitude: this.lastLng || 77.594566,
        speed: 0,
        heading: this.currentHeading,
        passengerCount: 0,
        status: 'OFF_DUTY',
        timestamp: new Date().toISOString(),
      };
      await this.sendOrBufferPing(offDutyPing);
    }

    this.isRunning = false;
    this.currentStatus = 'IDLE';
    this.isOffRoute = false;
    this.deviationMeters = 0;
    this.targetStopOrder = null;
    this.lastGpsFixAt = 0;
    this.lastError = null;
    console.info(`⏹️ Foreground Tracking [${NOTIFICATION_CHANNEL_ID}] Stopped (Off-Duty Cleanup Sent)`);
  }

  public updatePassengerCount(count: number): void {
    this.currentPassengerCount = count;
    if (this.config) {
      this.persistShift(this.config);
    }
    if (this.isNativeServiceActive) {
      DriverTelemetry.updateState({ passengerCount: count }).catch(() => {});
      return;
    }
    // Emit immediate ping when passenger count is modified
    if (this.isRunning) {
      this.pollAndEmitLocation();
    }
  }

  public setSimulatedMode(enabled: boolean): void {
    this.locationProvider = enabled ? 'SIMULATED_ROUTE' : 'HARDWARE_GPS';
  }

  private recordGpsFix(coords: {
    latitude: number;
    longitude: number;
    speed: number | null;
    heading: number | null;
  }): void {
    this.locationProvider = 'HARDWARE_GPS';
    this.lastLat = Number(coords.latitude.toFixed(6));
    this.lastLng = Number(coords.longitude.toFixed(6));
    this.lastGpsFixAt = Date.now();
    this.currentSpeed = normalizeSpeedKmH(coords.speed);
    this.currentHeading = normalizeHeadingDeg(coords.heading);
  }

  public async flushAndSyncNow(): Promise<void> {
    if (!this.isRunning) return;
    if (this.isNativeServiceActive) {
      await DriverTelemetry.flushNow().catch(() => {});
      await this.refreshFromNative();
      return;
    }
    await this.requestScreenWakeLock();
    this.startGpsWatch();
    if (!this.telemetryBuffer.isEmpty() && navigator.onLine) {
      await this.flushBufferedPings();
    }
    await this.pollAndEmitLocation();
  }

  public async refreshFromNative(): Promise<TrackingDaemonState> {
    if (!isNativeAndroidPlatform()) {
      return this.getState();
    }

    try {
      const native = await DriverTelemetry.getStatus();
      if (native.isRunning || this.isNativeServiceActive) {
        this.isNativeServiceActive = Boolean(native.isRunning);
        this.isRunning = Boolean(native.isRunning);
        this.currentStatus = native.isRunning ? 'ACTIVE_FOREGROUND' : 'IDLE';
        this.wakeLockActive = Boolean(native.isRunning);
        this.totalPings = native.totalPingsEmitted ?? this.totalPings;
        this.nativeBufferedCount = native.bufferedPingsCount ?? 0;
        this.isOnline = typeof native.isOnline === 'boolean' ? native.isOnline : this.isOnline;
        this.currentSpeed = native.currentSpeed ?? this.currentSpeed;
        this.currentHeading = native.currentHeading ?? this.currentHeading;
        this.isOffRoute = Boolean(native.isOffRoute);
        this.deviationMeters = native.deviationMeters ?? 0;
        this.targetStopOrder = typeof native.targetStopOrder === 'number' ? native.targetStopOrder : this.targetStopOrder;
        this.lastPingTime = native.lastPingTimestamp ?? this.lastPingTime;
        this.lastLat = typeof native.lastKnownLatitude === 'number' ? native.lastKnownLatitude : this.lastLat;
        this.lastLng = typeof native.lastKnownLongitude === 'number' ? native.lastKnownLongitude : this.lastLng;
        this.lastError = native.lastError ?? null;
      }
    } catch {}

    return this.getState();
  }

  private startGpsWatch(): void {
    if (this.locationProvider === 'SIMULATED_ROUTE' || this.locationProvider === 'INSECURE_ORIGIN_SIMULATED') return;

    if (Capacitor.isNativePlatform()) {
      if (this.capacitorWatchId !== null) return;
      Geolocation.watchPosition(
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 },
        (position, err) => {
          if (err) {
            if (err.message?.toLowerCase().includes('denied')) {
              this.lastError = 'Location permission denied. Allow location access in Android App Settings.';
            }
            return;
          }
          if (position) {
            this.recordGpsFix(position.coords);
          }
        }
      )
        .then((id) => {
          if (this.isRunning) {
            this.capacitorWatchId = id;
          } else {
            Geolocation.clearWatch({ id }).catch(() => {});
          }
        })
        .catch(() => {});
      return;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;
    if (this.watchId !== null) return;

    try {
      this.watchId = navigator.geolocation.watchPosition(
        (position) => {
          this.recordGpsFix(position.coords);
        },
        (err) => {
          if (err.message.includes('secure origins') || err.message.includes('Only secure origins')) {
            this.locationProvider = 'INSECURE_ORIGIN_SIMULATED';
            this.lastError = null;
            this.stopGpsWatch();
          } else if (err.code === 1) {
            this.lastError = 'Location permission denied. Allow GPS in browser settings to broadcast bus.';
          }
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
      );
    } catch {}
  }

  private stopGpsWatch(): void {
    if (this.capacitorWatchId !== null) {
      const id = this.capacitorWatchId;
      this.capacitorWatchId = null;
      Geolocation.clearWatch({ id }).catch(() => {});
    }
    if (this.watchId !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      try {
        navigator.geolocation.clearWatch(this.watchId);
      } catch {}
    }
    this.watchId = null;
  }

  private async requestScreenWakeLock(): Promise<void> {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      this.wakeLockActive = false;
      return;
    }
    try {
      if (this.wakeLockSentinel) {
        this.wakeLockActive = true;
        return;
      }
      const sentinel = await (navigator as any).wakeLock.request('screen');
      this.wakeLockSentinel = sentinel;
      this.wakeLockActive = true;
      sentinel.addEventListener?.('release', () => {
        this.wakeLockSentinel = null;
        this.wakeLockActive = false;
        if (this.isRunning && document.visibilityState === 'visible') {
          this.requestScreenWakeLock();
        }
      });
      console.info('💡 Screen Wake Lock acquired for active duty shift');
    } catch (err) {
      this.wakeLockActive = false;
      console.warn('Screen Wake Lock request failed:', err);
    }
  }

  private async pollAndEmitLocation(): Promise<void> {
    if (!this.config || !this.isRunning) return;

    const nowIso = new Date().toISOString();

    // If forced simulated mode or insecure origin previously detected, emit simulated point
    if (this.locationProvider === 'SIMULATED_ROUTE' || this.locationProvider === 'INSECURE_ORIGIN_SIMULATED') {
      await this.emitSimulatedPing(nowIso);
      return;
    }

    // Use warm watchPosition fix if updated within the last 10s
    if (this.lastLat !== null && this.lastLng !== null && Date.now() - this.lastGpsFixAt < 10000) {
      const ping: TelemetryPingData = {
        busId: this.config.busId,
        routeId: this.config.routeId,
        latitude: this.lastLat,
        longitude: this.lastLng,
        speed: this.currentSpeed,
        heading: this.currentHeading,
        passengerCount: this.currentPassengerCount,
        status: this.isEmergency ? 'SOS' : 'ACTIVE',
        timestamp: nowIso,
      };
      await this.sendOrBufferPing(ping);
      return;
    }

    // Try Native Capacitor Geolocation first on mobile builds
    if (Capacitor.isNativePlatform()) {
      try {
        const position = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 4500,
          maximumAge: 1000,
        });
        this.recordGpsFix(position.coords);
        await this.sendOrBufferPing({
          busId: this.config.busId,
          routeId: this.config.routeId,
          latitude: this.lastLat!,
          longitude: this.lastLng!,
          speed: this.currentSpeed,
          heading: this.currentHeading,
          passengerCount: this.currentPassengerCount,
          status: this.isEmergency ? 'SOS' : 'ACTIVE',
          timestamp: nowIso,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('denied')) {
          this.lastError = 'Location permission denied. Enable GPS in Android Settings.';
        } else if (this.lastLat === null) {
          this.lastError = 'Waiting for initial GPS fix...';
        }
      }
      return;
    }

    // Try HTML5 / Browser Geolocation API
    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          this.recordGpsFix(position.coords);

          const ping: TelemetryPingData = {
            busId: this.config!.busId,
            routeId: this.config!.routeId,
            latitude: this.lastLat!,
            longitude: this.lastLng!,
            speed: this.currentSpeed,
            heading: this.currentHeading,
            passengerCount: this.currentPassengerCount,
            status: this.isEmergency ? 'SOS' : 'ACTIVE',
            timestamp: nowIso,
          };

          await this.sendOrBufferPing(ping);
        },
        async (err) => {
          console.warn(`Daemon Geolocation poll error [${err.code}]:`, err.message);

          // Handle Insecure HTTP Origin Security Block gracefully across local Wi-Fi testing!
          if (err.message.includes('secure origins') || err.message.includes('Only secure origins')) {
            console.warn('⚠️ Insecure HTTP Origin detected across LAN Wi-Fi. Switching to GPS Simulator fallback mode.');
            this.locationProvider = 'INSECURE_ORIGIN_SIMULATED';
            this.lastError = null;
            await this.emitSimulatedPing(nowIso);
          } else if (err.code === 1) {
            this.lastError = 'Location permission denied. Enable GPS to stream to Student Radar.';
          } else if (this.lastLat === null) {
            this.lastError = 'Waiting for initial GPS fix...';
          }
        },
        { enableHighAccuracy: true, timeout: 4000, maximumAge: 1000 }
      );
    } else {
      this.locationProvider = 'SIMULATED_ROUTE';
      await this.emitSimulatedPing(nowIso);
    }
  }

  private async emitSimulatedPing(nowIso: string): Promise<void> {
    if (!this.config) return;

    const waypoint = ROUTE_WAYPOINTS[this.simIndex % ROUTE_WAYPOINTS.length];
    this.simIndex++;

    const jitterLat = (Math.random() - 0.5) * 0.0001;
    const jitterLng = (Math.random() - 0.5) * 0.0001;

    this.lastLat = Number((waypoint.lat + jitterLat).toFixed(6));
    this.lastLng = Number((waypoint.lng + jitterLng).toFixed(6));
    this.currentSpeed = waypoint.speed + Math.floor(Math.random() * 5);
    this.currentHeading = waypoint.heading;

    const ping: TelemetryPingData = {
      busId: this.config.busId,
      routeId: this.config.routeId,
      latitude: this.lastLat,
      longitude: this.lastLng,
      speed: this.currentSpeed,
      heading: this.currentHeading,
      passengerCount: this.currentPassengerCount,
      status: this.isEmergency ? 'SOS' : 'ACTIVE',
      timestamp: nowIso,
    };

    await this.sendOrBufferPing(ping);
  }

  private async sendOrBufferPing(rawPing: TelemetryPingData, allowClockRetry = true): Promise<void> {
    if (!this.config) return;

    const calibratedPing = sanitizePing({
      ...rawPing,
      timestamp: new Date(Date.now() + this.serverClockOffsetMs).toISOString(),
    });

    // If offline, enqueue into FIFO buffer directly
    if (!navigator.onLine) {
      this.isOnline = false;
      this.telemetryBuffer.enqueue(calibratedPing);
      console.warn(`📶 Offline. Enqueued telemetry ping to buffer (Capacity: ${this.telemetryBuffer.size()}/20)`);
      return;
    }

    const endpoint = this.config.apiEndpoint || ENDPOINTS.TELEMETRY_PING;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.authToken}`,
        },
        body: JSON.stringify(calibratedPing),
      });

      const serverHeader = res.headers.get('X-Server-Time');
      if (serverHeader) {
        const parsedServerMs = Number.parseInt(serverHeader, 10);
        if (Number.isFinite(parsedServerMs)) {
          this.serverClockOffsetMs = parsedServerMs - Date.now();
        }
      }

      if (res.status === 204) {
        this.isOnline = true;
        this.lastError = 'Telemetry coordinate skipped (low GPS accuracy or speed jump >140 km/h).';
        return;
      }

      if (res.ok) {
        this.totalPings++;
        this.lastPingTime = Date.now();
        this.isOnline = true;
        this.lastError = null;

        try {
          const body = await res.json();
          if (body && typeof body.isOffRoute === 'boolean') {
            this.isOffRoute = body.isOffRoute;
            this.deviationMeters = body.deviationMeters ?? 0;
          }
          if (body && typeof body.targetStopOrder === 'number' && body.targetStopOrder >= 1) {
            this.targetStopOrder = body.targetStopOrder;
          }
        } catch {}

        if (!this.telemetryBuffer.isEmpty()) {
          await this.flushBufferedPings();
        }
      } else {
        const errBody = await res.json().catch(() => null);
        if (errBody && typeof errBody.serverTimestamp === 'number' && Number.isFinite(errBody.serverTimestamp)) {
          this.serverClockOffsetMs = errBody.serverTimestamp - Date.now();
          if (allowClockRetry && res.status === 400) {
            await this.sendOrBufferPing(rawPing, false);
            return;
          }
        }

        const serverMsg = errBody?.message || `Telemetry rejected (${res.status})`;

        if (res.status === 401) {
          this.lastError = 'Session expired (401). Please logout and sign in again.';
        } else if (res.status === 400 || res.status === 403 || res.status === 409) {
          this.lastError = serverMsg;
        } else {
          this.lastError = serverMsg;
          this.telemetryBuffer.enqueue(calibratedPing);
        }
        console.warn(`Daemon Telemetry ping refused (${res.status}): ${serverMsg}`);
      }
    } catch (err) {
      console.error('Daemon Telemetry network error. Enqueuing to buffer:', err);
      this.isOnline = false;
      this.lastError = 'Network unreachable — buffering telemetry offline.';
      this.telemetryBuffer.enqueue(calibratedPing);
    }
  }

  private async handleNetworkRecovery(): Promise<void> {
    this.isOnline = true;
    console.info('📶 Cellular network restored! Initiating batch drain flush...');
    if (!this.telemetryBuffer.isEmpty()) {
      await this.flushBufferedPings();
    }
  }

  private async flushBufferedPings(): Promise<void> {
    if (!this.config || this.telemetryBuffer.isEmpty()) return;

    const bufferedPings = this.telemetryBuffer.drain().map(sanitizePing);
    const endpoint = this.config.batchDrainEndpoint || ENDPOINTS.TELEMETRY_BATCH_DRAIN;

    console.info(`⚡ Flushing ${bufferedPings.length} buffered telemetry pings to ${endpoint}`);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.authToken}`,
        },
        body: JSON.stringify({ pings: bufferedPings }),
      });

      if (res.ok) {
        this.lastError = null;
        try {
          const body = await res.json();
          if (body && typeof body.isOffRoute === 'boolean') {
            this.isOffRoute = body.isOffRoute;
            this.deviationMeters = body.deviationMeters ?? 0;
          }
          if (body && typeof body.targetStopOrder === 'number' && body.targetStopOrder >= 1) {
            this.targetStopOrder = body.targetStopOrder;
          }
        } catch {}
        console.info(`✅ Batch drain flush successful (${bufferedPings.length} pings ingested)`);
      } else {
        const errBody = await res.json().catch(() => null);
        this.lastError = errBody?.message || `Batch flush failed (${res.status})`;
        if (res.status >= 500 || res.status === 429) {
          for (const p of bufferedPings) this.telemetryBuffer.enqueue(p);
        }
        console.error(`❌ Batch drain flush failed (${res.status})`);
      }
    } catch (err) {
      for (const p of bufferedPings) this.telemetryBuffer.enqueue(p);
      console.error('❌ Batch drain flush network error:', err);
    }
  }

  public setEmergencyStatus(isEmergency: boolean): void {
    this.isEmergency = isEmergency;
    if (this.isNativeServiceActive) {
      DriverTelemetry.updateState({ isEmergency }).catch(() => {});
      return;
    }
    if (this.isRunning) {
      // Trigger immediate ping emission reflecting emergency status
      this.pollAndEmitLocation();
    }
  }

  public getCurrentCoordinates(): { latitude: number; longitude: number } {
    return {
      latitude: this.lastLat ?? (ROUTE_WAYPOINTS[0]?.lat || 17.9045),
      longitude: this.lastLng ?? (ROUTE_WAYPOINTS[0]?.lng || 83.4215),
    };
  }

  public getState(): TrackingDaemonState {
    return {
      isRunning: this.isRunning,
      busId: this.config?.busId || null,
      lastPingTimestamp: this.lastPingTime,
      totalPingsEmitted: this.totalPings,
      bufferedPingsCount: this.isNativeServiceActive ? this.nativeBufferedCount : this.telemetryBuffer.size(),
      isOnline: this.isOnline,
      locationProvider: this.locationProvider,
      lastKnownLatitude: this.lastLat,
      lastKnownLongitude: this.lastLng,
      currentSpeed: this.currentSpeed,
      currentHeading: this.currentHeading,
      passengerCount: this.currentPassengerCount,
      notificationChannel: NOTIFICATION_CHANNEL_ID,
      status: this.currentStatus,
      isEmergency: this.isEmergency,
      isOffRoute: this.isOffRoute,
      deviationMeters: this.deviationMeters,
      targetStopOrder: this.targetStopOrder,
      wakeLockActive: this.wakeLockActive,
      isTabBackgrounded: this.isTabBackgrounded,
      lastError: this.lastError,
    };
  }
}

export const trackingDaemon = new ForegroundTrackingDaemon();
