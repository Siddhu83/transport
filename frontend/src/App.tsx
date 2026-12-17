import React, { useState, useEffect, lazy, Suspense } from 'react';
import { useLocation, useNavigate, Routes, Route } from 'react-router-dom';
import { FleetCanvas, VehicleFeatureProperties } from './components/map/FleetCanvas';
import { useTelemetryStream } from './hooks/useTelemetryStream';
import { useFleetInterpolation } from './hooks/useFleetInterpolation';
import { MobileHeader } from './components/mobile/MobileHeader';
import { RideStatusSheet } from './components/mobile/RideStatusSheet';
import { MobileNavBar, NavTab } from './components/mobile/MobileNavBar';
import { SettingsView } from './components/mobile/SettingsView';
import { PageLoader } from './components/common/PageLoader';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { useDocumentTitle } from './hooks/useDocumentTitle';
import { Bus, AlertCircle, X } from 'lucide-react';

const AdminLogin = lazy(() => import('./pages/admin/AdminLogin'));
const ControlTower = lazy(() => import('./pages/admin/ControlTower'));
const RouteStudio = lazy(() => import('./pages/admin/RouteStudio'));
const FleetManager = lazy(() => import('./pages/admin/FleetManager'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

interface StudentTransitShellProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

const StudentTransitShell: React.FC<StudentTransitShellProps> = ({ theme, onToggleTheme }) => {
  const location = useLocation();
  const navigate = useNavigate();

  // Derive active tab from URL path
  const getTabFromPath = (pathname: string): NavTab => {
    if (pathname.startsWith('/settings')) return 'settings';
    if (pathname.startsWith('/mybus')) return 'mybus';
    return 'home';
  };

  const activeTab = getTabFromPath(location.pathname);

  useDocumentTitle(
    activeTab === 'mybus'
      ? 'My Bus ETA'
      : activeTab === 'settings'
      ? 'Settings'
      : 'Live Fleet Radar',
    activeTab === 'mybus'
      ? 'Real-time bus tracking, upcoming stop timeline, and driver contact info.'
      : activeTab === 'settings'
      ? 'Customize transit display theme, fullscreen mode, and telemetry preferences.'
      : 'Real-time college bus GPS tracking, live arrival ETAs, and campus transit map.'
  );

  const [selectedBusId, setSelectedBusId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showFleetList, setShowFleetList] = useState<boolean>(false);
  const [recenterTrigger, setRecenterTrigger] = useState<number>(0);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  // Fullscreen Synchronizer (Handles Esc key, back gesture, and programmatic toggles)
  useEffect(() => {
    const handleFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      document.documentElement.setAttribute('data-fullscreen', active ? 'true' : 'false');
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen()
        .then(() => {
          setIsFullscreen(true);
          document.documentElement.setAttribute('data-fullscreen', 'true');
        })
        .catch(() => {});
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen()
          .then(() => {
            setIsFullscreen(false);
            document.documentElement.setAttribute('data-fullscreen', 'false');
          })
          .catch(() => {});
      }
    }
  };

  // 1. Hook: Manage Fastify Server-Sent Events (SSE) telemetry connection
  const { geoJsonData: rawGeoJson, status: streamStatus, latencyMs, isConnected } = useTelemetryStream();

  // 2. Hook: 60 FPS WebGL Linear Interpolation (LERP) movement smoothing
  const interpolatedGeoJson = useFleetInterpolation(rawGeoJson, {
    defaultDurationMs: 5000,
  });

  // Dynamically extract the selected vehicle feature
  const selectedFeature = interpolatedGeoJson.features.find(
    (f) => f.properties.busId === selectedBusId
  );
  const selectedVehicleProps: VehicleFeatureProperties | null = selectedFeature
    ? (selectedFeature.properties as VehicleFeatureProperties)
    : null;

  // Filtered vehicles for live search or active fleet directory
  const isSearching = searchQuery.trim().length > 0;
  const dropdownVehicles = isSearching
    ? interpolatedGeoJson.features.filter((f) => {
        const query = searchQuery.toLowerCase();
        const plate = (f.properties.plateNumber || '').toLowerCase();
        const busId = (f.properties.busId || '').toLowerCase();
        const routeName = (f.properties.routeName || '').toLowerCase();
        return plate.includes(query) || busId.includes(query) || routeName.includes(query);
      })
    : showFleetList
    ? interpolatedGeoJson.features
    : [];

  // Handler: Selecting a bus (from map, search, or corridor directory)
  const handleSelectBus = (vehicle: VehicleFeatureProperties | null) => {
    if (!vehicle) {
      setSelectedBusId(null);
      navigate('/');
      return;
    }
    setSelectedBusId(vehicle.busId);
    setSearchQuery('');
    setShowFleetList(false);
    navigate('/mybus');
  };

  // Handler: User clicks Back to global fleet
  const handleBackToHome = () => {
    setSelectedBusId(null);
    navigate('/');
  };

  // Handler: Tapping footer navigation tabs
  const handleTabChange = (tab: NavTab) => {
    if (tab === 'home') {
      setSelectedBusId(null);
      navigate('/');
    } else if (tab === 'mybus') {
      if (!selectedBusId && interpolatedGeoJson.features.length > 0) {
        const firstBus = interpolatedGeoJson.features[0]?.properties as VehicleFeatureProperties;
        if (firstBus) {
          setSelectedBusId(firstBus.busId);
        }
      }
      navigate('/mybus');
    } else if (tab === 'settings') {
      navigate('/settings');
    }
  };

  // Handler: Reset Preferences & State
  const handleResetPreferences = () => {
    setSelectedBusId(null);
    navigate('/');
    setSearchQuery('');
    setRecenterTrigger((prev) => prev + 1);
  };

  const showDropdown =
    activeTab === 'home' &&
    (isSearching || (showFleetList && interpolatedGeoJson.features.length > 0));

  const dropdownContent = showDropdown ? (
    <div className="glass-panel border border-theme-border rounded-2xl p-2 shadow-2xl backdrop-blur-xl space-y-1 max-h-60 overflow-y-auto">
      {dropdownVehicles.length > 0 ? (
        dropdownVehicles.map((f) => {
          const p = f.properties;
          return (
            <button
              key={p.busId}
              type="button"
              onClick={() => handleSelectBus(p as VehicleFeatureProperties)}
              className="w-full min-h-[44px] text-left p-2.5 rounded-xl hover:bg-theme-hover flex items-center justify-between text-xs transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
                  <Bus className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <span className="font-semibold text-theme-main block truncate">
                    {p.plateNumber || `BUS-${p.busId.slice(0, 4)}`}
                  </span>
                  <span className="text-[11px] text-theme-muted block truncate">
                    {p.routeName || 'Campus corridor'}
                  </span>
                </div>
              </div>
              <span className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold bg-blue-500/10 px-2 py-0.5 rounded-md tabular-nums shrink-0">
                {Math.round(p.speed ?? 0)} km/h
              </span>
            </button>
          );
        })
      ) : (
        <div className="p-4 text-center text-xs text-theme-muted">
          No active buses matching &ldquo;{searchQuery}&rdquo;
        </div>
      )}
    </div>
  ) : null;

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none bg-theme-canvas text-theme-main font-sans">
      {showDropdown && (
        <div
          aria-hidden="true"
          onClick={() => {
            setShowFleetList(false);
            setSearchQuery('');
          }}
          className="fixed inset-0 z-20"
        />
      )}

      {/* 1. Mobile Header & Docked Search/Fleet Dropdown */}
      <MobileHeader
        activeTab={activeTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onBackToHome={handleBackToHome}
        selectedBusPlate={selectedVehicleProps?.plateNumber}
        selectedBusName={
          selectedVehicleProps?.plateNumber
            ? `${selectedVehicleProps.plateNumber}`
            : selectedBusId
            ? `BUS-${selectedBusId.slice(0, 4).toUpperCase()}`
            : undefined
        }
        selectedRouteName={selectedVehicleProps?.routeName}
        latencyMs={latencyMs}
        isConnected={isConnected}
        totalBusesCount={interpolatedGeoJson.features.length}
        isFullscreen={isFullscreen}
        onToggleFleetList={() => setShowFleetList((prev) => !prev)}
        dropdownContent={dropdownContent}
      />

      {/* Floating Location / Warning Toast Notification (Glassmorphism & z-50 forward) */}
      {locationNotice && (
        <div
          className="fixed left-3.5 right-3.5 max-w-md mx-auto z-50 p-3.5 rounded-2xl border border-amber-500/40 bg-theme-card/90 dark:bg-amber-950/70 backdrop-blur-2xl shadow-[0_8px_30px_rgba(245,158,11,0.2)] flex items-center gap-3 text-amber-500 dark:text-amber-400 select-none animate-in fade-in slide-in-from-top-3 duration-200"
          style={{ top: 'calc(max(env(safe-area-inset-top, 0px), 0.75rem) + 4.5rem)' }}
        >
          <div className="p-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 shrink-0">
            <AlertCircle className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          </div>
          <p className="text-xs font-sans font-medium text-theme-main flex-1 leading-snug">
            {locationNotice}
          </p>
          <button
            onClick={() => setLocationNotice(null)}
            className="text-theme-muted hover:text-theme-main p-1.5 rounded-lg hover:bg-theme-hover transition-colors cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. Full-Bleed MapLibre WebGL Canvas (Underlying Base Layer) */}
      <div className="absolute inset-0 w-full h-full z-0">
        <FleetCanvas
          geoJsonData={interpolatedGeoJson}
          onVehicleSelect={handleSelectBus}
          selectedBusId={selectedBusId}
          latencyMs={latencyMs}
          streamStatus={streamStatus}
          theme={theme}
          hideControls={activeTab === 'settings'}
          recenterTrigger={recenterTrigger}
          onRecenter={() => setRecenterTrigger((prev) => prev + 1)}
          onLocationNotice={setLocationNotice}
        />
      </div>

      {/* 3. Multi-Snap Bottom Sheet (Active Ride Focus / My Bus Tab) */}
      {selectedVehicleProps && activeTab === 'mybus' && (
        <RideStatusSheet
          vehicle={selectedVehicleProps}
          onClose={handleBackToHome}
          onRecenter={() => setRecenterTrigger((prev) => prev + 1)}
        />
      )}

      {/* 4. Settings & Preferences View (When Settings Tab Active) */}
      {activeTab === 'settings' && (
        <SettingsView
          theme={theme}
          onToggleTheme={onToggleTheme}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
          latencyMs={latencyMs}
          isConnected={isConnected}
          streamStatus={streamStatus}
          onResetPreferences={handleResetPreferences}
        />
      )}

      {/* 6. Fixed Mobile Bottom Navigation Bar (Home, My Bus, Routes, Settings) */}
      <MobileNavBar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        hasActiveBus={Boolean(selectedBusId)}
      />
    </div>
  );
};

export const App: React.FC = () => {
  // Theme Management (Default Dark Obsidian)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('ats_theme');
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  });

  // Theme Synchronizer across Student PWA, Admin & 404 routes
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('ats_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const studentShell = <StudentTransitShell theme={theme} onToggleTheme={toggleTheme} />;

  return (
    <Suspense fallback={<PageLoader label="Loading ANITS Transit..." />}>
      <Routes>
        <Route path="/" element={studentShell} />
        <Route path="/mybus" element={studentShell} />
        <Route path="/settings" element={studentShell} />
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
              <ControlTower />
            </ProtectedRoute>
          }
        />
        <Route
          path="/control-tower"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
              <ControlTower />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/route-studio"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
              <RouteStudio />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/routes"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
              <RouteStudio />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/buses"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
              <FleetManager />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/fleet"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
              <FleetManager />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
};

export default App;
