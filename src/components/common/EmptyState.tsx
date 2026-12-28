import React from 'react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center py-10 px-6 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/60 dark:bg-[#111114]/80 ${className}`}
    >
      {icon && (
        <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-md bg-white dark:bg-[#16161A] border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-xs text-zinc-600 dark:text-zinc-300">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
