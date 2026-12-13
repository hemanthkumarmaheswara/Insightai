import React from 'react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { formatChartNumber, useChartTheme } from './chartTheme';

interface RechartsScatterPlotProps {
  data: Record<string, any>[];
  xKey: string;
  yKey: string;
  xLabel?: string;
  yLabel?: string;
}

export const RechartsScatterPlot: React.FC<RechartsScatterPlotProps> = ({
  data,
  xKey,
  yKey,
  xLabel,
  yLabel,
}) => {
  const chartTheme = useChartTheme();

  return (
    <div className="w-full h-[420px]">
      <ResponsiveContainer width="100%" height={400} minWidth={300} minHeight={380}>
        <ScatterChart margin={{ top: 20, right: 30, left: 20, bottom: 40 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={chartTheme.gridStroke}
            strokeOpacity={chartTheme.gridOpacity}
          />
          <XAxis
            type="number"
            dataKey={xKey}
            name={xLabel || xKey}
            tick={{ fontSize: 11, fill: chartTheme.tickFill }}
            stroke={chartTheme.axisStroke}
            tickFormatter={formatChartNumber}
            label={xLabel ? { value: xLabel, position: 'bottom', offset: 20, fill: chartTheme.labelFill, fontSize: 12 } : undefined}
          />
          <YAxis
            type="number"
            dataKey={yKey}
            name={yLabel || yKey}
            tick={{ fontSize: 11, fill: chartTheme.tickFill }}
            stroke={chartTheme.axisStroke}
            tickFormatter={formatChartNumber}
            label={yLabel ? { value: yLabel, angle: -90, position: 'insideLeft', fill: chartTheme.labelFill, fontSize: 12 } : undefined}
          />
          <Tooltip
            contentStyle={chartTheme.tooltipStyle}
            itemStyle={chartTheme.tooltipItemStyle}
            labelStyle={chartTheme.tooltipLabelStyle}
            cursor={{ strokeDasharray: '3 3', stroke: chartTheme.axisStroke }}
            formatter={(val: any, name: any) => [formatChartNumber(val), name]}
          />
          <Scatter
            name={`${yKey} vs ${xKey}`}
            data={data}
            fill="#3b82f6"
            fillOpacity={0.7}
            stroke={chartTheme.isDark ? '#60a5fa' : '#1d4ed8'}
            strokeWidth={1}
          />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
};
