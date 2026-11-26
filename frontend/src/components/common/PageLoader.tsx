import React from 'react';
import { Bus, Radio } from 'lucide-react';

interface PageLoaderProps {
  label?: string;
  sublabel?: string;
}

/**
 * Full-screen React.Suspense route fallback loader matching the Obsidian transit design.
 */
export const PageLoader: React.FC<PageLoaderProps> = ({
  label = 'Loading Transit Module...',
  sublabel = 'Synchronizing WebGL & Telemetry Services',
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-theme-canvas text-theme-main select-none px-4"
      role="status"
      aria-live="polite"
    >
      <div className="glass-panel rounded-3xl p-8 border border-theme-border shadow-2xl flex flex-col items-center gap-4 max-w-xs w-full text-center">
        <div className="relative flex items-center justify-center w-16 h-16">
          <span className="absolute inset-0 rounded-full border-2 border-amber-500/30 animate-ping" />
          <span className="absolute inset-1 rounded-full border-2 border-t-amber-500 border-r-transparent border-b-blue-500/40 border-l-transparent animate-spin" />
          <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 dark:text-amber-400">
            <Bus className="w-5 h-5" />
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-extrabold tracking-wider uppercase text-theme-main">
            {label}
          </p>
          <p className="text-[11px] font-mono text-theme-muted">{sublabel}</p>
        </div>
      </div>
    </div>
  );
};

interface MapCanvasLoaderProps {
  label?: string;
}

/**
 * Translucent radar overlay displayed inside MapLibre containers prior to tile & style readiness.
 */
export const MapCanvasLoader: React.FC<MapCanvasLoaderProps> = ({
  label = 'Initializing Vector Map Canvas...',
}) => {
  return (
    <div
      className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#090d14]/90 backdrop-blur-sm text-slate-200 pointer-events-none select-none"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-3 px-6 py-5 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-2xl">
        <div className="relative flex items-center justify-center w-12 h-12">
          <span className="absolute inset-0 rounded-full border-2 border-blue-500/30 animate-ping" />
          <span className="absolute inset-1 rounded-full border-2 border-t-blue-400 border-r-transparent border-b-amber-400/50 border-l-transparent animate-spin" />
          <Radio className="w-5 h-5 text-blue-400" />
        </div>
        <p className="text-xs font-bold tracking-wider uppercase text-slate-100">{label}</p>
        <span className="text-[10px] font-mono text-slate-400">
          Connecting Telemetry Layer...
        </span>
      </div>
    </div>
  );
};

interface SidebarSkeletonProps {
  count?: number;
}

/**
 * Shimmering skeleton cards for roster lists while initial SSE stream connects.
 */
export const SidebarSkeleton: React.FC<SidebarSkeletonProps> = ({ count = 5 }) => {
  return (
    <div className="space-y-2 p-2" role="status" aria-label="Loading active fleet roster">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/70 space-y-2 animate-pulse"
        >
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-28 rounded bg-slate-800" />
            <div className="h-4 w-14 rounded bg-slate-800" />
          </div>
          <div className="h-3 w-40 rounded bg-slate-800/80" />
          <div className="flex items-center justify-between pt-1">
            <div className="h-2.5 w-16 rounded bg-slate-800/70" />
            <div className="h-2.5 w-16 rounded bg-slate-800/70" />
          </div>
        </div>
      ))}
    </div>
  );
};
