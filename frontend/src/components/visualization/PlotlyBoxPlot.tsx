import React from 'react';
import Plot from './PlotlyPlot';
import { formatChartNumber } from './chartTheme';
import { useTheme } from '../../context/ThemeContext';

interface PlotlyBoxPlotProps {
  plotlySpec: any;
  summaryData: Record<string, any>[];
  title: string;
}

export const PlotlyBoxPlot: React.FC<PlotlyBoxPlotProps> = ({
  plotlySpec,
  summaryData,
  title,
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const traces = plotlySpec?.data || [];
  const layout = {
    title: {
      text: title,
      font: {
        family: 'Inter, system-ui, sans-serif',
        size: 14,
        color: isDark ? '#f8fafc' : '#334155',
      },
    },
    autosize: true,
    margin: { t: 40, r: 20, l: 50, b: 60 },
    paper_bgcolor: 'transparent',
    plot_bgcolor: 'transparent',
    font: {
      family: 'Inter, system-ui, sans-serif',
      size: 11,
      color: isDark ? '#94a3b8' : '#64748b',
    },
    yaxis: {
      gridcolor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
      zerolinecolor: isDark ? 'rgba(255, 255, 255, 0.16)' : '#cbd5e1',
    },
    xaxis: {
      gridcolor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
    },
    showlegend: traces.length > 1,
    ...plotlySpec?.layout,
  };

  return (
    <div className="w-full flex flex-col gap-4">
      <div className="w-full h-[400px]">
        <Plot
          data={traces}
          layout={layout}
          config={{ responsive: true, displayModeBar: false }}
          style={{ width: '100%', height: '100%' }}
          useResizeHandler
        />
      </div>

      {summaryData && summaryData.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white/50 dark:bg-slate-900/40">
          <table className="min-w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3">Group</th>
                <th className="py-2.5 px-3">Min</th>
                <th className="py-2.5 px-3">Q1 (25%)</th>
                <th className="py-2.5 px-3 font-bold text-indigo-600 dark:text-indigo-400">Median</th>
                <th className="py-2.5 px-3">Q3 (75%)</th>
                <th className="py-2.5 px-3">Max</th>
                <th className="py-2.5 px-3">IQR</th>
                <th className="py-2.5 px-3">Mean</th>
                <th className="py-2.5 px-3">Outliers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-700 dark:text-slate-300">
              {summaryData.map((s, idx) => (
                <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">{s.group}</td>
                  <td className="py-2.5 px-3">{formatChartNumber(s.min)}</td>
                  <td className="py-2.5 px-3">{formatChartNumber(s.q1)}</td>
                  <td className="py-2.5 px-3 font-semibold text-indigo-600 dark:text-indigo-400">
                    {formatChartNumber(s.median)}
                  </td>
                  <td className="py-2.5 px-3">{formatChartNumber(s.q3)}</td>
                  <td className="py-2.5 px-3">{formatChartNumber(s.max)}</td>
                  <td className="py-2.5 px-3">{formatChartNumber(s.iqr)}</td>
                  <td className="py-2.5 px-3">{formatChartNumber(s.mean)}</td>
                  <td className="py-2.5 px-3">
                    {s.outliers_count !== undefined ? (
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        s.outliers_count > 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                      }`}>
                        {s.outliers_count} points
                      </span>
                    ) : '0'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
