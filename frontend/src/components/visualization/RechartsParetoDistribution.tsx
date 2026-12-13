import React from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { formatChartNumber, useChartTheme } from './chartTheme';

interface RechartsParetoDistributionProps {
  data: Record<string, any>[];
  xKey: string;
  xLabel?: string;
}

export const RechartsParetoDistribution: React.FC<RechartsParetoDistributionProps> = ({
  data,
  xKey,
  xLabel,
}) => {
  const chartTheme = useChartTheme();

  return (
    <div className="w-full h-[420px]">
      <ResponsiveContainer width="100%" height={400} minWidth={300} minHeight={380}>
        <ComposedChart data={data} margin={{ top: 20, right: 35, left: 20, bottom: 40 }}>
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
          {/* Left Y Axis for Frequency Count */}
          <YAxis
            yAxisId="left"
            tick={{ fontSize: 11, fill: chartTheme.tickFill }}
            stroke={chartTheme.axisStroke}
            tickFormatter={formatChartNumber}
            label={{ value: 'Count', angle: -90, position: 'insideLeft', fill: chartTheme.labelFill, fontSize: 12 }}
          />
          {/* Right Y Axis for Cumulative Percentage */}
          <YAxis
            yAxisId="right"
            orientation="right"
            domain={[0, 100]}
            tick={{ fontSize: 11, fill: '#f59e0b' }}
            stroke="#f59e0b"
            tickFormatter={(v) => `${v}%`}
            label={{ value: 'Cumulative %', angle: 90, position: 'insideRight', fill: '#f59e0b', fontSize: 12 }}
          />
          <Tooltip
            contentStyle={chartTheme.tooltipStyle}
            itemStyle={chartTheme.tooltipItemStyle}
            labelStyle={chartTheme.tooltipLabelStyle}
            formatter={(val: any, name: any) => {
              if (name === 'Cumulative %') return [`${val}%`, name];
              return [formatChartNumber(val), 'Count'];
            }}
          />
          <Legend
            verticalAlign="top"
            height={36}
            wrapperStyle={{ fontSize: '12px', color: chartTheme.legendTextColor }}
          />
          <Bar
            yAxisId="left"
            dataKey="count"
            name="Category Count"
            fill="#3b82f6"
            radius={[4, 4, 0, 0]}
            maxBarSize={50}
          />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="cumulative_percentage"
            name="Cumulative %"
            stroke="#f59e0b"
            strokeWidth={3}
            dot={{ r: 4, fill: '#f59e0b' }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};
