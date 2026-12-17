import { Radio, ArrowLeft, Search, X, Bus } from 'lucide-react';

interface MobileHeaderProps {
  activeTab: 'home' | 'mybus' | 'settings';
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onBackToHome: () => void;
  selectedBusPlate?: string;
  selectedBusName?: string;
  selectedRouteName?: string;
  latencyMs?: number | null;
  isConnected: boolean;
  totalBusesCount?: number;
  isFullscreen?: boolean;
  onToggleFleetList?: () => void;
  dropdownContent?: React.ReactNode;
}

export const MobileHeader: React.FC<MobileHeaderProps> = ({
  activeTab,
  searchQuery,
  onSearchChange,
  onBackToHome,
  selectedBusPlate,
  selectedBusName,
  selectedRouteName,
  latencyMs,
  isConnected,
  totalBusesCount = 0,
  isFullscreen = false,
  onToggleFleetList,
  dropdownContent,
}) => {
  const getGreeting = (): string => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const dynamicBusTitle = selectedBusName || selectedBusPlate || 'Fleet bus';
  const topPadding = isFullscreen
    ? 'max(env(safe-area-inset-top, 0px), 2rem)'
    : 'max(env(safe-area-inset-top, 0px), 0.5rem)';

  return (
    <header
      className="fixed top-0 left-0 right-0 z-30 pointer-events-none px-3 sm:px-4 transition-[padding] duration-200"
      style={{ paddingTop: topPadding }}
    >
      <div className="max-w-md mx-auto pointer-events-auto space-y-2">
        {/* State A: Home / Fleet Explorer Mode */}
        {activeTab === 'home' && (
          <>
            <div className="glass-panel rounded-2xl p-3.5 shadow-xl border border-theme-border space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h1 className="text-sm font-semibold tracking-tight text-theme-main truncate">
                    {getGreeting()}
                  </h1>
                  <div className="text-[11px] text-theme-muted mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span>ANITS Campus Transit</span>
                    <span aria-hidden="true">·</span>
                    {onToggleFleetList && totalBusesCount > 0 ? (
                      <button
                        type="button"
                        onClick={onToggleFleetList}
                        className="px-2 py-0.5 rounded-md bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 font-semibold transition-colors cursor-pointer tabular-nums"
                      >
                        {totalBusesCount} {totalBusesCount === 1 ? 'bus' : 'buses'} active
                      </button>
                    ) : (
                      <span className="text-blue-600 dark:text-blue-400 font-semibold tabular-nums">
                        {totalBusesCount} {totalBusesCount === 1 ? 'bus' : 'buses'} active
                      </span>
                    )}
                  </div>
                </div>

                {/* Live Latency Pill */}
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-theme-card-subtle border border-theme-border text-[11px] tabular-nums shrink-0">
                  <Radio
                    className={`w-3 h-3 ${
                      isConnected ? 'text-emerald-500 dark:text-emerald-400' : 'text-amber-500 dark:text-amber-400'
                    }`}
                  />
                  <span className={isConnected ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400 font-medium'}>
                    {isConnected ? (latencyMs != null ? `${latencyMs} ms` : 'Live') : 'Connecting'}
                  </span>
                </div>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-theme-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search bus number or corridor..."
                  className="w-full h-10 bg-theme-card-subtle border border-theme-border rounded-xl pl-9 pr-10 text-xs text-theme-main placeholder:text-theme-muted focus:outline-none focus:border-amber-500/60 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    aria-label="Clear bus search"
                    className="w-8 h-8 rounded-lg flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-theme-muted hover:text-theme-main hover:bg-theme-hover transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {dropdownContent}
          </>
        )}

        {/* State B: In-Ride Active Tracker Mode */}
        {activeTab === 'mybus' && (
          <div className="glass-panel rounded-2xl px-3 py-2.5 shadow-xl border border-theme-border grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="flex justify-start">
              <button
                type="button"
                onClick={onBackToHome}
                className="min-h-[38px] flex items-center gap-1.5 text-xs font-semibold text-theme-muted hover:text-theme-main bg-theme-hover px-2.5 py-1.5 rounded-xl border border-theme-border transition-colors active:scale-95 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Fleet map</span>
              </button>
            </div>

            <div className="text-center max-w-[180px] px-1 justify-self-center">
              <h2 className="text-xs font-semibold text-theme-main flex items-center gap-1.5 justify-center truncate">
                <Bus className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                <span className="truncate">{dynamicBusTitle}</span>
              </h2>
              <p className="text-[11px] text-blue-600 dark:text-blue-400 truncate max-w-[170px]">
                {selectedRouteName || 'Live tracking'}
              </p>
            </div>

            <div className="flex justify-end">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-theme-card-subtle border border-theme-border text-[11px]">
                <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Live</span>
              </div>
            </div>
          </div>
        )}

        {/* State D: Settings Header */}
        {activeTab === 'settings' && (
          <div className="glass-panel rounded-2xl px-4 py-3 shadow-xl border border-theme-border flex items-center justify-between">
            <div>
              <h1 className="text-sm font-semibold text-theme-main">
                Settings
              </h1>
              <p className="text-[11px] text-theme-muted">Display, live status, and map view</p>
            </div>
          </div>
        )}
      </div>
    </header>
  );
};

export default MobileHeader;
