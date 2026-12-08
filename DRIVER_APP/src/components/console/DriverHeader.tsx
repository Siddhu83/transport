import React from 'react';
import { Maximize2, Minimize2, LogOut, Server } from 'lucide-react';

export interface DriverHeaderProps {
  driverName: string;
  vehicleLabel: string;
  routeNumber: string;
  isDelegated?: boolean;
  isFullscreen: boolean;
  headerTopPadding: string;
  onToggleFullscreen: () => void;
  onOpenServerConfig?: () => void;
  onLogout: () => void;
}

/**
 * Minimal cab-console top bar: keeps vehicle badge, driver name, and route
 * readable on narrow viewports with only essential global window controls.
 */
export const DriverHeader: React.FC<DriverHeaderProps> = ({
  driverName,
  vehicleLabel,
  routeNumber,
  isDelegated = false,
  isFullscreen,
  headerTopPadding,
  onToggleFullscreen,
  onOpenServerConfig,
  onLogout,
}) => {
  return (
    <header
      className="sticky top-0 z-40 bg-[#0a0e14] border-b border-slate-800/90 px-4 pb-3 transition-[padding] duration-200"
      style={{ paddingTop: headerTopPadding }}
    >
      <div className="max-w-md mx-auto flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 font-mono text-xs font-bold text-white tracking-tight shrink-0">
              {vehicleLabel}
            </span>
            <span className="text-xs font-semibold text-blue-400 font-mono shrink-0">
              {routeNumber}
            </span>
            {isDelegated && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-semibold uppercase tracking-wide text-amber-300 shrink-0">
                Relief
              </span>
            )}
          </div>
          <h1 className="text-sm font-semibold text-slate-200 truncate mt-1">
            {driverName}
          </h1>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenServerConfig && (
            <button
              type="button"
              onClick={onOpenServerConfig}
              className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Backend Server URL"
              aria-label="Backend Server URL"
            >
              <Server className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleFullscreen}
            className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-800 hover:border-rose-500/40 text-slate-300 hover:text-rose-300 flex items-center justify-center transition-colors cursor-pointer"
            title="Sign Out"
            aria-label="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
