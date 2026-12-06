import React from 'react';
import { AlertOctagon, Check, ShieldAlert, X } from 'lucide-react';
import {
  PassengerBand,
  PASSENGER_BAND_LABELS,
  SOS_REASON_LABELS,
  SosIncidentRecord,
  SosReason,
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

export interface SosConfirmModalProps {
  isOpen: boolean;
  isFullscreen: boolean;
  selectedBand: PassengerBand;
  selectedReason: SosReason;
  sosNotes: string;
  isSubmittingSos: boolean;
  onSelectBand: (band: PassengerBand) => void;
  onSelectReason: (reason: SosReason) => void;
  onChangeNotes: (notes: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

const PASSENGER_BANDS: PassengerBand[] = [
  'BAND_A_UNDER_15',
  'BAND_B_15_TO_30',
  'BAND_C_30_TO_50',
  'BAND_D_OVER_50',
];

const SOS_REASONS: SosReason[] = [
  'MECHANICAL_BREAKDOWN',
  'ACCIDENT',
  'MEDICAL_EMERGENCY',
  'ROAD_BLOCKED',
  'OTHER',
];

/**
 * Viewport-bounded SOS breakdown confirmation modal with fixed header/footer
 * and internal scroll body so it fits cleanly in both regular and fullscreen mobile views.
 */
export const SosConfirmModal: React.FC<SosConfirmModalProps> = ({
  isOpen,
  isFullscreen,
  selectedBand,
  selectedReason,
  sosNotes,
  isSubmittingSos,
  onSelectBand,
  onSelectReason,
  onChangeNotes,
  onConfirm,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 h-dvh w-full flex items-center justify-center bg-slate-950/85 backdrop-blur-md"
      style={{
        paddingTop: isFullscreen
          ? 'calc(max(env(safe-area-inset-top, 0px), 1rem) + 0.5rem)'
          : 'max(env(safe-area-inset-top, 0px), 0.75rem)',
        paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.75rem)',
        paddingLeft: 'max(env(safe-area-inset-left, 0px), 0.75rem)',
        paddingRight: 'max(env(safe-area-inset-right, 0px), 0.75rem)',
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
    >
      <div className="w-full max-w-md max-h-full flex flex-col overflow-hidden rounded-2xl bg-gradient-to-b from-[#1a1216] via-[#131018] to-[#0d1118] border border-rose-500/35 shadow-2xl">
        {/* Pinned Header */}
        <div className="shrink-0 px-4 sm:px-5 pt-4 pb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-rose-600 text-white shrink-0">
              <AlertOctagon className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="sos-modal-title"
                className="font-bold text-xs sm:text-sm text-white uppercase tracking-wider truncate"
              >
                Confirm Emergency Breakdown
              </h3>
              <p className="text-[11px] text-rose-300/90 truncate">Immediate Relief Fleet Dispatch</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg text-slate-400 hover:text-white bg-slate-900/90 hover:bg-slate-800 border border-white/[0.06] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            aria-label="Close SOS modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="shrink-0 h-px w-full bg-gradient-to-r from-transparent via-rose-400/25 to-transparent" />

        {/* Scrollable Middle Form */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3.5 space-y-4">
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Stranded Passenger Load
            </label>
            <div className="grid grid-cols-2 gap-2">
              {PASSENGER_BANDS.map((band) => {
                const info = PASSENGER_BAND_LABELS[band];
                const isSelected = selectedBand === band;
                return (
                  <button
                    key={band}
                    type="button"
                    onClick={() => onSelectBand(band)}
                    className={`min-h-[48px] p-2.5 rounded-xl text-left border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-rose-500/20 border-rose-500/70 text-white'
                        : 'bg-slate-950/60 border-white/[0.06] text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <span className={`block font-bold text-xs sm:text-sm ${isSelected ? 'text-rose-200' : 'text-slate-200'}`}>
                      {info.label}
                    </span>
                    <span className="block text-[10px] text-slate-400 truncate mt-0.5">
                      {info.countDesc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Primary Incident Cause
            </label>
            <div className="grid grid-cols-1 gap-1.5">
              {SOS_REASONS.map((reason) => {
                const info = SOS_REASON_LABELS[reason];
                const isSelected = selectedReason === reason;
                return (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => onSelectReason(reason)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl text-left border flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-rose-600/25 border-rose-500/70 text-white'
                        : 'bg-slate-950/50 border-white/[0.06] text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className={`block font-semibold text-xs truncate ${isSelected ? 'text-rose-200' : 'text-slate-300'}`}>
                        {info.label}
                      </span>
                      <span className="block text-[10px] text-slate-500 truncate">{info.description}</span>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-rose-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">
              Field Notes (Optional)
            </label>
            <input
              type="text"
              value={sosNotes}
              onChange={(e) => onChangeNotes(e.target.value)}
              placeholder="e.g. Near Anandapuram junction, radiator issue"
              className="w-full bg-slate-950/90 border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
            />
          </div>
        </div>

        {/* Pinned Footer Actions */}
        <div className="shrink-0 h-px w-full bg-gradient-to-r from-transparent via-white/[0.08] to-transparent" />
        <div className="shrink-0 px-4 sm:px-5 py-3 space-y-1.5 bg-[#0d1118]/90">
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmittingSos}
            className="w-full min-h-[52px] sm:min-h-[60px] py-3 px-4 rounded-xl font-bold text-xs sm:text-sm tracking-wider uppercase bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center gap-2 border border-rose-400/40 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <span className="truncate">
              {isSubmittingSos ? 'Broadcasting Emergency...' : 'Emit Emergency SOS Broadcast'}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 rounded-lg text-xs font-semibold text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
          >
            Cancel / False Alarm
          </button>
        </div>
      </div>
    </div>
  );
};
