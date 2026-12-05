import { useState, useEffect, useRef, useCallback } from 'react';
import { VehicleFeatureProperties } from '../components/map/FleetCanvas.js';
import { ENDPOINTS } from '../config/api.js';

export type StreamConnectionStatus = 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'OFFLINE';

export interface UseTelemetryStreamOptions {
  routeId?: string;
  autoConnect?: boolean;
}

export interface UseTelemetryStreamReturn {
  geoJsonData: GeoJSON.FeatureCollection<GeoJSON.Point, VehicleFeatureProperties>;
  status: StreamConnectionStatus;
  latencyMs: number | null;
  isConnected: boolean;
  reconnectCount: number;
  reconnect: () => void;
}

const DEFAULT_GEOJSON: GeoJSON.FeatureCollection<GeoJSON.Point, VehicleFeatureProperties> = {
  type: 'FeatureCollection',
  features: [],
};

export const useTelemetryStream = (
  options: UseTelemetryStreamOptions = {}
): UseTelemetryStreamReturn => {
  const { routeId, autoConnect = true } = options;

  const [geoJsonData, setGeoJsonData] = useState<
    GeoJSON.FeatureCollection<GeoJSON.Point, VehicleFeatureProperties>
  >(DEFAULT_GEOJSON);
  const [status, setStatus] = useState<StreamConnectionStatus>('CONNECTING');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [reconnectCount, setReconnectCount] = useState<number>(0);

  const eventSourceRef = useRef<EventSource | null>(null);
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const lastFrameAtRef = useRef<number>(Date.now());
  const lastSseAtRef = useRef<number>(0);

  const fetchSnapshot = useCallback(async () => {
    const query = routeId ? `?routeId=${encodeURIComponent(routeId)}` : '';
    const url = `${ENDPOINTS.TELEMETRY_SNAPSHOT}${query}`;
    const startTime = performance.now();
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const payload = await res.json();
      if (payload && payload.type === 'FeatureCollection') {
        setGeoJsonData(payload);
        lastFrameAtRef.current = Date.now();
        setStatus((prev) => (prev === 'CONNECTED' ? prev : 'CONNECTED'));
        setLatencyMs(Math.max(1, Math.round(performance.now() - startTime)));
      }
    } catch {}
  }, [routeId]);

  const cleanup = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (retryTimeoutRef.current) {
      clearTimeout(retryTimeoutRef.current);
      retryTimeoutRef.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    cleanup();
    lastFrameAtRef.current = Date.now();

    const query = routeId ? `?routeId=${encodeURIComponent(routeId)}` : '';
    const url = `${ENDPOINTS.TELEMETRY_STREAM}${query}`;

    setStatus(reconnectAttemptRef.current > 0 ? 'RECONNECTING' : 'CONNECTING');

    try {
      const es = new EventSource(url);
      eventSourceRef.current = es;

      es.onopen = () => {
        setStatus('CONNECTED');
        reconnectAttemptRef.current = 0;
        lastFrameAtRef.current = Date.now();
      };

      es.addEventListener('fleet-snapshot', (event: MessageEvent) => {
        try {
          const startTime = performance.now();
          const now = Date.now();
          lastFrameAtRef.current = now;
          lastSseAtRef.current = now;
          const payload = JSON.parse(event.data);

          if (payload && payload.type === 'FeatureCollection') {
            setGeoJsonData(payload);

            // Calculate client processing latency
            const frameArrivalLatency = Math.round(performance.now() - startTime);
            setLatencyMs(frameArrivalLatency);
          }
        } catch (err) {
          console.error('Failed to parse telemetry SSE frame:', err);
        }
      });

      es.onerror = () => {
        setStatus('RECONNECTING');
        es.close();
        eventSourceRef.current = null;

        // Exponential backoff retry logic (1s, 2s, 4s, 8s, max 15s)
        const delay = Math.min(1000 * Math.pow(2, reconnectAttemptRef.current), 15000);
        reconnectAttemptRef.current += 1;
        setReconnectCount((prev) => prev + 1);

        retryTimeoutRef.current = setTimeout(() => {
          connect();
        }, delay);
      };
    } catch (err) {
      console.error('EventSource initialization error:', err);
      setStatus('OFFLINE');
    }
  }, [routeId, cleanup]);

  useEffect(() => {
    if (!autoConnect) return;

    fetchSnapshot();
    connect();

    const ensureLiveStream = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const es = eventSourceRef.current;
      const now = Date.now();

      // If SSE hasn't delivered a frame recently (e.g. mobile tunnel proxy buffering), poll snapshot
      if (now - lastSseAtRef.current > 3500) {
        fetchSnapshot();
      }

      const isStale = now - lastFrameAtRef.current > 12000;
      if (!es || es.readyState === EventSource.CLOSED || isStale) {
        reconnectAttemptRef.current = 0;
        connect();
      }
    };

    const watchdog = setInterval(ensureLiveStream, 2500);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchSnapshot();
        ensureLiveStream();
      }
    };
    const onOnline = () => {
      fetchSnapshot();
      ensureLiveStream();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);

    return () => {
      clearInterval(watchdog);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      cleanup();
    };
  }, [autoConnect, connect, cleanup, fetchSnapshot]);

  return {
    geoJsonData,
    status,
    latencyMs,
    isConnected: status === 'CONNECTED',
    reconnectCount,
    reconnect: connect,
  };
};

export default useTelemetryStream;
