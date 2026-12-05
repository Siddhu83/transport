import React from 'react';
import { BatteryCharging, Gauge } from 'lucide-react';
import { ConsoleCard } from './ConsoleCard';

export interface TelematicsCardProps {
  currentSpeed: number;
  currentHeading: number;
  totalPingsEmitted: number;
  bufferedPingsCount: number;
  batteryStatus: string;
  onRequestExemption: () => void;
}

/**
 * Vehicle telematics readout (speed/heading, ping delivery counter, buffer, and battery shield).
 */
export const TelematicsCard: React.FC<TelematicsCardProps> = ({
  currentSpeed,
  currentHeading,
  totalPingsEmitted,
  bufferedPingsCount,
  batteryStatus,
  onRequestExemption,
}) => {
  return (
    <ConsoleCard
      title="Vehicle Telematics"
      icon={<Gauge className="w-3.5 h-3.5 text-blue-400" />}
      headerRight={<span className="text-[11px] font-mono text-slate-400">5s Cycle</span>}
    >
      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="bg-slate-950/70 p-3 rounded-lg border border-slate-800/80">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">Vehicle Speed</span>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className="text-2xl font-bold text-white tabular-nums">{currentSpeed}</span>
            <span className="text-[11px] font-semibold text-blue-400">km/h</span>
          </div>
          <span className="text-[11px] font-mono text-slate-400 block mt-0.5 truncate">
            {currentHeading}° Heading
          </span>
        </div>

        <div className="bg-slate-950/70 p-3 rounded-lg border border-slate-800/80">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">Telemetry Pings</span>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className="text-2xl font-bold text-white tabular-nums">{totalPingsEmitted}</span>
            <span className="text-[11px] font-semibold text-slate-400">sent</span>
          </div>
          <span
            className={`text-[11px] font-mono block mt-0.5 ${
              bufferedPingsCount > 0 ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            Buffer: {bufferedPingsCount}/20
          </span>
        </div>

        <div className="col-span-2 bg-slate-950/70 p-2.5 rounded-lg border border-slate-800/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BatteryCharging className="w-4 h-4 text-blue-400 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs font-semibold text-white block truncate">Battery Optimization</span>
              <span className="text-[11px] text-slate-400 block truncate">{batteryStatus}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestExemption}
            className="px-2.5 py-1 rounded-md text-xs font-semibold text-slate-200 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-700 transition-colors cursor-pointer shrink-0"
          >
            Re-check
          </button>
        </div>
      </div>
    </ConsoleCard>
  );
};
