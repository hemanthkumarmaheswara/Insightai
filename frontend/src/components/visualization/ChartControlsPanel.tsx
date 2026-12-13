import React from 'react';
import {
  BarChart3,
  LineChart,
  PieChart,
  ScatterChart,
  AreaChart,
  Sliders,
  Plus,
  Trash2,
  Sparkles,
  Bookmark,
  RefreshCw,
  Box,
  Grid3X3,
} from 'lucide-react';
import type { ChartFilter, ChartSuggestion } from '../../services/api';

export interface ChartTypeOption {
  id: string;
  name: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  library: 'Recharts' | 'Plotly';
  needsY: boolean;
  needsX: boolean;
}

export const CHART_TYPES: ChartTypeOption[] = [
  {
    id: 'bar',
    name: 'Bar Chart',
    description: 'Compare values across categories or groups',
    icon: BarChart3,
    library: 'Recharts',
    needsX: true,
    needsY: true,
  },
  {
    id: 'line',
    name: 'Line Chart',
    description: 'Track metrics continuously over ordered values',
    icon: LineChart,
    library: 'Recharts',
    needsX: true,
    needsY: true,
  },
  {
    id: 'pie',
    name: 'Pie Chart',
    description: 'Proportional shares and composition percentages',
    icon: PieChart,
    library: 'Recharts',
    needsX: true,
    needsY: false,
  },
  {
    id: 'scatter',
    name: 'Scatter Plot',
    description: 'Analyze correlation between two numeric variables',
    icon: ScatterChart,
    library: 'Recharts',
    needsX: true,
    needsY: true,
  },
  {
    id: 'histogram',
    name: 'Histogram',
    description: 'Distribution density and skewness across bins',
    icon: BarChart3,
    library: 'Recharts',
    needsX: true,
    needsY: false,
  },
  {
    id: 'box',
    name: 'Box Plot',
    description: 'Five-number summary, IQR spread & outlier detection',
    icon: Box,
    library: 'Plotly',
    needsX: false,
    needsY: true,
  },
  {
    id: 'heatmap',
    name: 'Correlation Heatmap',
    description: 'Multi-variable pairwise Pearson correlation matrix',
    icon: Grid3X3,
    library: 'Plotly',
    needsX: false,
    needsY: false,
  },
  {
    id: 'timeseries',
    name: 'Time-Series Chart',
    description: 'Temporal trends with gradient area shading',
    icon: AreaChart,
    library: 'Recharts',
    needsX: true,
    needsY: true,
  },
  {
    id: 'distribution',
    name: 'Category Distribution',
    description: 'Pareto frequency ranking with cumulative percentage',
    icon: BarChart3,
    library: 'Recharts',
    needsX: true,
    needsY: false,
  },
];

interface ChartControlsPanelProps {
  chartType: string;
  onSelectChartType: (type: string) => void;
  columns: string[];
  columnTypes?: Record<string, string>;
  xColumn: string;
  yColumn: string;
  groupByColumn: string;
  aggregation: string;
  filters: ChartFilter[];
  onChangeX: (col: string) => void;
  onChangeY: (col: string) => void;
  onChangeGroupBy: (col: string) => void;
  onChangeAggregation: (agg: string) => void;
  onAddFilter: () => void;
  onUpdateFilter: (index: number, filter: ChartFilter) => void;
  onRemoveFilter: (index: number) => void;
  suggestions: ChartSuggestion[];
  onApplySuggestion: (s: ChartSuggestion) => void;
  onOpenSavedConfigs: () => void;
  onGenerate: () => void;
  isLoading: boolean;
}

