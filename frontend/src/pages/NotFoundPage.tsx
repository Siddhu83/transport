import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Compass, Home, Route as RouteIcon, ShieldAlert } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

/**
 * Branded 404 Grace Page ("Route Terminus") for unmatched client-side paths.
 */
export const NotFoundPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  useDocumentTitle(
    '404 • Route Not Found',
    'The requested transit corridor or dashboard view could not be located.'
  );

  return (
    <div className="min-h-screen w-screen bg-theme-canvas text-theme-main flex items-center justify-center p-4 sm:p-6 select-none">
      <div className="max-w-md w-full glass-panel rounded-3xl border border-theme-border shadow-2xl p-6 sm:p-8 text-center space-y-6">
        {/* Status Pill & Icon */}
        <div className="flex flex-col items-center gap-3">
          <div className="relative flex items-center justify-center w-20 h-20 rounded-3xl bg-amber-500/10 border border-amber-500/30 text-amber-500 dark:text-amber-400 shadow-inner">
            <Compass className="w-10 h-10" />
            <span className="absolute -top-2 -right-2 px-2 py-0.5 rounded-full text-[10px] font-black font-mono bg-rose-500 text-white shadow-md flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              404
            </span>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-mono uppercase tracking-widest text-amber-500 dark:text-amber-400 font-bold">
              Route Terminus Reached
            </p>
            <h1 className="text-2xl font-black tracking-tight text-theme-main">
              Corridor Off the Map
            </h1>
            <p className="text-xs text-theme-muted leading-relaxed">
              The transit view or route path you requested does not exist or has been relocated.
            </p>
          </div>
        </div>

        {/* Requested Path Badge */}
        <div className="px-3.5 py-2.5 rounded-2xl bg-theme-card-subtle border border-theme-border text-xs font-mono text-theme-muted truncate">
          <span className="text-slate-500 mr-1.5">PATH:</span>
          <span className="text-theme-main font-semibold">{location.pathname}</span>
        </div>

        {/* Quick Recovery Actions */}
        <div className="space-y-2.5">
          <button
            onClick={() => navigate('/')}
            className="w-full py-3.5 px-5 rounded-2xl bg-blue-600 hover:bg-blue-500 active:scale-95 text-white text-xs font-extrabold tracking-wide uppercase flex items-center justify-center gap-2 shadow-lg shadow-blue-950/40 transition-all cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Return to Live Fleet Radar</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => navigate('/admin')}
              className="py-2.5 px-3 rounded-xl bg-theme-card-subtle hover:bg-theme-hover border border-theme-border text-theme-main text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
              <span>Control Tower</span>
            </button>

            <button
              onClick={() => navigate('/admin/route-studio')}
              className="py-2.5 px-3 rounded-xl bg-theme-card-subtle hover:bg-theme-hover border border-theme-border text-theme-main text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            >
              <RouteIcon className="w-3.5 h-3.5 text-blue-500" />
              <span>Route Studio</span>
            </button>
          </div>
        </div>

        <p className="text-[10px] font-mono text-theme-muted pt-1">
          ANITS Campus Transport System • Real-Time Telemetry Network
        </p>
      </div>
    </div>
  );
};

export default NotFoundPage;
