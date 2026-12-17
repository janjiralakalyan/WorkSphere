import React from 'react';
import { Inbox } from 'lucide-react';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/70 px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#315CF5]/8 text-[#315CF5]">
        {icon || <Inbox className="h-6 w-6" />}
      </div>
      <h4 className="mt-3 text-sm font-semibold text-[#172033]">{title}</h4>
      <p className="mt-1 max-w-sm text-xs text-[#64748B] leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
