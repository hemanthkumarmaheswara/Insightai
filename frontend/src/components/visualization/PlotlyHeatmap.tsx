import React from 'react';
import Plot from './PlotlyPlot';
import { useTheme } from '../../context/ThemeContext';

interface PlotlyHeatmapProps {
  plotlySpec: any;
  title: string;
}

export const PlotlyHeatmap: React.FC<PlotlyHeatmapProps> = ({
  plotlySpec,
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
    margin: { t: 50, r: 30, l: 80, b: 80 },
    paper_bgcolor: 'transparent',
    plot_bgcolor: 'transparent',
    font: {
      family: 'Inter, system-ui, sans-serif',
      size: 11,
      color: isDark ? '#94a3b8' : '#64748b',
    },
    xaxis: {
      tickcolor: isDark ? '#475569' : '#cbd5e1',
      gridcolor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
      ...plotlySpec?.layout?.xaxis,
    },
    yaxis: {
      tickcolor: isDark ? '#475569' : '#cbd5e1',
      gridcolor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
      ...plotlySpec?.layout?.yaxis,
    },
    ...plotlySpec?.layout,
  };

  return (
    <div className="w-full h-[450px]">
      <Plot
        data={traces}
        layout={layout}
        config={{ responsive: true, displayModeBar: false }}
        style={{ width: '100%', height: '100%' }}
        useResizeHandler
      />
    </div>
  );
};
