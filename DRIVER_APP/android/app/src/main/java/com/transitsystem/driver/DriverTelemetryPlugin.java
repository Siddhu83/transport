package com.transitsystem.driver;

import android.Manifest;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.IntentSender;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Base64;
import android.view.WindowManager;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.location.LocationManagerCompat;

import java.io.File;
import java.io.FileOutputStream;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.common.api.ResolvableApiException;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.LocationSettingsRequest;
import com.google.android.gms.location.Priority;

/**
 * Capacitor Plugin exposing native Foreground TrackingService controls,
 * proactive location/GPS readiness prompts, and Doze Mode battery optimization checks.
 */
@CapacitorPlugin(
        name = "DriverTelemetry",
        permissions = {
                @Permission(
                        strings = {
                                Manifest.permission.ACCESS_COARSE_LOCATION,
                                Manifest.permission.ACCESS_FINE_LOCATION
                        },
                        alias = DriverTelemetryPlugin.ALIAS_LOCATION
                )
        }
)
public class DriverTelemetryPlugin extends Plugin {

    static final String ALIAS_LOCATION = "location";
    private static final int REQ_NOTIF_PERMISSION = 4108;
    private static final int REQ_GPS_SETTINGS = 4109;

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
                .putBoolean("isEmergency", false)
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
    public void checkLocationReadiness(PluginCall call) {
        call.resolve(buildReadinessObject(false));
    }

    @PluginMethod
    public void ensureLocationReady(PluginCall call) {
        // Always prompt OS location permission first even if device GPS toggle is currently OFF
        if (getPermissionState(ALIAS_LOCATION) != PermissionState.GRANTED) {
            requestPermissionForAlias(ALIAS_LOCATION, call, "onLocationPermissionResult");
            return;
        }
        ensureGpsEnabledOrPrompt(call);
    }

    @PermissionCallback
    private void onLocationPermissionResult(PluginCall call) {
        if (getPermissionState(ALIAS_LOCATION) == PermissionState.GRANTED) {
            ensureGpsEnabledOrPrompt(call);
        } else {
            call.resolve(buildReadinessObject(false));
        }
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        if (getActivity() != null) {
            try {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
                getActivity().startActivity(intent);
            } catch (Exception ignored) {
            }
        }
        JSObject ret = new JSObject();
        ret.put("opened", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void shareQrPass(PluginCall call) {
        String base64Png = call.getString("base64Png", "");
        String rawFileName = call.getString("fileName", "shift-handover-qr.png");
        String title = call.getString("title", "ANITS Shift Handover Pass");
        String text = call.getString("text", "");

        if (base64Png == null || base64Png.isEmpty()) {
            call.reject("Missing QR image data");
            return;
        }
        if (getActivity() == null) {
            call.reject("Activity unavailable");
            return;
        }

        try {
            String cleanBase64 = base64Png.contains(",")
                    ? base64Png.substring(base64Png.indexOf(',') + 1)
                    : base64Png;
            byte[] pngBytes = Base64.decode(cleanBase64, Base64.DEFAULT);

            Context ctx = getContext();
            File shareDir = new File(ctx.getCacheDir(), "shared_qr");
            if (!shareDir.exists()) {
                shareDir.mkdirs();
            }

            String safeName = (rawFileName != null ? rawFileName : "shift-handover-qr.png")
                    .replaceAll("[^a-zA-Z0-9._-]", "_");
            if (!safeName.endsWith(".png")) {
                safeName = safeName + ".png";
            }

            File outFile = new File(shareDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(pngBytes);
                fos.flush();
            }

            Uri contentUri = FileProvider.getUriForFile(
                    ctx,
                    ctx.getPackageName() + ".fileprovider",
                    outFile
            );

            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType("image/png");
            shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            if (text != null && !text.isEmpty()) {
                shareIntent.putExtra(Intent.EXTRA_TEXT, text);
            }
            if (title != null && !title.isEmpty()) {
                shareIntent.putExtra(Intent.EXTRA_SUBJECT, title);
            }
            shareIntent.setClipData(ClipData.newUri(ctx.getContentResolver(), "Shift Handover QR", contentUri));
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(shareIntent, title);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("shared", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to share QR image: " + e.getMessage(), e);
        }
    }

    private void ensureGpsEnabledOrPrompt(PluginCall call) {
        if (isLocationServicesEnabled()) {
            call.resolve(buildReadinessObject(false));
            return;
        }

        if (getActivity() == null) {
            call.resolve(buildReadinessObject(false));
            return;
        }

        LocationRequest request = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 5000L)
                .build();
        LocationSettingsRequest settingsRequest = new LocationSettingsRequest.Builder()
                .addLocationRequest(request)
                .setAlwaysShow(true)
                .build();

        LocationServices.getSettingsClient(getActivity())
                .checkLocationSettings(settingsRequest)
                .addOnSuccessListener(response -> call.resolve(buildReadinessObject(false)))
                .addOnFailureListener(err -> {
                    boolean prompted = false;
                    if (err instanceof ResolvableApiException && getActivity() != null) {
                        try {
                            ((ResolvableApiException) err).startResolutionForResult(getActivity(), REQ_GPS_SETTINGS);
                            prompted = true;
                        } catch (IntentSender.SendIntentException sendErr) {
                            prompted = openLocationSourceSettingsFallback();
                        }
                    } else {
                        prompted = openLocationSourceSettingsFallback();
                    }
                    call.resolve(buildReadinessObject(prompted));
                });
    }

    private boolean openLocationSourceSettingsFallback() {
        if (getActivity() == null) return false;
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean isLocationServicesEnabled() {
        try {
            LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
            return lm != null && LocationManagerCompat.isLocationEnabled(lm);
        } catch (Exception e) {
            return false;
        }
    }

    private JSObject buildReadinessObject(boolean promptedGps) {
        Context ctx = getContext();
        boolean hasFine = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean hasCoarse = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean hasBg = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                || ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean hasNotif = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
        boolean gpsEnabled = isLocationServicesEnabled();

        JSObject ret = new JSObject();
        ret.put("hasFineLocation", hasFine);
        ret.put("hasCoarseLocation", hasCoarse);
        ret.put("hasBackgroundLocation", hasBg);
        ret.put("hasPostNotifications", hasNotif);
        ret.put("isGpsEnabled", gpsEnabled);
        ret.put("isBatteryExempted", isIgnoringBatteryOptimizations());
        ret.put("promptedGps", promptedGps);
        ret.put("ready", (hasFine || hasCoarse) && gpsEnabled);
        return ret;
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
