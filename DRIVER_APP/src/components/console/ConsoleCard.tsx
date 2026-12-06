import React from 'react';

export interface ConsoleCardProps {
  title?: string;
  icon?: React.ReactNode;
  headerRight?: React.ReactNode;
  tone?: 'default' | 'danger' | 'warning';
  className?: string;
  children: React.ReactNode;
}

const TONE_CLASSES: Record<NonNullable<ConsoleCardProps['tone']>, string> = {
  default:
    'bg-gradient-to-b from-[#141b27]/95 via-[#111722]/90 to-[#0a0e14]/75 border border-white/[0.06] ring-1 ring-inset ring-white/[0.03] shadow-[0_14px_36px_-16px_rgba(0,0,0,0.8)]',
  danger:
    'bg-gradient-to-b from-[#1e1217]/95 via-[#171014]/90 to-[#0a0e14]/75 border border-rose-500/25 ring-1 ring-inset ring-rose-400/[0.06] shadow-[0_14px_36px_-16px_rgba(0,0,0,0.8)]',
  warning:
    'bg-gradient-to-b from-[#1d170e]/95 via-[#16120c]/90 to-[#0a0e14]/75 border border-amber-500/25 ring-1 ring-inset ring-amber-400/[0.06] shadow-[0_14px_36px_-16px_rgba(0,0,0,0.8)]',
};

const DIVIDER_CLASSES: Record<NonNullable<ConsoleCardProps['tone']>, string> = {
  default: 'via-white/[0.08]',
  danger: 'via-rose-400/20',
  warning: 'via-amber-400/20',
};

/**
 * Shared cab-console card wrapper with generous inner spacing,
 * softly dissolved edges into the canvas background, and subtle fading dividers.
 */
export const ConsoleCard: React.FC<ConsoleCardProps> = ({
  title,
  icon,
  headerRight,
  tone = 'default',
  className = '',
  children,
}) => {
  return (
    <section
      className={`rounded-2xl p-5 sm:p-6 space-y-4 ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
      {(title || headerRight) && (
        <div className="space-y-3">
          <header className="flex items-center justify-between gap-3 px-0.5">
            {title && (
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-2 min-w-0">
                {icon && <span className="shrink-0 text-slate-400">{icon}</span>}
                <span className="truncate">{title}</span>
              </h2>
            )}
            {headerRight && <div className="shrink-0">{headerRight}</div>}
          </header>
          <div className={`h-px w-full bg-gradient-to-r from-transparent ${DIVIDER_CLASSES[tone]} to-transparent`} />
        </div>
      )}
      {children}
    </section>
  );
};
