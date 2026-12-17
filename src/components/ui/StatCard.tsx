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
  primary: 'bg-[#011E39] text-[#FCA622] shadow-sm shadow-[#011E39]/15',
  success: 'bg-[#16A36A]/12 text-[#16A36A]',
  warning: 'bg-[#FCA622]/18 text-[#925400]',
  danger: 'bg-[#EF4444]/10 text-[#EF4444]',
  neutral: 'bg-[#F0F0F1] text-[#011E39]',
};

export function StatCard({ label, value, sublabel, icon, tone = 'primary', onClick }: StatCardProps) {
  return (
    <div
      onClick={onClick}
      className={cn(
        'rounded-xl border border-slate-200/90 bg-[#FEFEFE] p-3.5 sm:p-5 shadow-[0_1px_3px_rgba(1,11,28,0.04)] transition-all',
        onClick && 'cursor-pointer hover:-translate-y-0.5 hover:border-[#E9982F]/60 hover:shadow-md active:scale-[0.99]'
      )}
    >
      <div className="flex items-start justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs font-medium text-[#64748B] leading-snug">{label}</p>
          <p className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-[#010B1C] truncate">{value}</p>
          {sublabel && <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-[#64748B] leading-snug">{sublabel}</p>}
        </div>
        <div className={cn('flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl', iconBg[tone])}>
          {icon}
        </div>
      </div>
    </div>
  );
}
