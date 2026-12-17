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

  let title = 'Enable location access';
  let description =
    'Grant precise location access so the Captain Console can track your bus immediately.';
  let ctaLabel = 'Allow location';
  let action = onEnableLocation;

  if (!missingPermission && missingGps) {
    title = 'Device GPS is off';
    description =
      'Turn on your phone location toggle to broadcast live bus coordinates.';
    ctaLabel = 'Turn on GPS';
    action = onEnableLocation;
  } else if (!missingPermission && !missingGps && missingBg) {
    title = 'Allow background location';
    description =
      'Set location access to "Allow all the time" in Settings so tracking continues when the screen locks.';
    ctaLabel = 'Open settings';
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
            <p className="text-xs font-semibold text-amber-200">{title}</p>
            <p className="text-[11px] text-amber-100/80 leading-snug mt-0.5">{description}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={action}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-colors shrink-0 cursor-pointer flex items-center gap-1.5"
        >
          {ctaLabel === 'Open settings' && <Settings className="w-3.5 h-3.5" />}
          <span>{ctaLabel}</span>
        </button>
      </div>
    </ConsoleCard>
  );
};
