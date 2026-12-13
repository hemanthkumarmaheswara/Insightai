import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { formatChartNumber, useChartTheme } from './chartTheme';

interface RechartsHistogramProps {
  data: Record<string, any>[];
  xLabel?: string;
  metadata?: {
    bin_count?: number;
    mean?: number;
    std?: number;
    min?: number;
    max?: number;
  };
}

export const RechartsHistogram: React.FC<RechartsHistogramProps> = ({
  data,
  xLabel,
  metadata,
}) => {
  const chartTheme = useChartTheme();

  return (
    <div className="w-full h-full min-h-[380px] flex flex-col">
      {metadata?.mean !== undefined && (
        <div className="flex flex-wrap gap-4 px-4 py-2 bg-slate-50 dark:bg-slate-900/60 rounded-xl text-xs text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 mb-2">
          <div><span className="font-semibold text-slate-700 dark:text-slate-200">Mean:</span> {formatChartNumber(metadata.mean)}</div>
          <div><span className="font-semibold text-slate-700 dark:text-slate-200">Std Dev:</span> {formatChartNumber(metadata.std)}</div>
          <div><span className="font-semibold text-slate-700 dark:text-slate-200">Min:</span> {formatChartNumber(metadata.min)}</div>
          <div><span className="font-semibold text-slate-700 dark:text-slate-200">Max:</span> {formatChartNumber(metadata.max)}</div>
        </div>
      )}
      <div className="w-full h-[380px]">
        <ResponsiveContainer width="100%" height={380} minWidth={300} minHeight={350}>
          <BarChart data={data} margin={{ top: 20, right: 30, left: 20, bottom: 40 }}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke={chartTheme.gridStroke}
              strokeOpacity={chartTheme.gridOpacity}
            />
            <XAxis
              dataKey="bin_label"
              tick={{ fontSize: 10, fill: chartTheme.tickFill }}
              stroke={chartTheme.axisStroke}
              label={xLabel ? { value: `Bins of ${xLabel}`, position: 'bottom', offset: 20, fill: chartTheme.labelFill, fontSize: 12 } : undefined}
            />
            <YAxis
              tick={{ fontSize: 11, fill: chartTheme.tickFill }}
              stroke={chartTheme.axisStroke}
              label={{ value: 'Frequency Count', angle: -90, position: 'insideLeft', fill: chartTheme.labelFill, fontSize: 12 }}
            />
            <Tooltip
              contentStyle={chartTheme.tooltipStyle}
              itemStyle={chartTheme.tooltipItemStyle}
              labelStyle={chartTheme.tooltipLabelStyle}
              formatter={(value: any, name: any, item: any) => {
                const density = item?.payload?.density;
                return [
                  `${value} items (${density}% of total)`,
                  name === 'count' ? 'Frequency' : name,
                ];
              }}
              labelFormatter={(label) => `Range: ${label}`}
            />
            <Bar
              dataKey="count"
              name="Frequency"
              fill="#6366f1"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
