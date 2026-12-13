import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { CHART_PALETTE, formatChartNumber, useChartTheme } from './chartTheme';

interface RechartsAreaTimeSeriesProps {
  data: Record<string, any>[];
  xKey: string;
  seriesKeys: string[];
  xLabel?: string;
  yLabel?: string;
}

export const RechartsAreaTimeSeries: React.FC<RechartsAreaTimeSeriesProps> = ({
  data,
  xKey,
  seriesKeys,
  xLabel,
  yLabel,
}) => {
  const chartTheme = useChartTheme();
  const keys = seriesKeys.length > 0 ? seriesKeys : ['value'];

  return (
    <div className="w-full h-[420px]">
      <ResponsiveContainer width="100%" height={400} minWidth={300} minHeight={380}>
        <AreaChart data={data} margin={{ top: 20, right: 30, left: 20, bottom: 40 }}>
          <defs>
            {keys.map((key, idx) => {
              const color = CHART_PALETTE[idx % CHART_PALETTE.length];
              return (
                <linearGradient key={`grad-${key}`} id={`grad-${key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={color} stopOpacity={0.4} />
                  <stop offset="95%" stopColor={color} stopOpacity={0.0} />
                </linearGradient>
              );
            })}
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={chartTheme.gridStroke}
            strokeOpacity={chartTheme.gridOpacity}
          />
          <XAxis
            dataKey={xKey}
            tick={{ fontSize: 11, fill: chartTheme.tickFill }}
            stroke={chartTheme.axisStroke}
            label={xLabel ? { value: xLabel, position: 'bottom', offset: 20, fill: chartTheme.labelFill, fontSize: 12 } : undefined}
          />
          <YAxis
            tick={{ fontSize: 11, fill: chartTheme.tickFill }}
            stroke={chartTheme.axisStroke}
            tickFormatter={formatChartNumber}
            label={yLabel ? { value: yLabel, angle: -90, position: 'insideLeft', fill: chartTheme.labelFill, fontSize: 12 } : undefined}
          />
          <Tooltip
            contentStyle={chartTheme.tooltipStyle}
            itemStyle={chartTheme.tooltipItemStyle}
            labelStyle={chartTheme.tooltipLabelStyle}
            formatter={(value: any, name: any) => [formatChartNumber(value), name]}
          />
          <Legend
            verticalAlign="top"
            height={36}
            wrapperStyle={{ fontSize: '12px', color: chartTheme.legendTextColor }}
          />
          {keys.map((key, idx) => {
            const color = CHART_PALETTE[idx % CHART_PALETTE.length];
            return (
              <Area
                key={key}
                type="monotone"
                dataKey={key}
                name={key}
                stroke={color}
                strokeWidth={2}
                fillOpacity={1}
                fill={`url(#grad-${key})`}
              />
            );
          })}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};
