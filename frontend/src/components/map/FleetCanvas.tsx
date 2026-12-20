import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { AlertCircle, Locate, Plus, Minus, RotateCcw, X } from 'lucide-react';
import { ThinkingOrb } from 'thinking-orbs';
import { VehicleRouteProgress } from '../../types/route';
import { ensureBusArrowImage, registerBusArrowIcons, withBusMarkerVisuals } from '../../utils/busMarker';

export interface VehicleFeatureProperties {
  busId: string;
  plateNumber: string;
  routeId: string;
  routeName?: string;
  speed: number;
  heading: number;
  status: 'ACTIVE' | 'DELAYED' | 'SOS' | 'OFF_DUTY' | 'DETOUR';
  passengerCount?: number;
  capacity?: number;
  lastPing: string;
  lastSeen?: number | string;
  progress?: VehicleRouteProgress;
  isDelegated?: boolean;
  delegateName?: string;
  delegatePhone?: string;
  driverName?: string;
  driverPhone?: string;
  isOffRoute?: boolean;
  deviationMeters?: number;
}

export interface FleetCanvasProps {
  geoJsonData?: GeoJSON.FeatureCollection<GeoJSON.Point, VehicleFeatureProperties>;
  onVehicleSelect?: (vehicle: VehicleFeatureProperties | null) => void;
  selectedBusId?: string | null;
  center?: [number, number];
  zoom?: number;
  latencyMs?: number | null;
  streamStatus?: string;
  theme?: 'dark' | 'light';
  hideControls?: boolean;
  recenterTrigger?: number;
  onRecenter?: () => void;
  onLocationNotice?: (notice: string | null) => void;
}

// ANITS Campus Tagarapuvalasa / Visakhapatnam Default Center
const DEFAULT_CENTER: [number, number] = [83.4215, 17.9045];
const DEFAULT_ZOOM = 13;

const getCachedCenter = (): [number, number] => {
  try {
    const saved = localStorage.getItem('ats_last_coords');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length === 2 && typeof parsed[0] === 'number') {
        return parsed as [number, number];
      }
    }
  } catch {}
  return DEFAULT_CENTER;
};

const getCachedUserCoords = (): [number, number] | null => {
  try {
    const saved = localStorage.getItem('ats_last_coords');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length === 2 && typeof parsed[0] === 'number') {
        return parsed as [number, number];
      }
    }
  } catch {}
  return null;
};

const DARK_MATTER_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const VOYAGER_STYLE = 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';

