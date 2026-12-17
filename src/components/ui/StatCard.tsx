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
        'rounded-xl border border-slate-200/80 bg-white p-3.5 sm:p-5 shadow-[0_1px_3px_rgba(23,32,51,0.04)] transition-all',
        onClick && 'cursor-pointer hover:border-[#315CF5]/40 hover:shadow-md active:scale-[0.99]'
      )}
    >
      <div className="flex items-start justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs font-medium text-[#64748B] leading-snug">{label}</p>
          <p className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-[#172033] truncate">{value}</p>
          {sublabel && <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-[#64748B] leading-snug">{sublabel}</p>}
        </div>
        <div className={cn('flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl', iconBg[tone])}>
          {icon}
        </div>
      </div>
    </div>
  );
}
