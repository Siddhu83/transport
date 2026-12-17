import React from 'react';
import {
  Sun,
  Moon,
  Maximize2,
  Minimize2,
  Radio,
  RotateCcw,
} from 'lucide-react';

interface SettingsViewProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  latencyMs?: number | null;
  isConnected: boolean;
  streamStatus?: string;
  onResetPreferences: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  onToggleTheme,
  isFullscreen,
  onToggleFullscreen,
  latencyMs,
  isConnected,
  streamStatus,
  onResetPreferences,
}) => {
  const topPadding = isFullscreen
    ? 'calc(max(env(safe-area-inset-top, 0px), 2rem) + 5rem)'
    : 'calc(max(env(safe-area-inset-top, 0px), 0.5rem) + 5rem)';
  const bottomPadding = 'calc(max(env(safe-area-inset-bottom, 0px), 0.75rem) + 4.75rem)';

  return (
    <div
      className="fixed inset-0 z-20 px-4 overflow-y-auto bg-theme-canvas/95 backdrop-blur-xl transition-[padding] duration-200"
      style={{
        paddingTop: topPadding,
        paddingBottom: bottomPadding,
      }}
    >
      <div className="max-w-md mx-auto space-y-4 pb-6">
        {/* Section 1: Display & Appearance */}
        <div className="glass-panel rounded-2xl p-4 border border-theme-border space-y-3 shadow-lg">
          <h2 className="text-xs font-semibold text-theme-muted">
            Display & appearance
          </h2>

          {/* Theme Toggler */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-theme-card-subtle border border-theme-border text-amber-500 dark:text-amber-400 shrink-0">
                {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-theme-main">Visual theme</p>
                <p className="text-[11px] text-theme-muted truncate">
                  {theme === 'dark' ? 'Dark obsidian canvas' : 'Light daylight map'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-theme-hover hover:opacity-90 text-amber-600 dark:text-amber-300 border border-theme-border transition-colors active:scale-95 shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? 'Dark' : 'Light'}
            </button>
          </div>

          {/* Fullscreen Mode */}
          <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-theme-border-subtle">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-theme-card-subtle border border-theme-border text-theme-muted shrink-0">
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-theme-main">Full-screen map</p>
                <p className="text-[11px] text-theme-muted truncate">Hide browser chrome while tracking</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleFullscreen}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-theme-hover hover:opacity-90 text-theme-main border border-theme-border transition-colors active:scale-95 shrink-0 cursor-pointer"
            >
              {isFullscreen ? 'Exit' : 'Enable'}
            </button>
          </div>
        </div>

        {/* Section 2: Live Connection Status */}
        <div className="glass-panel rounded-2xl p-4 border border-theme-border space-y-3 shadow-lg">
          <h2 className="text-xs font-semibold text-theme-muted">
            Live status
          </h2>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between bg-theme-card-subtle p-2.5 rounded-xl border border-theme-border">
              <span className="text-theme-muted text-[11px] flex items-center gap-1.5">
                <Radio className={`w-3.5 h-3.5 ${isConnected ? 'text-emerald-500 dark:text-emerald-400' : 'text-amber-500'}`} />
                Live updates
              </span>
              <span className={`font-semibold ${isConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                {isConnected ? 'Connected' : streamStatus || 'Reconnecting'}
              </span>
            </div>

            <div className="flex items-center justify-between bg-theme-card-subtle p-2.5 rounded-xl border border-theme-border">
              <span className="text-theme-muted text-[11px]">Response latency</span>
              <span className="text-blue-600 dark:text-blue-400 font-semibold tabular-nums">
                {isConnected ? (latencyMs != null ? `${latencyMs} ms` : 'Active') : '--'}
              </span>
            </div>
          </div>
        </div>

        {/* Section 3: Local State */}
        <div className="glass-panel rounded-2xl p-4 border border-theme-border space-y-3 shadow-lg">
          <h2 className="text-xs font-semibold text-theme-muted">
            Local state
          </h2>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-theme-main">Reset map view</p>
              <p className="text-[11px] text-theme-muted">Clear selected bus and recenter camera</p>
            </div>

            <button
              type="button"
              onClick={onResetPreferences}
              className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-500 hover:text-rose-400 bg-rose-500/10 border border-rose-500/20 active:scale-95 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <p className="text-center text-[11px] text-theme-muted pt-1">
          ANITS Campus Transit
        </p>
      </div>
    </div>
  );
};

export default SettingsView;