export const FleetCanvas: React.FC<FleetCanvasProps> = ({
  geoJsonData,
  onVehicleSelect,
  selectedBusId,
  center = getCachedCenter(),
  zoom = DEFAULT_ZOOM,
  theme = 'dark',
  hideControls = false,
  recenterTrigger,
  onRecenter,
  onLocationNotice,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(getCachedUserCoords);
  const userLocationRef = useRef<[number, number] | null>(userLocation);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const hasUserMovedRef = useRef<boolean>(false);
  const hasAutoFocusedFleetRef = useRef<boolean>(false);
  const prevSelectedBusRef = useRef<string | null | undefined>(selectedBusId);
  const prevRecenterTriggerRef = useRef<number | undefined>(recenterTrigger);
  const themeRef = useRef<'dark' | 'light'>(theme);
  themeRef.current = theme;
  const geoJsonRef = useRef(geoJsonData);
  geoJsonRef.current = geoJsonData;
  const selectedBusIdRef = useRef<string | null | undefined>(selectedBusId);
  selectedBusIdRef.current = selectedBusId;
  const onVehicleSelectRef = useRef(onVehicleSelect);
  onVehicleSelectRef.current = onVehicleSelect;
  const layerEventsBoundRef = useRef<boolean>(false);
  const appliedStyleThemeRef = useRef<'dark' | 'light' | null>(null);

  const focusFleetOnMap = (
    map: maplibregl.Map,
    features: GeoJSON.Feature<GeoJSON.Point, VehicleFeatureProperties>[]
  ) => {
    if (features.length === 0) return;
    if (features.length === 1) {
      const busCoords = features[0]!.geometry.coordinates as [number, number];
      const userCoords = userLocationRef.current;
      if (userCoords) {
        const dLng = Math.abs(busCoords[0] - userCoords[0]);
        const dLat = Math.abs(busCoords[1] - userCoords[1]);
        // Fit both user and bus when within ~30km; otherwise focus directly on the bus
        if (dLng < 0.3 && dLat < 0.3) {
          const bounds = new maplibregl.LngLatBounds(userCoords, userCoords).extend(busCoords);
          map.fitBounds(bounds, { padding: 90, maxZoom: 14.5, duration: 900 });
          return;
        }
      }
      map.flyTo({ center: busCoords, zoom: 14, pitch: 25, speed: 1.2 });
      return;
    }

    const bounds = new maplibregl.LngLatBounds();
    for (const f of features) {
      bounds.extend(f.geometry.coordinates as [number, number]);
    }
    map.fitBounds(bounds, { padding: 80, maxZoom: 14, duration: 900 });
  };

  const showLocationNotice = (msg: string | null) => {
    setLocationNotice(msg);
    if (onLocationNotice) onLocationNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    if (msg) {
      noticeTimerRef.current = window.setTimeout(() => {
        setLocationNotice(null);
        if (onLocationNotice) onLocationNotice(null);
      }, 6000);
    }
  };

  // Helper to attach WebGL sources & layers onto map style load
  const attachMapLayers = (map: maplibregl.Map, currentTheme: 'dark' | 'light') => {
    registerBusArrowIcons(map, currentTheme);

    const latestGeoJson = geoJsonRef.current;
    const visualData: GeoJSON.FeatureCollection = latestGeoJson
      ? withBusMarkerVisuals(latestGeoJson)
      : { type: 'FeatureCollection', features: [] };
    const activeBusId = selectedBusIdRef.current || '';

    // 1. Buses GeoJSON Source
    const existingSource = map.getSource('buses-source') as maplibregl.GeoJSONSource | undefined;
    if (!existingSource) {
      map.addSource('buses-source', {
        type: 'geojson',
        data: visualData,
      });
    } else {
      existingSource.setData(visualData);
    }

    // 2. Subtle Under-Glow Ring (Highlights selected bus & status)
    if (!map.getLayer('buses-glow-layer')) {
      map.addLayer({
        id: 'buses-glow-layer',
        type: 'circle',
        source: 'buses-source',
        paint: {
          'circle-radius': [
            'case',
            ['==', ['get', 'busId'], activeBusId],
            18,
            11,
          ],
          'circle-color': ['coalesce', ['get', 'busColor'], '#2563eb'],
          'circle-opacity': [
            'case',
            ['==', ['get', 'busId'], activeBusId],
            0.28,
            0.14,
          ],
          'circle-blur': 0.7,
        },
      });
    }

    // 3. Buses Directional Arrow Layer (Rotated by live heading / movement bearing)
    if (!map.getLayer('buses-arrow-layer')) {
      map.addLayer({
        id: 'buses-arrow-layer',
        type: 'symbol',
        source: 'buses-source',
        layout: {
          'icon-image': ['coalesce', ['get', 'arrowIcon'], 'bus-arrow-0'],
          'icon-size': [
            'case',
            ['==', ['get', 'busId'], activeBusId],
            1.15,
            0.88,
          ],
          'icon-rotate': ['coalesce', ['get', 'heading'], 0],
          'icon-rotation-alignment': 'map',
          'icon-pitch-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
    }

    if (!layerEventsBoundRef.current) {
      layerEventsBoundRef.current = true;
      map.on('click', 'buses-arrow-layer', (e) => {
        if (e.features && e.features.length > 0) {
          const props = e.features[0].properties as VehicleFeatureProperties;
          onVehicleSelectRef.current?.(props);
        }
      });

      map.on('mouseenter', 'buses-arrow-layer', () => {
        map.getCanvas().style.cursor = 'pointer';
      });

      map.on('mouseleave', 'buses-arrow-layer', () => {
        map.getCanvas().style.cursor = '';
      });
    }

    // 4. Buses Label Layer
    if (!map.getLayer('buses-label-layer')) {
      map.addLayer({
        id: 'buses-label-layer',
        type: 'symbol',
        source: 'buses-source',
        layout: {
          'text-field': ['coalesce', ['get', 'plateNumber'], ['get', 'busNumber'], 'BUS'],
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
          'text-size': 11,
          'text-offset': [0, 1.55],
          'text-anchor': 'top',
          'text-optional': true,
          'text-allow-overlap': false,
          'text-ignore-placement': false,
        },
        paint: {
          'text-color': currentTheme === 'dark' ? '#f4f4f5' : '#09090b',
          'text-halo-color': currentTheme === 'dark' ? '#09090b' : '#ffffff',
          'text-halo-width': 2,
        },
      });
    }
  };

  // Initialize MapLibre GL instance
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    try {
      const initialStyle = theme === 'dark' ? DARK_MATTER_STYLE : VOYAGER_STYLE;
      const map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: initialStyle,
        center: center,
        zoom: zoom,
        pitch: 30,
        bearing: 0,
        attributionControl: false,
      });

      // Compact attribution control
      map.addControl(
        new maplibregl.AttributionControl({
          compact: true,
          customAttribution: '© OpenStreetMap contributors © CARTO',
        }),
        'bottom-left'
      );

      map.on('styleimagemissing', (e) => {
        ensureBusArrowImage(map, e.id, themeRef.current);
      });

      map.on('load', () => {
        appliedStyleThemeRef.current = themeRef.current;
        attachMapLayers(map, themeRef.current);
        mapRef.current = map;
        setIsLoaded(true);

        // Auto-request HTML5 Geolocation on initial map load & fly to user coordinates
        detectUserLocation(map, true);
      });

      map.on('dragstart', (e) => {
        if ((e as any).originalEvent) hasUserMovedRef.current = true;
      });
      map.on('zoomstart', (e) => {
        if ((e as any).originalEvent) hasUserMovedRef.current = true;
      });

      map.on('error', (e) => {
        console.warn('MapLibre WebGL Layer Error:', e);
      });
    } catch (err) {
      setMapError(err instanceof Error ? err.message : 'Failed to initialize MapLibre WebGL canvas');
    }

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // Handle Dynamic Theme Switching on Map Engine
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isLoaded) return;
    if (appliedStyleThemeRef.current === theme) return;

    appliedStyleThemeRef.current = theme;
    const targetStyle = theme === 'dark' ? DARK_MATTER_STYLE : VOYAGER_STYLE;
    let cancelled = false;

    const rehydrate = () => {
      if (cancelled || !mapRef.current) return;
      try {
        attachMapLayers(mapRef.current, theme);
      } catch {
        // Style JSON may still be parsing on an intermediate styledata tick; style.load/idle will retry
      }
    };

    const onIdleSafetyCheck = () => {
      if (cancelled || !mapRef.current) return;
      if (!mapRef.current.getSource('buses-source') || !mapRef.current.getLayer('buses-arrow-layer')) {
        rehydrate();
      }
    };

    map.on('style.load', rehydrate);
    map.on('idle', onIdleSafetyCheck);
    map.setStyle(targetStyle, { diff: false });

    return () => {
      cancelled = true;
      map.off('style.load', rehydrate);
      map.off('idle', onIdleSafetyCheck);
    };
  }, [theme, isLoaded]);

  // HTML5 Client-Side Geolocation Handler
  const detectUserLocation = (mapInstance?: maplibregl.Map | null, flyTo = true, isManual = false) => {
    const targetMap = mapInstance || mapRef.current;
    if (!navigator.geolocation) {
      if (isManual) showLocationNotice('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { longitude, latitude } = position.coords;
        const coords: [number, number] = [longitude, latitude];
        userLocationRef.current = coords;
        setUserLocation(coords);
        setIsLocating(false);
        setLocationNotice(null);
        try {
          localStorage.setItem('ats_last_coords', JSON.stringify(coords));
        } catch {}

        if (targetMap) {

          if (flyTo && (isManual || (!selectedBusId && !hasAutoFocusedFleetRef.current))) {
            targetMap.flyTo({
              center: coords,
              zoom: 15,
              pitch: 25,
              speed: 1.2,
              curve: 1.2,
            });
          }
        }
      },
      (error) => {
        setIsLocating(false);
        if (error.code === 1) { // PERMISSION_DENIED
          showLocationNotice('Location access blocked. Tap the 🔒 icon in your browser address bar to allow location.');
          const cached = getCachedUserCoords();
          if (cached && targetMap && flyTo) {
            targetMap.flyTo({ center: cached, zoom: 14.5, pitch: 25, speed: 1.2 });
          }
        } else if (isManual) {
          showLocationNotice('Unable to acquire GPS fix. Try again in an open area.');
        } else {
          console.info('HTML5 Geolocation fallback:', error.message);
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: isManual ? 0 : 30000 }
    );
  };

  // Listen to browser permission state changes in real time
  useEffect(() => {
    if (!navigator.permissions) return;
    let permStatus: PermissionStatus | null = null;
    navigator.permissions.query({ name: 'geolocation' }).then((status) => {
      permStatus = status;
      const onChange = () => {
        if (status.state === 'granted') {
          setLocationNotice(null);
          detectUserLocation(mapRef.current, true, true);
        }
      };
      status.addEventListener('change', onChange);
    }).catch(() => {});

    return () => {
      if (permStatus) {
        permStatus.onchange = null;
      }
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  // Sync GeoJSON updates without re-instantiating WebGL map instance
  useEffect(() => {
    if (!mapRef.current || !isLoaded) return;
    const source = mapRef.current.getSource('buses-source') as maplibregl.GeoJSONSource;
    if (source && geoJsonData) {
      source.setData(withBusMarkerVisuals(geoJsonData));

      // Bring active fleet into view on first arrival unless user already selected a bus or panned
      if (
        !selectedBusId &&
        !hasUserMovedRef.current &&
        !hasAutoFocusedFleetRef.current &&
        geoJsonData.features.length > 0
      ) {
        hasAutoFocusedFleetRef.current = true;
        focusFleetOnMap(mapRef.current, geoJsonData.features);
      }
    }
  }, [geoJsonData, isLoaded]);


  // Update selection highlight dynamically
  useEffect(() => {
    if (!mapRef.current || !isLoaded) return;
    const busId = selectedBusId || '';
    if (mapRef.current.getLayer('buses-arrow-layer')) {
      mapRef.current.setLayoutProperty('buses-arrow-layer', 'icon-size', [
        'case',
        ['==', ['get', 'busId'], busId],
        1.15,
        0.88,
      ]);
    }
    if (mapRef.current.getLayer('buses-glow-layer')) {
      mapRef.current.setPaintProperty('buses-glow-layer', 'circle-radius', [
        'case',
        ['==', ['get', 'busId'], busId],
        18,
        11,
      ]);
      mapRef.current.setPaintProperty('buses-glow-layer', 'circle-opacity', [
        'case',
        ['==', ['get', 'busId'], busId],
        0.28,
        0.14,
      ]);
    }
  }, [selectedBusId, isLoaded]);

  // Smooth camera fly-to when selectedBusId or recenterTrigger explicitly updates
  useEffect(() => {
    const prevSelected = prevSelectedBusRef.current;
    const prevRecenter = prevRecenterTriggerRef.current;
    prevSelectedBusRef.current = selectedBusId;
    prevRecenterTriggerRef.current = recenterTrigger;

    if (!mapRef.current || !isLoaded) return;

    if (selectedBusId) {
      const feature = geoJsonData?.features.find((f) => f.properties.busId === selectedBusId);
      if (feature) {
        const coords = feature.geometry.coordinates as [number, number];
        mapRef.current.flyTo({
          center: coords,
          zoom: 15.5,
          pitch: 35,
          speed: 1.2,
          curve: 1.2,
        });
      }
    } else if (prevSelected || prevRecenter !== recenterTrigger) {
      if (geoJsonData && geoJsonData.features.length > 0) {
        focusFleetOnMap(mapRef.current, geoJsonData.features);
      } else {
        mapRef.current.flyTo({
          center: center,
          zoom: zoom,
          pitch: 25,
          speed: 1.0,
          curve: 1.2,
        });
      }
    }
  }, [selectedBusId, recenterTrigger, isLoaded]);

  const handleLocateClick = () => {
    const known = userLocationRef.current || userLocation || getCachedUserCoords();
    if (known && mapRef.current) {
      // Instant snap/fly back to known pin when zoomed away
      mapRef.current.flyTo({
        center: known,
        zoom: 15,
        pitch: 25,
        speed: 1.3,
        curve: 1.2,
      });
      // Concurrently poll fresh high-accuracy GPS in background with maximumAge: 0
      detectUserLocation(mapRef.current, false, true);
    } else {
      detectUserLocation(mapRef.current, true, true);
    }
  };

  const handleRecenterClick = () => {
    if (onRecenter) {
      onRecenter();
      return;
    }
    if (selectedBusId && geoJsonData) {
      const selectedFeature = geoJsonData.features.find(
        (f) => f.properties.busId === selectedBusId
      );
      if (selectedFeature && selectedFeature.geometry.type === 'Point' && mapRef.current) {
        mapRef.current.flyTo({
          center: selectedFeature.geometry.coordinates as [number, number],
          zoom: 15.5,
          pitch: 35,
          bearing: selectedFeature.properties.heading || 0,
          speed: 1.2,
          curve: 1.4,
          essential: true,
        });
        return;
      }
    }
    if (geoJsonData && geoJsonData.features.length > 0 && mapRef.current) {
      focusFleetOnMap(mapRef.current, geoJsonData.features);
    } else if (userLocation && mapRef.current) {
      mapRef.current.flyTo({
        center: userLocation,
        zoom: 14.5,
        pitch: 25,
        speed: 1.2,
      });
    } else if (mapRef.current) {
      mapRef.current.flyTo({
        center: DEFAULT_CENTER,
        zoom: DEFAULT_ZOOM,
        pitch: 30,
        bearing: 0,
        speed: 1.2,
      });
    }
  };

  return (
    <div className="relative w-full h-full min-h-[500px] overflow-hidden bg-theme-canvas">
      {/* Map Container */}
      <div ref={mapContainerRef} className="w-full h-full absolute inset-0" />

      {/* Loading Overlay with ThinkingOrb (solving state) */}
      {!isLoaded && !mapError && (
        <div className="absolute inset-0 flex items-center justify-center z-20 backdrop-blur-md bg-theme-canvas/85">
          <div className="flex flex-col items-center gap-3">
            <ThinkingOrb
              state="solving"
              size={64}
              theme={theme === 'light' ? 'light' : 'dark'}
              color="#f59e0b"
            />
            <p className="text-xs font-semibold text-theme-main mt-1">
              Loading live fleet map...
            </p>
            <span className="text-[11px] text-theme-muted">
              Connecting telemetry updates
            </span>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {mapError && (
        <div className="absolute top-4 left-4 right-4 z-30 glass-panel p-4 rounded-xl border border-status-sos/40 flex items-center gap-3 text-status-sos">
          <AlertCircle className="w-5 h-5 shrink-0 text-status-sos" />
          <p className="text-xs font-mono font-bold">{mapError}</p>
        </div>
      )}

      {/* Location Permission Guidance Toast (Rendered locally if onLocationNotice not wired) */}
      {!onLocationNotice && locationNotice && (
        <div
          className="fixed left-3.5 right-3.5 max-w-md mx-auto z-50 p-3.5 rounded-2xl border border-amber-500/40 bg-theme-card/90 dark:bg-amber-950/70 backdrop-blur-2xl shadow-[0_8px_30px_rgba(245,158,11,0.2)] flex items-center gap-3 text-amber-500 dark:text-amber-400 select-none animate-in fade-in slide-in-from-top-3 duration-200"
          style={{ top: 'calc(max(env(safe-area-inset-top, 0px), 0.75rem) + 4.5rem)' }}
        >
          <div className="p-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 shrink-0">
            <AlertCircle className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          </div>
          <p className="text-xs font-sans font-medium text-theme-main flex-1 leading-snug">
            {locationNotice}
          </p>
          <button
            onClick={() => showLocationNotice(null)}
            className="text-theme-muted hover:text-theme-main p-1.5 rounded-lg hover:bg-theme-hover transition-colors cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Floating Map Action Controls Stack (Repositioned away from Header & Nav) */}
      {!hideControls && (
        <div
          className="fixed right-3.5 z-20 flex flex-col items-center gap-2 pointer-events-auto select-none transition-all duration-300"
          style={{
            bottom: selectedBusId
              ? 'calc(max(env(safe-area-inset-bottom, 0px), 0.5rem) + 14.5rem)'
              : 'calc(max(env(safe-area-inset-bottom, 0px), 0.5rem) + 5rem)',
          }}
        >
          {/* Recenter Button */}
          <button
            onClick={handleRecenterClick}
            title={selectedBusId ? 'Recenter on Selected Bus' : 'Recenter Map'}
            aria-label={selectedBusId ? 'Recenter on Selected Bus' : 'Recenter Map'}
            className="flex items-center justify-center w-11 h-11 rounded-2xl glass-panel text-theme-main hover:text-amber-500 hover:bg-theme-hover border border-theme-border shadow-lg backdrop-blur-xl transition-all active:scale-95 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          </button>

          {/* GPS Locate Button */}
          <button
            onClick={handleLocateClick}
            title="Center on My Location (GPS)"
            aria-label="Center on My Location (GPS)"
            className={`flex items-center justify-center w-11 h-11 rounded-2xl glass-panel transition-all active:scale-95 cursor-pointer shadow-lg backdrop-blur-xl border border-theme-border ${
              isLocating
                ? 'text-amber-500 animate-pulse border-amber-500/50'
                : userLocation
                ? 'text-amber-500 border-amber-500/40 bg-amber-500/10'
                : 'text-theme-muted hover:text-amber-500 hover:bg-theme-hover'
            }`}
          >
            <Locate className="w-4 h-4" />
          </button>

          {/* Zoom In & Out Pill */}
          <div className="flex flex-col rounded-2xl glass-panel border border-theme-border shadow-lg backdrop-blur-xl overflow-hidden divide-y divide-theme-border/60">
            <button
              onClick={() => mapRef.current?.zoomIn({ duration: 250 })}
              title="Zoom In"
              aria-label="Zoom In"
              className="flex items-center justify-center w-11 h-11 text-theme-muted hover:text-theme-main hover:bg-theme-hover transition-all active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              onClick={() => mapRef.current?.zoomOut({ duration: 250 })}
              title="Zoom Out"
              aria-label="Zoom Out"
              className="flex items-center justify-center w-11 h-11 text-theme-muted hover:text-theme-main hover:bg-theme-hover transition-all active:scale-95 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default FleetCanvas;
