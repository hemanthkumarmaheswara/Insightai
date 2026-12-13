import React, { useEffect, useState, useCallback } from 'react';
import {
  TrendingUp,
  Sliders,
  Play,
  Download,
  Trash2,
  Layers,
  RefreshCw,
  CheckCircle2,
  BarChart2,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  Eye,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from 'recharts';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '../../components/common/Table';
import { useToast } from '../../context/ToastContext';
import { useChartTheme } from '../../components/visualization/chartTheme';
import {
  apiService,
  type StorageFileItem,
  type ForecastRunResponse,
  type ForecastListItem,
} from '../../services/api';

export const ForecastingPage: React.FC = () => {
  const { success, error, info } = useToast();
  const chartTheme = useChartTheme();

  // Datasets state
  const [datasets, setDatasets] = useState<StorageFileItem[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');

  // Column candidates
  const [dateColumns, setDateColumns] = useState<string[]>([]);
  const [numericColumns, setNumericColumns] = useState<string[]>([]);
  const [selectedDateCol, setSelectedDateCol] = useState<string>('');
  const [selectedTargetCol, setSelectedTargetCol] = useState<string>('');

  // Model parameters
  const [frequency, setFrequency] = useState<string>('D');
  const [horizon, setHorizon] = useState<number>(14);
  const [confidenceLevel, setConfidenceLevel] = useState<number>(0.95);
  const [isForecasting, setIsForecasting] = useState(false);

  // Active Forecast Result
  const [forecastResult, setForecastResult] = useState<ForecastRunResponse | null>(null);

  // Saved Forecasts History
  const [savedForecasts, setSavedForecasts] = useState<ForecastListItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // 1. Load initial datasets and forecast history
  const loadDatasets = useCallback(async () => {
    try {
      const res = await apiService.listFiles('dataset');
      const items = res.files || [];
      setDatasets(items);
      if (items.length > 0) {
        const storedId = localStorage.getItem('insight_ai_active_dataset_id');
        const matched = items.find((d) => d.id === storedId);
        setSelectedDatasetId((prev) => prev || (matched ? matched.id : items[0].id));
      }
    } catch (err: any) {
      const errorMsg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.detail ||
        err.message ||
        'Failed to load datasets';
      error('Failed to load datasets', errorMsg);
    }
  }, [error]);

  const loadForecastHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const history = await apiService.listForecasts();
      setSavedForecasts(history);
    } catch (err: any) {
      console.warn('Could not load forecast history:', err);
    } finally {
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadDatasets();
    void loadForecastHistory();
  }, [loadDatasets, loadForecastHistory]);

  // 2. When selected dataset changes, load columns from preview
  useEffect(() => {
    if (!selectedDatasetId) return;

    const inspectColumns = async () => {
      try {
        const previewRes = await apiService.getFilePreview('dataset', selectedDatasetId);
        if (previewRes?.preview && previewRes.category === 'dataset') {
          const dsPreview = previewRes.preview as any;
          const types: Record<string, string> = dsPreview.data_types || {};
          const dCols: string[] = [];
          const nCols: string[] = [];

          Object.entries(types).forEach(([col, colType]) => {
            const lowerType = String(colType).toLowerCase();
            if (lowerType.includes('date') || lowerType.includes('time')) {
              dCols.push(col);
            } else if (
              lowerType.includes('int') ||
              lowerType.includes('float') ||
              lowerType.includes('num') ||
              lowerType.includes('double')
            ) {
              nCols.push(col);
            }
          });

          // Fallback if specific types are unclear
          const allCols = dsPreview.column_names || [];
          if (dCols.length === 0) {
            allCols.forEach((c: string) => {
              const lower = c.toLowerCase();
              if (lower.includes('date') || lower.includes('day') || lower.includes('time') || lower.includes('year')) {
                dCols.push(c);
              }
            });
          }
          if (nCols.length === 0) {
            nCols.push(...allCols.filter((c: string) => !dCols.includes(c)));
          }

          setDateColumns(dCols.length > 0 ? dCols : allCols);
          setNumericColumns(nCols.length > 0 ? nCols : allCols);

          setSelectedDateCol(dCols[0] || allCols[0] || '');
          setSelectedTargetCol(nCols[0] || allCols[1] || allCols[0] || '');
        }
      } catch (err) {
        console.warn('Could not preview dataset columns:', err);
      }
    };

    inspectColumns();
  }, [selectedDatasetId, datasets]);

  // 3. Run Forecasting
  const handleRunForecast = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedDatasetId) {
      error('Configuration Error', 'Please select a historical dataset first.');
      return;
    }
    if (!selectedDateCol || !selectedTargetCol) {
      error('Configuration Error', 'Please select both a date column and a numeric target column.');
      return;
    }

    setIsForecasting(true);
    try {
      const response = await apiService.runForecast({
        dataset_id: selectedDatasetId,
        date_column: selectedDateCol,
        target_column: selectedTargetCol,
        frequency,
        horizon: Number(horizon),
        confidence_level: Number(confidenceLevel),
      });

      setForecastResult(response);
      success(
        'Forecast Executed Successfully',
        `Best model: ${response.best_model_name} (RMSE: ${response.model_comparisons[0]?.rmse.toFixed(2)})`
      );
      loadForecastHistory();
    } catch (err: any) {
      const errorMsg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.detail ||
        err.message ||
        'An error occurred during forecasting';
      error('Forecasting Failed', errorMsg);
    } finally {
      setIsForecasting(false);
    }
  };

  // 4. Load Saved Forecast
  const handleLoadSavedForecast = async (fcId: string) => {
    try {
      info('Loading Forecast', 'Retrieving saved time-series series...');
      const fullFc = await apiService.getForecast(fcId);
      if (fullFc && fullFc.predictions) {
        const m = fullFc.metrics || {};
        const reconstructed: ForecastRunResponse = {
          id: fullFc.id,
          dataset_id: fullFc.dataset_id,
          user_id: fullFc.user_id,
          dataset_name: m.dataset_name,
          date_column: m.date_column || 'Date',
          target_column: m.target_column || 'Target',
          frequency: m.frequency || 'D',
          frequency_name: m.frequency_name || 'Daily',
          horizon: m.horizon || 14,
          confidence_level: m.confidence_level || 0.95,
          best_model_name: fullFc.model_name,
          total_data_points: fullFc.predictions?.series?.length || 0,
          train_points: 0,
          validation_points: 0,
          model_comparisons: m.models || [],
          chart_data: fullFc.predictions?.series || [],
          feature_importances: m.feature_importances || [],
          explanation: m.explanation || '',
          trend_direction: m.trend_direction || 'stable',
          projected_change_percent: m.projected_change_percent || 0,
          created_at: fullFc.created_at,
        };
        setForecastResult(reconstructed);
        success('Forecast Loaded', `Viewing forecast run from ${new Date(fullFc.created_at).toLocaleDateString()}`);
      }
    } catch (err: any) {
      error('Failed to load forecast', err?.message);
    }
  };

  // 5. Delete Saved Forecast
  const handleDeleteForecast = async (fcId: string) => {
    setDeletingId(fcId);
    try {
      await apiService.deleteForecast(fcId);
      setSavedForecasts((prev) => prev.filter((item) => item.id !== fcId));
      if (forecastResult?.id === fcId) {
        setForecastResult(null);
      }
      success('Forecast Deleted', 'Record removed from Supabase storage.');
    } catch (err: any) {
      error('Failed to delete', err?.message);
    } finally {
      setDeletingId(null);
    }
  };

  // 6. Download Predictions CSV
  const handleDownloadCsv = async () => {
    if (!forecastResult) return;
    try {
      info('Downloading CSV', 'Exporting forecast predictions table...');
      const blob = await apiService.downloadForecastCsvBlob(forecastResult.id);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `forecast_export_${forecastResult.id.slice(0, 8)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      success('Export Complete', 'Forecast predictions exported successfully.');
    } catch (err: any) {
      console.warn('Blob export failed, trying direct URL:', err);
      const exportUrl = apiService.getForecastExportUrl(forecastResult.id);
      window.open(exportUrl, '_blank');
    }
  };

  const bestMetric = forecastResult?.model_comparisons?.find((m) => m.is_best) || forecastResult?.model_comparisons?.[0];

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Predictive Time-Series Forecasting
            </h1>
            <span className="px-2 py-0.5 text-[10px] uppercase font-bold tracking-wider rounded-md bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
              Scikit-Learn & NumPy Engine
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Train statistical baseline & regression models with chronological validation and zero future data leakage.
          </p>
        </div>

        {forecastResult && (
          <Button variant="outline" size="sm" onClick={handleDownloadCsv} className="gap-2">
            <Download className="w-4 h-4 text-emerald-600" />
            <span>Export Predictions CSV</span>
          </Button>
        )}
      </div>

      {/* Main Grid: Parameters Form (Left) & Forecast Chart Preview (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in-up stagger-1">
        {/* Left: Configuration Form */}
        <Card className="space-y-4">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Sliders className="w-4 h-4 text-blue-500" />
              <span>Forecast Configuration</span>
            </CardTitle>
            <CardDescription>Select historical dataset, temporal axis, and forecast horizon</CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Dataset Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Historical Dataset
              </label>
              {datasets.length === 0 ? (
                <div className="text-xs text-amber-600 p-2 bg-amber-50 rounded border border-amber-200">
                  No uploaded datasets available. Please upload a dataset first.
                </div>
              ) : (
                <select
                  value={selectedDatasetId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedDatasetId(nextId);
                    const ds = datasets.find((d) => d.id === nextId);
                    if (ds) {
                      localStorage.setItem('insight_ai_active_dataset_id', ds.id);
                      localStorage.setItem('insight_ai_active_dataset_name', ds.filename);
                    }
                  }}
                  className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {datasets.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.filename} ({d.row_count || 'unknown'} rows)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Date Column Picker */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Date / Timestamp Column
              </label>
              <select
                value={selectedDateCol}
                onChange={(e) => setSelectedDateCol(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {dateColumns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* Numerical Target Column Picker */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Numerical Target Column
              </label>
              <select
                value={selectedTargetCol}
                onChange={(e) => setSelectedTargetCol(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {numericColumns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* Data Frequency */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Data Frequency
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="D">Daily (7-Day Seasonality)</option>
                <option value="W">Weekly (52-Week Seasonality)</option>
                <option value="M">Monthly (12-Month Seasonality)</option>
                <option value="Q">Quarterly (4-Quarter Seasonality)</option>
                <option value="Y">Yearly</option>
                <option value="h">Hourly (24-Hour Seasonality)</option>
                <option value="auto">Auto-Infer Frequency</option>
              </select>
            </div>

            {/* Horizon & Confidence */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Horizon (Steps)
                </label>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={horizon}
                  onChange={(e) => setHorizon(Number(e.target.value))}
                  className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Confidence Level
                </label>
                <select
                  value={confidenceLevel}
                  onChange={(e) => setConfidenceLevel(Number(e.target.value))}
                  className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value={0.90}>90% CI</option>
                  <option value={0.95}>95% CI</option>
                  <option value={0.99}>99% CI</option>
                </select>
              </div>
            </div>

            {/* Action Button */}
            <Button
              className="w-full mt-2"
              onClick={() => handleRunForecast()}
              disabled={isForecasting || !selectedDatasetId}
            >
              {isForecasting ? (
                <>
                  <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                  <span>Evaluating Models...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 mr-2 text-emerald-400" />
                  <span>Execute Multi-Model Forecast</span>
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        {/* Right (2 Cols): Interactive Visual Forecast Chart */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="h-full flex flex-col justify-between">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                  <span>Time-Series Trajectory & Predictions</span>
                </CardTitle>
                <CardDescription>
                  {forecastResult
                    ? `Projecting ${forecastResult.target_column} over ${forecastResult.horizon} intervals with 95% uncertainty interval`
                    : 'Run a forecast to visualize historical actuals, validation fit, and future predictions'}
                </CardDescription>
              </div>

              {forecastResult && (
                <div className="flex items-center gap-2">
                  <span className="text-xs px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                    Best: {forecastResult.best_model_name}
                  </span>
                </div>
              )}
            </CardHeader>

            <CardContent className="flex-1 min-h-[320px] flex flex-col justify-center">
              {forecastResult && forecastResult.chart_data.length > 0 ? (
                <div className="w-full h-80 pt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={forecastResult.chart_data} margin={{ top: 10, right: 20, left: 0, bottom: 20 }}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={chartTheme.gridStroke}
                        strokeOpacity={chartTheme.gridOpacity}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 10, fill: chartTheme.tickFill }}
                        stroke={chartTheme.axisStroke}
                        interval={Math.max(Math.floor(forecastResult.chart_data.length / 8), 1)}
                        angle={-20}
                        textAnchor="end"
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: chartTheme.tickFill }}
                        stroke={chartTheme.axisStroke}
                      />
                      <Tooltip
                        contentStyle={chartTheme.tooltipStyle}
                        itemStyle={chartTheme.tooltipItemStyle}
                        labelStyle={chartTheme.tooltipLabelStyle}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px', color: chartTheme.legendTextColor }} />

                      {/* Uncertainty interval band */}
                      <Area
                        type="monotone"
                        dataKey="upper_ci"
                        fill="#10b981"
                        stroke="none"
                        fillOpacity={0.12}
                        name="Upper CI (95%)"
                      />
                      <Area
                        type="monotone"
                        dataKey="lower_ci"
                        fill="#ffffff"
                        stroke="none"
                        fillOpacity={0.0}
                        name="Lower CI (95%)"
                      />

                      {/* Historical actual points */}
                      <Line
                        type="monotone"
                        dataKey="actual"
                        stroke="#3b82f6"
                        strokeWidth={1.8}
                        dot={false}
                        name="Observed Actual"
                      />

                      {/* Validation model fit */}
                      <Line
                        type="monotone"
                        dataKey="predicted"
                        stroke="#f59e0b"
                        strokeWidth={1.8}
                        strokeDasharray="4 4"
                        dot={false}
                        name="Validation Fit"
                      />

                      {/* Future Forecast */}
                      <Line
                        type="monotone"
                        dataKey="forecast"
                        stroke="#10b981"
                        strokeWidth={2.5}
                        dot={{ r: 3, fill: '#10b981' }}
                        name="Projected Forecast"
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-16 text-center text-slate-400">
                  <BarChart2 className="w-12 h-12 mb-3 text-slate-300 dark:text-slate-600 stroke-[1.2]" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No Forecast Displayed</p>
                  <p className="text-xs text-slate-400 max-w-sm mt-1">
                    Select your dataset and parameters on the left, then click 'Execute Multi-Model Forecast' to train models.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* KPI Metric Summary & Trajectory Analysis */}
      {forecastResult && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 animate-fade-in-up stagger-2">
          <Card className="p-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Top Algorithm</span>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate mt-1">
              {forecastResult.best_model_name}
            </div>
            <span className="text-[10px] text-emerald-600 flex items-center gap-1 mt-1">
              <CheckCircle2 className="w-3 h-3" /> Minimum RMSE
            </span>
          </Card>

          <Card className="p-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Validation RMSE</span>
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
              {bestMetric?.rmse.toFixed(2) || '-'}
            </div>
            <span className="text-[10px] text-slate-400">Root Mean Squared Error</span>
          </Card>

          <Card className="p-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Validation MAE</span>
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
              {bestMetric?.mae.toFixed(2) || '-'}
            </div>
            <span className="text-[10px] text-slate-400">Mean Absolute Error</span>
          </Card>

          <Card className="p-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Mean Error (MAPE)</span>
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
              {bestMetric?.mape.toFixed(1)}%
            </div>
            <span className="text-[10px] text-slate-400">Percentage Deviation</span>
          </Card>

          <Card className="p-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Explained Var (R²)</span>
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
              {bestMetric?.r2.toFixed(3) || '-'}
            </div>
            <span className="text-[10px] text-slate-400">Goodness of Fit</span>
          </Card>

          <Card className="p-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Projected Trajectory</span>
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1 mt-1">
              {forecastResult.projected_change_percent >= 0 ? (
                <ArrowUpRight className="w-4 h-4 text-emerald-500" />
              ) : (
                <ArrowDownRight className="w-4 h-4 text-red-500" />
              )}
              <span>{forecastResult.projected_change_percent > 0 ? `+${forecastResult.projected_change_percent}%` : `${forecastResult.projected_change_percent}%`}</span>
            </div>
            <span className="text-[10px] text-slate-400 capitalize">{forecastResult.trend_direction} Trend</span>
          </Card>
        </div>
      )}

      {/* Model Comparison Leaderboard */}
      {forecastResult && forecastResult.model_comparisons.length > 0 && (
        <Card className="animate-fade-in-up stagger-3">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-500" />
              <span>Model Comparison Leaderboard</span>
            </CardTitle>
            <CardDescription>
              Chronological out-of-sample validation comparison with zero future data leakage. Ranked by lowest validation RMSE.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Algorithm</TableHead>
                  <TableHead>RMSE</TableHead>
                  <TableHead>MAE</TableHead>
                  <TableHead>MAPE %</TableHead>
                  <TableHead>R² Score</TableHead>
                  <TableHead>Training Latency</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {forecastResult.model_comparisons.map((m) => (
                  <TableRow key={m.model_id} className={m.is_best ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''}>
                    <TableCell className="font-semibold text-slate-800 dark:text-slate-200">
                      <div>{m.model_name}</div>
                      <div className="text-[11px] text-slate-400 font-normal">{m.description}</div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{m.rmse.toFixed(3)}</TableCell>
                    <TableCell className="font-mono text-xs">{m.mae.toFixed(3)}</TableCell>
                    <TableCell className="font-mono text-xs">{m.mape.toFixed(2)}%</TableCell>
                    <TableCell className="font-mono text-xs">{m.r2.toFixed(3)}</TableCell>
                    <TableCell className="text-xs text-slate-500">{m.training_time_ms.toFixed(1)} ms</TableCell>
                    <TableCell>
                      {m.is_best ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300">
                          ★ Selected Best
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Evaluated</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Saved Forecasts History */}
      <Card className="animate-fade-in-up stagger-4">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-500" />
              <span>Saved Forecast History</span>
            </CardTitle>
            <CardDescription>View or re-open previous predictive models saved in Supabase</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={loadForecastHistory} disabled={isLoadingHistory}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoadingHistory ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </CardHeader>
        <CardContent>
          {savedForecasts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No saved forecasts yet. Executing a forecast saves its configuration and metrics automatically.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dataset</TableHead>
                  <TableHead>Target Metric</TableHead>
                  <TableHead>Best Algorithm</TableHead>
                  <TableHead>Horizon</TableHead>
                  <TableHead>RMSE</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {savedForecasts.map((fc) => (
                  <TableRow key={fc.id}>
                    <TableCell className="font-medium text-slate-800 dark:text-slate-200">
                      {fc.dataset_name || 'Dataset'}
                    </TableCell>
                    <TableCell className="text-xs font-mono">{fc.target_column || '-'}</TableCell>
                    <TableCell className="text-xs">{fc.model_name}</TableCell>
                    <TableCell className="text-xs">
                      {fc.horizon} ({fc.frequency || 'steps'})
                    </TableCell>
                    <TableCell className="text-xs font-mono">{fc.rmse ? fc.rmse.toFixed(2) : '-'}</TableCell>
                    <TableCell className="text-xs text-slate-500">
                      {new Date(fc.created_at).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-right space-x-2">
                      <Button variant="ghost" size="sm" onClick={() => handleLoadSavedForecast(fc.id)}>
                        <Eye className="w-3.5 h-3.5 mr-1 text-blue-500" />
                        <span>View</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={deletingId === fc.id}
                        onClick={() => handleDeleteForecast(fc.id)}
                        className="text-red-500 hover:text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
