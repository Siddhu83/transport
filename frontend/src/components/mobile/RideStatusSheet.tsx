import React, { useState, useEffect } from 'react';
import {
  MapPin,
  Users,
  Gauge,
  Phone,
  ChevronUp,
  ChevronDown,
  X,
  AlertTriangle,
  ShieldAlert,
  LifeBuoy,
  Clock,
} from 'lucide-react';
import { VehicleFeatureProperties } from '../map/FleetCanvas';
import { LinearRouteManifest } from './LinearRouteManifest';
import { RouteManifest } from '../../types/route';
import { ENDPOINTS } from '../../config/api';

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

function formatCompassHeading(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  return COMPASS_POINTS[Math.round(normalized / 45) % 8] ?? 'N';
}

interface RideStatusSheetProps {
  vehicle: VehicleFeatureProperties | null;
  onClose: () => void;
  onRecenter?: () => void;
}

export const RideStatusSheet: React.FC<RideStatusSheetProps> = ({
  vehicle,
  onClose,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [manifest, setManifest] = useState<RouteManifest | null>(null);
  const [loadingManifest, setLoadingManifest] = useState<boolean>(false);

  useEffect(() => {
    if (!vehicle?.routeId) return;

    let isMounted = true;
    const fetchManifest = async () => {
      setLoadingManifest(true);
      try {
        const res = await fetch(ENDPOINTS.ROUTE_MANIFEST(vehicle.routeId));
        if (res.ok) {
          const body = await res.json();
          if (isMounted && body?.data) {
            setManifest(body.data);
            setLoadingManifest(false);
            return;
          }
        }
      } catch (err) {
        console.warn('Failed to fetch remote route manifest, building local fallback:', err);
      }

      // Dynamic fallback for mock or offline routes
      if (isMounted) {
        setManifest({
          routeId: vehicle.routeId,
          routeNumber: vehicle.routeName?.split(' ')[0] || 'R-101',
          name: vehicle.routeName || 'Express Campus Corridor',
          totalDistanceKm: 14.5,
          estimatedDurationMinutes: 35,
          polylineCoordinates: [],
          stops: [
            {
              id: 'fallback-1',
              stopId: 'stop-1',
              name: 'Tagarapuvalasa Main Gate',
              code: 'STOP-101',
              stopOrder: 1,
              latitude: 17.9045,
              longitude: 83.4215,
              estimatedMinutesFromStart: 0,
              distanceFromOriginKm: 0.0,
              geofenceRadiusMeters: 50,
            },
            {
              id: 'fallback-2',
              stopId: 'stop-2',
              name: 'Tagarapuvalasa Junction',
              code: 'STOP-102',
              stopOrder: 2,
              latitude: 17.912,
              longitude: 83.428,
              estimatedMinutesFromStart: 8,
              distanceFromOriginKm: 3.8,
              geofenceRadiusMeters: 50,
            },
            {
              id: 'fallback-3',
              stopId: 'stop-3',
              name: 'Anandapuram Toll Gate',
              code: 'STOP-103',
              stopOrder: 3,
              latitude: 17.925,
              longitude: 83.442,
              estimatedMinutesFromStart: 20,
              distanceFromOriginKm: 9.2,
              geofenceRadiusMeters: 50,
            },
            {
              id: 'fallback-4',
              stopId: 'stop-4',
              name: 'ANITS Central Campus Terminal',
              code: 'STOP-104',
              stopOrder: 4,
              latitude: 17.935,
              longitude: 83.456,
              estimatedMinutesFromStart: 35,
              distanceFromOriginKm: 14.5,
              geofenceRadiusMeters: 60,
            },
          ],
        });
        setLoadingManifest(false);
      }
    };

    fetchManifest();
    return () => {
      isMounted = false;
    };
  }, [vehicle?.routeId, vehicle?.routeName]);

  if (!vehicle) return null;

  const isEmergency = vehicle.status === 'SOS';
  const isDetour = Boolean(vehicle.isOffRoute || vehicle.status === 'DETOUR' || vehicle.progress?.isOffRoute);
  const deviationMeters = vehicle.deviationMeters || vehicle.progress?.deviationMeters || 0;

  // Stale signal detection (Item 3C: GPS Dropout / Engine Off > 25 seconds)
  const lastSeenMs = vehicle.lastSeen
    ? typeof vehicle.lastSeen === 'number'
      ? vehicle.lastSeen
      : new Date(vehicle.lastSeen).getTime()
    : null;
  const isStale = Boolean(lastSeenMs && Date.now() - lastSeenMs > 25000);
  const staleSecondsAgo = lastSeenMs ? Math.max(0, Math.round((Date.now() - lastSeenMs) / 1000)) : 0;

  // Derive realistic operational metrics
  const busNumber = vehicle.plateNumber || `BUS-${vehicle.busId.slice(0, 4).toUpperCase()}`;
  const routeName = vehicle.routeName || manifest?.name || 'Sector 1 Express Corridor';
  const speed = Math.max(0, Math.round(vehicle.speed ?? 0));
  const heading = vehicle.heading ?? 0;
  const capacity = vehicle.capacity || 55;
  const passengerCount = vehicle.passengerCount ?? 0;
  const seatsLeft = Math.max(0, capacity - passengerCount);
  const occupancyPct = Math.round((passengerCount / capacity) * 100);

  // Dynamic ETA estimation synced with live geofence engine (handles AT_STOP / 0s / sub-minute)
  const currentStop = vehicle.progress?.window?.currentStop;
  const isAtStop = currentStop?.status === 'AT_STOP';
  const isCompleted = currentStop?.status === 'DEPARTED';
  const hasLiveEta = typeof currentStop?.etaSeconds === 'number';
  const etaMinutes = hasLiveEta
    ? Math.max(1, Math.round((currentStop!.etaSeconds as number) / 60))
    : (speed > 40 ? 5 : speed > 20 ? 8 : 12);

  const etaHeadline = isAtStop
    ? 'At stop'
    : isCompleted
    ? 'Completed'
    : hasLiveEta && (currentStop!.etaSeconds as number) < 60
    ? '< 1 min'
    : `${etaMinutes} min`;

  const etaSubline = isAtStop
    ? 'Arrived now'
    : isCompleted
    ? 'Route finished'
    : 'to next stop';

  // Active Stop Name synced with live geofence engine
  const activeStopName = currentStop?.name
    || (manifest?.stops && manifest.stops.length > 0 ? manifest.stops[Math.min(1, manifest.stops.length - 1)]?.name : null)
    || 'Tagarapuvalasa Junction';

  return (
    <div
      className="fixed left-0 right-0 z-30 select-none pointer-events-auto"
      style={{ bottom: 'calc(max(env(safe-area-inset-bottom), 0.5rem) + 4rem)' }}
    >
      <div className="max-w-md mx-auto px-3 pb-2">
        <div className="glass-panel rounded-2xl border border-theme-border shadow-xl overflow-hidden backdrop-blur-xl">
          {/* Drag / Expand Handle */}
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="w-full pt-2.5 pb-1.5 flex items-center justify-center cursor-pointer group"
            aria-label={isExpanded ? 'Collapse ride details' : 'Expand ride details'}
          >
            <div className="w-9 h-1 bg-theme-border rounded-full group-hover:bg-theme-muted transition-colors duration-150" />
          </button>

          <div className="px-4 pb-4 space-y-3">
            {/* Primary Header: Vehicle Identity, Live Status & Hero ETA */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-semibold tracking-tight text-theme-main truncate">
                    {busNumber}
                  </h2>
                  {isEmergency ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-rose-500/12 text-rose-500 dark:text-rose-400 border border-rose-500/25">
                      <AlertTriangle className="w-3 h-3" />
                      Breakdown
                    </span>
                  ) : isDetour ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                      <AlertTriangle className="w-3 h-3" />
                      Detour
                    </span>
                  ) : isStale ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/25 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {staleSecondsAgo > 60 ? `${Math.floor(staleSecondsAgo / 60)}m stale` : `${staleSecondsAgo}s stale`}
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                      On schedule
                    </span>
                  )}
                </div>
                <p className="text-xs text-theme-muted truncate">{routeName}</p>
              </div>

              <div className="flex items-start gap-2.5 shrink-0">
                <div className="text-right tabular-nums">
                  {isEmergency ? (
                    <>
                      <div className="text-sm font-semibold text-rose-500 dark:text-rose-400 leading-tight">
                        Relief sent
                      </div>
                      <div className="text-[11px] text-theme-muted">~6 min ETA</div>
                    </>
                  ) : isDetour ? (
                    <>
                      <div className="text-sm font-semibold text-amber-600 dark:text-amber-400 leading-tight">
                        Paused
                      </div>
                      <div className="text-[11px] text-theme-muted">Off corridor</div>
                    </>
                  ) : isStale ? (
                    <>
                      <div className="text-sm font-semibold text-amber-600 dark:text-amber-400 leading-tight">
                        No signal
                      </div>
                      <div className="text-[11px] text-theme-muted">Last known</div>
                    </>
                  ) : (
                    <>
                      <div
                        className={`text-xl font-semibold tracking-tight leading-none ${
                          isAtStop || isCompleted
                            ? 'text-emerald-500 dark:text-emerald-400'
                            : 'text-amber-500 dark:text-amber-400'
                        }`}
                      >
                        {etaHeadline}
                      </div>
                      <div className="text-[11px] text-theme-muted mt-1">{etaSubline}</div>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="p-1.5 rounded-lg bg-theme-card-subtle text-theme-muted hover:text-theme-main hover:bg-theme-hover border border-theme-border transition-colors duration-150 cursor-pointer"
                    title={isExpanded ? 'Collapse details' : 'Expand details'}
                    aria-label={isExpanded ? 'Collapse details' : 'Expand details'}
                  >
                    {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-1.5 rounded-lg bg-theme-card-subtle text-theme-muted hover:text-theme-main hover:bg-theme-hover border border-theme-border transition-colors duration-150 cursor-pointer"
                    title="Close"
                    aria-label="Close bus details"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Emergency Breakdown Banner */}
            {isEmergency && (
              <div className="p-3 rounded-xl bg-rose-500/8 border border-rose-500/25 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-rose-500 dark:text-rose-400 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    Emergency rerouting active
                  </span>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-500 dark:text-rose-300">
                    SOS open
                  </span>
                </div>
                <p className="text-xs text-theme-muted leading-relaxed">
                  Bus pulled over for a mechanical issue. Relief bus AP 39 TE 2045 has been assigned by dispatch.
                </p>
                <div className="pt-2 border-t border-rose-500/15 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[11px] text-theme-muted block">Replacement bus</span>
                    <span className="font-semibold text-theme-main">AP 39 TE 2045</span>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="text-[11px] text-theme-muted block">Estimated arrival</span>
                    <span className="font-semibold text-blue-600 dark:text-blue-400">~6 min</span>
                  </div>
                </div>
              </div>
            )}

            {/* Off-Route Detour Notice */}
            {isDetour && !isEmergency && (
              <div className="p-2.5 rounded-xl bg-amber-500/8 border border-amber-500/25 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
                <span className="text-theme-muted leading-snug">
                  Vehicle is following an alternate detour{deviationMeters > 0 ? ` (~${deviationMeters} m off route)` : ''}. Stop ETAs pause until it rejoins the corridor.
                </span>
              </div>
            )}

            {/* Stale Signal Notice */}
            {isStale && !isEmergency && (
              <div className="p-2.5 rounded-xl bg-amber-500/8 border border-amber-500/25 text-xs flex items-start gap-2">
                <Clock className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
                <span className="text-theme-muted leading-snug">
                  Signal paused {staleSecondsAgo > 60 ? `${Math.floor(staleSecondsAgo / 60)}m` : `${staleSecondsAgo}s`} ago. The vehicle may be in low coverage or parked.
                </span>
              </div>
            )}

            {/* Highlighted Stop Card */}
            <div className="rounded-xl bg-theme-card-subtle border border-theme-border px-3 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-amber-500/12 border border-amber-500/20 flex items-center justify-center shrink-0">
                  <MapPin className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] text-theme-muted block leading-none">
                    {isAtStop ? 'Current stop' : isCompleted ? 'Terminus' : 'Next stop'}
                  </span>
                  <span className="text-xs font-semibold text-theme-main truncate block mt-1">
                    {activeStopName}
                  </span>
                </div>
              </div>
              {!isEmergency && !isDetour && !isStale && (
                <span
                  className={`text-xs font-semibold tabular-nums shrink-0 px-2 py-1 rounded-lg border ${
                    isAtStop || isCompleted
                      ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                      : 'bg-theme-card text-theme-main border-theme-border'
                  }`}
                >
                  {etaHeadline}
                </span>
              )}
            </div>

            {/* Primary Live Telemetry Strip (Seats & Speed) */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-theme-card-subtle border border-theme-border px-3 py-2 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-theme-muted">
                    <Users className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
                    Seats left
                  </span>
                  <span className="font-semibold text-theme-main tabular-nums">{seatsLeft}</span>
                </div>
                <div className="w-full h-1 bg-theme-hover rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${occupancyPct >= 85 ? 'bg-amber-500' : 'bg-blue-500'}`}
                    style={{ width: `${Math.min(100, occupancyPct)}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl bg-theme-card-subtle border border-theme-border px-3 py-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs text-theme-muted">
                  <Gauge className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
                  Speed
                </span>
                <span className="text-xs font-semibold text-theme-main tabular-nums">
                  {speed} km/h
                </span>
              </div>
            </div>

            {/* Driver Contact Strip */}
            {(() => {
              const isSub = Boolean(vehicle.isDelegated);
              const displayDriverName = isSub
                ? (vehicle.delegateName || vehicle.driverName || 'Relief Driver')
                : (vehicle.driverName || 'Driver Ramesh K.');
              const displayDriverPhone = isSub
                ? (vehicle.delegatePhone || vehicle.driverPhone || '+91 98765 43210')
                : (vehicle.driverPhone || '+91 98480 00000');
              const driverInitials = displayDriverName
                .split(' ')
                .map((n) => n[0])
                .filter(Boolean)
                .slice(0, 2)
                .join('')
                .toUpperCase() || 'DR';

              return (
                <div className="pt-2.5 border-t border-theme-border-subtle flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-theme-card-subtle border border-theme-border flex items-center justify-center font-semibold text-xs text-theme-main shrink-0">
                      {driverInitials}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-theme-main flex items-center gap-1.5 truncate">
                        <span className="truncate">{displayDriverName}</span>
                        {isSub && (
                          <span className="text-[10px] font-medium bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/25 px-1.5 py-0.5 rounded-md shrink-0">
                            Substitute
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-theme-muted">
                        {isSub ? 'Relief driver on duty' : 'Assigned route driver'}
                      </p>
                    </div>
                  </div>

                  {isEmergency ? (
                    <a
                      href="tel:18004255555"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 dark:text-rose-400 border border-rose-500/30 text-xs font-semibold transition-colors duration-150 shrink-0"
                    >
                      <LifeBuoy className="w-3.5 h-3.5" />
                      <span>Helpline</span>
                    </a>
                  ) : (
                    <a
                      href={`tel:${displayDriverPhone.replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-theme-card-subtle hover:bg-theme-hover text-blue-600 dark:text-blue-400 border border-theme-border text-xs font-semibold transition-colors duration-150 shrink-0"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{isSub ? 'Call substitute' : 'Call driver'}</span>
                    </a>
                  )}
                </div>
              );
            })()}

            {/* Expanded Content: Telemetry Grid & Route Stops */}
            {isExpanded && (
              <div className="pt-3 border-t border-theme-border-subtle space-y-3">
                <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                  <div className="bg-theme-card-subtle p-2.5 rounded-xl border border-theme-border">
                    <span className="text-[11px] text-theme-muted block">Onboard</span>
                    <span className="text-sm font-semibold text-theme-main">{passengerCount}/{capacity}</span>
                  </div>

                  <div className="bg-theme-card-subtle p-2.5 rounded-xl border border-theme-border">
                    <span className="text-[11px] text-theme-muted block">Heading</span>
                    <span className="text-sm font-semibold text-theme-main">
                      {Math.round(heading)}° {formatCompassHeading(heading)}
                    </span>
                  </div>

                  <div className="bg-theme-card-subtle p-2.5 rounded-xl border border-theme-border">
                    <span className="text-[11px] text-theme-muted block">Load</span>
                    <span className="text-sm font-semibold text-amber-500 dark:text-amber-400">{occupancyPct}%</span>
                  </div>
                </div>

                <LinearRouteManifest
                  manifest={manifest}
                  progress={vehicle.progress}
                  isEmergency={isEmergency}
                  isLoading={loadingManifest}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default RideStatusSheet;
