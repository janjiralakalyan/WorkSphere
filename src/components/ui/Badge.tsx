import React from 'react';
import { cn } from '@/utils/cn';

export type BadgeTone = 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'purple';

const toneStyles: Record<BadgeTone, string> = {
  default: 'bg-[#F0F0F1] text-[#011E39] border-slate-200',
  primary: 'bg-[#FCA622]/15 text-[#925400] border-[#FCA622]/35',
  success: 'bg-[#16A36A]/10 text-[#16A36A] border-[#16A36A]/20',
  warning: 'bg-[#FDDE81]/45 text-[#8A4F00] border-[#E9982F]/35',
  danger: 'bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/20',
  purple: 'bg-[#011E39]/10 text-[#011E39] border-[#011E39]/20',
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  dot?: boolean;
}

export function Badge({ className, tone = 'default', dot = false, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
        toneStyles[tone],
        className
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            tone === 'success' && 'bg-[#16A36A]',
            tone === 'primary' && 'bg-[#E9982F]',
            tone === 'warning' && 'bg-[#FCA622]',
            tone === 'danger' && 'bg-[#EF4444]',
            tone === 'purple' && 'bg-[#011E39]',
            tone === 'default' && 'bg-slate-500'
          )}
        />
      )}
      {children}
    </span>
  );
}

export function getStatusBadgeTone(status: string): BadgeTone {
  switch (status) {
    case 'active':
    case 'approved':
    case 'verified':
    case 'completed':
    case 'registered':
      return 'success';
    case 'upcoming':
    case 'submitted':
    case 'in_progress':
    case 'under_review':
    case 'interested':
    case 'called':
      return 'primary';
    case 'pending':
    case 'pending_review':
    case 'revision_required':
    case 'invited':
    case 'draft':
    case 'follow_up_needed':
    case 'follow_up':
    case 'callback_scheduled':
      return 'warning';
    case 'rejected':
    case 'cancelled':
    case 'overdue':
    case 'inactive':
    case 'revoked':
    case 'not_interested':
    case 'unreachable':
      return 'danger';
    default:
      return 'default';
  }
}
