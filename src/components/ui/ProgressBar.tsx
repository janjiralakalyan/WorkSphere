import { cn } from '@/utils/cn';

interface ProgressBarProps {
  value: number;
  tone?: 'primary' | 'success' | 'warning' | 'danger';
  className?: string;
  height?: 'sm' | 'md';
}

const barColors = {
  primary: 'bg-gradient-to-r from-[#011E39] via-[#182A3A] to-[#FCA622]',
  success: 'bg-[#16A36A]',
  warning: 'bg-[#FCA622]',
  danger: 'bg-[#EF4444]',
};

export function ProgressBar({ value, tone = 'primary', className, height = 'md' }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn(
        'w-full overflow-hidden rounded-full bg-slate-100',
        height === 'sm' ? 'h-1.5' : 'h-2.5',
        className
      )}
    >
      <div
        className={cn('h-full rounded-full transition-all duration-300', barColors[tone])}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
