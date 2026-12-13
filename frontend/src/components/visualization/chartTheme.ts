import type { CSSProperties } from 'react';
import { useTheme } from '../../context/ThemeContext';

export const CHART_PALETTE = [
  '#3b82f6', // blue-500
  '#10b981', // emerald-500
  '#f59e0b', // amber-500
  '#8b5cf6', // violet-500
  '#ec4899', // pink-500
  '#06b6d4', // cyan-500
  '#6366f1', // indigo-500
  '#14b8a6', // teal-500
  '#f97316', // orange-500
  '#84cc16', // lime-500
];

export const formatChartNumber = (val: any): string => {
  if (val === null || val === undefined || isNaN(val)) return 'N/A';
  const num = Number(val);
  if (Math.abs(num) >= 1_000_000_000) {
    return `${(num / 1_000_000_000).toFixed(2)}B`;
  }
  if (Math.abs(num) >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(num) >= 1_000) {
    return `${(num / 1_000).toFixed(2)}k`;
  }
  return Number.isInteger(num) ? num.toString() : num.toFixed(2);
};

export interface ChartThemeColors {
  isDark: boolean;
  gridStroke: string;
  gridOpacity: number;
  axisStroke: string;
  tickFill: string;
  labelFill: string;
  tooltipStyle: CSSProperties;
  tooltipItemStyle: CSSProperties;
  tooltipLabelStyle: CSSProperties;
  legendTextColor: string;
}

export const useChartTheme = (): ChartThemeColors => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  return {
    isDark,
    gridStroke: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
    gridOpacity: isDark ? 0.9 : 0.6,
    axisStroke: isDark ? '#475569' : '#94a3b8',
    tickFill: isDark ? '#94a3b8' : '#64748b',
    labelFill: isDark ? '#cbd5e1' : '#64748b',
    tooltipStyle: {
      backgroundColor: isDark ? '#090d16' : '#1e293b',
      borderColor: isDark ? 'rgba(255, 255, 255, 0.15)' : '#334155',
      borderRadius: '0.625rem',
      color: '#f8fafc',
      fontSize: '12px',
      boxShadow: isDark
        ? '0 10px 25px -5px rgba(0, 0, 0, 0.8), 0 0 15px rgba(59, 130, 246, 0.2)'
        : '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
    },
    tooltipItemStyle: {
      color: '#f8fafc',
      fontSize: '12px',
      fontWeight: 500,
    },
    tooltipLabelStyle: {
      color: '#93c5fd',
      fontSize: '12px',
      fontWeight: 600,
    },
    legendTextColor: isDark ? '#cbd5e1' : '#64748b',
  };
};
