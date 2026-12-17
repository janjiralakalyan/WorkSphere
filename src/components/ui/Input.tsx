import React from 'react';
import { cn } from '@/utils/cn';

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn('block text-xs font-medium text-[#010B1C] mb-1.5', className)}
      {...props}
    />
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full h-9.5 rounded-lg border border-slate-200 bg-[#FEFEFE] px-3 text-sm text-[#010B1C] placeholder:text-slate-400 transition-colors focus:border-[#E9982F] focus:outline-none focus:ring-2 focus:ring-[#FCA622]/20 disabled:bg-slate-50 disabled:text-slate-500',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-lg border border-slate-200 bg-[#FEFEFE] px-3 py-2 text-sm text-[#010B1C] placeholder:text-slate-400 transition-colors focus:border-[#E9982F] focus:outline-none focus:ring-2 focus:ring-[#FCA622]/20 disabled:bg-slate-50',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'w-full h-9.5 rounded-lg border border-slate-200 bg-[#FEFEFE] px-3 text-sm text-[#010B1C] transition-colors focus:border-[#E9982F] focus:outline-none focus:ring-2 focus:ring-[#FCA622]/20 disabled:bg-slate-50',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = 'Select';
