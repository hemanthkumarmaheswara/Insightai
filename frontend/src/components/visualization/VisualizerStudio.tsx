import React, { useState, useEffect, useCallback } from 'react';
import {
  apiService,
  type StorageFileItem,
  type ChartDataRequest,
  type ChartDataResponse,
  type ChartFilter,
  type ChartSuggestion,
  type SavedVisualizationConfig,
} from '../../services/api';
import { ChartCanvas } from './ChartCanvas';
import { ChartControlsPanel, CHART_TYPES } from './ChartControlsPanel';
import { SavedConfigsModal } from './SavedConfigsModal';
import { useToast } from '../../context/ToastContext';

interface VisualizerStudioProps {
  initialDatasetId?: string;
  datasets: StorageFileItem[];
  onSelectDataset?: (id: string) => void;
}

export const VisualizerStudio: React.FC<VisualizerStudioProps> = ({
  initialDatasetId,
  datasets,
  onSelectDataset,
}) => {
  const { success, error: toastError, info } = useToast();

  const [activeDatasetId, setActiveDatasetId] = useState<string>(
    initialDatasetId || (datasets.length > 0 ? datasets[0].id : '')
  );

  // Schema state for active dataset
  const [columns, setColumns] = useState<string[]>([]);
  const [columnTypes, setColumnTypes] = useState<Record<string, string>>({});
  const [loadingSchema, setLoadingSchema] = useState<boolean>(false);

  // Suggestions state
  const [suggestions, setSuggestions] = useState<ChartSuggestion[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState<boolean>(false);

  // Visualizer configuration controls state
  const [chartType, setChartType] = useState<string>('bar');
  const [xColumn, setXColumn] = useState<string>('');
  const [yColumn, setYColumn] = useState<string>('');
  const [groupByColumn, setGroupByColumn] = useState<string>('');
  const [aggregation, setAggregation] = useState<string>('sum');
  const [filters, setFilters] = useState<ChartFilter[]>([]);

  // Chart computation response state
  const [chartData, setChartData] = useState<ChartDataResponse | null>(null);
  const [loadingChart, setLoadingChart] = useState<boolean>(false);
  const [chartError, setChartError] = useState<string | null>(null);

  // Saved presets modal
  const [showSavedModal, setShowSavedModal] = useState<boolean>(false);

  // Sync with initialDatasetId if changed from parent
  useEffect(() => {
    if (initialDatasetId && initialDatasetId !== activeDatasetId) {
      setActiveDatasetId(initialDatasetId);
    }
  }, [initialDatasetId]);

  const activeDataset = datasets.find((d) => d.id === activeDatasetId);

  // 1. Fetch column schema & suggestions whenever activeDatasetId changes
  const loadDatasetMetadata = useCallback(async (datasetId: string) => {
    if (!datasetId) return;
    setLoadingSchema(true);
    setLoadingSuggestions(true);

    try {
      // Fetch preview to get column names & data types
      const previewResp = await apiService.getFilePreview('dataset', datasetId);
      if (previewResp?.preview && previewResp.preview.category === 'dataset') {
        const dsPreview = previewResp.preview;
        setColumns(dsPreview.column_names || []);
        setColumnTypes(dsPreview.data_types || {});

        // Fetch suggestions
        try {
          const sugResp = await apiService.getChartSuggestions(datasetId);
          if (sugResp?.suggestions && sugResp.suggestions.length > 0) {
            setSuggestions(sugResp.suggestions);

            // Auto-configure with the first top suggestion
            const top = sugResp.suggestions[0];
            setChartType(top.chart_type);
            if (top.x_column) setXColumn(top.x_column);
            if (top.y_column) setYColumn(top.y_column);
            if (top.aggregation) setAggregation(top.aggregation);
          } else {
            // Default heuristics if no suggestion
            const cols = dsPreview.column_names || [];
            if (cols.length >= 2) {
              setXColumn(cols[0]);
              setYColumn(cols[1]);
            } else if (cols.length === 1) {
              setXColumn(cols[0]);
            }
          }
        } catch (sugErr) {
          console.error('Failed to load chart suggestions:', sugErr);
        }
      }
    } catch (err: any) {
      console.error('Failed to fetch dataset schema:', err);
      toastError('Schema Error', err.message || 'Unable to inspect dataset schema.');
    } finally {
      setLoadingSchema(false);
      setLoadingSuggestions(false);
    }
  }, [toastError]);

  useEffect(() => {
    if (activeDatasetId) {
      loadDatasetMetadata(activeDatasetId);
    }
  }, [activeDatasetId, loadDatasetMetadata]);

  // 2. Compute chart data from backend
  const handleGenerateChart = useCallback(async () => {
    if (!activeDatasetId) return;

    setLoadingChart(true);
    setChartError(null);

    const typeDef = CHART_TYPES.find((t) => t.id === chartType);

    // Validation for required columns
    if (typeDef?.needsX && !xColumn) {
      setChartError(`Please select an X-Axis column for ${typeDef.name}.`);
      setLoadingChart(false);
      return;
    }
    if (typeDef?.needsY && !yColumn && chartType !== 'pie' && chartType !== 'distribution' && chartType !== 'histogram') {
      setChartError(`Please select a Y-Axis metric for ${typeDef.name}.`);
      setLoadingChart(false);
      return;
    }

    const payload: ChartDataRequest = {
      chart_type: chartType,
      x_column: xColumn || null,
      y_column: yColumn || null,
      group_by_column: groupByColumn || null,
      aggregation: aggregation as any,
      filters: filters.filter((f) => f.column && f.value !== '' && f.value !== null),
    };

    try {
      const dataResp = await apiService.getChartData(activeDatasetId, payload);
      setChartData(dataResp);
    } catch (err: any) {
      console.error('Chart computation error:', err);
      const detail = err.response?.data?.message || err.message || 'Error generating chart';
      setChartError(detail);
      toastError('Visualization Error', detail);
    } finally {
      setLoadingChart(false);
    }
  }, [activeDatasetId, chartType, xColumn, yColumn, groupByColumn, aggregation, filters, toastError]);

  // Trigger chart generation once schema and initial columns are ready
  useEffect(() => {
    if (activeDatasetId && (xColumn || chartType === 'heatmap')) {
      handleGenerateChart();
    }
  }, [activeDatasetId, chartType, xColumn, yColumn, groupByColumn, aggregation, handleGenerateChart]);

  // 3. Smart suggestion apply handler
  const handleApplySuggestion = (s: ChartSuggestion) => {
    setChartType(s.chart_type);
    if (s.x_column) setXColumn(s.x_column);
    if (s.y_column) setYColumn(s.y_column);
    if (s.aggregation) setAggregation(s.aggregation);
    info('Suggestion Applied', `Configured ${s.title}`);
  };

  // 4. Saved config apply handler
  const handleApplySavedConfig = (cfg: SavedVisualizationConfig) => {
    if (cfg.dataset_id && cfg.dataset_id !== activeDatasetId) {
      setActiveDatasetId(cfg.dataset_id);
      if (onSelectDataset) onSelectDataset(cfg.dataset_id);
    }
    setChartType(cfg.chart_type);
    setXColumn(cfg.x_column || '');
    setYColumn(cfg.y_column || '');
    setGroupByColumn(cfg.group_by_column || '');
    setAggregation(cfg.aggregation || 'none');
    setFilters(cfg.filters || []);
    success('Configuration Loaded', `Applied "${cfg.name}" preset.`);
  };

  // 5. Filter management
  const handleAddFilter = () => {
    const firstCol = columns.length > 0 ? columns[0] : '';
    setFilters([...filters, { column: firstCol, operator: 'gt', value: '' }]);
  };

  const handleUpdateFilter = (idx: number, updated: ChartFilter) => {
    const clone = [...filters];
    clone[idx] = updated;
    setFilters(clone);
  };

  const handleRemoveFilter = (idx: number) => {
    setFilters(filters.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-6">
      {/* Visualizer Controls */}
      <ChartControlsPanel
        chartType={chartType}
        onSelectChartType={setChartType}
        columns={columns}
        columnTypes={columnTypes}
        xColumn={xColumn}
        yColumn={yColumn}
        groupByColumn={groupByColumn}
        aggregation={aggregation}
        filters={filters}
        onChangeX={setXColumn}
        onChangeY={setYColumn}
        onChangeGroupBy={setGroupByColumn}
        onChangeAggregation={setAggregation}
        onAddFilter={handleAddFilter}
        onUpdateFilter={handleUpdateFilter}
        onRemoveFilter={handleRemoveFilter}
        suggestions={suggestions}
        onApplySuggestion={handleApplySuggestion}
        onOpenSavedConfigs={() => setShowSavedModal(true)}
        onGenerate={handleGenerateChart}
        isLoading={loadingChart || loadingSchema || loadingSuggestions}
      />

      {/* Interactive Chart Canvas */}
      <ChartCanvas
        chartData={chartData}
        isLoading={loadingChart}
        error={chartError}
        onRetry={handleGenerateChart}
        datasetName={activeDataset?.filename}
      />

      {/* Saved Configurations Modal */}
      <SavedConfigsModal
        isOpen={showSavedModal}
        onClose={() => setShowSavedModal(false)}
        currentDatasetId={activeDatasetId}
        currentDatasetName={activeDataset?.filename || 'Active Dataset'}
        currentConfig={{
          chartType,
          xColumn,
          yColumn,
          groupByColumn,
          aggregation,
          filters,
        }}
        onApplyConfig={handleApplySavedConfig}
      />
    </div>
  );
};
