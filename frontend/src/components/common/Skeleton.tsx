import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export interface SkeletonProps {
  className?: string;
  style?: React.CSSProperties;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className, style }) => (
  <div className={twMerge(clsx('skeleton-shimmer rounded-lg', className))} style={style} />
);

export const TextSkeleton: React.FC<{ lines?: number; className?: string }> = ({
  lines = 3,
  className,
}) => (
  <div className={twMerge(clsx('space-y-2', className))}>
    {Array.from({ length: lines }).map((_, i) => (
      <Skeleton
        key={i}
        className={twMerge(clsx('h-4', i === lines - 1 ? 'w-2/3' : 'w-full'))}
      />
    ))}
  </div>
);

export const CardSkeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div className={twMerge(clsx('card-surface rounded-2xl p-5 space-y-4', className))}>
    <div className="flex items-center justify-between">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-8 w-8 rounded-full" />
    </div>
    <Skeleton className="h-8 w-24" />
    <Skeleton className="h-3 w-40" />
  </div>
);

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 4,
  cols = 5,
}) => (
  <div className="card-surface rounded-xl p-4 space-y-3">
    <div className="flex gap-4 pb-2 border-b border-slate-100 dark:border-slate-800">
      {Array.from({ length: cols }).map((_, i) => (
        <Skeleton key={i} className="h-4 flex-1" />
      ))}
    </div>
    {Array.from({ length: rows }).map((_, r) => (
      <div key={r} className="flex gap-4 py-2">
        {Array.from({ length: cols }).map((_, c) => (
          <Skeleton key={c} className="h-4 flex-1" />
        ))}
      </div>
    ))}
  </div>
);

export const ChartSkeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div className={twMerge(clsx('card-surface rounded-2xl p-6 space-y-4', className))}>
    <div className="flex items-center justify-between">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-6 w-24 rounded-lg" />
    </div>
    <div className="h-64 flex items-end gap-3 pt-6 px-2">
      {[40, 65, 30, 85, 55, 95, 70, 45, 80, 60].map((h, i) => (
        <Skeleton
          key={i}
          className="flex-1 rounded-t-md"
          style={{ height: `${h}%` }}
        />
      ))}
    </div>
  </div>
);
