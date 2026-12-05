import React from 'react';
import { Users } from 'lucide-react';
import { ConsoleCard } from './ConsoleCard';

export interface PassengerLoadCardProps {
  passengerCount: number;
  maxCapacity: number;
  onChangeCount: (delta: number) => void;
}

/**
 * Tactile cab passenger count adjuster with high-contrast 72px touch targets.
 */
export const PassengerLoadCard: React.FC<PassengerLoadCardProps> = ({
  passengerCount,
  maxCapacity,
  onChangeCount,
}) => {
  const ratio = passengerCount / maxCapacity;
  const pct = Math.min(100, Math.round(ratio * 100));

  const badgeTone =
    ratio > 0.85
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : ratio > 0.65
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : 'bg-blue-500/15 text-blue-300 border-blue-500/30';

  const barTone =
    ratio > 0.85 ? 'bg-rose-500' : ratio > 0.65 ? 'bg-amber-500' : 'bg-blue-500';

  return (
    <ConsoleCard
      title="Passenger Load"
      icon={<Users className="w-3.5 h-3.5 text-blue-400" />}
      headerRight={
        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border tabular-nums ${badgeTone}`}>
          {pct}% Capacity
        </span>
      }
    >
      <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800 flex">
        <div
          className={`h-full transition-all duration-300 ${barTone}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-4 pt-1">
        <button
          type="button"
          onClick={() => onChangeCount(-1)}
          style={{ width: '72px', height: '72px' }}
          className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-2xl flex items-center justify-center active:scale-95 border border-slate-700 transition-transform cursor-pointer"
          aria-label="Decrease passenger count"
        >
          -
        </button>

        <div className="text-center">
          <span className="text-3xl font-bold text-white tabular-nums">{passengerCount}</span>
          <span className="text-xs text-slate-400 font-medium block">/ {maxCapacity} Seats</span>
        </div>

        <button
          type="button"
          onClick={() => onChangeCount(1)}
          style={{ width: '72px', height: '72px' }}
          className="rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-2xl flex items-center justify-center active:scale-95 border border-blue-500/50 transition-transform cursor-pointer"
          aria-label="Increase passenger count"
        >
          +
        </button>
      </div>
    </ConsoleCard>
  );
};
