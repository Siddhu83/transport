import React from 'react';
import { ThinkingOrb } from 'thinking-orbs';

function getOrbTheme(): 'dark' | 'light' {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light') {
    return 'light';
  }
  return 'dark';
}

interface PageLoaderProps {
  label?: string;
  sublabel?: string;
}

/**
 * Full-screen React.Suspense route fallback loader using the ThinkingOrb indicator.
 */
export const PageLoader: React.FC<PageLoaderProps> = ({
  label = 'Loading ANITS Transit...',
  sublabel = 'Synchronizing live map and telemetry services',
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-theme-canvas text-theme-main select-none px-4"
      role="status"
      aria-live="polite"
    >
      <div className="glass-panel rounded-3xl p-8 border border-theme-border shadow-2xl flex flex-col items-center gap-3.5 max-w-xs w-full text-center">
        <ThinkingOrb
          state="solving"
          size={64}
          theme={getOrbTheme()}
          color="#f59e0b"
        />

        <div className="space-y-1">
          <p className="text-xs font-semibold text-theme-main">
            {label}
          </p>
          <p className="text-[11px] text-theme-muted">{sublabel}</p>
        </div>
      </div>
    </div>
  );
};

interface MapCanvasLoaderProps {
  label?: string;
}

/**
 * Translucent ThinkingOrb overlay displayed inside MapLibre containers prior to tile & style readiness.
 */
export const MapCanvasLoader: React.FC<MapCanvasLoaderProps> = ({
  label = 'Initializing vector map...',
}) => {
  return (
    <div
      className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#090d14]/88 backdrop-blur-md text-slate-200 pointer-events-none select-none"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-3 px-6 py-5 rounded-2xl bg-[#101622]/95 border border-slate-800 shadow-2xl text-center">
        <ThinkingOrb
          state="solving"
          size={64}
          theme="dark"
          color="#f59e0b"
        />
        <p className="text-xs font-semibold text-slate-100 mt-0.5">{label}</p>
        <span className="text-[11px] text-slate-400">
          Connecting live telemetry layer...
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
