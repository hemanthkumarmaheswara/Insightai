import React, { useRef } from 'react';
import {
  BarChart3,
  AlertTriangle,
  RefreshCw,
  Info,
} from 'lucide-react';
import type { ChartDataResponse } from '../../services/api';
import { ChartExportMenu } from './ChartExportMenu';
import { RechartsBarChart } from './RechartsBarChart';
import { RechartsLineChart } from './RechartsLineChart';
import { RechartsPieChart } from './RechartsPieChart';
import { RechartsScatterPlot } from './RechartsScatterPlot';
import { RechartsHistogram } from './RechartsHistogram';
import { RechartsAreaTimeSeries } from './RechartsAreaTimeSeries';
import { RechartsParetoDistribution } from './RechartsParetoDistribution';
import { PlotlyBoxPlot } from './PlotlyBoxPlot';
import { PlotlyHeatmap } from './PlotlyHeatmap';

interface ChartCanvasProps {
  chartData: ChartDataResponse | null;
  isLoading: boolean;
  error: string | null;
  onRetry?: () => void;
  datasetName?: string;
}

export const ChartCanvas: React.FC<ChartCanvasProps> = ({
  chartData,
  isLoading,
  error,
  onRetry,
  datasetName,
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);

  // 1. Loading State
  if (isLoading) {
    return (
      <div className="w-full card-surface rounded-2xl p-8 flex flex-col items-center justify-center min-h-[460px]">
        <div className="relative mb-4">
          <div className="w-12 h-12 rounded-full border-4 border-indigo-200 border-t-indigo-600 animate-spin" />
        </div>
        <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
          Computing Visualization...
        </h4>
        <p className="text-xs text-slate-500 text-center max-w-sm">
          Processing real dataset rows, applying filters, and computing aggregations with Pandas.
        </p>
      </div>
    );
  }

  // 2. Error State
  if (error) {
    return (
      <div className="w-full card-surface rounded-2xl border-rose-200 dark:border-rose-900/50 p-8 flex flex-col items-center justify-center min-h-[460px] text-center">
        <div className="p-3 bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 rounded-full mb-3">
          <AlertTriangle className="w-7 h-7" />
        </div>
        <h4 className="text-sm font-semibold text-rose-800 dark:text-rose-200 mb-1">
          Visualization Error
        </h4>
        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mb-4">
          {error}
        </p>
        {onRetry && (
          <button
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        )}
      </div>
    );
  }

  // 3. Empty State
  if (!chartData || (!chartData.data?.length && !chartData.plotly_spec)) {
    return (
      <div className="w-full card-surface rounded-2xl border-dashed border-slate-300 dark:border-slate-800 p-12 flex flex-col items-center justify-center min-h-[460px] text-center">
        <div className="p-4 bg-slate-50 dark:bg-slate-800/60 text-slate-400 dark:text-slate-500 rounded-2xl mb-4">
          <BarChart3 className="w-10 h-10" />
        </div>
        <h4 className="text-base font-semibold text-slate-700 dark:text-slate-200 mb-1">
          No Visualization Rendered
        </h4>
        <p className="text-xs text-slate-500 max-w-md mb-4">
          Select a dataset, configure axes, or click a smart suggestion above to generate interactive charts.
        </p>
      </div>
    );
  }

  const {
    chart_type,
    title,
    x_column,
    y_column,
    x_label,
    y_label,
    data,
    series_keys,
    metadata,
    plotly_spec,
    warnings,
  } = chartData;

  const totalSourceRows = metadata?.total_source_rows;
  const filteredRows = metadata?.filtered_rows;
  const agg = metadata?.aggregation;

  return (
    <div className="w-full card-surface rounded-2xl overflow-hidden flex flex-col animate-scale-in">
      {/* Chart Canvas Header */}
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-900/60">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {title}
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
              {chart_type}
            </span>
            {agg && agg !== 'none' && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 capitalize">
                {agg}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
            {datasetName && <span>Dataset: <strong>{datasetName}</strong></span>}
            {totalSourceRows !== undefined && (
              <span>
                • Displaying {filteredRows} of {totalSourceRows} rows
              </span>
            )}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          <ChartExportMenu
            chartTitle={title}
            chartRef={chartContainerRef}
            data={data}
          />
        </div>
      </div>

      {/* Warnings Banner if any */}
      {warnings && warnings.length > 0 && (
        <div className="px-6 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
          <Info className="w-4 h-4 flex-shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="space-y-0.5">
            {warnings.map((w, idx) => (
              <p key={idx}>{w}</p>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Chart Container */}
      <div ref={chartContainerRef} className="p-6 w-full min-h-[440px]">
        {chart_type === 'bar' && (
          <RechartsBarChart
            data={data}
            xKey={x_column || 'x'}
            seriesKeys={series_keys}
            xLabel={x_label || x_column || undefined}
            yLabel={y_label || y_column || undefined}
          />
        )}

        {chart_type === 'line' && (
          <RechartsLineChart
            data={data}
            xKey={x_column || 'x'}
            seriesKeys={series_keys}
            xLabel={x_label || x_column || undefined}
            yLabel={y_label || y_column || undefined}
          />
        )}

        {chart_type === 'pie' && (
          <RechartsPieChart
            data={data}
            nameKey={x_column || 'name'}
            valueKey={y_column || 'value'}
          />
        )}

        {chart_type === 'scatter' && (
          <RechartsScatterPlot
            data={data}
            xKey={x_column || 'x'}
            yKey={y_column || 'y'}
            xLabel={x_label || x_column || undefined}
            yLabel={y_label || y_column || undefined}
          />
        )}

        {chart_type === 'histogram' && (
          <RechartsHistogram
            data={data}
            xLabel={x_label || x_column || undefined}
            metadata={metadata}
          />
        )}

        {chart_type === 'box' && (
          <PlotlyBoxPlot
            plotlySpec={plotly_spec}
            summaryData={data}
            title={title}
          />
        )}

        {chart_type === 'heatmap' && (
          <PlotlyHeatmap
            plotlySpec={plotly_spec}
            title={title}
          />
        )}

        {chart_type === 'timeseries' && (
          <RechartsAreaTimeSeries
            data={data}
            xKey={x_column || 'order_date'}
            seriesKeys={series_keys}
            xLabel={x_label || x_column || undefined}
            yLabel={y_label || y_column || undefined}
          />
        )}

        {chart_type === 'distribution' && (
          <RechartsParetoDistribution
            data={data}
            xKey={x_column || 'category'}
            xLabel={x_label || x_column || undefined}
          />
        )}
      </div>
    </div>
  );
};
