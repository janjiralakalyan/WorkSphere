import React from 'react';
import { cn } from '@/utils/cn';

interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ReactNode;
  tone?: 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
  onClick?: () => void;
}

const iconBg = {
  primary: 'bg-[#315CF5]/10 text-[#315CF5]',
  success: 'bg-[#16A36A]/10 text-[#16A36A]',
  warning: 'bg-[#F59E0B]/12 text-amber-600',
  danger: 'bg-[#EF4444]/10 text-[#EF4444]',
  neutral: 'bg-slate-100 text-slate-600',
};

export function StatCard({ label, value, sublabel, icon, tone = 'primary', onClick }: StatCardProps) {
  return (
    <div
      onClick={onClick}
      className={cn(
        'rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-[0_1px_3px_rgba(23,32,51,0.04)] transition-all',
        onClick && 'cursor-pointer hover:border-[#315CF5]/40 hover:shadow-md'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#64748B]">{label}</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-[#172033]">{value}</p>
          {sublabel && <p className="mt-1 text-[11px] text-[#64748B]">{sublabel}</p>}
        </div>
        <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', iconBg[tone])}>
          {icon}
        </div>
      </div>
    </div>
  );
}
