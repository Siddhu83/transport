import React from 'react';
import { AlertOctagon, Check, ShieldAlert } from 'lucide-react';
import {
  PASSENGER_BAND_LABELS,
  SOS_REASON_LABELS,
  SosIncidentRecord,
} from '../../services/sos';
import { ConsoleCard } from './ConsoleCard';

export interface ActiveSosCardProps {
  activeIncident: SosIncidentRecord;
  sosElapsedSeconds: number;
  onResolveSos: () => void;
}

/**
 * Active emergency status panel shown while a breakdown SOS broadcast is live.
 */
export const ActiveSosCard: React.FC<ActiveSosCardProps> = ({
  activeIncident,
  sosElapsedSeconds,
  onResolveSos,
}) => {
  return (
    <ConsoleCard
      tone="danger"
      title={`INCIDENT ${activeIncident.incidentId}`}
      icon={<ShieldAlert className="w-4 h-4 text-rose-400" />}
      headerRight={
        <span className="text-[11px] font-mono font-semibold text-rose-200 tabular-nums">
          {Math.floor(sosElapsedSeconds / 60)}m {sosElapsedSeconds % 60}s elapsed
        </span>
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white">
            {SOS_REASON_LABELS[activeIncident.reason]?.label}
          </h3>
          <p className="text-xs text-rose-200/80 mt-1 leading-relaxed">
            Emergency broadcast active. Control tower is sweeping nearby relief buses within 5 km.
          </p>
        </div>
        <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 text-[11px] font-semibold border border-rose-500/35 shrink-0">
          {PASSENGER_BAND_LABELS[activeIncident.strandedPassengerBand]?.label}
        </span>
      </div>

      <button
        type="button"
        onClick={onResolveSos}
        className="w-full min-h-[50px] py-2.5 px-4 rounded-xl font-bold text-xs uppercase tracking-wider bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center gap-2 border border-rose-400/40 transition-colors cursor-pointer active:scale-[0.99]"
      >
        <Check className="w-4 h-4 stroke-[2.5]" />
        Relief Arrived • Resolve Incident
      </button>
    </ConsoleCard>
  );
};

export interface SosTriggerCardProps {
  visible: boolean;
  isHoldingSos: boolean;
  sosHoldProgress: number;
  hasActiveIncident: boolean;
  onStartHold: () => void;
  onCancelHold: () => void;
}

const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Slide-in 2-second press-and-hold SOS trigger guard shown during an active shift.
 */
export const SosTriggerCard: React.FC<SosTriggerCardProps> = ({
  visible,
  isHoldingSos,
  sosHoldProgress,
  hasActiveIncident,
  onStartHold,
  onCancelHold,
}) => {
  const strokeDashoffset = CIRCUMFERENCE * (1 - sosHoldProgress / 100);

  return (
    <div
      className={`transition-all duration-300 ease-in-out overflow-hidden ${
        visible
          ? 'max-h-96 opacity-100 translate-y-0'
          : 'max-h-0 opacity-0 -translate-y-1 pointer-events-none'
      }`}
    >
      <ConsoleCard
        tone="danger"
        title="Emergency Breakdown SOS"
        headerRight={<span className="text-[11px] font-mono text-slate-400">2s Guard</span>}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-white">Broadcast Emergency SOS</h3>
            <p className="text-xs text-slate-400 mt-0.5 leading-snug">
              {isHoldingSos ? (
                <span className="text-rose-400 font-semibold">
                  Hold firmly... {((2000 - (sosHoldProgress / 100) * 2000) / 1000).toFixed(1)}s
                </span>
              ) : hasActiveIncident ? (
                <span className="text-rose-400 font-semibold">Incident broadcast active</span>
              ) : (
                <span>Press and hold for 2 seconds to request a relief bus</span>
              )}
            </p>
          </div>

          <div className="relative w-20 h-20 flex items-center justify-center shrink-0 select-none touch-none">
            <svg className="w-20 h-20 -rotate-90 transform" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r={RADIUS} className="stroke-slate-800" strokeWidth="6" fill="transparent" />
              <circle
                cx="50"
                cy="50"
                r={RADIUS}
                className="stroke-rose-500 transition-all duration-75 ease-linear"
                strokeWidth="6"
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                fill="transparent"
              />
            </svg>

            <button
              type="button"
              onPointerDown={onStartHold}
              onPointerUp={onCancelHold}
              onPointerLeave={onCancelHold}
              onPointerCancel={onCancelHold}
              disabled={hasActiveIncident}
              className={`absolute w-14 h-14 rounded-full flex flex-col items-center justify-center transition-transform active:scale-95 ${
                hasActiveIncident
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : isHoldingSos
                  ? 'bg-rose-500 text-white scale-105'
                  : 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer'
              }`}
              style={{ minWidth: '56px', minHeight: '56px' }}
              aria-label="Hold 2 seconds to trigger SOS Breakdown"
            >
              <AlertOctagon className="w-6 h-6" />
              <span className="text-[9px] font-bold tracking-wider uppercase mt-0.5">
                {isHoldingSos ? `${sosHoldProgress}%` : 'SOS'}
              </span>
            </button>
          </div>
        </div>
      </ConsoleCard>
    </div>
  );
};
