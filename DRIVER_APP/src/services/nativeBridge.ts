import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeStartOptions {
  busId: string;
  routeId?: string;
  busLabel?: string;
  authToken: string;
  pingEndpoint: string;
  batchDrainEndpoint?: string;
  passengerCount?: number;
  isEmergency?: boolean;
}

export interface NativeUpdateStateOptions {
  passengerCount?: number;
  isEmergency?: boolean;
  routeId?: string;
}

export interface NativeTelemetryStatus {
  isRunning: boolean;
  busId?: string | null;
  totalPingsEmitted: number;
  bufferedPingsCount: number;
  isOnline: boolean;
  currentSpeed: number;
  currentHeading: number;
  passengerCount: number;
  isEmergency: boolean;
  isOffRoute: boolean;
  deviationMeters: number;
  targetStopOrder?: number;
  lastPingTimestamp?: number;
  lastKnownLatitude?: number;
  lastKnownLongitude?: number;
  lastError?: string;
}

export interface LocationReadinessStatus {
  hasFineLocation: boolean;
  hasCoarseLocation: boolean;
  hasBackgroundLocation: boolean;
  hasPostNotifications: boolean;
  isGpsEnabled: boolean;
  isBatteryExempted: boolean;
  promptedGps: boolean;
  ready: boolean;
}

export interface DriverTelemetryPlugin {
  startService(options: NativeStartOptions): Promise<{ started: boolean }>;
  stopService(): Promise<{ stopped: boolean }>;
  updateState(options: NativeUpdateStateOptions): Promise<{ updated: boolean }>;
  flushNow(): Promise<{ flushed: boolean }>;
  getStatus(): Promise<NativeTelemetryStatus>;
  setKeepAwake(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  checkLocationReadiness(): Promise<LocationReadinessStatus>;
  ensureLocationReady(): Promise<LocationReadinessStatus>;
  openAppSettings(): Promise<{ opened: boolean }>;
  checkBatteryOptimization(): Promise<{ isExempted: boolean }>;
  requestBatteryExemption(): Promise<{ isExempted: boolean; prompted: boolean }>;
  shareQrPass(options: {
    base64Png: string;
    fileName: string;
    title: string;
    text: string;
  }): Promise<{ shared: boolean }>;
}

export const DriverTelemetry = registerPlugin<DriverTelemetryPlugin>('DriverTelemetry');

export function isNativeAndroidPlatform(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}
