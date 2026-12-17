import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: LucideIcon;
  accent?: 'violet' | 'cyan' | 'emerald' | 'amber' | 'slate';
}

const ACCENT_CLASSES: Record<NonNullable<StatCardProps['accent']>, string> = {
  violet: 'text-violet-400 bg-violet-500/10 border-violet-500/20',
  cyan: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
  emerald: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  amber: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  slate: 'text-slate-300 bg-white/5 border-white/10',
};

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  sublabel,
  icon: Icon,
  accent = 'violet',
}) => {
  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 transition-colors hover:border-white/[0.14]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-400 truncate">{label}</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-100 tabular-nums">
            {value}
          </p>
          {sublabel && <p className="mt-1 text-[11px] text-slate-500 truncate">{sublabel}</p>}
        </div>
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${ACCENT_CLASSES[accent]}`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
    </div>
  );
};
