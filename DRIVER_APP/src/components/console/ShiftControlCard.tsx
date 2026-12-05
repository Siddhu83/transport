import React from 'react';
import { Clock, Lock, Play, QrCode, Route as RouteIcon, Square } from 'lucide-react';
import { ConsoleCard } from './ConsoleCard';

export interface ShiftControlCardProps {
  corridorName: string;
  routeNumber: string;
  busNumber?: string;
  licensePlate?: string;
  isRunning: boolean;
  isDelegated: boolean;
  isDelegationLocked: boolean;
  shiftDurationFormatted: string;
  onToggleTracking: () => void;
  onOpenRouteModal: () => void;
  onOpenDelegateModal: () => void;
}

/**
 * Primary shift command panel housing corridor metadata, duty timer,
 * Start/End shift action, and non-delegated shift prep actions.
 */
export const ShiftControlCard: React.FC<ShiftControlCardProps> = ({
  corridorName,
  routeNumber,
  busNumber,
  licensePlate,
  isRunning,
  isDelegated,
  isDelegationLocked,
  shiftDurationFormatted,
  onToggleTracking,
  onOpenRouteModal,
  onOpenDelegateModal,
}) => {
  return (
    <ConsoleCard
      title="Shift Control"
      headerRight={
        <span className="font-mono text-[11px] font-semibold text-slate-300 tabular-nums flex items-center gap-1">
          <Clock className="w-3 h-3 text-slate-400" />
          {isRunning ? shiftDurationFormatted : '--:--'}
        </span>
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white truncate">{corridorName}</p>
          <p className="text-xs text-slate-400 mt-0.5 truncate">
            {licensePlate || busNumber || 'Unassigned Vehicle'}
            {licensePlate && busNumber ? ` (${busNumber})` : ''} • {routeNumber}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onToggleTracking}
        disabled={isDelegationLocked}
        style={{ minHeight: '54px' }}
        className={`w-full py-3 px-4 rounded-xl font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-colors ${
          isDelegationLocked
            ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
            : isRunning
            ? 'bg-rose-600 hover:bg-rose-500 text-white border border-rose-500/60 cursor-pointer active:scale-[0.99]'
            : 'bg-blue-600 hover:bg-blue-500 text-white border border-blue-500/60 cursor-pointer active:scale-[0.99]'
        }`}
      >
        {isDelegationLocked ? (
          <>
            <Lock className="w-4 h-4" />
            TELEMETRY PAUSED (DELEGATED)
          </>
        ) : isRunning ? (
          <>
            <Square className="w-4 h-4 fill-current" />
            END SHIFT (OFFLINE)
          </>
        ) : (
          <>
            <Play className="w-4 h-4 fill-current" />
            START SHIFT (ONLINE)
          </>
        )}
      </button>

      {!isDelegated && (
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <button
            type="button"
            onClick={onOpenRouteModal}
            className="h-10 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <RouteIcon className="w-3.5 h-3.5 text-blue-400" />
            Configure Route
          </button>
          <button
            type="button"
            onClick={onOpenDelegateModal}
            className="h-10 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-amber-400" />
            Handover QR
          </button>
        </div>
      )}
    </ConsoleCard>
  );
};
