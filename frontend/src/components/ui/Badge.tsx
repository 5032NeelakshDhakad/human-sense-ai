import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'violet' | 'cyan' | 'emerald' | 'amber' | 'rose';
}

const STYLES: Record<NonNullable<BadgeProps['variant']>, string> = {
  default: 'border-white/10 bg-white/5 text-slate-300',
  violet: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  cyan: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300',
  emerald: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  amber: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  rose: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
};

export const Badge: React.FC<BadgeProps> = ({ children, variant = 'default' }) => (
  <span
    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${STYLES[variant]}`}
  >
    {children}
  </span>
);
