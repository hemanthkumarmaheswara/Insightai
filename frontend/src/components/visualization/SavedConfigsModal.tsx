import React, { useState } from 'react';
import { Trash2, ArrowRight, Plus, Sparkles } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import type { SavedVisualizationConfig, ChartFilter } from '../../services/api';

interface SavedConfigsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentDatasetId: string;
  currentDatasetName: string;
  currentConfig: {
    chartType: string;
    xColumn: string;
    yColumn: string;
    groupByColumn: string;
    aggregation: string;
    filters: ChartFilter[];
  };
  onApplyConfig: (config: SavedVisualizationConfig) => void;
}

const STORAGE_KEY = 'insight_ai_saved_chart_configs';

function readStoredConfigs(): SavedVisualizationConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error('Failed to parse saved configs:', e);
    return [];
  }
}

function saveStoredConfigs(configs: SavedVisualizationConfig[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(configs));
}

export const SavedConfigsModal: React.FC<SavedConfigsModalProps> = ({
  isOpen,
  onClose,
  currentDatasetId,
  currentDatasetName,
  currentConfig,
  onApplyConfig,
}) => {
  const [configs, setConfigs] = useState<SavedVisualizationConfig[]>(readStoredConfigs);
  const [newConfigName, setNewConfigName] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);

  const handleSaveCurrent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newConfigName.trim()) return;

    const newConfig: SavedVisualizationConfig = {
      id: `cfg_${Date.now()}`,
      name: newConfigName.trim(),
      dataset_id: currentDatasetId,
      dataset_name: currentDatasetName,
      chart_type: currentConfig.chartType,
      x_column: currentConfig.xColumn || null,
      y_column: currentConfig.yColumn || null,
      group_by_column: currentConfig.groupByColumn || null,
      aggregation: currentConfig.aggregation || 'none',
      filters: currentConfig.filters || [],
      created_at: new Date().toISOString(),
    };

    const updated = [newConfig, ...configs];
    setConfigs(updated);
    saveStoredConfigs(updated);
    setNewConfigName('');
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2000);
  };

  const handleDelete = (id: string) => {
    const updated = configs.filter((c) => c.id !== id);
    setConfigs(updated);
    saveStoredConfigs(updated);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Saved Chart Configurations"
      description="Save and reuse customized chart axes, aggregations, and filters."
      maxWidth="xl"
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-5">
        {/* Save Current Form */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <form onSubmit={handleSaveCurrent} className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Save Active Configuration
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="e.g. Sales by Sector (Sum) with Min Filter"
                value={newConfigName}
                onChange={(e) => setNewConfigName(e.target.value)}
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none"
              />
              <Button
                type="submit"
                size="sm"
                disabled={!newConfigName.trim()}
                leftIcon={<Plus className="w-3.5 h-3.5" />}
              >
                Save
              </Button>
            </div>
            {saveSuccess && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                Configuration saved successfully!
              </p>
            )}
            <div className="text-[11px] text-slate-500 flex flex-wrap gap-2 pt-1">
              <span>Type: <strong className="capitalize">{currentConfig.chartType}</strong></span>
              {currentConfig.xColumn && <span>X: <strong>{currentConfig.xColumn}</strong></span>}
              {currentConfig.yColumn && <span>Y: <strong>{currentConfig.yColumn}</strong></span>}
              {currentConfig.aggregation !== 'none' && <span>Agg: <strong>{currentConfig.aggregation}</strong></span>}
              {currentConfig.filters.length > 0 && <span>Filters: <strong>{currentConfig.filters.length} active</strong></span>}
            </div>
          </form>
        </div>

        {/* List of Saved Presets */}
        <div className="space-y-3">
          {configs.length === 0 ? (
            <div className="text-center py-8 text-slate-400">
              <Sparkles className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No saved configurations yet.</p>
              <p className="text-xs text-slate-500 mt-1">
                Customize your axes, filters, and chart type, then save it above.
              </p>
            </div>
          ) : (
            configs.map((cfg) => (
              <div
                key={cfg.id}
                className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 bg-white dark:bg-slate-900/60 transition-all"
              >
                <div className="flex-1 pr-3 min-w-0">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {cfg.name}
                    </h4>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium uppercase bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 shrink-0">
                      {cfg.chart_type}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap gap-2">
                    <span>Dataset: <strong>{cfg.dataset_name || 'Current'}</strong></span>
                    {cfg.x_column && <span>X: {cfg.x_column}</span>}
                    {cfg.y_column && <span>Y: {cfg.y_column}</span>}
                    {cfg.aggregation && cfg.aggregation !== 'none' && <span>Agg: {cfg.aggregation}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    size="sm"
                    onClick={() => {
                      onApplyConfig(cfg);
                      onClose();
                    }}
                    rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                  >
                    Apply
                  </Button>
                  <button
                    onClick={() => handleDelete(cfg.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg transition-colors cursor-pointer"
                    title="Delete saved configuration"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
};
