import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Route as RouteIcon,
  Upload,
  FileCode,
  MapPin,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Check,
  AlertCircle,
  Navigation,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { ENDPOINTS } from '../config/api';

export interface MobileStudioStop {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters: number;
}

interface RouteConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: string;
  assignedBusId: string;
  busNumber: string;
  currentRouteNumber?: string;
  currentRouteName?: string;
  onRouteUpdated: (newManifest: any) => void;
}

export const RouteConfigModal: React.FC<RouteConfigModalProps> = ({
  isOpen,
  onClose,
  token,
  assignedBusId,
  busNumber,
  currentRouteNumber = 'R-101',
  currentRouteName = 'Campus Express Corridor',
  onRouteUpdated,
}) => {
  // Mode: 'IMPORT' (Pathway C: KML/GPX file) | 'STUDIO' (Pathway A: Mobile Stops Studio)
  const [activeTab, setActiveTab] = useState<'IMPORT' | 'STUDIO'>('IMPORT');

  // Route Metadata
  const [routeNumber, setRouteNumber] = useState<string>(currentRouteNumber);
  const [routeName, setRouteName] = useState<string>(currentRouteName);

  // Studio Stops State
  const [stops, setStops] = useState<MobileStudioStop[]>([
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

  // File Upload State
  const [uploadedFile, setUploadedFile] = useState<{
    name: string;
    content: string;
    type: 'kml' | 'gpx';
    extractedStops: MobileStudioStop[];
    extractedPolyline: [number, number][];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Submission & Feedback State
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Sync initial props
  useEffect(() => {
    if (isOpen) {
      setRouteNumber(currentRouteNumber);
      setRouteName(currentRouteName);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [isOpen, currentRouteNumber, currentRouteName]);

  // Client-side parser for KML and GPX files
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    const fileName = file.name.toLowerCase();
    const type: 'kml' | 'gpx' = fileName.endsWith('.gpx') ? 'gpx' : 'kml';

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (!content) return;

      try {
        const parser = new DOMParser();
        const xml = parser.parseFromString(content, 'text/xml');
        const parseError = xml.querySelector('parsererror');
        if (parseError) {
          throw new Error('Invalid XML format in route file.');
        }

        const extractedStops: MobileStudioStop[] = [];
        const extractedPoly: [number, number][] = [];

        if (type === 'kml') {
          const docName = xml.querySelector('Document > name')?.textContent;
          if (docName && docName.trim()) {
            setRouteName(docName.trim());
          }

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
          if (gpxName && gpxName.trim()) {
            setRouteName(gpxName.trim());
          }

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

          const trackpoints = Array.from(xml.querySelectorAll('trkpt'));
          for (const trkpt of trackpoints) {
            const lat = parseFloat(trkpt.getAttribute('lat') || '');
            const lon = parseFloat(trkpt.getAttribute('lon') || '');
            if (!isNaN(lat) && !isNaN(lon)) {
              extractedPoly.push([Number(lon.toFixed(6)), Number(lat.toFixed(6))]);
            }
          }
        }

        if (extractedStops.length === 0 && extractedPoly.length < 2) {
          throw new Error('No valid stops or track coordinates found in file.');
        }

        setUploadedFile({
          name: file.name,
          content,
          type,
          extractedStops,
          extractedPolyline: extractedPoly,
        });

        // Also seed studio stops if stops were extracted
        if (extractedStops.length > 0) {
          setStops(extractedStops);
        }
      } catch (err: any) {
        setErrorMsg(err.message || 'Failed to parse file. Please upload a valid .kml or .gpx file.');
        setUploadedFile(null);
      }
    };
    reader.readAsText(file);
  };

  // Calculate distance metrics
  const activeMetrics = useMemo(() => {
    const coords: [number, number][] =
      activeTab === 'IMPORT' && uploadedFile?.extractedPolyline?.length
        ? uploadedFile.extractedPolyline
        : stops.map((s) => [s.longitude, s.latitude]);

    let totalKm = 0;
    for (let i = 0; i < coords.length - 1; i++) {
      const [lng1, lat1] = coords[i]!;
      const [lng2, lat2] = coords[i + 1]!;
      const dLat = ((lat2 - lat1) * Math.PI) / 180;
      const dLon = ((lng2 - lng1) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((lat1 * Math.PI) / 180) *
          Math.cos((lat2 * Math.PI) / 180) *
          Math.sin(dLon / 2) ** 2;
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      totalKm += 6371 * c;
    }

    const stopCount =
      activeTab === 'IMPORT' && uploadedFile
        ? uploadedFile.extractedStops.length
        : stops.length;

    const estimatedDuration = Math.round((totalKm / 30) * 60) + Math.max(0, stopCount - 1) * 2;

    return {
      totalDistanceKm: Number(totalKm.toFixed(1)),
      estimatedMinutes: Math.max(5, estimatedDuration),
      stopCount,
    };
  }, [activeTab, uploadedFile, stops]);

  // Studio Handlers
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
    if (stops.length <= 2) {
      setErrorMsg('Route must retain at least 2 stops.');
      return;
    }
    setStops((prev) => prev.filter((s) => s.id !== id));
  };

  const updateStopName = (id: string, name: string) => {
    setStops((prev) => prev.map((s) => (s.id === id ? { ...s, name } : s)));
  };

  // Add stop at current GPS location
  const handleAddCurrentGpsStop = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Geolocation is not supported by your device browser.');
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const { latitude, longitude } = pos.coords;
        const newStop: MobileStudioStop = {
          id: `stop-${Date.now().toString(36)}`,
          name: `Current Stop (${stops.length + 1})`,
          latitude: Number(latitude.toFixed(6)),
          longitude: Number(longitude.toFixed(6)),
          geofenceRadiusMeters: 50,
        };
        setStops((prev) => [...prev, newStop]);
      },
      (err) => {
        setIsLocating(false);
        setErrorMsg(`GPS fix failed: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Add stop manual placeholder
  const handleAddStopManual = () => {
    const lastStop = stops[stops.length - 1];
    const offsetLat = lastStop ? lastStop.latitude + 0.005 : 17.9045;
    const offsetLng = lastStop ? lastStop.longitude + 0.005 : 83.4215;

    const newStop: MobileStudioStop = {
      id: `stop-${Date.now().toString(36)}`,
      name: `Landmark Stop ${stops.length + 1}`,
      latitude: Number(offsetLat.toFixed(6)),
      longitude: Number(offsetLng.toFixed(6)),
      geofenceRadiusMeters: 50,
    };
    setStops((prev) => [...prev, newStop]);
  };

  // Submit to Backend
  const handleApplyRoute = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (activeTab === 'IMPORT') {
      if (!uploadedFile) {
        setErrorMsg('Please select a .kml or .gpx file to import.');
        return;
      }
    } else {
      if (stops.length < 2) {
        setErrorMsg('At least 2 stops are required to build a route.');
        return;
      }
    }

    if (!routeNumber.trim() || !routeName.trim()) {
      setErrorMsg('Route Number and Route Name are required.');
      return;
    }

    setIsSubmitting(true);

    try {
      let res: Response;

      if (activeTab === 'IMPORT' && uploadedFile) {
        res = await fetch(ENDPOINTS.ROUTES_IMPORT_FILE, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            fileContent: uploadedFile.content,
            fileType: uploadedFile.type,
            routeNumber: routeNumber.trim(),
            name: routeName.trim(),
            busId: assignedBusId,
          }),
        });
      } else {
        res = await fetch(ENDPOINTS.ROUTES_STUDIO, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            routeNumber: routeNumber.trim(),
            name: routeName.trim(),
            busId: assignedBusId,
            stops: stops.map((s) => ({
              name: s.name,
              latitude: s.latitude,
              longitude: s.longitude,
              geofenceRadiusMeters: s.geofenceRadiusMeters,
            })),
          }),
        });
      }

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Server responded with ${res.status}`);
      }

      const responsePayload = await res.json();
      const updatedRoute = responsePayload.data?.route;
      const updatedCorridor = responsePayload.data?.corridor;

      // Construct complete manifest for local driver sync
      const newManifest = {
        routeId: updatedRoute?.id || updatedCorridor?.id || 'new-route',
        routeNumber: updatedRoute?.routeNumber || routeNumber.trim(),
        name: updatedRoute?.name || routeName.trim(),
        totalDistanceKm: activeMetrics.totalDistanceKm,
        estimatedDurationMinutes: activeMetrics.estimatedMinutes,
        polylineCoordinates:
          updatedCorridor?.polylineCoordinates ||
          (uploadedFile?.extractedPolyline?.length
            ? uploadedFile.extractedPolyline
            : stops.map((s) => [s.longitude, s.latitude])),
        stops:
          updatedRoute?.stops ||
          stops.map((s, idx) => ({
            id: s.id,
            stopId: s.id,
            name: s.name,
            code: `STOP-${100 + idx + 1}`,
            stopOrder: idx + 1,
            latitude: s.latitude,
            longitude: s.longitude,
            estimatedMinutesFromStart: idx * 8,
            distanceFromOriginKm: Number((idx * 3.5).toFixed(1)),
            geofenceRadiusMeters: s.geofenceRadiusMeters,
          })),
      };

      setSuccessMsg(`Route ${routeNumber} successfully applied to Bus ${busNumber}!`);
      onRouteUpdated(newManifest);

      // Auto-close modal after brief celebration
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update route.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-sky-500/10 border border-sky-500/20 text-sky-400">
              <RouteIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-wide flex items-center gap-2">
                Route Kiosk
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">
                  {busNumber}
                </span>
              </h2>
              <p className="text-xs text-slate-400">Configure or import corridor for this bus</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selection */}
        <div className="px-5 pt-3 pb-2 bg-slate-900 shrink-0 border-b border-slate-800/80">
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 rounded-xl border border-slate-800">
            <button
              onClick={() => setActiveTab('IMPORT')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'IMPORT'
                  ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Upload className="w-4 h-4" />
              <span>Import KML / GPX</span>
            </button>
            <button
              onClick={() => setActiveTab('STUDIO')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'STUDIO'
                  ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MapPin className="w-4 h-4" />
              <span>Stops Studio</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body Content */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Status Alerts */}
          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Route Metadata Section */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-1">
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Route #</label>
              <input
                type="text"
                value={routeNumber}
                onChange={(e) => setRouteNumber(e.target.value)}
                placeholder="R-101"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs font-bold focus:outline-none focus:border-sky-500"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Corridor Name</label>
              <input
                type="text"
                value={routeName}
                onChange={(e) => setRouteName(e.target.value)}
                placeholder="Express Route Name"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs font-semibold focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {/* TAB 1: KML / GPX Importer */}
          {activeTab === 'IMPORT' && (
            <div className="space-y-4">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-700 hover:border-sky-500/60 rounded-2xl p-6 text-center cursor-pointer transition-colors bg-slate-950/40 hover:bg-slate-950/70"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".kml,.gpx"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <div className="w-12 h-12 mx-auto rounded-2xl bg-sky-500/10 border border-sky-500/20 text-sky-400 flex items-center justify-center mb-3">
                  <FileCode className="w-6 h-6" />
                </div>
                <p className="text-xs font-bold text-white mb-1">
                  {uploadedFile ? uploadedFile.name : 'Tap to Upload Google My Maps File'}
                </p>
                <p className="text-[11px] text-slate-400">Supports .kml and .gpx track exports</p>
              </div>

              {uploadedFile && (
                <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-400 flex items-center gap-1.5">
                      <Check className="w-4 h-4" /> Parsed Successfully
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold uppercase">
                      {uploadedFile.type}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center pt-1 border-t border-slate-800/60">
                    <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                      <p className="text-[10px] text-slate-400">Stops</p>
                      <p className="text-sm font-extrabold text-white">{activeMetrics.stopCount}</p>
                    </div>
                    <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                      <p className="text-[10px] text-slate-400">Distance</p>
                      <p className="text-sm font-extrabold text-white">{activeMetrics.totalDistanceKm} km</p>
                    </div>
                    <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                      <p className="text-[10px] text-slate-400">Est. Time</p>
                      <p className="text-sm font-extrabold text-white">{activeMetrics.estimatedMinutes}m</p>
                    </div>
                  </div>

                  {uploadedFile.extractedStops.length > 0 && (
                    <div className="pt-2">
                      <p className="text-[11px] font-semibold text-slate-400 mb-2">Detected Stops Preview:</p>
                      <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                        {uploadedFile.extractedStops.map((s, idx) => (
                          <div
                            key={s.id}
                            className="flex items-center gap-2 p-2 rounded-xl bg-slate-900 border border-slate-800/80 text-xs text-slate-200"
                          >
                            <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-400 text-[10px] font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="truncate flex-1 font-medium">{s.name}</span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {s.latitude.toFixed(3)}, {s.longitude.toFixed(3)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Mobile Stops Studio */}
          {activeTab === 'STUDIO' && (
            <div className="space-y-3">
              {/* Studio Quick Actions */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddCurrentGpsStop}
                  disabled={isLocating}
                  className="flex-1 py-2 px-3 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-400 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                >
                  {isLocating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Navigation className="w-3.5 h-3.5" />
                  )}
                  <span>Add Current GPS</span>
                </button>

                <button
                  type="button"
                  onClick={handleAddStopManual}
                  className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Stop</span>
                </button>
              </div>

              {/* Stops List */}
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {stops.map((stop, idx) => (
                  <div
                    key={stop.id}
                    className="p-2.5 rounded-2xl bg-slate-950 border border-slate-800 flex items-center gap-2 text-xs"
                  >
                    <span className="w-6 h-6 rounded-full bg-slate-800 text-slate-300 font-bold flex items-center justify-center shrink-0 text-[11px]">
                      {idx + 1}
                    </span>

                    <div className="flex-1 min-w-0">
                      <input
                        type="text"
                        value={stop.name}
                        onChange={(e) => updateStopName(stop.id, e.target.value)}
                        className="w-full bg-transparent text-white font-semibold text-xs focus:outline-none border-b border-transparent focus:border-sky-500 pb-0.5 truncate"
                        placeholder="Stop Name"
                      />
                      <p className="text-[10px] text-slate-500 font-mono">
                        {stop.latitude.toFixed(4)}, {stop.longitude.toFixed(4)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveStop(idx, 'UP')}
                        disabled={idx === 0}
                        className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                        title="Move Up"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStop(idx, 'DOWN')}
                        disabled={idx === stops.length - 1}
                        className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                        title="Move Down"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeStop(stop.id)}
                        disabled={stops.length <= 2}
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 disabled:opacity-30 cursor-pointer"
                        title="Delete Stop"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Route Summary */}
              <div className="grid grid-cols-3 gap-2 text-center p-2.5 rounded-2xl bg-slate-950 border border-slate-800/80">
                <div>
                  <p className="text-[10px] text-slate-400">Total Stops</p>
                  <p className="text-xs font-bold text-white">{stops.length}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Approx Dist</p>
                  <p className="text-xs font-bold text-white">{activeMetrics.totalDistanceKm} km</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Est Runtime</p>
                  <p className="text-xs font-bold text-white">{activeMetrics.estimatedMinutes}m</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-4 rounded-xl text-slate-400 hover:text-white text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleApplyRoute}
            disabled={isSubmitting || (activeTab === 'IMPORT' && !uploadedFile)}
            className="flex-1 py-3 px-5 rounded-2xl bg-sky-500 hover:bg-sky-400 active:scale-95 disabled:opacity-50 disabled:pointer-events-none text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20 transition-all cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Applying Route...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Apply to Bus ({busNumber})</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
