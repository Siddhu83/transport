import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import {
  ArrowLeft,
  Search,
  MapPin,
  Upload,
  Trash2,
  ChevronUp,
  ChevronDown,
  Check,
  AlertCircle,
  FileCode,
  Save,
  Route as RouteIcon,
  Loader2,
  Bus,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import { MapCanvasLoader } from '../../components/common/PageLoader';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { AuthService } from '../../services/AuthService';
import { ENDPOINTS } from '../../config/api';
import { FleetBusRecord } from '../../types/fleet';

interface StudioStop {
  id: string;
  stopId?: string;
  name: string;
  code?: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters: number;
}

interface SavedStopRecord {
  id: string;
  name: string;
  code: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters: number;
  sharedRoutesCount: number;
}

interface GeocodingResult {
  display_name: string;
  lat: string;
  lon: string;
}

export const RouteStudio: React.FC = () => {
  const navigate = useNavigate();

  useDocumentTitle(
    'Route Studio',
    'Interactive corridor builder and Google My Maps KML/GPX fleet route importer.'
  );

  // Mode: 'STUDIO' (Pathway A: Interactive Map) or 'IMPORT' (Pathway C: KML/GPX)
  const [mode, setMode] = useState<'STUDIO' | 'IMPORT'>('STUDIO');

  // Route Metadata
  const [routeNumber, setRouteNumber] = useState<string>('R-105');
  const [routeName, setRouteName] = useState<string>('Campus Expressway');
  const [assignedBusId, setAssignedBusId] = useState<string>('');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [detailsOpen, setDetailsOpen] = useState<boolean>(true);
  const [availableBuses, setAvailableBuses] = useState<FleetBusRecord[]>([]);
  const [loadingBuses, setLoadingBuses] = useState<boolean>(true);
  const [savedStops, setSavedStops] = useState<SavedStopRecord[]>([]);

  const loadSavedStops = useCallback(async () => {
    try {
      const res = await fetch(ENDPOINTS.ROUTES_STOPS, {
        headers: AuthService.getAuthHeaders(),
      });
      if (res.ok) {
        const body = await res.json();
        setSavedStops(Array.isArray(body?.data) ? body.data : []);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadSavedStops();
  }, [loadSavedStops]);

  useEffect(() => {
    let active = true;
    const loadBuses = async () => {
      try {
        const res = await fetch(ENDPOINTS.BUSES_LIST, {
          headers: AuthService.getAuthHeaders(),
        });
        if (res.status === 401 || res.status === 403) {
          AuthService.notifyAuthExpired();
          return;
        }
        if (res.ok && active) {
          const body = await res.json();
          setAvailableBuses(body.buses || []);
        }
      } catch {
      } finally {
        if (active) setLoadingBuses(false);
      }
    };
    loadBuses();
    return () => {
      active = false;
    };
  }, []);

  // Stops State
  const [stops, setStops] = useState<StudioStop[]>([
    {
      id: 'stop-1',
      name: 'Campus Main Gate',
      latitude: 17.9045,
      longitude: 83.4215,
      geofenceRadiusMeters: 50,
    },
    {
      id: 'stop-2',
      name: 'Tagarapuvalasa Junction',
      latitude: 17.912,
      longitude: 83.428,
      geofenceRadiusMeters: 50,
    },
    {
      id: 'stop-3',
      name: 'Anandapuram Toll Gate',
      latitude: 17.925,
      longitude: 83.442,
      geofenceRadiusMeters: 50,
    },
  ]);

  // Road Polyline Coordinates
  const [polylineCoords, setPolylineCoords] = useState<[number, number][]>([]);
  const [isRouting, setIsRouting] = useState<boolean>(false);

  // Landmark Search
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);

  // File Upload State
  const [uploadedFile, setUploadedFile] = useState<{ name: string; content: string; type: 'kml' | 'gpx' } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Map Refs
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapLoaded, setMapLoaded] = useState<boolean>(false);

  // Initialize MapLibre Canvas
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
      center: [83.4215, 17.9045], // ANITS Campus Tagarapuvalasa
      zoom: 13,
      pitch: 20,
      attributionControl: false,
    });

    map.on('load', () => {
      // 1. Polyline Route Layer
      map.addSource('route-corridor', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'route-line-casing',
        type: 'line',
        source: 'route-corridor',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#1e3a8a',
          'line-width': 8,
          'line-opacity': 0.6,
        },
      });

      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route-corridor',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#3b82f6', // Royal Blue
          'line-width': 4,
          'line-opacity': 0.9,
        },
      });

      // 1.5 Reusable Saved Stops Layer (Emerald pins clickable to reuse existing stops)
      map.addSource('saved-stops-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'saved-stops-circle',
        type: 'circle',
        source: 'saved-stops-source',
        paint: {
          'circle-radius': 6,
          'circle-color': '#10b981',
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#090d14',
          'circle-opacity': 0.9,
        },
      });

      map.addLayer({
        id: 'saved-stops-label',
        type: 'symbol',
        source: 'saved-stops-source',
        minzoom: 12,
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 10,
          'text-offset': [0, 1.3],
          'text-anchor': 'top',
          'text-font': ['Open Sans Regular', 'Arial Unicode MS Regular'],
        },
        paint: {
          'text-color': '#6ee7b7',
          'text-halo-color': '#090d14',
          'text-halo-width': 1,
        },
      });

      map.on('mouseenter', 'saved-stops-circle', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'saved-stops-circle', () => {
        map.getCanvas().style.cursor = '';
      });

      // 2. Stops Geofence Layer
      map.addSource('stops-geofence', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'stops-glow',
        type: 'circle',
        source: 'stops-geofence',
        paint: {
          'circle-radius': 16,
          'circle-color': '#3b82f6',
          'circle-opacity': 0.25,
          'circle-blur': 0.8,
        },
      });

      map.addLayer({
        id: 'stops-circle',
        type: 'circle',
        source: 'stops-geofence',
        paint: {
          'circle-radius': 8,
          'circle-color': '#3b82f6',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });

      map.addLayer({
        id: 'stops-label',
        type: 'symbol',
        source: 'stops-geofence',
        layout: {
          'text-field': ['get', 'order'],
          'text-size': 11,
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#ffffff',
        },
      });

      mapRef.current = map;
      setMapLoaded(true);
    });

    // Interactive Map Click Handler: reuse existing saved stop pin if clicked, otherwise place new stop
    map.on('click', (e) => {
      const hitSaved = map.queryRenderedFeatures(e.point, { layers: ['saved-stops-circle'] });
      if (hitSaved.length > 0) {
        const props = hitSaved[0]!.properties as Record<string, unknown>;
        const existingStopId = typeof props?.id === 'string' ? props.id : undefined;
        if (existingStopId) {
          setStops((prev) => {
            if (prev.some((s) => s.stopId === existingStopId)) return prev;
            return [
              ...prev,
              {
                id: `stop-${Date.now().toString(36)}`,
                stopId: existingStopId,
                code: typeof props.code === 'string' ? props.code : undefined,
                name: typeof props.name === 'string' ? props.name : `Stop ${prev.length + 1}`,
                latitude: Number(props.latitude),
                longitude: Number(props.longitude),
                geofenceRadiusMeters: Number(props.geofenceRadiusMeters) || 50,
              },
            ];
          });
          return;
        }
      }

      const { lng, lat } = e.lngLat;
      setStops((prev) => [
        ...prev,
        {
          id: `stop-${Date.now().toString(36)}`,
          name: `Stop ${prev.length + 1}`,
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
          geofenceRadiusMeters: 50,
        },
      ]);
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Sync Road Polyline & Stop Layers to Map Canvas
  const updateMapLayers = useCallback(() => {
    if (!mapRef.current || !mapLoaded) return;

    // Update Saved Stops catalog pins (filter out stops already active in current corridor)
    const savedSource = mapRef.current.getSource('saved-stops-source') as maplibregl.GeoJSONSource | undefined;
    if (savedSource) {
      const activeStopIds = new Set(stops.map((s) => s.stopId).filter(Boolean));
      savedSource.setData({
        type: 'FeatureCollection',
        features: savedStops
          .filter((s) => !activeStopIds.has(s.id))
          .map((s) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [s.longitude, s.latitude] },
            properties: {
              id: s.id,
              name: s.name,
              code: s.code,
              latitude: s.latitude,
              longitude: s.longitude,
              geofenceRadiusMeters: s.geofenceRadiusMeters,
            },
          })),
      });
    }

    // Update Stops
    const stopsSource = mapRef.current.getSource('stops-geofence') as maplibregl.GeoJSONSource;
    if (stopsSource) {
      stopsSource.setData({
        type: 'FeatureCollection',
        features: stops.map((s, idx) => ({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [s.longitude, s.latitude],
          },
          properties: {
            id: s.id,
            name: s.name,
            order: (idx + 1).toString(),
          },
        })),
      });
    }

    // Update Polyline
    const routeSource = mapRef.current.getSource('route-corridor') as maplibregl.GeoJSONSource;
    if (routeSource) {
      if (polylineCoords.length >= 2) {
        routeSource.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: {
                type: 'LineString',
                coordinates: polylineCoords,
              },
              properties: {},
            },
          ],
        });
      } else {
        routeSource.setData({ type: 'FeatureCollection', features: [] });
      }
    }
  }, [stops, savedStops, polylineCoords, mapLoaded]);

  useEffect(() => {
    updateMapLayers();
  }, [updateMapLayers]);

  // Keep MapLibre canvas dimensions synchronized when the studio sidebar collapses or expands
  useEffect(() => {
    const timer = window.setTimeout(() => {
      mapRef.current?.resize();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [sidebarOpen]);

  // Request OSRM Road Polyline when Stops Change in Studio Mode
  useEffect(() => {
    if (mode !== 'STUDIO' || stops.length < 2) {
      if (mode === 'STUDIO') setPolylineCoords([]);
      return;
    }

    let isMounted = true;
    const fetchOsrmRoute = async () => {
      setIsRouting(true);
      try {
        const coordsStr = stops.map((s) => `${s.longitude},${s.latitude}`).join(';');
        const url = `https://router.project-osrm.org/route/v1/driving/${coordsStr}?overview=full&geometries=geojson`;
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          if (isMounted && data?.routes?.[0]?.geometry?.coordinates) {
            setPolylineCoords(data.routes[0].geometry.coordinates);
          }
        }
      } catch (err) {
        // Fallback: direct line connecting stops
        if (isMounted) {
          setPolylineCoords(stops.map((s) => [s.longitude, s.latitude]));
        }
      } finally {
        if (isMounted) setIsRouting(false);
      }
    };

    fetchOsrmRoute();
    return () => {
      isMounted = false;
    };
  }, [stops, mode]);

  // Matching existing physical stops prioritized in search box
  const matchingSavedStops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const activeStopIds = new Set(stops.map((s) => s.stopId).filter(Boolean));
    return savedStops
      .filter(
        (s) =>
          !activeStopIds.has(s.id) &&
          (s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q))
      )
      .slice(0, 4);
  }, [searchQuery, savedStops, stops]);

  const handleSelectSavedStop = (saved: SavedStopRecord) => {
    if (mapRef.current) {
      mapRef.current.flyTo({
        center: [saved.longitude, saved.latitude],
        zoom: 15,
        essential: true,
      });
    }
    setStops((prev) => {
      if (prev.some((s) => s.stopId === saved.id)) return prev;
      return [
        ...prev,
        {
          id: `stop-${Date.now().toString(36)}`,
          stopId: saved.id,
          code: saved.code,
          name: saved.name,
          latitude: saved.latitude,
          longitude: saved.longitude,
          geofenceRadiusMeters: saved.geofenceRadiusMeters || 50,
        },
      ];
    });
    setSearchResults([]);
    setSearchQuery('');
  };

  // Landmark Search via Nominatim
  const handleSearchLandmark = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
        searchQuery
      )}&limit=5`;
      const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
      if (res.ok) {
        const data = await res.json();
        setSearchResults(data);
      }
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectSearchResult = (res: GeocodingResult) => {
    const lat = parseFloat(res.lat);
    const lng = parseFloat(res.lon);
    if (isNaN(lat) || isNaN(lng)) return;

    if (mapRef.current) {
      mapRef.current.flyTo({
        center: [lng, lat],
        zoom: 15,
        essential: true,
      });
    }

    const simpleName = res.display_name.split(',')[0] || `Stop ${stops.length + 1}`;
    setStops((prev) => [
      ...prev,
      {
        id: `stop-${Date.now().toString(36)}`,
        name: simpleName,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        geofenceRadiusMeters: 50,
      },
    ]);

    setSearchResults([]);
    setSearchQuery('');
  };

  // Stop Reordering Handlers
  const moveStop = (index: number, direction: 'UP' | 'DOWN') => {
    if (direction === 'UP' && index === 0) return;
    if (direction === 'DOWN' && index === stops.length - 1) return;

    setStops((prev) => {
      const updated = [...prev];
      const targetIdx = direction === 'UP' ? index - 1 : index + 1;
      const temp = updated[index]!;
      updated[index] = updated[targetIdx]!;
      updated[targetIdx] = temp;
      return updated;
    });
  };

  const removeStop = (id: string) => {
    setStops((prev) => prev.filter((s) => s.id !== id));
  };

  const updateStopName = (id: string, name: string) => {
    setStops((prev) => prev.map((s) => (s.id === id ? { ...s, name } : s)));
  };

  // Client-Side KML / GPX Parser for Instant Visual Preview
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fileName = file.name.toLowerCase();
    const type: 'kml' | 'gpx' = fileName.endsWith('.gpx') ? 'gpx' : 'kml';

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (!content) return;

      setUploadedFile({ name: file.name, content, type });
      setMode('IMPORT');

      try {
        const parser = new DOMParser();
        const xml = parser.parseFromString(content, 'text/xml');
        const extractedStops: StudioStop[] = [];
        const extractedPoly: [number, number][] = [];

        if (type === 'kml') {
          const docName = xml.querySelector('Document > name')?.textContent;
          if (docName) setRouteName(docName.trim());

          const placemarks = Array.from(xml.querySelectorAll('Placemark'));
          for (const pm of placemarks) {
            const name = pm.querySelector('name')?.textContent || `Stop ${extractedStops.length + 1}`;
            const pointCoord = pm.querySelector('Point > coordinates')?.textContent;
            if (pointCoord) {
              const [lngStr, latStr] = pointCoord.trim().split(',');
              const lng = parseFloat(lngStr || '');
              const lat = parseFloat(latStr || '');
              if (!isNaN(lat) && !isNaN(lng)) {
                extractedStops.push({
                  id: `stop-${extractedStops.length + 1}`,
                  name: name.trim(),
                  latitude: Number(lat.toFixed(6)),
                  longitude: Number(lng.toFixed(6)),
                  geofenceRadiusMeters: 50,
                });
              }
            }

            const lineCoord = pm.querySelector('LineString > coordinates')?.textContent;
            if (lineCoord) {
              const tokens = lineCoord.trim().split(/\s+/);
              for (const tok of tokens) {
                const [lngStr, latStr] = tok.split(',');
                const lng = parseFloat(lngStr || '');
                const lat = parseFloat(latStr || '');
                if (!isNaN(lat) && !isNaN(lng)) {
                  extractedPoly.push([Number(lng.toFixed(6)), Number(lat.toFixed(6))]);
                }
              }
            }
          }
        } else {
          // GPX Parser
          const gpxName = xml.querySelector('metadata > name, trk > name')?.textContent;
          if (gpxName) setRouteName(gpxName.trim());

          const waypoints = Array.from(xml.querySelectorAll('wpt'));
          for (const wpt of waypoints) {
            const lat = parseFloat(wpt.getAttribute('lat') || '');
            const lon = parseFloat(wpt.getAttribute('lon') || '');
            const name = wpt.querySelector('name')?.textContent || `Stop ${extractedStops.length + 1}`;
            if (!isNaN(lat) && !isNaN(lon)) {
              extractedStops.push({
                id: `stop-${extractedStops.length + 1}`,
                name: name.trim(),
                latitude: Number(lat.toFixed(6)),
                longitude: Number(lon.toFixed(6)),
                geofenceRadiusMeters: 50,
              });
            }
          }

          const trackPoints = Array.from(xml.querySelectorAll('trkpt'));
          for (const pt of trackPoints) {
            const lat = parseFloat(pt.getAttribute('lat') || '');
            const lon = parseFloat(pt.getAttribute('lon') || '');
            if (!isNaN(lat) && !isNaN(lon)) {
              extractedPoly.push([Number(lon.toFixed(6)), Number(lat.toFixed(6))]);
            }
          }
        }

        if (extractedStops.length > 0) {
          setStops(extractedStops);
        }

        if (extractedPoly.length >= 2) {
          setPolylineCoords(extractedPoly);
        } else if (extractedStops.length >= 2) {
          setPolylineCoords(extractedStops.map((s) => [s.longitude, s.latitude]));
        }

        // Fly map to bounding box of imported stops
        if (extractedStops.length > 0 && mapRef.current) {
          const first = extractedStops[0]!;
          mapRef.current.flyTo({
            center: [first.longitude, first.latitude],
            zoom: 13,
            essential: true,
          });
        }
      } catch (err) {
        console.warn('Local preview parse error:', err);
      }
    };
    reader.readAsText(file);
  };

  // Corridor Metrics Calculation
  const metrics = useMemo(() => {
    let totalKm = 0;
    for (let i = 0; i < polylineCoords.length - 1; i++) {
      const [lng1, lat1] = polylineCoords[i]!;
      const [lng2, lat2] = polylineCoords[i + 1]!;
      const dLat = ((lat2 - lat1) * Math.PI) / 180;
      const dLon = ((lng2 - lng1) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
          Math.cos((lat2 * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      totalKm += 6371 * c;
    }

    const estimatedDuration = Math.round((totalKm / 30) * 60) + Math.max(0, stops.length - 1) * 2;
    return {
      totalDistanceKm: Number(totalKm.toFixed(1)),
      estimatedMinutes: Math.max(5, estimatedDuration),
      stopCount: stops.length,
    };
  }, [polylineCoords, stops]);

  // Save & Publish Route to Backend
  const handleSaveRoute = async () => {
    if (stops.length < 2) {
      setStatusNotice({ type: 'error', message: 'Route must have at least 2 stops before publishing.' });
      return;
    }

    setIsSubmitting(true);
    setStatusNotice(null);

    try {
      let res: Response;
      const authHeaders = AuthService.getAuthHeaders();

      if (mode === 'IMPORT' && uploadedFile) {
        // Call Import File Endpoint
        res = await fetch(ENDPOINTS.ROUTES_IMPORT_FILE, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({
            fileContent: uploadedFile.content,
            fileType: uploadedFile.type,
            routeNumber: routeNumber.trim(),
            name: routeName.trim(),
            busId: assignedBusId || undefined,
          }),
        });
      } else {
        // Call Interactive Studio Endpoint
        res = await fetch(ENDPOINTS.ROUTES_STUDIO, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({
            routeNumber: routeNumber.trim(),
            name: routeName.trim(),
            busId: assignedBusId || undefined,
            stops: stops.map((s) => ({
              ...(s.stopId ? { stopId: s.stopId } : {}),
              ...(s.code ? { code: s.code } : {}),
              name: s.name,
              latitude: s.latitude,
              longitude: s.longitude,
              geofenceRadiusMeters: s.geofenceRadiusMeters,
            })),
            polylineCoordinates: polylineCoords.length >= 2 ? polylineCoords : undefined,
          }),
        });
      }

      if (res.status === 401 || res.status === 403) {
        AuthService.notifyAuthExpired();
        setStatusNotice({
          type: 'error',
          message: 'Admin session expired or unauthorized. Please sign in again.',
        });
        return;
      }

      if (res.ok) {
        await res.json();
        await loadSavedStops();
        setStatusNotice({
          type: 'success',
          message: `Corridor '${routeNumber}' successfully published! Active vehicles and student apps synchronized.`,
        });
      } else {
        const errData = await res.json().catch(() => null);
        setStatusNotice({
          type: 'error',
          message: errData?.message || `Failed to save route (HTTP ${res.status})`,
        });
      }
    } catch (err: unknown) {
      setStatusNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Network error saving route',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none bg-[#090d14] text-slate-100 font-sans flex">
      {/* 1. Left Studio Sidebar (400px Desktop Width, Collapsible) */}
      <aside
        className={`relative z-20 h-full shrink-0 border-r border-slate-800 bg-[#101622] flex flex-col transition-[width,transform] duration-200 ease-out ${
          sidebarOpen ? 'w-[400px] translate-x-0' : '-translate-x-[400px] w-0 overflow-hidden border-r-0'
        }`}
      >
        {/* Header & Mode Switch */}
        <div className="p-3.5 border-b border-slate-800 space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="text-xs font-medium text-slate-400 hover:text-slate-100 flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Control Tower</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/buses')}
              className="h-7 px-2.5 rounded-lg bg-[#161e2e] hover:bg-slate-800 text-[11px] font-medium text-slate-300 hover:text-slate-100 border border-slate-800 flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
            >
              <Bus className="w-3.5 h-3.5 text-blue-400" />
              <span>Fleet Manager</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#161e2e] border border-slate-800 flex items-center justify-center text-blue-400 shrink-0">
              <RouteIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold tracking-tight text-slate-50 truncate">
                Route Studio
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                Place corridor stops or import KML / GPX
              </p>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#090d14] rounded-lg border border-slate-800 text-xs font-medium">
            <button
              type="button"
              onClick={() => setMode('STUDIO')}
              className={`h-8 rounded-md transition-colors duration-150 cursor-pointer flex items-center justify-center gap-1.5 ${
                mode === 'STUDIO' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Interactive map</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('IMPORT')}
              className={`h-8 rounded-md transition-colors duration-150 cursor-pointer flex items-center justify-center gap-1.5 ${
                mode === 'IMPORT' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import file</span>
            </button>
          </div>
        </div>

        {/* Collapsible Corridor Metadata */}
        <div className="border-b border-slate-800 bg-[#0d121c]/60 text-xs shrink-0">
          <button
            type="button"
            onClick={() => setDetailsOpen((prev) => !prev)}
            aria-expanded={detailsOpen}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#161e2e]/50 transition-colors duration-150 cursor-pointer"
          >
            <span className="text-[11px] font-semibold text-slate-300 shrink-0">
              Corridor details
            </span>
            <span className="flex items-center gap-1.5 min-w-0 text-[11px] text-slate-400">
              <span className="truncate tabular-nums">
                {routeNumber || 'Draft'} · {routeName || 'Untitled corridor'}
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform duration-150 ${
                  detailsOpen ? 'rotate-90' : ''
                }`}
              />
            </span>
          </button>

          {detailsOpen && (
            <div className="px-3.5 pb-3.5 pt-1 space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Route #
                  </label>
                  <input
                    type="text"
                    value={routeNumber}
                    onChange={(e) => setRouteNumber(e.target.value)}
                    placeholder="R-101"
                    className="w-full h-8 px-2.5 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 tabular-nums focus:outline-none focus:border-blue-500 transition-colors duration-150"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Corridor name
                  </label>
                  <input
                    type="text"
                    value={routeName}
                    onChange={(e) => setRouteName(e.target.value)}
                    placeholder="Sector 1 Express Corridor"
                    className="w-full h-8 px-2.5 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 focus:outline-none focus:border-blue-500 transition-colors duration-150"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Assigned bus
                </label>
                <select
                  value={assignedBusId}
                  onChange={(e) => setAssignedBusId(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 text-xs focus:outline-none focus:border-blue-500 transition-colors duration-150"
                >
                  <option value="">{loadingBuses ? 'Loading fleet...' : 'Unassigned template'}</option>
                  {availableBuses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.licensePlate} ({b.busNumber})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Mode Specific Controls */}
        {mode === 'STUDIO' ? (
          <div className="p-3.5 border-b border-slate-800 space-y-2 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search landmark or saved stop..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearchLandmark()}
                className="w-full h-9 pl-9 pr-16 text-xs rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors duration-150"
              />
              <button
                type="button"
                onClick={handleSearchLandmark}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-6 px-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-[11px] font-medium text-white transition-colors duration-150 cursor-pointer"
              >
                {isSearching ? '...' : 'Find'}
              </button>
            </div>

            {(matchingSavedStops.length > 0 || searchResults.length > 0) && (
              <div className="p-1 rounded-lg bg-[#090d14] border border-slate-800 space-y-1 max-h-44 overflow-y-auto">
                {matchingSavedStops.map((s) => (
                  <button
                    type="button"
                    key={s.id}
                    onClick={() => handleSelectSavedStop(s)}
                    className="w-full text-left px-2.5 py-2 rounded-md hover:bg-[#161e2e] text-[11px] text-slate-100 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate font-medium">{s.name}</span>
                    </span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-400 border border-emerald-500/25 shrink-0">
                      Saved{s.sharedRoutesCount > 0 ? ` · ${s.sharedRoutesCount}` : ''}
                    </span>
                  </button>
                ))}
                {searchResults.map((r, i) => (
                  <button
                    type="button"
                    key={i}
                    onClick={() => handleSelectSearchResult(r)}
                    className="w-full text-left px-2.5 py-2 rounded-md hover:bg-[#161e2e] text-[11px] text-slate-200 flex items-center gap-2 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span className="truncate">{r.display_name}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Click map or tap green pins to reuse stops.</span>
              {isRouting && <span className="text-blue-400 font-medium">Routing...</span>}
            </div>
          </div>
        ) : (
          <div className="p-3.5 border-b border-slate-800 space-y-2.5 shrink-0">
            <label className="block p-3.5 border border-dashed border-slate-700 hover:border-blue-500 rounded-xl bg-[#0d121c] text-center cursor-pointer transition-colors duration-150 group">
              <FileCode className="w-6 h-6 text-slate-500 group-hover:text-blue-400 mx-auto mb-1.5 transition-colors duration-150" />
              <p className="text-xs font-medium text-slate-100 mb-0.5">Select .kml or .gpx file</p>
              <p className="text-[11px] text-slate-400">Parses stop waypoints and road geometry</p>
              <input type="file" accept=".kml,.gpx" onChange={handleFileUpload} className="hidden" />
            </label>

            {uploadedFile && (
              <div className="px-3 py-2 rounded-lg bg-blue-500/10 border border-blue-500/25 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <FileCode className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="text-slate-200 truncate">{uploadedFile.name}</span>
                </div>
                <span className="text-[10px] font-medium uppercase px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 shrink-0">
                  {uploadedFile.type}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Stops Sequence Roster */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-semibold text-slate-200 tabular-nums">
              Stop sequence ({stops.length})
            </span>
            {stops.length > 0 && (
              <button
                type="button"
                onClick={() => setStops([])}
                className="text-[11px] font-medium text-slate-400 hover:text-rose-400 transition-colors duration-150 cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>

          {stops.length === 0 ? (
            <div className="p-6 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-xl">
              No stops yet. Click the map or search a landmark to add stops.
            </div>
          ) : (
            <div className="relative space-y-1.5">
              {stops.length > 1 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[15px] top-5 bottom-5 w-px bg-slate-800"
                />
              )}
              {stops.map((stop, idx) => (
                <div
                  key={stop.id}
                  className="relative flex items-center gap-2.5 group"
                >
                  <div
                    className={`relative z-10 w-8 h-8 rounded-full font-semibold text-xs tabular-nums flex items-center justify-center shrink-0 border ${
                      idx === 0 || idx === stops.length - 1
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'bg-[#161e2e] text-slate-200 border-slate-700'
                    }`}
                  >
                    {idx + 1}
                  </div>

                  <div className="flex-1 min-w-0 p-2 rounded-xl bg-[#161e2e] border border-slate-800 hover:border-slate-700 transition-colors duration-150 flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <input
                        type="text"
                        value={stop.name}
                        onChange={(e) => updateStopName(stop.id, e.target.value)}
                        className="w-full bg-transparent text-xs font-medium text-slate-100 focus:outline-none focus:border-b focus:border-blue-500 truncate"
                      />
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums mt-0.5">
                        <span>
                          {stop.latitude.toFixed(4)}, {stop.longitude.toFixed(4)}
                        </span>
                        {stop.stopId && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-400 border border-emerald-500/25 leading-none">
                            Shared
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveStop(idx, 'UP')}
                        disabled={idx === 0}
                        aria-label={`Move ${stop.name} up`}
                        className="w-7 h-7 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 disabled:opacity-30 cursor-pointer transition-colors duration-150 flex items-center justify-center"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStop(idx, 'DOWN')}
                        disabled={idx === stops.length - 1}
                        aria-label={`Move ${stop.name} down`}
                        className="w-7 h-7 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 disabled:opacity-30 cursor-pointer transition-colors duration-150 flex items-center justify-center"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeStop(stop.id)}
                        aria-label={`Remove ${stop.name}`}
                        className="w-7 h-7 ml-1 pl-1 border-l border-slate-800/80 rounded-r-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors duration-150 cursor-pointer flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Corridor Summary & Primary Publish CTA */}
        <div className="p-3.5 border-t border-slate-800 bg-[#0d121c] space-y-2.5 shrink-0">
          <div className="px-3 py-2 rounded-lg bg-[#161e2e] border border-slate-800 flex items-center justify-between text-xs tabular-nums">
            <span className="text-slate-400">
              Distance <strong className="font-semibold text-slate-100 ml-1">{metrics.totalDistanceKm} km</strong>
            </span>
            <span className="text-slate-700" aria-hidden="true">|</span>
            <span className="text-slate-400">
              Est. <strong className="font-semibold text-blue-400 ml-1">~{metrics.estimatedMinutes} min</strong>
            </span>
            <span className="text-slate-700" aria-hidden="true">|</span>
            <span className="text-slate-400">
              Stops <strong className="font-semibold text-slate-100 ml-1">{metrics.stopCount}</strong>
            </span>
          </div>

          {statusNotice && (
            <div
              className={`p-2.5 rounded-lg border text-xs flex items-start gap-2 ${
                statusNotice.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {statusNotice.type === 'success' ? (
                <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <span className="text-[11px] leading-snug">{statusNotice.message}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleSaveRoute}
            disabled={isSubmitting || stops.length < 2}
            className="w-full h-10 px-4 rounded-xl font-semibold text-xs bg-blue-600 hover:bg-blue-500 text-white transition-colors duration-150 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{isSubmitting ? 'Saving route...' : 'Publish corridor'}</span>
          </button>
        </div>
      </aside>

      {/* 2. Map Canvas Studio Preview */}
      <main className="relative flex-1 h-full bg-[#090d14]">
        <button
          type="button"
          onClick={() => setSidebarOpen((prev) => !prev)}
          className="absolute top-4 left-4 z-10 w-9 h-9 rounded-lg bg-[#101622] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 shadow-lg flex items-center justify-center cursor-pointer transition-colors duration-150"
          title={sidebarOpen ? 'Hide studio sidebar' : 'Show studio sidebar'}
          aria-label={sidebarOpen ? 'Hide studio sidebar' : 'Show studio sidebar'}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
        <div ref={mapContainerRef} className="w-full h-full" />
        {!mapLoaded && <MapCanvasLoader label="Loading Route Studio map..." />}
        {mapLoaded && isRouting && (
          <div className="absolute top-4 right-4 z-10 px-3 py-1.5 rounded-lg bg-[#101622] border border-slate-800 text-slate-200 text-xs font-medium flex items-center gap-2 shadow-lg">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
            <span>Calculating road polyline...</span>
          </div>
        )}
      </main>
    </div>
  );
};

export default RouteStudio;
