package com.transitsystem.driver;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.Granularity;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * Native Android 14+ Foreground Location Tracking Service.
 * Survives screen lock, app minimization, and Doze Mode while transmitting
 * telemetry via OkHttp with a SharedPreferences FIFO ring buffer fallback.
 */
public class TrackingService extends Service {

    public static final String PREFS_NAME = "ats_native_tracking";
    public static final String CHANNEL_ID = "transit_driver_tracking_channel";
    public static final int NOTIFICATION_ID = 4107;

    public static final String ACTION_START = "com.transitsystem.driver.ACTION_START";
    public static final String ACTION_SYNC_NOW = "com.transitsystem.driver.ACTION_SYNC_NOW";
    public static final String ACTION_FLUSH_NOW = "com.transitsystem.driver.ACTION_FLUSH_NOW";

    private static final int MAX_BUFFER_SIZE = 20;
    private static final MediaType JSON_MEDIA = MediaType.get("application/json; charset=utf-8");

    private final OkHttpClient httpClient = new OkHttpClient.Builder()
            .connectTimeout(6, TimeUnit.SECONDS)
            .writeTimeout(6, TimeUnit.SECONDS)
            .readTimeout(6, TimeUnit.SECONDS)
            .build();

    private final Object bufferLock = new Object();
    private ExecutorService networkExecutor;
    private ScheduledExecutorService tickerExecutor;
    private FusedLocationProviderClient fusedLocationClient;
    private LocationCallback locationCallback;
    private PowerManager.WakeLock wakeLock;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;

    private volatile boolean serviceRunning = false;
    private volatile long lastEmitAtMs = 0L;
    private volatile long lastGpsFixAtMs = 0L;

    @Override
    public void onCreate() {
        super.onCreate();
        networkExecutor = Executors.newSingleThreadExecutor();
        tickerExecutor = Executors.newSingleThreadScheduledExecutor();
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this);
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        promoteToForeground();

        String action = intent != null ? intent.getAction() : ACTION_START;
        if (!serviceRunning) {
            serviceRunning = true;
            acquireWakeLock();
            registerNetworkMonitor();
            startLocationUpdates();
            startHeartbeatTicker();
        }

        if (ACTION_FLUSH_NOW.equals(action) || ACTION_SYNC_NOW.equals(action)) {
            if (networkExecutor != null && !networkExecutor.isShutdown()) {
                networkExecutor.execute(() -> {
                    drainOfflineBuffer();
                    emitCurrentLocationIfReady();
                });
            }
        }

        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        serviceRunning = false;

        stopLocationUpdates();
        unregisterNetworkMonitor();

        if (tickerExecutor != null) {
            tickerExecutor.shutdownNow();
        }

        // Emit OFF_DUTY cleanup frame asynchronously before closing executor
        if (networkExecutor != null && !networkExecutor.isShutdown()) {
            networkExecutor.execute(this::sendOffDutyBeacon);
            networkExecutor.shutdown();
        }

        SharedPreferences prefs = getPrefs(this);
        prefs.edit().putBoolean("isRunning", false).apply();

