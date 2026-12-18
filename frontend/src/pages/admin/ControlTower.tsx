import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import {
  ShieldAlert,
  Bus,
  Search,
  AlertTriangle,
  CheckCircle2,
  Navigation,
  Users,
  Gauge,
  Plus,
  Minus,
  RotateCcw,
  Flame,
  ExternalLink,
  SlidersHorizontal,
  Compass,
  Route as RouteIcon,
  LogOut,
  X,
  Phone,
} from 'lucide-react';
import { useTelemetryStream } from '../../hooks/useTelemetryStream';
import { useFleetInterpolation } from '../../hooks/useFleetInterpolation';
import { VehicleFeatureProperties } from '../../components/map/FleetCanvas';
import { registerBusArrowIcons, withBusMarkerVisuals } from '../../utils/busMarker';
import { MapCanvasLoader, SidebarSkeleton } from '../../components/common/PageLoader';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { AuthService } from '../../services/AuthService';
import { ENDPOINTS } from '../../config/api';

// Geodesic circle generator for 5km SOS incident perimeter
function createGeoJsonCircle(
  center: [number, number],
  radiusKm: number,
  points: number = 64
): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: [number, number][] = [];
  const [lng, lat] = center;
  const distanceX = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  const distanceY = radiusKm / 110.574;

  for (let i = 0; i < points; i++) {
    const theta = (i / points) * (2 * Math.PI);
    const x = distanceX * Math.cos(theta);
    const y = distanceY * Math.sin(theta);
    coords.push([lng + x, lat + y]);
  }
  coords.push(coords[0]!); // close polygon

  return {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [coords],
    },
    properties: {
      radiusKm,
    },
  };
}

// Active SOS Incident Interface
export interface ActiveSosIncident {
  id: string;
  busId: string;
  plateNumber: string;
  routeId: string;
  routeName: string;
  driverName: string;
  driverPhone: string;
  latitude: number;
  longitude: number;
  reason: 'MECHANICAL_BREAKDOWN' | 'ACCIDENT' | 'MEDICAL_EMERGENCY' | 'ROAD_BLOCKED' | 'OTHER';
  strandedPassengerBand: 'BAND_A_UNDER_15' | 'BAND_B_15_TO_30' | 'BAND_C_30_TO_50' | 'BAND_D_OVER_50';
  passengerCount: number;
  status: 'OPEN' | 'DISPATCHED' | 'RESOLVED';
  dispatchedReliefBusId?: string;
  dispatchedReliefBusPlate?: string;
  triggeredAt: number;
  notes?: string;
  isSimulated?: boolean;
}