export const ChartControlsPanel: React.FC<ChartControlsPanelProps> = ({
  chartType,
  onSelectChartType,
  columns,
  columnTypes,
  xColumn,
  yColumn,
  groupByColumn,
  aggregation,
  filters,
  onChangeX,
  onChangeY,
  onChangeGroupBy,
  onChangeAggregation,
  onAddFilter,
  onUpdateFilter,
  onRemoveFilter,
  suggestions,
  onApplySuggestion,
  onOpenSavedConfigs,
  onGenerate,
  isLoading,
}) => {
  const selectedTypeInfo = CHART_TYPES.find((c) => c.id === chartType) || CHART_TYPES[0];

  return (
    <div className="w-full bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-5 space-y-6">
      {/* 1. Smart Chart Suggestions */}
      {suggestions.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Smart Chart Suggestions</span>
            </div>
            <button
              onClick={onOpenSavedConfigs}
              className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 font-medium"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Saved Presets</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s, idx) => (
              <button
                key={idx}
                onClick={() => onApplySuggestion(s)}
                className="group flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500 dark:hover:border-indigo-400 bg-slate-50/50 dark:bg-slate-800/60 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 text-left transition-all"
              >
                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${
                  s.badge === 'Outliers' ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300' :
                  s.badge === 'Trend' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' :
                  s.badge === 'Correlation' ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300' :
                  'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                }`}>
                  {s.badge}
                </span>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                  {s.title}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 2. Chart Type Picker */}
      <div className="space-y-2">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
          <BarChart3 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>Chart Type (9 Types Available)</span>
        </label>
        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-9 gap-2">
          {CHART_TYPES.map((t) => {
            const Icon = t.icon;
            const isSelected = chartType === t.id;
            return (
              <button
                key={t.id}
                onClick={() => onSelectChartType(t.id)}
                className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-center transition-all ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 shadow-sm ring-1 ring-indigo-500'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
                title={t.description}
              >
                <Icon className="w-4 h-4 mb-1" />
                <span className="text-[11px] font-semibold leading-tight line-clamp-1">
                  {t.name}
                </span>
                <span className="text-[9px] text-slate-400 uppercase tracking-tighter mt-0.5">
                  {t.library}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Axes, Aggregation & Grouping Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
        {/* X-Axis */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center justify-between">
            <span>X-Axis Column</span>
            {!selectedTypeInfo.needsX && (
              <span className="text-[10px] text-slate-400 font-normal">Optional</span>
            )}
          </label>
          <select
            value={xColumn}
            onChange={(e) => onChangeX(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none"
          >
            <option value="">-- Select Column --</option>
            {columns.map((c) => (
              <option key={c} value={c}>
                {c} {columnTypes?.[c] ? `• ${columnTypes[c]}` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Y-Axis */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center justify-between">
            <span>Y-Axis Metric</span>
            {!selectedTypeInfo.needsY && (
              <span className="text-[10px] text-slate-400 font-normal">Optional</span>
            )}
          </label>
          <select
            value={yColumn}
            onChange={(e) => onChangeY(e.target.value)}
            disabled={chartType === 'heatmap'}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none disabled:opacity-40"
          >
            <option value="">-- Select Metric --</option>
            {columns.map((c) => (
              <option key={c} value={c}>
                {c} {columnTypes?.[c] ? `• ${columnTypes[c]}` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Aggregation */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center justify-between">
            <span>Aggregation</span>
            <span className="text-[10px] text-slate-400 font-normal">Method</span>
          </label>
          <select
            value={aggregation}
            onChange={(e) => onChangeAggregation(e.target.value)}
            disabled={chartType === 'scatter' || chartType === 'heatmap' || chartType === 'box'}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none disabled:opacity-40"
          >
            <option value="none">None (Raw points)</option>
            <option value="sum">Sum</option>
            <option value="mean">Mean (Average)</option>
            <option value="median">Median</option>
            <option value="count">Count (Frequency)</option>
            <option value="min">Min</option>
            <option value="max">Max</option>
          </select>
        </div>

        {/* Group By (Optional) */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center justify-between">
            <span>Group By</span>
            <span className="text-[10px] text-slate-400 font-normal">Breakdown</span>
          </label>
          <select
            value={groupByColumn}
            onChange={(e) => onChangeGroupBy(e.target.value)}
            disabled={chartType === 'pie' || chartType === 'heatmap' || chartType === 'distribution'}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none disabled:opacity-40"
          >
            <option value="">None (Single Series)</option>
            {columns.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4. Dynamic Data Filters Section */}
      <div className="border-t border-slate-100 dark:border-slate-700/60 pt-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Sliders className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Data Filters ({filters.length})</span>
          </div>
          <button
            type="button"
            onClick={onAddFilter}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Filter</span>
          </button>
        </div>

        {filters.length === 0 ? (
          <p className="text-xs text-slate-400 italic">
            No active filters. Displaying unfiltered source data.
          </p>
        ) : (
          <div className="space-y-2">
            {filters.map((f, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-center gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-750 border border-slate-200 dark:border-slate-700"
              >
                {/* Column */}
                <select
                  value={f.column}
                  onChange={(e) =>
                    onUpdateFilter(idx, { ...f, column: e.target.value })
                  }
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100"
                >
                  <option value="">Column</option>
                  {columns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                {/* Operator */}
                <select
                  value={f.operator}
                  onChange={(e) =>
                    onUpdateFilter(idx, {
                      ...f,
                      operator: e.target.value as any,
                    })
                  }
                  className="px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100"
                >
                  <option value="eq">= (equals)</option>
                  <option value="neq">!= (not equals)</option>
                  <option value="gt">&gt; (greater than)</option>
                  <option value="gte">&gt;= (greater or equal)</option>
                  <option value="lt">&lt; (less than)</option>
                  <option value="lte">&lt;= (less or equal)</option>
                  <option value="contains">contains (text)</option>
                </select>

                {/* Value Input */}
                <input
                  type="text"
                  placeholder="Filter value..."
                  value={f.value ?? ''}
                  onChange={(e) =>
                    onUpdateFilter(idx, { ...f, value: e.target.value })
                  }
                  className="flex-1 min-w-[120px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100"
                />

                {/* Remove */}
                <button
                  type="button"
                  onClick={() => onRemoveFilter(idx)}
                  className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg transition-colors"
                  title="Remove filter"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Render / Refresh Action Bar */}
      <div className="border-t border-slate-100 dark:border-slate-700/60 pt-4 flex items-center justify-between">
        <div className="text-xs text-slate-400">
          Showing <strong>{selectedTypeInfo.name}</strong> rendered with <strong>{selectedTypeInfo.library}</strong>
        </div>

        <button
          type="button"
          onClick={onGenerate}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 shadow-md shadow-indigo-500/20 disabled:opacity-50 transition-all"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>{isLoading ? 'Computing...' : 'Update Chart'}</span>
        </button>
      </div>
    </div>
  );
};
