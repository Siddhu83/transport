import React from 'react';
import { Bus, Check, Flag, MapPin } from 'lucide-react';
import { RouteManifest } from '../../types/route';
import { ConsoleCard } from './ConsoleCard';

export interface RouteWindowCardProps {
  routeManifest: RouteManifest | null;
  activeStopIndex: number;
  loadingManifest: boolean;
}

interface DisplayRow {
  stopId: string;
  name: string;
  code: string;
  stopOrder: number;
  hasBus: boolean;
  isPassed: boolean;
  isTerminus: boolean;
  statusText: string;
}

/**
 * Displays the 3-stop sliding progress window synced from backend
 * geofence progression or offline GPS fallback.
 */
export const RouteWindowCard: React.FC<RouteWindowCardProps> = ({
  routeManifest,
  activeStopIndex,
  loadingManifest,
}) => {
  const stops = routeManifest?.stops || [];
  const totalStops = stops.length;
  const displayRows: DisplayRow[] = [];

  if (stops.length > 0) {
    if (activeStopIndex === 0) {
      displayRows.push({
        stopId: stops[0]!.stopId,
        name: stops[0]!.name,
        code: stops[0]!.code,
        stopOrder: 1,
        hasBus: true,
        isPassed: false,
        isTerminus: false,
        statusText: 'Origin Terminal • Current Stop',
      });
      if (stops.length > 1) {
        displayRows.push({
          stopId: stops[1]!.stopId,
          name: stops[1]!.name,
          code: stops[1]!.code,
          stopOrder: 2,
          hasBus: false,
          isPassed: false,
          isTerminus: stops.length === 2,
          statusText: `+${stops[1]!.estimatedMinutesFromStart}m Scheduled`,
        });
      }
      if (stops.length > 2) {
        displayRows.push({
          stopId: stops[2]!.stopId,
          name: stops[2]!.name,
          code: stops[2]!.code,
          stopOrder: 3,
          hasBus: false,
          isPassed: false,
          isTerminus: stops.length === 3,
          statusText: `+${stops[2]!.estimatedMinutesFromStart}m Scheduled`,
        });
      }
    } else if (activeStopIndex >= totalStops - 1) {
      if (totalStops > 2) {
        const p2 = stops[totalStops - 3]!;
        displayRows.push({
          stopId: p2.stopId,
          name: p2.name,
          code: p2.code,
          stopOrder: p2.stopOrder,
          hasBus: false,
          isPassed: true,
          isTerminus: false,
          statusText: 'Departed',
        });
      }
      if (totalStops > 1) {
        const p1 = stops[totalStops - 2]!;
        displayRows.push({
          stopId: p1.stopId,
          name: p1.name,
          code: p1.code,
          stopOrder: p1.stopOrder,
          hasBus: false,
          isPassed: true,
          isTerminus: false,
          statusText: 'Departed',
        });
      }
      const cur = stops[totalStops - 1]!;
      displayRows.push({
        stopId: cur.stopId,
        name: cur.name,
        code: cur.code,
        stopOrder: cur.stopOrder,
        hasBus: true,
        isPassed: false,
        isTerminus: true,
        statusText: 'Route Terminus • Destination Reached',
      });
    } else {
      const prev = stops[activeStopIndex - 1]!;
      const cur = stops[activeStopIndex]!;
      const next = stops[activeStopIndex + 1]!;

      displayRows.push({
        stopId: prev.stopId,
        name: prev.name,
        code: prev.code,
        stopOrder: prev.stopOrder,
        hasBus: false,
        isPassed: true,
        isTerminus: false,
        statusText: 'Departed',
      });
      displayRows.push({
        stopId: cur.stopId,
        name: cur.name,
        code: cur.code,
        stopOrder: cur.stopOrder,
        hasBus: true,
        isPassed: false,
        isTerminus: false,
        statusText: `Active Geofenced Target • ~${cur.geofenceRadiusMeters}m Zone`,
      });
      displayRows.push({
        stopId: next.stopId,
        name: next.name,
        code: next.code,
        stopOrder: next.stopOrder,
        hasBus: false,
        isPassed: false,
        isTerminus: activeStopIndex + 1 === totalStops - 1,
        statusText: `+${next.estimatedMinutesFromStart}m Scheduled`,
      });
    }
  }

  return (
    <ConsoleCard
      title="Route Progress (3-Stop Window)"
      icon={<MapPin className="w-3.5 h-3.5 text-blue-400" />}
      headerRight={
        <span className="font-mono text-[11px] font-semibold text-blue-300 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/25 tabular-nums">
          Stop {totalStops > 0 ? activeStopIndex + 1 : 0} / {totalStops}
        </span>
      }
    >
      <div className="relative space-y-2.5 text-xs">
        {loadingManifest && !routeManifest ? (
          <div className="space-y-2.5 py-1 animate-pulse" role="status" aria-label="Loading corridor stops">
            {[1, 2, 3].map((row) => (
              <div key={row} className="flex items-center gap-3 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/80">
                <div className="w-6 h-6 rounded-full bg-slate-800 shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 w-36 rounded bg-slate-800" />
                  <div className="h-2.5 w-24 rounded bg-slate-800/70" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {displayRows.length > 1 && (
              <div className="absolute left-[22px] top-[24px] bottom-[24px] w-px bg-slate-800 z-0" />
            )}

            {displayRows.map((row) => (
              <div
                key={row.stopId}
                className={`flex items-center gap-3 p-3 rounded-lg border relative z-10 transition-colors ${
                  row.hasBus
                    ? 'bg-slate-950 border-blue-500/50'
                    : row.isPassed
                    ? 'bg-slate-950/40 border-slate-800/60 text-slate-400'
                    : 'bg-slate-950/40 border-slate-800/60 text-slate-300'
                }`}
              >
                <div className="w-6 h-6 flex items-center justify-center shrink-0">
                  {row.hasBus ? (
                    <div
                      className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center border border-blue-400/50"
                      title="Bus Current Position"
                    >
                      <Bus className="w-3.5 h-3.5" />
                    </div>
                  ) : row.isPassed ? (
                    <div className="w-5 h-5 rounded-full bg-slate-900 flex items-center justify-center text-blue-400 border border-slate-700">
                      <Check className="w-3 h-3 stroke-[2.5]" />
                    </div>
                  ) : row.isTerminus ? (
                    <div className="w-5 h-5 rounded-full border border-amber-500/50 bg-amber-500/10 flex items-center justify-center text-amber-400">
                      <Flag className="w-2.5 h-2.5" />
                    </div>
                  ) : (
                    <div className="w-5 h-5 rounded-full border border-slate-700 bg-slate-900 flex items-center justify-center text-[10px] text-slate-400 font-mono">
                      {row.stopOrder}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <span
                    className={`truncate block ${
                      row.hasBus
                        ? 'font-bold text-white text-sm'
                        : row.isPassed
                        ? 'font-medium text-slate-500 line-through text-xs'
                        : 'font-medium text-slate-200 text-xs'
                    }`}
                  >
                    {row.name}
                  </span>
                  <span className="text-[11px] text-slate-400 block mt-0.5 truncate">
                    {row.code} • {row.statusText}
                  </span>
                </div>

                <span
                  className={`text-[10px] px-2 py-0.5 rounded font-semibold shrink-0 tabular-nums ${
                    row.hasBus
                      ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                      : row.isPassed
                      ? 'bg-slate-900 text-slate-500'
                      : 'bg-slate-900 text-slate-400 border border-slate-800'
                  }`}
                >
                  {row.hasBus ? 'Active Target' : row.isPassed ? 'Departed' : `Stop #${row.stopOrder}`}
                </span>
              </div>
            ))}
          </>
        )}
      </div>
    </ConsoleCard>
  );
};
