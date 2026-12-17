import React from 'react';
import { Check, MapPin, Bus, AlertTriangle, Flag } from 'lucide-react';
import { RouteManifest, VehicleRouteProgress } from '../../types/route';

interface LinearRouteManifestProps {
  manifest: RouteManifest | null;
  progress?: VehicleRouteProgress | null;
  isEmergency?: boolean;
  isLoading?: boolean;
}

export const LinearRouteManifest: React.FC<LinearRouteManifestProps> = ({
  manifest,
  progress,
  isEmergency = false,
  isLoading = false,
}) => {
  if (isLoading) {
    return (
      <div className="bg-theme-card-subtle rounded-2xl p-4 border border-theme-border space-y-3 animate-pulse">
        <div className="h-4 bg-theme-border/60 rounded w-1/3 mb-4"></div>
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="w-5 h-5 rounded-full bg-theme-border/80 shrink-0"></div>
            <div className="h-3 bg-theme-border/60 rounded w-2/3"></div>
          </div>
        ))}
      </div>
    );
  }

  if (!manifest || manifest.stops.length === 0) {
    return (
      <div className="bg-theme-card-subtle rounded-2xl p-4 border border-theme-border text-center text-xs text-theme-muted">
        <MapPin className="w-5 h-5 mx-auto text-theme-muted mb-1 opacity-60" />
        Route stops unavailable.
      </div>
    );
  }

  const stops = manifest.stops;
  const totalStopsCount = stops.length;

  interface DisplayRow {
    stopId: string;
    name: string;
    code: string;
    stopOrder: number;
    role: 'PREVIOUS' | 'CURRENT' | 'NEXT';
    hasBus: boolean;
    status: string;
    distanceMeters?: number;
    etaSeconds?: number;
    isTerminus?: boolean;
  }

  let currentOrder = 1;
  let rows: DisplayRow[] = [];

  if (progress?.window) {
    const win = progress.window;
    currentOrder = win.currentStop.stopOrder;
    if (win.busPosition === 'TOP') {
      rows.push({ ...win.currentStop, role: 'CURRENT', hasBus: true });
      if (win.nextStop) {
        rows.push({ ...win.nextStop, role: 'NEXT', hasBus: false });
        const nextIdx = win.nextStop.stopOrder;
        if (nextIdx < stops.length) {
          rows.push({
            stopId: stops[nextIdx]!.stopId,
            name: stops[nextIdx]!.name,
            code: stops[nextIdx]!.code,
            stopOrder: stops[nextIdx]!.stopOrder,
            role: 'NEXT',
            hasBus: false,
            status: 'UPCOMING',
            isTerminus: nextIdx === totalStopsCount - 1,
          });
        }
      }
    } else if (win.busPosition === 'BOTTOM') {
      if (win.previousStop) {
        const prevPrevIdx = win.previousStop.stopOrder - 2;
        if (prevPrevIdx >= 0 && prevPrevIdx < stops.length) {
          rows.push({
            stopId: stops[prevPrevIdx]!.stopId,
            name: stops[prevPrevIdx]!.name,
            code: stops[prevPrevIdx]!.code,
            stopOrder: stops[prevPrevIdx]!.stopOrder,
            role: 'PREVIOUS',
            hasBus: false,
            status: 'DEPARTED',
          });
        }
        rows.push({ ...win.previousStop, role: 'PREVIOUS', hasBus: false });
      }
      rows.push({ ...win.currentStop, role: 'CURRENT', hasBus: true });
    } else {
      if (win.previousStop) rows.push({ ...win.previousStop, role: 'PREVIOUS', hasBus: false });
      rows.push({ ...win.currentStop, role: 'CURRENT', hasBus: true });
      if (win.nextStop) rows.push({ ...win.nextStop, role: 'NEXT', hasBus: false });
    }
  } else {
    const activeIdx = progress?.currentStopOrder
      ? Math.min(totalStopsCount - 1, Math.max(0, progress.currentStopOrder))
      : 0;
    const startIdx =
      totalStopsCount <= 3
        ? 0
        : activeIdx === 0
        ? 0
        : activeIdx >= totalStopsCount - 1
        ? totalStopsCount - 3
        : activeIdx - 1;
    currentOrder = stops[activeIdx]!.stopOrder;

    rows = stops.slice(startIdx, startIdx + 3).map((s, offset) => {
      const idx = startIdx + offset;
      const role: DisplayRow['role'] =
        idx < activeIdx ? 'PREVIOUS' : idx === activeIdx ? 'CURRENT' : 'NEXT';
      return {
        stopId: s.stopId,
        name: s.name,
        code: s.code,
        stopOrder: s.stopOrder,
        role,
        hasBus: role === 'CURRENT',
        status: role === 'PREVIOUS' ? 'DEPARTED' : role === 'CURRENT' ? 'EN_ROUTE' : 'UPCOMING',
        isTerminus: idx === totalStopsCount - 1,
      };
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] font-semibold text-theme-muted px-1">
        <span className="flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
          <span>Upcoming stops</span>
        </span>
        <span className="text-blue-600 dark:text-blue-400 text-[11px] bg-blue-500/10 px-2 py-0.5 rounded-md border border-blue-500/20 tabular-nums">
          Stop {currentOrder} of {totalStopsCount}
        </span>
      </div>

      <div className="bg-theme-card-subtle rounded-2xl p-4 border border-theme-border relative">
        {/* Vertical Rail Connector */}
        <div className="absolute left-[27px] top-[24px] bottom-[24px] w-[2px] bg-theme-border rounded-full" />

        <div className="space-y-4">
          {rows.map((row) => {
            const isCurrent = row.role === 'CURRENT';
            const isPrevious = row.role === 'PREVIOUS';

            // ETA / Status Label
            let etaLabel = isPrevious ? 'Departed' : `Stop #${row.stopOrder}`;
            if (isCurrent) {
              if (isEmergency) {
                etaLabel = 'BREAKDOWN';
              } else if (row.status === 'AT_STOP') {
                etaLabel = 'AT STOP';
              } else if (row.etaSeconds !== undefined && row.etaSeconds > 0) {
                const mins = Math.max(1, Math.round(row.etaSeconds / 60));
                etaLabel = `In ${mins}m (${row.distanceMeters ?? 0}m)`;
              } else {
                etaLabel = 'Approaching';
              }
            } else if (row.isTerminus) {
              etaLabel = 'Terminus';
            }

            return (
              <div key={row.stopId} className="flex items-center gap-3 relative z-10">
                {/* Node Dot / Bus Icon Anchor */}
                <div className="w-[23px] flex items-center justify-center shrink-0">
                  {row.hasBus ? (
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center shadow-md border transition-transform ${
                        isEmergency
                          ? 'bg-rose-600 text-white border-rose-300 ring-2 ring-rose-400/50'
                          : 'bg-blue-600 text-white border-white dark:border-slate-900 scale-105'
                      }`}
                      title="Bus Current Location"
                    >
                      <Bus className="w-3.5 h-3.5 fill-current" />
                    </div>
                  ) : isPrevious ? (
                    <div className="w-5 h-5 rounded-full bg-slate-700/80 text-blue-400 flex items-center justify-center border border-slate-600 shadow-sm">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </div>
                  ) : row.isTerminus ? (
                    <div className="w-5 h-5 rounded-full border border-amber-500/50 bg-amber-500/10 flex items-center justify-center text-amber-500 dark:text-amber-400">
                      <Flag className="w-2.5 h-2.5" />
                    </div>
                  ) : (
                    <div className="w-5 h-5 rounded-full border border-theme-border bg-theme-card flex items-center justify-center text-[10px] font-mono text-theme-muted">
                      {row.stopOrder}
                    </div>
                  )}
                </div>

                {/* Stop Name & Metadata */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`truncate text-xs ${
                        isCurrent
                          ? 'font-semibold text-theme-main'
                          : isPrevious
                          ? 'font-medium text-theme-muted line-through opacity-70'
                          : 'font-medium text-theme-muted'
                      }`}
                    >
                      {row.name}
                    </span>
                  </div>
                  <span className="text-[11px] text-theme-muted/80 block mt-0.5 tabular-nums">
                    {row.code} · {isCurrent ? 'Current target' : isPrevious ? 'Passed' : 'Upcoming'}
                  </span>
                </div>

                {/* Status / ETA Badge */}
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold shrink-0 tabular-nums ${
                    isEmergency && isCurrent
                      ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                      : isCurrent
                      ? 'bg-blue-500/20 text-blue-600 dark:text-blue-300 border border-blue-500/30'
                      : isPrevious
                      ? 'bg-theme-hover text-theme-muted'
                      : 'bg-theme-card text-theme-muted border border-theme-border'
                  }`}
                >
                  {isEmergency && isCurrent ? (
                    <span className="flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      Breakdown
                    </span>
                  ) : (
                    etaLabel
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
