package com.transitsystem.driver;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.WindowManager;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Capacitor Plugin exposing native Foreground TrackingService controls
 * and real Android Doze Mode Battery Optimization inspection/prompting.
 */
@CapacitorPlugin(name = "DriverTelemetry")
public class DriverTelemetryPlugin extends Plugin {

    private static final int REQ_NOTIF_PERMISSION = 4108;

    @PluginMethod
    public void startService(PluginCall call) {
        String busId = call.getString("busId", "");
        String routeId = call.getString("routeId", "");
        String busLabel = call.getString("busLabel", busId);
        String authToken = call.getString("authToken", "");
        String pingEndpoint = call.getString("pingEndpoint", "");
        String batchDrainEndpoint = call.getString("batchDrainEndpoint", "");
        int passengerCount = call.getInt("passengerCount", 0);
        boolean isEmergency = Boolean.TRUE.equals(call.getBoolean("isEmergency", false));

        if (busId == null || busId.isEmpty() || authToken == null || authToken.isEmpty()
                || pingEndpoint == null || pingEndpoint.isEmpty()) {
            call.reject("Missing required telemetry configuration (busId, authToken, pingEndpoint)");
            return;
        }

        Context ctx = getContext();

        // Request POST_NOTIFICATIONS on Android 13+ if not yet granted
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getActivity() != null) {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                        getActivity(),
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        REQ_NOTIF_PERMISSION
                );
            }
        }

        SharedPreferences prefs = TrackingService.getPrefs(ctx);
        boolean wasRunning = prefs.getBoolean("isRunning", false);
        SharedPreferences.Editor ed = prefs.edit()
                .putBoolean("isRunning", true)
                .putString("busId", busId)
                .putString("routeId", routeId != null ? routeId : "")
                .putString("busLabel", busLabel != null ? busLabel : busId)
                .putString("authToken", authToken)
                .putString("pingEndpoint", pingEndpoint)
                .putString("batchDrainEndpoint", batchDrainEndpoint != null ? batchDrainEndpoint : "")
                .putInt("passengerCount", Math.min(55, Math.max(0, passengerCount)))
                .putBoolean("isEmergency", isEmergency)
                .remove("lastError");
        if (!wasRunning) {
            ed.putInt("totalPingsEmitted", 0);
        }
        ed.apply();

        Intent serviceIntent = new Intent(ctx, TrackingService.class);
        serviceIntent.setAction(TrackingService.ACTION_START);
        ContextCompat.startForegroundService(ctx, serviceIntent);

        JSObject ret = new JSObject();
        ret.put("started", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopService(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = TrackingService.getPrefs(ctx);
        prefs.edit()
                .putBoolean("isRunning", false)
                .putBoolean("isOffRoute", false)
                .putInt("deviationMeters", 0)
                .putInt("targetStopOrder", -1)
                .remove("lastError")
                .apply();

        ctx.stopService(new Intent(ctx, TrackingService.class));

        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void updateState(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = TrackingService.getPrefs(ctx);
        SharedPreferences.Editor ed = prefs.edit();

        if (call.hasOption("passengerCount")) {
            Integer count = call.getInt("passengerCount");
            if (count != null) {
                ed.putInt("passengerCount", Math.min(55, Math.max(0, count)));
            }
        }
        if (call.hasOption("isEmergency")) {
            Boolean emerg = call.getBoolean("isEmergency");
            if (emerg != null) {
                ed.putBoolean("isEmergency", emerg);
            }
        }
        if (call.hasOption("routeId")) {
            String routeId = call.getString("routeId");
            if (routeId != null) {
                ed.putString("routeId", routeId);
            }
        }
        ed.apply();

        if (prefs.getBoolean("isRunning", false)) {
            Intent syncIntent = new Intent(ctx, TrackingService.class);
            syncIntent.setAction(TrackingService.ACTION_SYNC_NOW);
            ContextCompat.startForegroundService(ctx, syncIntent);
        }

        JSObject ret = new JSObject();
        ret.put("updated", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void flushNow(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = TrackingService.getPrefs(ctx);
        if (prefs.getBoolean("isRunning", false)) {
            Intent flushIntent = new Intent(ctx, TrackingService.class);
            flushIntent.setAction(TrackingService.ACTION_FLUSH_NOW);
            ContextCompat.startForegroundService(ctx, flushIntent);
        }
        JSObject ret = new JSObject();
        ret.put("flushed", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        SharedPreferences prefs = TrackingService.getPrefs(getContext());
        JSObject ret = new JSObject();

        ret.put("isRunning", prefs.getBoolean("isRunning", false));
        ret.put("busId", prefs.getString("busId", null));
        ret.put("totalPingsEmitted", prefs.getInt("totalPingsEmitted", 0));
        ret.put("bufferedPingsCount", prefs.getInt("bufferedPingsCount", 0));
        ret.put("isOnline", prefs.getBoolean("isOnline", true));
        ret.put("currentSpeed", prefs.getInt("currentSpeed", 0));
        ret.put("currentHeading", prefs.getInt("currentHeading", 0));
        ret.put("passengerCount", prefs.getInt("passengerCount", 0));
        ret.put("isEmergency", prefs.getBoolean("isEmergency", false));
        ret.put("isOffRoute", prefs.getBoolean("isOffRoute", false));
        ret.put("deviationMeters", prefs.getInt("deviationMeters", 0));

        int targetStop = prefs.getInt("targetStopOrder", -1);
        if (targetStop >= 1) {
            ret.put("targetStopOrder", targetStop);
        }

        long lastPingTs = prefs.getLong("lastPingTimestamp", 0L);
        if (lastPingTs > 0L) {
            ret.put("lastPingTimestamp", lastPingTs);
        }

        String latStr = prefs.getString("lastKnownLatitude", null);
        String lngStr = prefs.getString("lastKnownLongitude", null);
        if (latStr != null && lngStr != null) {
            try {
                ret.put("lastKnownLatitude", Double.parseDouble(latStr));
                ret.put("lastKnownLongitude", Double.parseDouble(lngStr));
            } catch (NumberFormatException ignored) {
            }
        }

        String lastErr = prefs.getString("lastError", null);
        if (lastErr != null) {
            ret.put("lastError", lastErr);
        }

        call.resolve(ret);
    }

    @PluginMethod
    public void setKeepAwake(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                if (enabled) {
                    getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
        JSObject ret = new JSObject();
        ret.put("enabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkBatteryOptimization(PluginCall call) {
        boolean isExempted = isIgnoringBatteryOptimizations();
        JSObject ret = new JSObject();
        ret.put("isExempted", isExempted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        boolean alreadyExempted = isIgnoringBatteryOptimizations();
        if (!alreadyExempted && getActivity() != null) {
            Context ctx = getContext();
            try {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
                getActivity().startActivity(intent);
            } catch (Exception fallbackErr) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    getActivity().startActivity(fallback);
                } catch (Exception ignored) {
                }
            }
        }

        JSObject ret = new JSObject();
        ret.put("isExempted", alreadyExempted);
        ret.put("prompted", !alreadyExempted);
        call.resolve(ret);
    }

    private boolean isIgnoringBatteryOptimizations() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        try {
            PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        } catch (Exception e) {
            return false;
        }
    }
}
