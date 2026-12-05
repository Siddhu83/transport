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
  default: 'bg-[#11161f] border-slate-800/90',
  danger: 'bg-[#171014] border-rose-500/45',
  warning: 'bg-[#18140d] border-amber-500/45',
};

/**
 * Shared industrial cab-console card wrapper enforcing consistent 1px borders,
 * spacing rhythm, and header metadata alignment across Driver App panels.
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
      className={`rounded-xl border p-4 space-y-3.5 ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
      {(title || headerRight) && (
        <header className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
          {title && (
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 min-w-0">
              {icon && <span className="shrink-0 text-slate-400">{icon}</span>}
              <span className="truncate">{title}</span>
            </h2>
          )}
          {headerRight && <div className="shrink-0">{headerRight}</div>}
        </header>
      )}
      {children}
    </section>
  );
};
