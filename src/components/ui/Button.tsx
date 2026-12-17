import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/utils/cn';

type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success';
type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'bg-[#011E39] text-[#FEFEFE] hover:bg-[#182A3A] shadow-sm focus-visible:ring-[#FCA622]',
  accent:
    'bg-gradient-to-r from-[#FCA622] to-[#E9982F] text-[#010B1C] font-semibold hover:brightness-105 shadow-sm shadow-[#FCA622]/25 focus-visible:ring-[#FCA622]',
  secondary: 'bg-[#182A3A] text-[#FEFEFE] hover:bg-[#011E39] shadow-sm focus-visible:ring-[#011E39]',
  outline:
    'border border-slate-200 bg-[#FEFEFE] text-[#010B1C] hover:bg-[#F0F0F1] hover:border-[#011E39]/25 shadow-2xs focus-visible:ring-[#FCA622]',
  ghost: 'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-[#010B1C] focus-visible:ring-slate-400',
  danger: 'bg-[#EF4444] text-white hover:bg-red-600 shadow-sm focus-visible:ring-[#EF4444]',
  success: 'bg-[#16A36A] text-white hover:bg-emerald-700 shadow-sm focus-visible:ring-[#16A36A]',
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-xs rounded-md gap-1.5',
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-9.5 px-4 text-sm rounded-lg gap-2',
  lg: 'h-11 px-5 text-sm rounded-xl gap-2',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      loading = false,
      disabled,
      leftIcon,
      rightIcon,
      children,
      type = 'button',
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={cn(
          'inline-flex items-center justify-center font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-55 cursor-pointer select-none',
          variantClasses[variant],
          sizeClasses[size],
          className
        )}
        {...props}
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin shrink-0" /> : leftIcon}
        {children}
        {!loading && rightIcon}
      </button>
    );
  }
);
Button.displayName = 'Button';
