import React from 'react';

export type BadgeVariant =
  | 'default'
  | 'swiss'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'neutral'
  | 'outline';

export interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  size?: 'xs' | 'sm' | 'md';
  dot?: boolean;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  default:
    'bg-zinc-100 text-zinc-700 border-zinc-300 dark:bg-zinc-800/80 dark:text-zinc-300 dark:border-zinc-600',
  neutral:
    'bg-zinc-50 text-zinc-600 border-zinc-300 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-700',
  swiss:
    'bg-[#D52B1E]/[0.07] text-[#B42318] border-[#D52B1E]/20 dark:bg-[#E5484D]/12 dark:text-[#F29194] dark:border-[#E5484D]/25',
  success:
    'bg-emerald-500/[0.08] text-emerald-700 border-emerald-500/20 dark:bg-emerald-500/12 dark:text-emerald-400 dark:border-emerald-500/25',
  warning:
    'bg-amber-500/[0.08] text-amber-700 border-amber-500/20 dark:bg-amber-500/12 dark:text-amber-400 dark:border-amber-500/25',
  danger:
    'bg-[#D52B1E]/[0.07] text-[#B42318] border-[#D52B1E]/20 dark:bg-[#E5484D]/12 dark:text-[#F29194] dark:border-[#E5484D]/25',
  info:
    'bg-sky-500/[0.07] text-sky-700 border-sky-500/20 dark:bg-sky-500/12 dark:text-sky-300 dark:border-sky-500/25',
  outline:
    'bg-transparent text-zinc-600 border-zinc-300 dark:text-zinc-300 dark:border-zinc-700',
};

const dotClasses: Record<BadgeVariant, string> = {
  default: 'bg-zinc-500',
  neutral: 'bg-zinc-400',
  swiss: 'bg-[#D52B1E] dark:bg-[#E5484D]',
  success: 'bg-emerald-600 dark:bg-emerald-400',
  warning: 'bg-amber-500 dark:bg-amber-400',
  danger: 'bg-[#D52B1E] dark:bg-[#E5484D]',
  info: 'bg-sky-600 dark:bg-sky-400',
  outline: 'bg-zinc-400',
};

const sizeClasses: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'text-[10px] px-1.5 py-[1px] gap-1',
  sm: 'text-[11px] px-1.5 py-0.5 gap-1',
  md: 'text-xs px-2 py-0.5 gap-1.5',
};

export function Badge({
  children,
  variant = 'default',
  size = 'sm',
  dot = false,
  className = '',
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center font-medium rounded-md border whitespace-nowrap leading-tight tracking-tight ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClasses[variant]}`} />}
      {children}
    </span>
  );
}
