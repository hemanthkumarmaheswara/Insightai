import React, { useState } from 'react';
import { Download, Camera, FileCode, Copy, Check, ChevronDown } from 'lucide-react';

interface ChartExportMenuProps {
  chartTitle: string;
  chartRef: React.RefObject<HTMLDivElement | null>;
  data: any[];
}

export const ChartExportMenu: React.FC<ChartExportMenuProps> = ({
  chartTitle,
  chartRef,
  data,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const cleanFilename = (chartTitle || 'insight_ai_chart')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');

  const getChartSvgElement = (): SVGElement | null => {
    if (!chartRef.current) return null;
    return (
      chartRef.current.querySelector('.recharts-wrapper svg.recharts-surface') ||
      chartRef.current.querySelector('.js-plotly-plot svg.main-svg') ||
      chartRef.current.querySelector('svg')
    );
  };

  const exportAsPNG = async () => {
    if (!chartRef.current) return;
    setIsExporting(true);
    setIsOpen(false);

    try {
      const svgElement = getChartSvgElement();
      if (svgElement) {
        const svgString = new XMLSerializer().serializeToString(svgElement);
        const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
        const URLObj = window.URL || window.webkitURL || window;
        const blobURL = URLObj.createObjectURL(svgBlob);
        const isDark = document.documentElement.classList.contains('dark');

        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement('canvas');
          const rect = svgElement.getBoundingClientRect();
          const scale = 2; // high-dpi
          canvas.width = (rect.width || 800) * scale;
          canvas.height = (rect.height || 500) * scale;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.scale(scale, scale);
            ctx.drawImage(image, 0, 0, rect.width || 800, rect.height || 500);

            const pngURL = canvas.toDataURL('image/png');
            const downloadLink = document.createElement('a');
            downloadLink.href = pngURL;
            downloadLink.download = `${cleanFilename}.png`;
            document.body.appendChild(downloadLink);
            downloadLink.click();
            document.body.removeChild(downloadLink);
          }
          URLObj.revokeObjectURL(blobURL);
          setIsExporting(false);
        };
        image.onerror = () => {
          URLObj.revokeObjectURL(blobURL);
          setIsExporting(false);
        };
        image.src = blobURL;
        return;
      }

      // If plotly canvas / webgl
      const canvasEl = chartRef.current.querySelector('canvas');
      if (canvasEl) {
        const pngURL = canvasEl.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngURL;
        link.download = `${cleanFilename}.png`;
        link.click();
      }
    } catch (err) {
      console.error('Failed to export PNG:', err);
    } finally {
      setIsExporting(false);
    }
  };

  const exportAsSVG = () => {
    if (!chartRef.current) return;
    setIsOpen(false);
    try {
      const svgElement = getChartSvgElement();
      if (!svgElement) return;
      const svgData = new XMLSerializer().serializeToString(svgElement);
      const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      const downloadLink = document.createElement('a');
      downloadLink.href = svgUrl;
      downloadLink.download = `${cleanFilename}.svg`;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      URL.revokeObjectURL(svgUrl);
    } catch (err) {
      console.error('Failed to export SVG:', err);
    }
  };

  const exportJSON = () => {
    setIsOpen(false);
    const jsonStr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${cleanFilename}_data.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const copyDataToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setIsOpen(false);
      }, 1500);
    } catch (e) {
      console.error('Copy failed:', e);
    }
  };

  return (
    <div className="relative inline-block text-left">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        disabled={isExporting || !data || data.length === 0}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-750 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
        title="Export chart or data"
      >
        <Download className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
        <span>{isExporting ? 'Exporting...' : 'Export'}</span>
        <ChevronDown className="w-3 h-3 text-slate-400" />
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => setIsOpen(false)}
          />
          <div className="absolute right-0 mt-1.5 w-48 rounded-xl shadow-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 py-1.5 z-30 focus:outline-none text-xs">
            <div className="px-3 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Image Format
            </div>
            <button
              onClick={exportAsPNG}
              className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-left transition-colors"
            >
              <Camera className="w-4 h-4 text-emerald-500" />
              <span>Export as PNG (High-Res)</span>
            </button>
            <button
              onClick={exportAsSVG}
              className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-left transition-colors"
            >
              <Camera className="w-4 h-4 text-blue-500" />
              <span>Export as Vector SVG</span>
            </button>

            <div className="border-t border-slate-100 dark:border-slate-700 my-1" />
            <div className="px-3 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Data Format
            </div>
            <button
              onClick={exportJSON}
              className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-left transition-colors"
            >
              <FileCode className="w-4 h-4 text-amber-500" />
              <span>Export Data (JSON)</span>
            </button>
            <button
              onClick={copyDataToClipboard}
              className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-left transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-slate-400" />
                  <span>Copy JSON to Clipboard</span>
                </>
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );
};