export const ControlTower: React.FC = () => {
  const navigate = useNavigate();

  useDocumentTitle(
    'Control Tower',
    'Super Admin live fleet oversight, off-route detour monitoring, and emergency dispatch console.'
  );

  // Map Refs & State
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapLoaded, setMapLoaded] = useState<boolean>(false);

  // Telemetry SSE Ingestion & LERP Smoothing
  const { geoJsonData: rawGeoJson, latencyMs, isConnected } = useTelemetryStream();
  const interpolatedGeoJson = useFleetInterpolation(rawGeoJson, { defaultDurationMs: 4000 });

  // UI State
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'NOMINAL' | 'DETOUR' | 'DELAYED' | 'EMERGENCY'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedBusId, setSelectedBusId] = useState<string | null>(null);

  // Active SOS Incident State (Simulated or Real-time from Backend)
  const [activeIncident, setActiveIncident] = useState<ActiveSosIncident | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [isDispatching, setIsDispatching] = useState<boolean>(false);
  const [isResolvingIncident, setIsResolvingIncident] = useState<boolean>(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const dismissedSosBusesRef = useRef<Set<string>>(new Set());
  const dismissedIncidentIdsRef = useRef<Set<string>>(new Set());
  const latestGeoJsonRef = useRef(interpolatedGeoJson);
  latestGeoJsonRef.current = interpolatedGeoJson;

  // Poll backend for active incidents
  useEffect(() => {
    let isMounted = true;
    const fetchActiveIncidents = async () => {
      try {
        const res = await fetch(ENDPOINTS.SOS_ACTIVE, {
          headers: AuthService.getAuthHeaders(),
        });
        if (res.status === 401 || res.status === 403) {
          AuthService.notifyAuthExpired();
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (!isMounted) return;

          const visibleIncidents = (data.incidents || []).filter((inc: any) => {
            const incId: string = inc.incidentId || inc.id;
            return Boolean(incId) && !dismissedIncidentIdsRef.current.has(incId);
          });

          if (visibleIncidents.length > 0) {
            const first = visibleIncidents[0];
            const incidentId: string = first.incidentId || first.id;

            setActiveIncident((prev) => {
              if (prev && (prev.id === incidentId || prev.isSimulated)) {
                return prev;
              }
              const liveFeature = latestGeoJsonRef.current.features.find(
                (f) => f.properties.busId === first.busId
              );
              const liveCoords = liveFeature?.geometry?.coordinates as [number, number] | undefined;
              const resolvedLat =
                typeof first.latitude === 'number'
                  ? first.latitude
                  : liveCoords
                  ? liveCoords[1]
                  : 17.9045;
              const resolvedLng =
                typeof first.longitude === 'number'
                  ? first.longitude
                  : liveCoords
                  ? liveCoords[0]
                  : 83.4215;

              return {
                id: incidentId,
                busId: first.busId,
                plateNumber:
                  first.bus?.plateNumber ||
                  first.bus?.licensePlate ||
                  `BUS-${first.busId.slice(0, 4)}`,
                routeId: first.routeId,
                routeName: first.route?.name || 'Corridor Express',
                driverName: first.driver?.name || 'Fleet Captain',
                driverPhone: first.driver?.phoneNumber || '+91 98480 00000',
                latitude: resolvedLat,
                longitude: resolvedLng,
                reason: first.reason,
                strandedPassengerBand: first.strandedPassengerBand,
                passengerCount: first.passengerCount || 35,
                status: first.status,
                dispatchedReliefBusId: first.reliefBusId || undefined,
                triggeredAt: new Date(first.createdAt).getTime(),
                notes: first.notes,
                isSimulated: false,
              };
            });
          } else {
            // Clear resolved backend incidents unless a local simulation/SSE SOS is active
            setActiveIncident((prev) => {
              if (!prev) return null;
              if (prev.isSimulated || prev.id.startsWith('sos-')) return prev;
              return null;
            });
          }
        }
      } catch {}
    };

    fetchActiveIncidents();
    const interval = setInterval(fetchActiveIncidents, 6000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  // Auto-detect SOS vehicles from live telemetry stream
  useEffect(() => {
    // Allow buses that recovered from SOS to trigger again in future emergencies
    for (const busId of Array.from(dismissedSosBusesRef.current)) {
      const feature = interpolatedGeoJson.features.find((f) => f.properties.busId === busId);
      if (!feature || feature.properties.status !== 'SOS') {
        dismissedSosBusesRef.current.delete(busId);
      }
    }

    const liveSosFeature = interpolatedGeoJson.features.find(
      (f) => f.properties.status === 'SOS' && !dismissedSosBusesRef.current.has(f.properties.busId)
    );
    if (liveSosFeature) {
      const props = liveSosFeature.properties as VehicleFeatureProperties;
      const [lng, lat] = liveSosFeature.geometry.coordinates as [number, number];

      setActiveIncident((prev) => {
        // If already bound to this bus, keep coordinates synced with live telemetry
        if (prev && prev.busId === props.busId) {
          if (prev.longitude !== lng || prev.latitude !== lat) {
            return { ...prev, longitude: lng, latitude: lat };
          }
          return prev;
        }
        // If no active incident or previously resolved, auto-bind to live SOS vehicle
        if (!prev || prev.status === 'RESOLVED') {
          return {
            id: `sos-${props.busId}`,
            busId: props.busId,
            plateNumber: props.plateNumber || `BUS-${props.busId.slice(0, 4).toUpperCase()}`,
            routeId: props.routeId || 'campus-corridor',
            routeName: props.routeName || 'Campus Corridor',
            driverName: props.driverName || 'Fleet Captain',
            driverPhone: props.driverPhone || '+91 98480 22334',
            latitude: lat,
            longitude: lng,
            reason: 'MECHANICAL_BREAKDOWN',
            strandedPassengerBand: 'BAND_C_30_TO_50',
            passengerCount: props.passengerCount || 38,
            status: 'OPEN',
            triggeredAt: Date.now(),
            notes: 'Live breakdown signal received from Captain Console.',
          };
        }
        return prev;
      });
    }
  }, [interpolatedGeoJson]);

  // Timer for active incident
  useEffect(() => {
    if (!activeIncident || activeIncident.status === 'RESOLVED') {
      setElapsedSeconds(0);
      return;
    }
    const updateElapsed = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - activeIncident.triggeredAt) / 1000)));
    };
    updateElapsed();
    const interval = setInterval(updateElapsed, 1000);
    return () => clearInterval(interval);
  }, [activeIncident?.id, activeIncident?.status, activeIncident?.triggeredAt]);

  // Format Elapsed Time MM:SS
  const formatTimer = (totalSeconds: number): string => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Convert raw/interpolated vehicles to typed array
  const vehicles: VehicleFeatureProperties[] = useMemo(() => {
    return interpolatedGeoJson.features.map((f) => f.properties as VehicleFeatureProperties);
  }, [interpolatedGeoJson]);

  // Metric Summaries (deduplicate live SOS vehicles bound to activeIncident)
  const metrics = useMemo(() => {
    const total = vehicles.length;
    const emergencyBusIds = new Set(vehicles.filter((v) => v.status === 'SOS').map((v) => v.busId));
    if (activeIncident && activeIncident.status !== 'RESOLVED') {
      emergencyBusIds.add(activeIncident.busId);
    }

    const detour = vehicles.filter(
      (v) =>
        !emergencyBusIds.has(v.busId) &&
        (v.status === 'DETOUR' || Boolean(v.isOffRoute || v.progress?.isOffRoute))
    ).length;
    const delayed = vehicles.filter(
      (v) =>
        !emergencyBusIds.has(v.busId) &&
        !(v.status === 'DETOUR' || Boolean(v.isOffRoute || v.progress?.isOffRoute)) &&
        v.status === 'DELAYED'
    ).length;
    const vehiclesInEmergency = vehicles.filter((v) => emergencyBusIds.has(v.busId)).length;
    const nominal = Math.max(0, total - vehiclesInEmergency - detour - delayed);

    return { total, nominal, detour, delayed, emergency: emergencyBusIds.size };
  }, [vehicles, activeIncident]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.busId === selectedBusId) || null,
    [vehicles, selectedBusId]
  );

  // Filtered vehicles for sidebar roster
  const filteredVehicles = useMemo(() => {
    return vehicles.filter((v) => {
      const matchesSearch =
        (v.plateNumber || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (v.busId || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (v.routeName || '').toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'NOMINAL') return v.status === 'ACTIVE' && !v.isOffRoute && !v.progress?.isOffRoute;
      if (statusFilter === 'DETOUR') return v.status === 'DETOUR' || Boolean(v.isOffRoute || v.progress?.isOffRoute);
      if (statusFilter === 'DELAYED') return v.status === 'DELAYED';
      if (statusFilter === 'EMERGENCY') return v.status === 'SOS' || v.busId === activeIncident?.busId;

      return true;
    });
  }, [vehicles, searchQuery, statusFilter, activeIncident]);

  // Calculate Candidate Relief Buses within 5km of breakdown
  const candidateReliefBuses = useMemo(() => {
    if (!activeIncident) return [];

    return vehicles
      .filter((v) => v.busId !== activeIncident.busId && v.status !== 'SOS')
      .map((v) => {
        // Find coordinate in geoJson
        const feat = interpolatedGeoJson.features.find((f) => f.properties.busId === v.busId);
        const [vLng, vLat] = feat ? (feat.geometry.coordinates as [number, number]) : [0, 0];

        // Haversine distance
        const R = 6371; // km
        const dLat = ((vLat - activeIncident.latitude) * Math.PI) / 180;
        const dLon = ((vLng - activeIncident.longitude) * Math.PI) / 180;
        const a =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos((activeIncident.latitude * Math.PI) / 180) *
            Math.cos((vLat * Math.PI) / 180) *
            Math.sin(dLon / 2) *
            Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distanceKm = Math.round(R * c * 100) / 100;

        // Realistic ETA in minutes
        const speed = Math.max(15, v.speed || 30);
        const etaMinutes = Math.max(2, Math.round((distanceKm / speed) * 60));

        const capacity = v.capacity || 55;
        const passengerCount = v.passengerCount || 30;
        const vacantSeats = Math.max(0, capacity - passengerCount);

        return {
          busId: v.busId,
          plateNumber: v.plateNumber || `BUS-${v.busId.slice(0, 4).toUpperCase()}`,
          routeName: v.routeName || 'Campus Corridor',
          distanceKm,
          etaMinutes,
          speed,
          vacantSeats,
          capacity,
          coordinates: [vLng, vLat] as [number, number],
        };
      })
      .filter((c) => c.distanceKm <= 5.0) // Within 5km radius
      .sort((a, b) => a.distanceKm - b.distanceKm); // Closest first
  }, [activeIncident, vehicles, interpolatedGeoJson]);

  // 1. Initialize MapLibre GL JS Engine
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
      center: [83.4215, 17.9045], // ANITS Campus Tagarapuvalasa
      zoom: 12.8,
      pitch: 25,
      bearing: 0,
      attributionControl: false,
    });

    map.on('load', () => {
      registerBusArrowIcons(map, 'dark');

      // 1. Vehicles Vector Source (WebGL Symbol Layer - Zero DOM Markers)
      map.addSource('admin-buses-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      // Bus Glow Ring Layer
      map.addLayer({
        id: 'admin-bus-glow',
        type: 'circle',
        source: 'admin-buses-source',
        paint: {
          'circle-radius': 13,
          'circle-color': ['coalesce', ['get', 'busColor'], '#2563eb'],
          'circle-opacity': 0.18,
          'circle-blur': 0.7,
        },
      });

      // Bus Directional Arrow Layer
      map.addLayer({
        id: 'admin-bus-arrow',
        type: 'symbol',
        source: 'admin-buses-source',
        layout: {
          'icon-image': ['coalesce', ['get', 'arrowIcon'], 'bus-arrow-0'],
          'icon-size': 0.9,
          'icon-rotate': ['coalesce', ['get', 'heading'], 0],
          'icon-rotation-alignment': 'map',
          'icon-pitch-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });

      // Bus Label Layer
      map.addLayer({
        id: 'admin-bus-label',
        type: 'symbol',
        source: 'admin-buses-source',
        layout: {
          'text-field': ['get', 'plateNumber'],
          'text-size': 11,
          'text-offset': [0, 1.55],
          'text-anchor': 'top',
        },
        paint: {
          'text-color': '#f8fafc',
          'text-halo-color': '#0b0f17',
          'text-halo-width': 1.5,
        },
      });

      // 2. SOS 5km Radius Circle Layer
      map.addSource('sos-radius-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'sos-radius-fill',
        type: 'fill',
        source: 'sos-radius-source',
        paint: {
          'fill-color': '#ef4444',
          'fill-opacity': 0.08,
        },
      });

      map.addLayer({
        id: 'sos-radius-line',
        type: 'line',
        source: 'sos-radius-source',
        paint: {
          'line-color': '#ef4444',
          'line-width': 2,
          'line-dasharray': [3, 2],
        },
      });

      // 3. SOS Incident Center Pulsing Marker Source
      map.addSource('sos-incident-point-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'sos-incident-pulse',
        type: 'circle',
        source: 'sos-incident-point-source',
        paint: {
          'circle-radius': 24,
          'circle-color': '#ef4444',
          'circle-opacity': 0.4,
          'circle-blur': 0.5,
        },
      });

      map.addLayer({
        id: 'sos-incident-center',
        type: 'circle',
        source: 'sos-incident-point-source',
        paint: {
          'circle-radius': 10,
          'circle-color': '#ef4444',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#ffffff',
        },
      });

      // Vehicle Click Interaction
      map.on('click', 'admin-bus-arrow', (e) => {
        if (e.features && e.features[0]) {
          const props = e.features[0].properties as VehicleFeatureProperties;
          setSelectedBusId(props.busId);
        }
      });

      map.on('mouseenter', 'admin-bus-arrow', () => {
        map.getCanvas().style.cursor = 'pointer';
      });

      map.on('mouseleave', 'admin-bus-arrow', () => {
        map.getCanvas().style.cursor = '';
      });

      setMapLoaded(true);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 2. Synchronize WebGL Vehicles Data with MapLibre
  useEffect(() => {
    if (!mapRef.current || !mapLoaded) return;
    const source = mapRef.current.getSource('admin-buses-source') as maplibregl.GeoJSONSource;
    if (source) {
      source.setData(withBusMarkerVisuals(interpolatedGeoJson));
    }
  }, [interpolatedGeoJson, mapLoaded]);

  // Keep MapLibre canvas dimensions synchronized when the sidebar collapses or expands
  useEffect(() => {
    const timer = window.setTimeout(() => {
      mapRef.current?.resize();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [sidebarOpen]);

  // 3. Synchronize SOS Radius Perimeter Circle Layer
  useEffect(() => {
    if (!mapRef.current || !mapLoaded) return;

    const radiusSource = mapRef.current.getSource('sos-radius-source') as maplibregl.GeoJSONSource;
    const pointSource = mapRef.current.getSource('sos-incident-point-source') as maplibregl.GeoJSONSource;

    if (activeIncident && activeIncident.status !== 'RESOLVED') {
      const circleFeature = createGeoJsonCircle(
        [activeIncident.longitude, activeIncident.latitude],
        5.0
      );

      if (radiusSource) {
        radiusSource.setData({
          type: 'FeatureCollection',
          features: [circleFeature],
        });
      }

      if (pointSource) {
        pointSource.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: {
                type: 'Point',
                coordinates: [activeIncident.longitude, activeIncident.latitude],
              },
              properties: {
                busId: activeIncident.busId,
                reason: activeIncident.reason,
              },
            },
          ],
        });
      }
    } else {
      if (radiusSource) radiusSource.setData({ type: 'FeatureCollection', features: [] });
      if (pointSource) pointSource.setData({ type: 'FeatureCollection', features: [] });
    }
  }, [activeIncident, mapLoaded]);

  // Camera Fly-To Incident Breakdown Automation
  const flyToIncident = useCallback(() => {
    if (!mapRef.current || !activeIncident) return;
    mapRef.current.flyTo({
      center: [activeIncident.longitude, activeIncident.latitude],
      zoom: 14,
      pitch: 45,
      essential: true,
      duration: 1800,
    });
  }, [activeIncident]);

  // Camera Fly-To Specific Bus
  const flyToBus = useCallback((busId: string) => {
    if (!mapRef.current) return;
    const feat = interpolatedGeoJson.features.find((f) => f.properties.busId === busId);
    if (feat) {
      const [lng, lat] = feat.geometry.coordinates as [number, number];
      const props = feat.properties as VehicleFeatureProperties;

      mapRef.current.flyTo({
        center: [lng, lat],
        zoom: props.status === 'SOS' ? 14 : 15,
        pitch: props.status === 'SOS' ? 40 : 25,
        essential: true,
        duration: 1200,
      });
      setSelectedBusId(busId);

      // If clicked bus is in SOS / Emergency state, immediately bind active incident & render 5km circle!
      if (props.status === 'SOS') {
        setActiveIncident({
          id: `sos-${props.busId}`,
          busId: props.busId,
          plateNumber: props.plateNumber || `BUS-${props.busId.slice(0, 4).toUpperCase()}`,
          routeId: props.routeId || 'campus-corridor',
          routeName: props.routeName || 'Campus Corridor',
          driverName: props.driverName || 'Fleet Captain',
          driverPhone: props.driverPhone || '+91 98480 22334',
          latitude: lat,
          longitude: lng,
          reason: 'MECHANICAL_BREAKDOWN',
          strandedPassengerBand: 'BAND_C_30_TO_50',
          passengerCount: props.passengerCount || 38,
          status: 'OPEN',
          triggeredAt: Date.now(),
          notes: 'Live breakdown signal received from driver console.',
          isSimulated: false,
        });
      }
    }
  }, [interpolatedGeoJson]);

  // Trigger Mock / Test SOS Breakdown Drill
  const handleTriggerTestIncident = () => {
    // Select first active bus or fallback to campus default
    const targetBus = vehicles[0] || {
      busId: 'bus-drill-001',
      plateNumber: 'AP 39 TE 1001',
      routeId: 'r-101',
      routeName: 'Sector 1 Express Corridor',
    };

    const breakdownLng = 83.4215 + (Math.random() - 0.5) * 0.02;
    const breakdownLat = 17.9045 + (Math.random() - 0.5) * 0.02;

    const newIncident: ActiveSosIncident = {
      id: `incident-${Date.now().toString(36)}`,
      busId: targetBus.busId,
      plateNumber: targetBus.plateNumber || 'AP 39 TE 1001',
      routeId: targetBus.routeId || 'r-101',
      routeName: targetBus.routeName || 'Sector 1 Express Corridor',
      driverName: 'Srinivasa Rao',
      driverPhone: '+91 98480 22334',
      latitude: breakdownLat,
      longitude: breakdownLng,
      reason: 'MECHANICAL_BREAKDOWN',
      strandedPassengerBand: 'BAND_C_30_TO_50',
      passengerCount: 42,
      status: 'OPEN',
      triggeredAt: Date.now(),
      notes: 'Simulated drill only — coolant hose test scenario (no live alert broadcast).',
      isSimulated: true,
    };

    setActiveIncident(newIncident);

    // Auto fly camera to breakdown site
    setTimeout(() => {
      if (mapRef.current) {
        mapRef.current.flyTo({
          center: [breakdownLng, breakdownLat],
          zoom: 13.8,
          pitch: 40,
          essential: true,
          duration: 1500,
        });
      }
    }, 100);
  };

  // Authorize 1-Click Relief Diversion
  const handleAuthorizeDiversion = async (reliefBusId: string) => {
    if (!activeIncident) return;
    setIsDispatching(true);

    const isLocalIncident = activeIncident.id.startsWith('incident-') || activeIncident.id.startsWith('sos-');

    try {
      if (!isLocalIncident) {
        try {
          const res = await fetch(ENDPOINTS.SOS_DISPATCH(activeIncident.id), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...AuthService.getAuthHeaders(),
            },
            body: JSON.stringify({ reliefBusId }),
          });
          if (res.status === 401 || res.status === 403) {
            AuthService.notifyAuthExpired();
            return;
          }
        } catch {}
      }

      const reliefBus = vehicles.find((v) => v.busId === reliefBusId);
      setActiveIncident((prev) =>
        prev
          ? {
              ...prev,
              status: 'DISPATCHED',
              dispatchedReliefBusId: reliefBusId,
              dispatchedReliefBusPlate: reliefBus?.plateNumber || `BUS-${reliefBusId.slice(0, 4)}`,
            }
          : null
      );
    } finally {
      setIsDispatching(false);
    }
  };

  // Mark Incident Resolved (waits for backend confirmation so stale DB rows never ghost back on refresh)
  const handleResolveIncident = async () => {
    if (!activeIncident || isResolvingIncident) return;

    const targetId = activeIncident.id;
    const busId = activeIncident.busId;
    const isSimulated = Boolean(activeIncident.isSimulated) || targetId.startsWith('incident-');
    const isSseDerived = targetId.startsWith('sos-');

    if (isSimulated) {
      dismissedIncidentIdsRef.current.add(targetId);
      setResolveError(null);
      setActiveIncident(null);
      return;
    }

    setIsResolvingIncident(true);
    setResolveError(null);

    try {
      const requestInit: RequestInit = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...AuthService.getAuthHeaders(),
        },
        body: JSON.stringify({ resolutionNotes: 'Resolved by Fleet Authority in Control Tower' }),
      };

      const primaryUrl = isSseDerived
        ? ENDPOINTS.SOS_BUS_RESOLVE(busId)
        : ENDPOINTS.SOS_RESOLVE(targetId);

      let res = await fetch(primaryUrl, requestInit);

      if (res.status === 401 || res.status === 403) {
        AuthService.notifyAuthExpired();
        return;
      }

      // If incident UUID was already retired/missing, also clear bus-level EMERGENCY state
      if (!isSseDerived && res.status === 404) {
        res = await fetch(ENDPOINTS.SOS_BUS_RESOLVE(busId), requestInit);
        if (res.status === 401 || res.status === 403) {
          AuthService.notifyAuthExpired();
          return;
        }
      }

      if (!res.ok && res.status !== 404) {
        const errBody = await res.json().catch(() => null);
        setResolveError(errBody?.message || `Unable to resolve SOS on server (${res.status}). Retry.`);
        return;
      }

      dismissedIncidentIdsRef.current.add(targetId);
      dismissedIncidentIdsRef.current.add(`sos-${busId}`);
      dismissedSosBusesRef.current.add(busId);
      setActiveIncident(null);
    } catch {
      setResolveError('Network error while resolving SOS. Please retry.');
    } finally {
      setIsResolvingIncident(false);
    }
  };

  const handleLogout = () => {
    AuthService.clearSession();
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none bg-[#090d14] text-slate-100 font-sans flex">
      {/* 1. Left 360px Control Tower Sidebar */}
      <aside
        className={`relative z-20 h-full border-r border-slate-800 bg-[#101622] flex flex-col transition-[width,transform] duration-200 ease-out ${
          sidebarOpen ? 'w-[360px] translate-x-0' : '-translate-x-[360px] w-0 overflow-hidden border-r-0'
        }`}
      >
        {/* Sidebar Header & Navigation */}
        <div className="p-4 border-b border-slate-800 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#161e2e] border border-slate-800 flex items-center justify-center text-blue-400 shrink-0">
                <Compass className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-semibold tracking-tight text-slate-50 truncate">
                  Control Tower
                </h1>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isConnected ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  />
                  <span className="truncate">
                    {isConnected
                      ? latencyMs != null
                        ? `Live · ${latencyMs} ms`
                        : 'Live telemetry'
                      : 'Connecting...'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="w-8 h-8 rounded-lg bg-[#161e2e] hover:bg-slate-800 text-slate-400 hover:text-slate-100 border border-slate-800 transition-colors duration-150 flex items-center justify-center cursor-pointer"
                title="Open live student map"
                aria-label="Open live student map"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-8 h-8 rounded-lg bg-[#161e2e] hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 border border-slate-800 hover:border-rose-500/30 transition-colors duration-150 flex items-center justify-center cursor-pointer"
                title="Sign out"
                aria-label="Sign out of Control Tower"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => navigate('/admin/buses')}
              className="h-8 px-3 rounded-lg bg-[#161e2e] hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-800 text-xs font-medium transition-colors duration-150 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Bus className="w-3.5 h-3.5 text-blue-400" />
              <span>Fleet Manager</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/route-studio')}
              className="h-8 px-3 rounded-lg bg-[#161e2e] hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-800 text-xs font-medium transition-colors duration-150 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RouteIcon className="w-3.5 h-3.5 text-blue-400" />
              <span>Route Studio</span>
            </button>
          </div>
        </div>

        {/* Search & Unified Status Filter Badges */}
        <div className="p-3.5 space-y-2.5 border-b border-slate-800 bg-[#0d121c]/60 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search plate, bus ID, or route..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 pl-9 pr-8 text-xs rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors duration-150"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear vehicle search"
                className="w-6 h-6 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer transition-colors duration-150"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {([
              { key: 'ALL', label: 'All', count: metrics.total },
              { key: 'NOMINAL', label: 'Active', count: metrics.nominal },
              { key: 'DETOUR', label: 'Detour', count: metrics.detour },
              { key: 'DELAYED', label: 'Stale', count: metrics.delayed },
              { key: 'EMERGENCY', label: 'SOS', count: metrics.emergency },
            ] as const).map((tab) => {
              const active = statusFilter === tab.key;
              const isSosAlert = tab.key === 'EMERGENCY' && tab.count > 0 && !active;
              return (
                <button
                  type="button"
                  key={tab.key}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                    active
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : isSosAlert
                      ? 'bg-rose-500/10 border-rose-500/35 text-rose-300 hover:bg-rose-500/15'
                      : 'bg-[#161e2e] border-slate-800 text-slate-400 hover:text-slate-100 hover:border-slate-700'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1 rounded text-[10px] tabular-nums leading-tight ${
                      active
                        ? 'bg-blue-500/50 text-white'
                        : isSosAlert
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-[#090d14] text-slate-300'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Vehicle Roster List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2">
          {!isConnected && vehicles.length === 0 ? (
            <SidebarSkeleton count={5} />
          ) : filteredVehicles.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-xs space-y-2.5">
              <p>
                {vehicles.length === 0
                  ? 'Waiting for active vehicle telemetry...'
                  : 'No vehicles match this filter.'}
              </p>
              {vehicles.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('ALL');
                  }}
                  className="h-8 px-3 rounded-lg bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 cursor-pointer transition-colors duration-150"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            filteredVehicles.map((bus) => {
              const isSelected = bus.busId === selectedBusId;
              const isIncidentBus = bus.busId === activeIncident?.busId;
              const capacity = bus.capacity || 55;
              const hasPassengerCount = typeof bus.passengerCount === 'number';
              const occPct = hasPassengerCount
                ? Math.round(((bus.passengerCount ?? 0) / capacity) * 100)
                : null;
              const isDetour = bus.status === 'DETOUR' || Boolean(bus.isOffRoute || bus.progress?.isOffRoute);
              const isSos = isIncidentBus || bus.status === 'SOS';
              const isDelayed = !isSos && !isDetour && bus.status === 'DELAYED';

              return (
                <button
                  type="button"
                  key={bus.busId}
                  onClick={() => flyToBus(bus.busId)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors duration-150 cursor-pointer ${
                    isIncidentBus
                      ? 'bg-rose-500/10 border-rose-500/50 text-slate-100'
                      : isSelected
                      ? 'bg-blue-500/10 border-blue-500/50 text-slate-100'
                      : 'bg-[#161e2e] border-slate-800 hover:border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Bus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {bus.plateNumber || `BUS-${bus.busId.slice(0, 4).toUpperCase()}`}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {bus.isDelegated && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-500/12 text-sky-300 border border-sky-500/25">
                          Relief
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded border inline-flex items-center gap-1.5 ${
                          isSos
                            ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                            : isDetour || isDelayed
                            ? 'bg-amber-500/12 text-amber-400 border-amber-500/25'
                            : 'bg-emerald-500/12 text-emerald-400 border-emerald-500/25'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSos
                              ? 'bg-rose-400'
                              : isDetour || isDelayed
                              ? 'bg-amber-400'
                              : 'bg-emerald-400'
                          }`}
                        />
                        {isSos ? 'SOS' : isDetour ? 'Detour' : isDelayed ? 'Stale' : 'Active'}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-400 truncate mb-2">
                    {bus.routeName || 'Campus Corridor'}
                  </p>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                    <span className="flex items-center gap-1">
                      <Gauge className="w-3 h-3 text-slate-500" />
                      {Math.round(bus.speed ?? 0)} km/h
                    </span>
                    <span className="flex items-center gap-1">
                      <Users className="w-3 h-3 text-slate-500" />
                      {hasPassengerCount ? `${bus.passengerCount}/${capacity} (${occPct}%)` : `${capacity} seats`}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Sidebar Footer Drill Action */}
        <div className="p-3 border-t border-slate-800 bg-[#0d121c]/80">
          {activeIncident?.isSimulated ? (
            <button
              type="button"
              onClick={handleResolveIncident}
              className="w-full h-9 px-3 rounded-lg bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/40 text-rose-300 font-medium text-xs flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>End simulated drill</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleTriggerTestIncident}
              className="w-full h-9 px-3 rounded-lg bg-[#161e2e] hover:bg-rose-500/12 border border-slate-800 hover:border-rose-500/40 text-slate-300 hover:text-rose-300 font-medium text-xs flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5 text-rose-400" />
              <span>Simulate SOS drill</span>
            </button>
          )}
        </div>
      </aside>

      {/* 2. Main Map Viewport & Dispatch Overlays */}
      <main className="relative flex-1 h-full overflow-hidden">
        <button
          type="button"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="absolute top-4 left-4 z-10 w-9 h-9 rounded-lg bg-[#101622] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 shadow-lg flex items-center justify-center cursor-pointer transition-colors duration-150"
          title={sidebarOpen ? 'Hide roster sidebar' : 'Show roster sidebar'}
          aria-label={sidebarOpen ? 'Hide roster sidebar' : 'Show roster sidebar'}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>

        {/* Active SOS Incident Banner */}
        {activeIncident && (
          <div className="absolute top-4 left-16 right-4 z-10 max-w-2xl mx-auto rounded-xl bg-[#101622]/95 border border-rose-500/50 p-3.5 shadow-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-semibold text-slate-50 truncate">
                    {activeIncident.isSimulated ? 'SOS drill simulation' : 'SOS incident'} · {activeIncident.plateNumber}
                  </h2>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-300">
                    {activeIncident.isSimulated
                      ? 'Drill only'
                      : activeIncident.status === 'DISPATCHED'
                      ? 'Relief dispatched'
                      : 'Open'}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  {activeIncident.reason.replace(/_/g, ' ').toLowerCase()} · {activeIncident.passengerCount} onboard ·{' '}
                  <span className="font-semibold tabular-nums text-slate-200">
                    {formatTimer(elapsedSeconds)}
                  </span>
                </p>
                {resolveError && (
                  <p className="text-[11px] text-rose-300 mt-1 truncate">{resolveError}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={flyToIncident}
                className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white transition-colors duration-150 cursor-pointer"
              >
                Locate
              </button>
              <button
                type="button"
                onClick={handleResolveIncident}
                disabled={isResolvingIncident}
                className="h-8 px-3 rounded-lg bg-[#161e2e] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors duration-150 cursor-pointer disabled:opacity-50"
              >
                {isResolvingIncident ? 'Resolving...' : 'Resolve'}
              </button>
            </div>
          </div>
        )}

        {/* Map Container */}
        <div ref={mapContainerRef} className="w-full h-full bg-[#090d14]" />
        {!mapLoaded && <MapCanvasLoader label="Initializing Control Tower map..." />}

        {/* Floating Map Zoom & Reset Stack */}
        <div className="absolute right-4 bottom-6 z-10">
          <div className="p-1 rounded-xl border border-slate-800 bg-[#101622] shadow-xl flex flex-col gap-1 text-slate-300">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              className="w-8 h-8 rounded-lg hover:bg-[#161e2e] hover:text-white transition-colors duration-150 flex items-center justify-center cursor-pointer"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              className="w-8 h-8 rounded-lg hover:bg-[#161e2e] hover:text-white transition-colors duration-150 flex items-center justify-center cursor-pointer"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                mapRef.current?.flyTo({
                  center: [83.4215, 17.9045],
                  zoom: 12.8,
                  pitch: 25,
                  essential: true,
                });
              }}
              className="w-8 h-8 rounded-lg hover:bg-[#161e2e] hover:text-white transition-colors duration-150 flex items-center justify-center cursor-pointer"
              title="Reset campus view"
              aria-label="Reset campus view"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Selected Vehicle Quick Inspector (when no SOS drawer is active) */}
        {selectedVehicle && (!activeIncident || activeIncident.status === 'RESOLVED') && (
          <div className="absolute left-4 bottom-6 z-10 w-72 max-w-[calc(100%-5rem)] rounded-xl bg-[#101622]/95 border border-slate-800 p-3.5 shadow-xl space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-100 truncate">
                  {selectedVehicle.plateNumber || selectedVehicle.busId}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {selectedVehicle.routeName || 'Campus Corridor'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBusId(null)}
                aria-label="Close vehicle inspector"
                className="w-6 h-6 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer transition-colors duration-150"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-300 tabular-nums pt-2 border-t border-slate-800/80">
              <span className="flex items-center gap-1">
                <Gauge className="w-3.5 h-3.5 text-blue-400" />
                {Math.round(selectedVehicle.speed ?? 0)} km/h
              </span>
              <span className="flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                {typeof selectedVehicle.passengerCount === 'number'
                  ? `${selectedVehicle.passengerCount}/${selectedVehicle.capacity || 55}`
                  : `${selectedVehicle.capacity || 55} seats`}
              </span>
            </div>

            {(selectedVehicle.isOffRoute || selectedVehicle.progress?.isOffRoute) && (
              <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-300 tabular-nums">
                Off corridor
                {typeof selectedVehicle.deviationMeters === 'number'
                  ? ` · ${Math.round(selectedVehicle.deviationMeters)} m`
                  : ''}
              </div>
            )}

            {selectedVehicle.driverName && (
              <div className="flex items-center justify-between gap-2 text-[11px] pt-1">
                <span className="text-slate-400 truncate">
                  Driver: <span className="text-slate-200 font-medium">{selectedVehicle.driverName}</span>
                </span>
                {selectedVehicle.driverPhone && (
                  <a
                    href={`tel:${selectedVehicle.driverPhone}`}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-blue-400 font-medium shrink-0"
                  >
                    <Phone className="w-3 h-3" />
                    <span>Call</span>
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {/* 3. Incident Relief Dispatch Drawer */}
        {activeIncident && activeIncident.status !== 'RESOLVED' && (
          <div className="absolute left-4 right-16 md:right-4 bottom-6 max-w-xl mx-auto z-10 rounded-2xl bg-[#101622]/95 border border-slate-800 p-4 shadow-2xl">
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                <h3 className="text-xs font-semibold text-slate-100">
                  Nearby relief vehicles (within 5 km)
                </h3>
              </div>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {candidateReliefBuses.length} {candidateReliefBuses.length === 1 ? 'bus' : 'buses'} found
              </span>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {candidateReliefBuses.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  No active vehicles detected within the 5 km perimeter.
                </div>
              ) : (
                candidateReliefBuses.map((candidate) => {
                  const isDispatched = activeIncident.dispatchedReliefBusId === candidate.busId;

                  return (
                    <div
                      key={candidate.busId}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-colors duration-150 ${
                        isDispatched
                          ? 'bg-blue-500/10 border-blue-500/40 text-slate-100'
                          : 'bg-[#161e2e] border-slate-800 text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap tabular-nums">
                          <span className="text-xs font-semibold text-slate-100">{candidate.plateNumber}</span>
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            {candidate.distanceKm} km
                          </span>
                          <span className="text-[11px] text-blue-400 font-medium">
                            ~{candidate.etaMinutes} min ETA
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 truncate tabular-nums">
                          {candidate.routeName} · {candidate.vacantSeats} vacant seats
                        </p>
                      </div>

                      {isDispatched ? (
                        <div className="flex items-center gap-1.5 px-3 h-8 rounded-lg bg-blue-500/15 text-blue-400 border border-blue-500/30 text-xs font-medium shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Dispatched</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleAuthorizeDiversion(candidate.busId)}
                          disabled={isDispatching}
                          className="px-3 h-8 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors duration-150 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>Dispatch relief</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {activeIncident.notes && (
              <p className="text-[11px] text-slate-400 mt-3 pt-2.5 border-t border-slate-800">
                Note: {activeIncident.notes}
              </p>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default ControlTower;
