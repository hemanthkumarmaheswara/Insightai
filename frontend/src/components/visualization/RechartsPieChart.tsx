import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
} from 'recharts';
import { CHART_PALETTE, formatChartNumber, useChartTheme } from './chartTheme';

interface RechartsPieChartProps {
  data: Record<string, any>[];
  nameKey?: string;
  valueKey?: string;
}

interface PieCustomTooltipProps {
  active?: boolean;
  payload?: any[];
  resolvedNameKey: string;
}

const PieCustomTooltip: React.FC<PieCustomTooltipProps> = ({
  active,
  payload,
  resolvedNameKey,
}) => {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const item = payload[0];
  const sliceName = item?.payload?.[resolvedNameKey] ?? item?.payload?.name ?? item?.name;
  const value = item?.value;
  const pct =
    item?.payload?.percentage ?? (item?.percent ? (item.percent * 100).toFixed(2) : undefined);
  const color = item?.payload?.fill ?? item?.color ?? '#3b82f6';

  return (
    <div className="rounded-xl px-3.5 py-2.5 bg-slate-900 border border-slate-700/80 shadow-2xl backdrop-blur-md text-xs select-none min-w-[200px]">
      <div className="flex items-center gap-2 mb-1.5">
        <span
          className="w-3 h-3 rounded-full shrink-0 shadow-xs ring-1 ring-white/20"
          style={{ backgroundColor: color }}
        />
        <span className="font-semibold text-white tracking-wide truncate max-w-[220px]">
          {sliceName}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 text-slate-300 font-mono text-[11px] pt-1.5 border-t border-slate-800">
        <span className="text-slate-400">
          Value: <strong className="text-white font-medium">{formatChartNumber(value)}</strong>
        </span>
        {pct !== undefined && (
          <span className="text-emerald-400 font-bold bg-emerald-950/70 px-1.5 py-0.5 rounded border border-emerald-800/60">
            {pct}%
          </span>
        )}
      </div>
    </div>
  );
};

export const RechartsPieChart: React.FC<RechartsPieChartProps> = ({
  data,
  nameKey = 'name',
  valueKey = 'value',
}) => {
  const chartTheme = useChartTheme();

  // Unconditional hook calls (Rules of Hooks compliant)
  const resolvedNameKey = useMemo(() => {
    if (!data || data.length === 0) return nameKey || 'name';
    const first = data[0];
    if (nameKey && nameKey in first && first[nameKey] !== undefined) return nameKey;
    if ('name' in first && first.name !== undefined) return 'name';
    if ('category' in first && first.category !== undefined) return 'category';
    if ('label' in first && first.label !== undefined) return 'label';
    const strKey = Object.keys(first).find(
      (k) => k !== 'value' && k !== 'percentage' && typeof first[k] === 'string'
    );
    return strKey || nameKey || 'name';
  }, [data, nameKey]);

  const resolvedValueKey = useMemo(() => {
    if (!data || data.length === 0) return valueKey || 'value';
    const first = data[0];
    if (valueKey && valueKey in first && typeof first[valueKey] === 'number') return valueKey;
    if ('value' in first && typeof first.value === 'number') return 'value';
    if ('count' in first && typeof first.count === 'number') return 'count';
    const numKey = Object.keys(first).find(
      (k) => k !== 'percentage' && typeof first[k] === 'number'
    );
    return numKey || valueKey || 'value';
  }, [data, valueKey]);

  // Gracefully handle empty or invalid data
  if (!data || data.length === 0) {
    return (
      <div className="w-full h-[400px] flex flex-col items-center justify-center text-slate-400 dark:text-slate-500">
        <p className="text-sm font-medium">No categorical data available for Pie Chart</p>
      </div>
    );
  }

  // Smart Collision-Free Perimeter Label
  const renderCustomLabel = (props: any) => {
    const { cx, cy, midAngle, outerRadius, percent, name, payload } = props;
    const pct = percent !== undefined ? percent * 100 : (payload?.percentage ?? 0);

    // If there are more than 6 slices, only render perimeter callouts for significant slices (>= 5%)
    if (data.length > 6 && pct < 5) {
      return null;
    }

    const RADIAN = Math.PI / 180;
    const radius = outerRadius + 22;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);
    const textAnchor = x > cx ? 'start' : 'end';

    const sliceName = name ?? payload?.[resolvedNameKey] ?? payload?.name ?? '';
    const formattedName = sliceName.length > 16 ? `${sliceName.slice(0, 15)}…` : sliceName;

    return (
      <text
        x={x}
        y={y}
        fill={chartTheme.isDark ? '#f8fafc' : '#1e293b'}
        textAnchor={textAnchor}
        dominantBaseline="central"
        fontSize={11}
        fontWeight={600}
        style={{
          pointerEvents: 'none',
          textShadow: chartTheme.isDark ? '0 1px 3px rgba(0,0,0,0.9)' : 'none',
        }}
      >
        {`${formattedName}: ${pct.toFixed(1)}%`}
      </text>
    );
  };

  // Clean label lines: only drawn for slices with visible labels
  const renderCustomLabelLine = (props: any): React.ReactElement => {
    const { cx, cy, midAngle, outerRadius, percent, payload } = props;
    const pct = percent !== undefined ? percent * 100 : (payload?.percentage ?? 0);

    if (data.length > 6 && pct < 5) {
      return <line x1={0} y1={0} x2={0} y2={0} stroke="none" />;
    }

    const RADIAN = Math.PI / 180;
    const fromRadius = outerRadius + 4;
    const toRadius = outerRadius + 18;
    const x1 = cx + fromRadius * Math.cos(-midAngle * RADIAN);
    const y1 = cy + fromRadius * Math.sin(-midAngle * RADIAN);
    const x2 = cx + toRadius * Math.cos(-midAngle * RADIAN);
    const y2 = cy + toRadius * Math.sin(-midAngle * RADIAN);

    return (
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={chartTheme.axisStroke}
        strokeWidth={1.5}
        strokeDasharray="2 2"
      />
    );
  };

  return (
    <div className="w-full h-[430px]">
      <ResponsiveContainer width="100%" height={410} minWidth={300} minHeight={380}>
        <PieChart margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
          <Tooltip content={<PieCustomTooltip resolvedNameKey={resolvedNameKey} />} />
          <Legend
            verticalAlign="bottom"
            height={48}
            wrapperStyle={{ fontSize: '12px', color: chartTheme.legendTextColor, paddingTop: '10px' }}
            formatter={(value: any, entry: any) => {
              const sliceName = entry?.payload?.name ?? entry?.value ?? value;
              return <span className="text-slate-700 dark:text-slate-300 font-medium">{sliceName}</span>;
            }}
          />
          <Pie
            data={data}
            nameKey={resolvedNameKey}
            dataKey={resolvedValueKey}
            cx="50%"
            cy="46%"
            innerRadius={65}
            outerRadius={115}
            paddingAngle={2}
            label={renderCustomLabel as any}
            labelLine={renderCustomLabelLine as any}
          >
            {data.map((entry, index) => {
              const sliceName = String(
                entry[resolvedNameKey] ?? entry.name ?? entry.category ?? `Slice ${index + 1}`
              );
              return (
                <Cell
                  key={`cell-${index}`}
                  name={sliceName}
                  fill={CHART_PALETTE[index % CHART_PALETTE.length]}
                  stroke={chartTheme.isDark ? '#0f172a' : '#ffffff'}
                  strokeWidth={2}
                />
              );
            })}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
};