        releaseWakeLock();
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    public static SharedPreferences getPrefs(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Captain Telemetry Service",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Maintains live GPS tracking during active bus shifts.");
            channel.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    private void promoteToForeground() {
        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int pendingFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent pendingIntent = PendingIntent.getActivity(this, 0, launchIntent, pendingFlags);

        SharedPreferences prefs = getPrefs(this);
        String busId = prefs.getString("busLabel", "Active Shift");

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setContentTitle("ANITS Captain • Live Telemetry Active")
                .setContentText("Broadcasting GPS every 5s (" + busId + ")")
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
                .setContentIntent(pendingIntent)
                .build();

        int serviceType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
                : 0;
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, serviceType);
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "anits:TrackingServiceWakeLock");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(12 * 60 * 60 * 1000L);
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {
        }
    }

    private boolean hasLocationPermission() {
        boolean fine = ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean coarse = ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        return fine || coarse;
    }

    private void startLocationUpdates() {
        if (!hasLocationPermission()) {
            getPrefs(this).edit()
                    .putString("lastError", "Location permission denied. Enable GPS in Android Settings.")
                    .apply();
            return;
        }

        locationCallback = new LocationCallback() {
            @Override
            public void onLocationResult(@NonNull LocationResult result) {
                Location loc = result.getLastLocation();
                if (loc == null) return;
                recordLocation(loc);
                long now = System.currentTimeMillis();
                if (now - lastEmitAtMs >= 4200L && networkExecutor != null && !networkExecutor.isShutdown()) {
                    networkExecutor.execute(() -> emitCurrentLocationIfReady());
                }
            }
        };

        LocationRequest request = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 5000L)
                .setGranularity(Granularity.GRANULARITY_FINE)
                .setMinUpdateIntervalMillis(3000L)
                .setMaxUpdateDelayMillis(5000L)
                .build();

        try {
            fusedLocationClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper());
            fusedLocationClient.getLastLocation().addOnSuccessListener(loc -> {
                if (loc != null && lastGpsFixAtMs == 0L
                        && (System.currentTimeMillis() - loc.getTime()) <= 30_000L) {
                    recordLocation(loc);
                }
            });
        } catch (SecurityException sec) {
            getPrefs(this).edit()
                    .putString("lastError", "Location permission required for foreground telemetry.")
                    .apply();
        }
    }

    private void stopLocationUpdates() {
        if (fusedLocationClient != null && locationCallback != null) {
            try {
                fusedLocationClient.removeLocationUpdates(locationCallback);
            } catch (Exception ignored) {
            }
        }
    }

    private void startHeartbeatTicker() {
        if (tickerExecutor == null || tickerExecutor.isShutdown()) return;
        tickerExecutor.scheduleWithFixedDelay(() -> {
            if (!serviceRunning) return;
            long now = System.currentTimeMillis();
            if (now - lastEmitAtMs >= 4500L && networkExecutor != null && !networkExecutor.isShutdown()) {
                networkExecutor.execute(this::emitCurrentLocationIfReady);
            }
        }, 5, 5, TimeUnit.SECONDS);
    }

    private void registerNetworkMonitor() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return;
        try {
            connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (connectivityManager == null) return;

            networkCallback = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(@NonNull Network network) {
                    getPrefs(TrackingService.this).edit().putBoolean("isOnline", true).apply();
                    if (networkExecutor != null && !networkExecutor.isShutdown()) {
                        networkExecutor.execute(() -> drainOfflineBuffer());
                    }
                }

                @Override
                public void onLost(@NonNull Network network) {
                    getPrefs(TrackingService.this).edit().putBoolean("isOnline", isNetworkConnected()).apply();
                }
            };
            connectivityManager.registerDefaultNetworkCallback(networkCallback);
        } catch (Exception ignored) {
        }
    }

    private void unregisterNetworkMonitor() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && connectivityManager != null && networkCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            } catch (Exception ignored) {
            }
        }
    }

    private boolean isNetworkConnected() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network active = cm.getActiveNetwork();
                if (active == null) return false;
                NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            }
            return true;
        } catch (Exception e) {
            return true;
        }
    }

    private void recordLocation(Location loc) {
        double lat = Math.round(loc.getLatitude() * 1_000_000.0) / 1_000_000.0;
        double lng = Math.round(loc.getLongitude() * 1_000_000.0) / 1_000_000.0;
        int speedKmH = loc.hasSpeed()
                ? Math.min(140, Math.max(0, Math.round(loc.getSpeed() * 3.6f)))
                : 0;
        int headingDeg = loc.hasBearing()
                ? ((Math.round(loc.getBearing()) % 360) + 360) % 360
                : 0;
        int accuracyMeters = loc.hasAccuracy()
                ? Math.min(500, Math.max(0, Math.round(loc.getAccuracy())))
                : 5;

        lastGpsFixAtMs = System.currentTimeMillis();

        getPrefs(this).edit()
                .putString("lastKnownLatitude", String.valueOf(lat))
                .putString("lastKnownLongitude", String.valueOf(lng))
                .putInt("currentSpeed", speedKmH)
                .putInt("currentHeading", headingDeg)
                .putInt("currentAccuracy", accuracyMeters)
                .remove("lastError")
                .apply();
    }

    private void emitCurrentLocationIfReady() {
        SharedPreferences prefs = getPrefs(this);
        if (!prefs.getBoolean("isRunning", false)) return;

        String latStr = prefs.getString("lastKnownLatitude", null);
        String lngStr = prefs.getString("lastKnownLongitude", null);
        if (latStr == null || lngStr == null) {
            if (hasLocationPermission()) {
                prefs.edit().putString("lastError", "Waiting for initial GPS fix...").apply();
            }
            return;
        }

        try {
            double lat = Double.parseDouble(latStr);
            double lng = Double.parseDouble(lngStr);
            int speed = prefs.getInt("currentSpeed", 0);
            int heading = prefs.getInt("currentHeading", 0);
            int accuracy = prefs.getInt("currentAccuracy", 5);
            int passengerCount = Math.min(55, Math.max(0, prefs.getInt("passengerCount", 0)));
            boolean isEmergency = prefs.getBoolean("isEmergency", false);

            JSONObject ping = buildPingJson(
                    prefs,
                    lat,
                    lng,
                    speed,
                    heading,
                    accuracy,
                    passengerCount,
                    isEmergency ? "SOS" : "ACTIVE"
            );
            if (ping == null) return;

            lastEmitAtMs = System.currentTimeMillis();
            sendOrBufferPing(prefs, ping);
        } catch (Exception ignored) {
        }
    }

    private JSONObject buildPingJson(
            SharedPreferences prefs,
            double lat,
            double lng,
            int speed,
            int heading,
            int accuracy,
            int passengerCount,
            String status
    ) {
        String busId = prefs.getString("busId", "");
        if (busId == null || busId.isEmpty()) return null;

        try {
            JSONObject obj = new JSONObject();
            obj.put("busId", busId);
            String routeId = prefs.getString("routeId", "");
            if (routeId != null && !routeId.isEmpty()) {
                obj.put("routeId", routeId);
            }
            obj.put("latitude", lat);
            obj.put("longitude", lng);
            obj.put("speed", Math.min(140, Math.max(0, speed)));
            obj.put("heading", ((heading % 360) + 360) % 360);
            obj.put("accuracy", Math.min(500, Math.max(0, accuracy)));
            obj.put("passengerCount", Math.min(55, Math.max(0, passengerCount)));
            obj.put("status", status);
            long offsetMs = prefs.getLong("serverClockOffsetMs", 0L);
            obj.put("timestamp", System.currentTimeMillis() + offsetMs);
            return obj;
        } catch (Exception e) {
            return null;
        }
    }

    private void sendOrBufferPing(SharedPreferences prefs, JSONObject ping) {
        sendOrBufferPing(prefs, ping, true);
    }

    private void syncClockFromResponse(SharedPreferences prefs, Response res, String respText) {
        try {
            String headerVal = res.header("X-Server-Time");
            if (headerVal != null && !headerVal.isEmpty()) {
                long serverMs = Long.parseLong(headerVal.trim());
                long offsetMs = serverMs - System.currentTimeMillis();
                prefs.edit().putLong("serverClockOffsetMs", offsetMs).apply();
                return;
            }
        } catch (Exception ignored) {
        }

        if (respText != null && !respText.isEmpty()) {
            try {
                JSONObject json = new JSONObject(respText);
                if (json.has("serverTimestamp")) {
                    long serverMs = json.getLong("serverTimestamp");
                    long offsetMs = serverMs - System.currentTimeMillis();
                    prefs.edit().putLong("serverClockOffsetMs", offsetMs).apply();
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void sendOrBufferPing(SharedPreferences prefs, JSONObject ping, boolean allowClockRetry) {
        String pingEndpoint = prefs.getString("pingEndpoint", "");
        String authToken = prefs.getString("authToken", "");
        if (pingEndpoint == null || pingEndpoint.isEmpty() || authToken == null || authToken.isEmpty()) {
            return;
        }

        boolean online = isNetworkConnected();
        prefs.edit().putBoolean("isOnline", online).apply();
        if (!online) {
            enqueueOfflinePing(prefs, ping);
            return;
        }

        drainOfflineBuffer();

        Request req = new Request.Builder()
                .url(pingEndpoint)
                .addHeader("Authorization", "Bearer " + authToken)
                .post(RequestBody.create(ping.toString(), JSON_MEDIA))
                .build();

        try (Response res = httpClient.newCall(req).execute()) {
            String respText = res.body() != null ? res.body().string() : "";
            syncClockFromResponse(prefs, res, respText);

            if (res.code() == 204) {
                int acc = prefs.getInt("currentAccuracy", 0);
                prefs.edit()
                        .putBoolean("isOnline", true)
                        .putString("lastError", "Low GPS accuracy (" + acc + "m) — coordinate skipped; move toward open sky.")
                        .apply();
            } else if (res.isSuccessful()) {
                int count = prefs.getInt("totalPingsEmitted", 0) + 1;
                SharedPreferences.Editor ed = prefs.edit()
                        .putInt("totalPingsEmitted", count)
                        .putLong("lastPingTimestamp", System.currentTimeMillis())
                        .putBoolean("isOnline", true)
                        .remove("lastError");

                if (!respText.isEmpty()) {
                    try {
                        JSONObject json = new JSONObject(respText);
                        if (json.has("isOffRoute")) {
                            ed.putBoolean("isOffRoute", json.optBoolean("isOffRoute", false));
                            ed.putInt("deviationMeters", json.optInt("deviationMeters", 0));
                        }
                        if (json.has("targetStopOrder")) {
                            ed.putInt("targetStopOrder", json.optInt("targetStopOrder", -1));
                        }
                    } catch (Exception ignored) {
                    }
                }
                ed.apply();
            } else {
                // Auto-calibrate clock offset and retry once on 400 CLOCK_DRIFT_REJECTED
                if (allowClockRetry && res.code() == 400 && prefs.contains("serverClockOffsetMs")) {
                    try {
                        long calibratedTs = System.currentTimeMillis() + prefs.getLong("serverClockOffsetMs", 0L);
                        ping.put("timestamp", calibratedTs);
                        sendOrBufferPing(prefs, ping, false);
                        return;
                    } catch (Exception ignored) {
                    }
                }

                String detail = "";
                if (!respText.isEmpty()) {
                    try {
                        JSONObject errJson = new JSONObject(respText);
                        detail = errJson.optString("message", "");
                    } catch (Exception ignored) {
                    }
                }
                String err = detail.isEmpty()
                        ? "Server rejected ping (" + res.code() + ")"
                        : "Server rejected ping (" + res.code() + "): " + detail;
                prefs.edit().putString("lastError", err).apply();
                if (res.code() >= 500 || res.code() == 429) {
                    enqueueOfflinePing(prefs, ping);
                }
            }
        } catch (IOException io) {
            prefs.edit().putBoolean("isOnline", false).apply();
            enqueueOfflinePing(prefs, ping);
        }
    }

    private void enqueueOfflinePing(SharedPreferences prefs, JSONObject ping) {
        synchronized (bufferLock) {
            try {
                String raw = prefs.getString("offline_buffer_json", "[]");
                JSONArray arr = new JSONArray(raw);
                JSONArray next = new JSONArray();
                int start = Math.max(0, arr.length() - (MAX_BUFFER_SIZE - 1));
                for (int i = start; i < arr.length(); i++) {
                    next.put(arr.get(i));
                }
                next.put(ping);
                prefs.edit()
                        .putString("offline_buffer_json", next.toString())
                        .putInt("bufferedPingsCount", next.length())
                        .apply();
            } catch (Exception ignored) {
            }
        }
    }

    private void drainOfflineBuffer() {
        SharedPreferences prefs = getPrefs(this);
        String batchEndpoint = prefs.getString("batchDrainEndpoint", "");
        String authToken = prefs.getString("authToken", "");
        if (batchEndpoint == null || batchEndpoint.isEmpty() || authToken == null || authToken.isEmpty()) {
            return;
        }

        JSONArray toDrain;
        synchronized (bufferLock) {
            try {
                String raw = prefs.getString("offline_buffer_json", "[]");
                toDrain = new JSONArray(raw);
                if (toDrain.length() == 0) return;
                prefs.edit()
                        .putString("offline_buffer_json", "[]")
                        .putInt("bufferedPingsCount", 0)
                        .apply();
            } catch (Exception e) {
                return;
            }
        }

        try {
            JSONObject payload = new JSONObject();
            payload.put("pings", toDrain);
            Request req = new Request.Builder()
                    .url(batchEndpoint)
                    .addHeader("Authorization", "Bearer " + authToken)
                    .post(RequestBody.create(payload.toString(), JSON_MEDIA))
                    .build();

            try (Response res = httpClient.newCall(req).execute()) {
                if (res.isSuccessful()) {
                    prefs.edit().putBoolean("isOnline", true).remove("lastError").apply();
                } else if (res.code() >= 500 || res.code() == 429) {
                    requeueBatch(prefs, toDrain);
                }
            }
        } catch (Exception e) {
            requeueBatch(prefs, toDrain);
        }
    }

    private void requeueBatch(SharedPreferences prefs, JSONArray batch) {
        synchronized (bufferLock) {
            try {
                for (int i = 0; i < batch.length(); i++) {
                    enqueueOfflinePing(prefs, batch.getJSONObject(i));
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void sendOffDutyBeacon() {
        SharedPreferences prefs = getPrefs(this);
        String pingEndpoint = prefs.getString("pingEndpoint", "");
        String authToken = prefs.getString("authToken", "");
        if (pingEndpoint == null || pingEndpoint.isEmpty() || authToken == null || authToken.isEmpty()) {
            return;
        }

        try {
            String latStr = prefs.getString("lastKnownLatitude", null);
            String lngStr = prefs.getString("lastKnownLongitude", null);
            if (latStr == null || lngStr == null) return;

            double lat = Double.parseDouble(latStr);
            double lng = Double.parseDouble(lngStr);
            JSONObject ping = buildPingJson(
                    prefs,
                    lat,
                    lng,
                    0,
                    prefs.getInt("currentHeading", 0),
                    5,
                    0,
                    "OFF_DUTY"
            );
            if (ping == null) return;

            Request req = new Request.Builder()
                    .url(pingEndpoint)
                    .addHeader("Authorization", "Bearer " + authToken)
                    .post(RequestBody.create(ping.toString(), JSON_MEDIA))
                    .build();
            try (Response ignored = httpClient.newCall(req).execute()) {
            }
        } catch (Exception ignored) {
        }
    }
}
