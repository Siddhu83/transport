import React from 'react';
import { MapPin, Settings } from 'lucide-react';
import { ConsoleCard } from './ConsoleCard';
import { LocationReadinessStatus } from '../../services/nativeBridge';

export interface GpsReadinessBannerProps {
  readiness: LocationReadinessStatus | null;
  onEnableLocation: () => void;
  onOpenSettings: () => void;
  showBackgroundPrompt?: boolean;
}

/**
 * Uber/Rapido-style pre-flight readiness banner shown only while location
 * permission or device GPS needs driver action; stays hidden once ready.
 */
export const GpsReadinessBanner: React.FC<GpsReadinessBannerProps> = ({
  readiness,
  onEnableLocation,
  onOpenSettings,
  showBackgroundPrompt = true,
}) => {
  if (!readiness) return null;

  const missingPermission = !readiness.hasFineLocation && !readiness.hasCoarseLocation;
  const missingGps = !readiness.isGpsEnabled;
  const missingBg = showBackgroundPrompt && !readiness.hasBackgroundLocation;

  if (!missingPermission && !missingGps && !missingBg) {
    return null;
  }

  let title = 'Enable Location Access';
  let description =
    'Grant precise location permission so the Captain Console can track your bus immediately.';
  let ctaLabel = 'Allow Location';
  let action = onEnableLocation;

  if (!missingPermission && missingGps) {
    title = 'Device GPS Is Turned Off';
    description =
      'Turn on your phone Location / GPS toggle to broadcast live bus coordinates to students.';
    ctaLabel = 'Turn On GPS';
    action = onEnableLocation;
  } else if (!missingPermission && !missingGps && missingBg) {
    title = 'Allow Background Location';
    description =
      'Set location access to "Allow all the time" in App Settings so tracking continues when the screen locks.';
    ctaLabel = 'Open Settings';
    action = onOpenSettings;
  }

  return (
    <ConsoleCard tone="warning">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0 mt-0.5">
            <MapPin className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-amber-200">{title}</p>
            <p className="text-[11px] text-amber-100/80 leading-snug mt-0.5">{description}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={action}
          className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] tracking-wide uppercase transition-colors shrink-0 cursor-pointer flex items-center gap-1"
        >
          {ctaLabel === 'Open Settings' && <Settings className="w-3.5 h-3.5" />}
          <span>{ctaLabel}</span>
        </button>
      </div>
    </ConsoleCard>
  );
};
