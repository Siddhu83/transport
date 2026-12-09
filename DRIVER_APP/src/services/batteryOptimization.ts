/**
 * Android Battery Optimization Exemption Handler (Doze Mode Bypass)
 * Delegates to native DriverTelemetry Capacitor plugin to inspect PowerManager
 * whitelist status and open system exemption settings when needed.
 */

import { DriverTelemetry, isNativeAndroidPlatform } from './nativeBridge.js';

export interface BatteryOptimizationStatus {
  isNativeAndroid: boolean;
  isExempted: boolean;
  message: string;
}

export async function checkBatteryOptimizations(): Promise<boolean> {
  if (!isNativeAndroidPlatform()) return true;

  try {
    const res = await DriverTelemetry.checkBatteryOptimization();
    return Boolean(res?.isExempted);
  } catch (err) {
    console.warn('Native battery optimization check failed:', err);
    return false;
  }
}

export async function requestBatteryExemption(): Promise<BatteryOptimizationStatus> {
  if (!isNativeAndroidPlatform()) {
    return {
      isNativeAndroid: false,
      isExempted: true,
      message: 'Browser / non-Android environment: Battery optimization bypass not required.',
    };
  }

  try {
    const res = await DriverTelemetry.requestBatteryExemption();
    if (res.isExempted) {
      return {
        isNativeAndroid: true,
        isExempted: true,
        message: 'Driver app is whitelisted from Android battery optimization.',
      };
    }

    return {
      isNativeAndroid: true,
      isExempted: false,
      message: res.prompted
        ? 'Prompted driver for Android Doze Mode battery exemption.'
        : 'Battery optimization exemption is still disabled.',
    };
  } catch (err) {
    console.error('Failed to request battery exemption intent:', err);
    return {
      isNativeAndroid: true,
      isExempted: false,
      message: `Intent trigger error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
