import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export interface StatusBadgeProps {
  status: 'ready' | 'indexed' | 'completed' | 'success' | 'processing' | 'parsing' | 'running' | 'in_progress' | 'error' | 'failed' | 'queued' | string;
  size?: 'sm' | 'md';
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'sm', className }) => {
  const norm = status.toLowerCase();

  const isSuccess = ['ready', 'indexed', 'completed', 'success'].includes(norm);
  const isPending = ['processing', 'parsing', 'running', 'in_progress'].includes(norm);
  const isError = ['error', 'failed'].includes(norm);
  const isNeutral = ['queued', 'draft'].includes(norm);

  const colors = isSuccess
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800/60'
    : isPending
    ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800/60'
    : isError
    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800/60'
    : isNeutral
    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800/60'
    : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800/60 dark:text-slate-300 dark:border-slate-700';

  const dotColor = isSuccess
    ? 'bg-emerald-500'
    : isPending
    ? 'bg-blue-500 animate-pulse'
    : isError
    ? 'bg-rose-500'
    : isNeutral
    ? 'bg-amber-500'
    : 'bg-slate-400';

  const sizeClasses = size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={twMerge(
        clsx(
          'inline-flex items-center gap-1.5 font-medium rounded-full border capitalize whitespace-nowrap',
          sizeClasses,
          colors,
          className
        )
      )}
    >
      <span className={clsx('w-1.5 h-1.5 rounded-full', dotColor)} />
      <span>{status.replace(/_/g, ' ')}</span>
    </span>
  );
};
