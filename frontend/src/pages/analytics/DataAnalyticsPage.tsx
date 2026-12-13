import React, { useState, useEffect, useMemo } from 'react';
import {
  Download,
  Database,
  Layers,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Search,
  ShieldCheck,
  FileSpreadsheet,
  HelpCircle,
  Wand2,
  Trash2,
  Sliders,
  History,
  TrendingUp,
  BarChart3,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell, EmptyState } from '../../components/common/Table';
import { useToast } from '../../context/ToastContext';
import { VisualizerStudio } from '../../components/visualization/VisualizerStudio';
import {
  apiService,
  type StorageFileItem,
  type DatasetProfileResponse,
  type DescriptiveStatisticsResponse,
  type CorrelationResponse,
  type DataCleaningRequest,
  type DataCleaningResponse,
  type AnalysisJobItem,
} from '../../services/api';
import { Link } from 'react-router-dom';

export const DataAnalyticsPage: React.FC = () => {
  const { success, error: toastError, info } = useToast();

  // Datasets and active selection
  const [datasets, setDatasets] = useState<StorageFileItem[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const [loadingDatasets, setLoadingDatasets] = useState<boolean>(true);

  // Active navigation tab
  const [activeTab, setActiveTab] = useState<
    'overview' | 'preview' | 'missing' | 'statistics' | 'correlation' | 'visualization' | 'cleaning' | 'history'
  >('overview');

  // Analytics API Data States
  const [profile, setProfile] = useState<DatasetProfileResponse | null>(null);
  const [stats, setStats] = useState<DescriptiveStatisticsResponse | null>(null);
  const [correlations, setCorrelations] = useState<CorrelationResponse | null>(null);
  const [historyJobs, setHistoryJobs] = useState<AnalysisJobItem[]>([]);

  // Loading and Error States
  const [loadingProfile, setLoadingProfile] = useState<boolean>(false);
  const [loadingStats, setLoadingStats] = useState<boolean>(false);
  const [loadingCorrelations, setLoadingCorrelations] = useState<boolean>(false);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [generalError, setGeneralError] = useState<string | null>(null);

  // UI Interactive States
  const [previewSearch, setPreviewSearch] = useState<string>('');
  const [correlationMethod, setCorrelationMethod] = useState<'pearson' | 'spearman'>('pearson');
  const [showMethodologyModal, setShowMethodologyModal] = useState<boolean>(false);

  // Data Cleaning Form State
  const [dropDuplicates, setDropDuplicates] = useState<boolean>(true);
  const [duplicateKeep, setDuplicateKeep] = useState<'first' | 'last'>('first');
  const [dropMissingColumns, setDropMissingColumns] = useState<boolean>(true);
  const [dropMissingRows, setDropMissingRows] = useState<boolean>(false);
  const [columnMissingStrategies, setColumnMissingStrategies] = useState<Record<string, string>>({});
  const [outlierHandling, setOutlierHandling] = useState<'none' | 'clip' | 'drop'>('none');
  const [cleaningInProgress, setCleaningInProgress] = useState<boolean>(false);
  const [cleaningResult, setCleaningResult] = useState<DataCleaningResponse | null>(null);
  const [downloadingCleaned, setDownloadingCleaned] = useState<boolean>(false);

  // 1. Fetch available datasets on mount
  const loadDatasets = async () => {
    setLoadingDatasets(true);
    try {
      const resp = await apiService.listFiles('dataset');
      setDatasets(resp.files);
      if (resp.files.length > 0) {
        const storedId = localStorage.getItem('insight_ai_active_dataset_id');
        const match = resp.files.find((f) => f.id === storedId);
        const targetId = match ? match.id : resp.files[0].id;
        setSelectedDatasetId(targetId);
      } else {
        setSelectedDatasetId('');
      }
    } catch (err: any) {
      console.error('Failed to load datasets:', err);
      setGeneralError(err.message || 'Unable to fetch datasets from backend.');
    } finally {
      setLoadingDatasets(false);
    }
  };

  useEffect(() => {
    loadDatasets();
  }, []);

  // 2. Fetch profiling and analytics when selected dataset changes
  const loadAnalytics = async (datasetId: string, forceFresh = false) => {
    if (!datasetId) return;
    setGeneralError(null);
    setCleaningResult(null);

    // Profile
    setLoadingProfile(true);
    try {
      const profData = await apiService.getDatasetProfile(datasetId, forceFresh);
      setProfile(profData);
      localStorage.setItem('insight_ai_active_dataset_id', datasetId);

      // Pre-seed column missing imputation defaults
      const initialStrategies: Record<string, string> = {};
      if (profData.column_types) {
        Object.entries(profData.column_types).forEach(([col, colType]) => {
          if (colType === 'numeric') {
            initialStrategies[col] = 'impute_median';
          } else {
            initialStrategies[col] = 'impute_mode';
          }
        });
      }
      setColumnMissingStrategies(initialStrategies);
    } catch (err: any) {
      console.error('Profiling error:', err);
      setGeneralError(`Profiling failed: ${err.message}`);
      toastError('Profiling Error', err.message || 'Failed to profile dataset.');
    } finally {
      setLoadingProfile(false);
    }

    // Descriptive Statistics
    setLoadingStats(true);
    try {
      const statsData = await apiService.getDescriptiveStats(datasetId);
      setStats(statsData);
    } catch (err: any) {
      console.error('Stats error:', err);
    } finally {
      setLoadingStats(false);
    }

    // Correlations
    setLoadingCorrelations(true);
    try {
      const corrData = await apiService.getCorrelations(datasetId, correlationMethod);
      setCorrelations(corrData);
    } catch (err: any) {
      console.error('Correlation error:', err);
    } finally {
      setLoadingCorrelations(false);
    }

    // Analysis History
    setLoadingHistory(true);
    try {
      const historyResp = await apiService.getAnalysisHistory(datasetId);
      setHistoryJobs(historyResp.jobs || []);
    } catch (err: any) {
      console.error('History error:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (selectedDatasetId) {
      loadAnalytics(selectedDatasetId);
    }
  }, [selectedDatasetId]);

  // Handle correlation method change
  const handleCorrelationMethodChange = async (method: 'pearson' | 'spearman') => {
    setCorrelationMethod(method);
    if (!selectedDatasetId) return;
    setLoadingCorrelations(true);
    try {
      const corrData = await apiService.getCorrelations(selectedDatasetId, method);
      setCorrelations(corrData);
    } catch (err: any) {
      toastError('Correlation Error', err.message);
    } finally {
      setLoadingCorrelations(false);
    }
  };

  // Filter preview rows by search term
  const filteredPreviewRows = useMemo(() => {
    if (!profile?.preview_rows) return [];
    if (!previewSearch.trim()) return profile.preview_rows;
    const lower = previewSearch.toLowerCase();
    return profile.preview_rows.filter((row) =>
      Object.values(row).some((val) => String(val).toLowerCase().includes(lower))
    );
  }, [profile, previewSearch]);

  // Execute cleaning pipeline
  const handleExecuteCleaning = async () => {
    if (!selectedDatasetId || !profile) return;
    setCleaningInProgress(true);
    setCleaningResult(null);

    try {
      const outlierMap: Record<string, 'clip' | 'drop'> = {};
      if (outlierHandling !== 'none' && stats?.numeric_columns) {
        stats.numeric_columns.forEach((col) => {
          outlierMap[col] = outlierHandling;
        });
      }

      const cleaningReq: DataCleaningRequest = {
        drop_duplicates: dropDuplicates,
        drop_duplicate_keep: duplicateKeep,
        global_missing_strategy: dropMissingRows ? 'drop_rows' : null,
        drop_columns_threshold_pct: dropMissingColumns ? 50.0 : 100.0,
        column_missing_strategies: columnMissingStrategies,
        outlier_handling: outlierHandling !== 'none' ? outlierMap : undefined,
      };

      const result = await apiService.cleanDataset(selectedDatasetId, cleaningReq);
      setCleaningResult(result);
      success(
        'Dataset Cleaned Successfully',
        `Generated ${result.cleaned_dataset.filename} with ${result.changes_summary.rows_after.toLocaleString()} rows.`
      );
      // Refresh datasets list and history
      loadDatasets();
      const historyResp = await apiService.getAnalysisHistory(selectedDatasetId);
      setHistoryJobs(historyResp.jobs || []);
    } catch (err: any) {
      console.error('Cleaning failed:', err);
      toastError('Cleaning Failed', err.message || 'Unable to execute cleaning pipeline.');
    } finally {
      setCleaningInProgress(false);
    }
  };

  // Download Cleaned File
  const handleDownloadCleaned = async () => {
    if (!cleaningResult) return;
    setDownloadingCleaned(true);
    try {
      const signedResp = await apiService.getSignedUrl('dataset', cleaningResult.cleaned_dataset.id);
      window.open(signedResp.signed_url, '_blank');
      success('Download Started', `Downloading ${cleaningResult.cleaned_dataset.filename}`);
    } catch (err: any) {
      toastError('Download Error', err.message || 'Failed to generate download URL.');
    } finally {
      setDownloadingCleaned(false);
    }
  };

  // Helper for Grade Badge Color
  const getGradeBadge = (grade: string) => {
    switch (grade) {
      case 'A':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
      case 'B':
        return 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';
      case 'C':
        return 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
      case 'D':
        return 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800';
      default:
        return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
    }
  };

  // Helper for Column Type Badge
  const getColTypeBadge = (type: string) => {
    switch (type) {
      case 'numeric':
        return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800';
      case 'categorical':
        return 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300 dark:border-purple-800';
      case 'datetime':
        return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800';
      case 'boolean':
        return 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-900/30 dark:text-teal-300 dark:border-teal-800';
      default:
        return 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    }
  };

  // Helper to get correlation cell color
  const getCorrelationColor = (val: number | null) => {
    if (val === null || val === undefined || isNaN(val)) {
      return 'bg-slate-100 dark:bg-slate-800 text-slate-400';
    }
    if (val >= 0.7) {
      return 'bg-red-500 text-white font-semibold shadow-xs';
    } else if (val >= 0.4) {
      return 'bg-red-400 text-white';
    } else if (val >= 0.15) {
      return 'bg-red-200 text-red-900 dark:bg-red-950/60 dark:text-red-300';
    } else if (val > -0.15) {
      return 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300';
    } else if (val > -0.4) {
      return 'bg-blue-200 text-blue-900 dark:bg-blue-950/60 dark:text-blue-300';
    } else if (val > -0.7) {
      return 'bg-blue-400 text-white';
    } else {
      return 'bg-blue-600 text-white font-semibold shadow-xs';
    }
  };

  // If no datasets exist
  if (!loadingDatasets && datasets.length === 0) {
    return (
      <div className="space-y-8 animate-fade-in">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Data Analytics & Profiling
            </h1>
            <span className="px-2 py-0.5 text-[10px] uppercase font-bold tracking-wider rounded-md bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
              Insight Engine
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Automated dataset profiling, distribution statistics, correlation matrices, and cleaning.
          </p>
        </div>

        <Card className="p-8 sm:p-12 text-center">
          <EmptyState
            icon={<FileSpreadsheet className="w-10 h-10 text-blue-600 dark:text-blue-400" />}
            title="No Datasets Available for Analytics"
            description="Upload structured CSV or Excel datasets to automatically generate statistical profiles, correlation heatmaps, and clean data."
            action={
              <Link to="/upload">
                <Button variant="primary" leftIcon={<Database className="w-4 h-4" />}>
                  Upload Your First Dataset
                </Button>
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 sm:space-y-8 animate-fade-in">
      {/* Page Header & Dataset Switcher */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-slate-800/70">
        <div className="space-y-1.5 min-w-0">
          <span className="inline-flex items-center px-2.5 py-0.5 text-[10px] uppercase font-bold tracking-wider rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 whitespace-nowrap">
            NumPy • SciPy • Recharts Engine
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Data Analytics & Profiling
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Profile schemas, uncover correlations, clean anomalies, and build interactive charts.
          </p>
        </div>

        {/* Dataset selector controls */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 h-9 shadow-xs min-w-0">
            <Database className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <select
              value={selectedDatasetId}
              onChange={(e) => {
                setSelectedDatasetId(e.target.value);
                const ds = datasets.find((d) => d.id === e.target.value);
                if (ds) {
                  localStorage.setItem('insight_ai_active_dataset_id', ds.id);
                  localStorage.setItem('insight_ai_active_dataset_name', ds.filename);
                  info('Dataset Selected', `Profiling ${ds.filename}`);
                }
              }}
              className="bg-transparent text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer max-w-[190px] sm:max-w-[230px] truncate"
            >
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id} className="dark:bg-slate-900">
                  {ds.filename} ({ds.row_count ? `${ds.row_count.toLocaleString()} rows` : ds.file_type.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <Button
            variant="outline"
            size="sm"
            className="h-9 whitespace-nowrap shrink-0"
            onClick={() => loadAnalytics(selectedDatasetId, true)}
            disabled={loadingProfile}
            isLoading={loadingProfile}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            title="Re-compute fresh statistical profile from raw dataset"
          >
            Refresh
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="h-9 whitespace-nowrap shrink-0"
            onClick={() => setShowMethodologyModal(true)}
            leftIcon={<HelpCircle className="w-3.5 h-3.5 text-blue-600" />}
          >
            Quality Methodology
          </Button>
        </div>
      </div>

      {/* General Error Banner */}
      {generalError && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-300 text-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            <span>{generalError}</span>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => loadAnalytics(selectedDatasetId, true)}
            className="text-red-700 dark:text-red-300"
          >
            Retry
          </Button>
        </div>
      )}

      {/* Primary KPI & Quality Score Cards */}
      {profile && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 animate-fade-in-up">
          {/* Card 1: Rows */}
          <Card className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Total Records
            </span>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              {profile.total_rows.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 pt-1 flex items-center gap-1.5">
              <span className="font-medium text-blue-600 dark:text-blue-400">
                {profile.total_columns} Attributes
              </span>
              <span>•</span>
              <span className="font-mono text-slate-400">
                {(profile.file_size_bytes / 1024).toFixed(1)} KB
              </span>
            </div>
          </Card>

          {/* Card 2: Missing Values */}
          <Card className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Missing Values
            </span>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              {profile.missing_summary.missing_percentage.toFixed(1)}%
            </div>
            <div className="text-xs text-slate-500 pt-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {profile.missing_summary.total_missing_cells.toLocaleString()} cells
              </span>{' '}
              in {profile.missing_summary.columns_with_missing.length} cols
            </div>
          </Card>

          {/* Card 3: Duplicates */}
          <Card className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Duplicates
            </span>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              {profile.duplicate_summary.duplicate_percentage.toFixed(1)}%
            </div>
            <div className="text-xs text-slate-500 pt-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {profile.duplicate_summary.duplicate_rows_count.toLocaleString()} rows
              </span>{' '}
              duplicated
            </div>
          </Card>

          {/* Card 4: Numeric vs Categorical */}
          <Card className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Feature Types
            </span>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              {stats?.numeric_columns.length || 0}{' '}
              <span className="text-xs font-normal text-slate-400">num</span> /{' '}
              {stats?.categorical_columns.length || 0}{' '}
              <span className="text-xs font-normal text-slate-400">cat</span>
            </div>
            <div className="text-xs text-slate-500 pt-1">
              {profile.column_names.length} total columns detected
            </div>
          </Card>

          {/* Card 5: Composite Data Quality Score */}
          <Card className="relative overflow-hidden border-blue-200 dark:border-blue-900 bg-gradient-to-br from-white to-blue-50/40 dark:from-slate-900 dark:to-blue-950/20 sm:col-span-2 lg:col-span-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 uppercase tracking-wider flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                Quality Score
              </span>
              <span
                className={`px-2 py-0.5 text-xs font-black rounded-md border ${getGradeBadge(
                  profile.data_quality.grade
                )}`}
              >
                Grade {profile.data_quality.grade}
              </span>
            </div>

            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                {profile.data_quality.overall_score}
              </span>
              <span className="text-xs font-semibold text-slate-400">/ 100</span>
            </div>

            {/* Score progress bar */}
            <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full mt-2 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  profile.data_quality.overall_score >= 80
                    ? 'bg-emerald-500'
                    : profile.data_quality.overall_score >= 60
                    ? 'bg-blue-500'
                    : 'bg-amber-500'
                }`}
                style={{ width: `${Math.min(100, profile.data_quality.overall_score)}%` }}
              />
            </div>
          </Card>
        </div>
      )}

      {/* Tab Navigation */}
      <div className="border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto pb-2 scrollbar-none">
          <button
            onClick={() => setActiveTab('overview')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer shrink-0 ${
              activeTab === 'overview'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Quality & Recommendations
          </button>
          <button
            onClick={() => setActiveTab('preview')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer shrink-0 ${
              activeTab === 'preview'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Data Preview ({profile?.preview_rows.length || 0})
          </button>
          <button
            onClick={() => setActiveTab('missing')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer shrink-0 ${
              activeTab === 'missing'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Missing Values & Duplicates
          </button>
          <button
            onClick={() => setActiveTab('statistics')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer shrink-0 ${
              activeTab === 'statistics'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Descriptive Stats & Outliers
          </button>
          <button
            onClick={() => setActiveTab('correlation')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer shrink-0 ${
              activeTab === 'correlation'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Correlation Matrix
          </button>
          <button
            onClick={() => setActiveTab('visualization')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 ${
              activeTab === 'visualization'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-indigo-400" />
            <span>Interactive Visualizer</span>
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
              9 Charts
            </span>
          </button>
          <button
            onClick={() => setActiveTab('cleaning')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 ${
              activeTab === 'cleaning'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            Cleaning Studio
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 ${
              activeTab === 'history'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            History ({historyJobs.length})
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* TAB CONTENT WITH FLUID TRANSITION */}
      {/* ======================================================== */}
      <div key={activeTab} className="animate-fade-in">
        {/* ======================================================== */}
        {/* TAB 1: QUALITY & RECOMMENDATIONS */}
        {/* ======================================================== */}
      {activeTab === 'overview' && profile && (
        <div className="space-y-6">
          {/* Quality breakdown banner */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card className="border-l-4 border-l-blue-500">
              <span className="text-[11px] font-semibold text-slate-500 uppercase">Completeness (40%)</span>
              <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {profile.data_quality.completeness_score}%
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Absence of null / NaN values</p>
            </Card>

            <Card className="border-l-4 border-l-indigo-500">
              <span className="text-[11px] font-semibold text-slate-500 uppercase">Uniqueness (30%)</span>
              <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {profile.data_quality.uniqueness_score}%
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Absence of identical duplicate records</p>
            </Card>

            <Card className="border-l-4 border-l-emerald-500">
              <span className="text-[11px] font-semibold text-slate-500 uppercase">Validity (20%)</span>
              <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {profile.data_quality.validity_score}%
              </div>
              <p className="text-[11px] text-slate-500 mt-1">1.5×IQR boundary conformity</p>
            </Card>

            <Card className="border-l-4 border-l-purple-500">
              <span className="text-[11px] font-semibold text-slate-500 uppercase">Consistency (10%)</span>
              <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {profile.data_quality.consistency_score}%
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Meaningful feature entropy & variance</p>
            </Card>
          </div>

          {/* Actionable Recommendations List */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  Grounded Cleaning Recommendations
                </CardTitle>
                <CardDescription>
                  Automated heuristics detected {profile.recommendations.length} optimization opportunities for this dataset.
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="primary"
                onClick={() => setActiveTab('cleaning')}
                leftIcon={<Wand2 className="w-3.5 h-3.5" />}
              >
                Open Cleaning Studio
              </Button>
            </CardHeader>
            <CardContent>
              {profile.recommendations.length === 0 ? (
                <div className="p-6 text-center text-slate-500 text-sm">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                  Your dataset has excellent quality! No high-priority cleaning issues detected.
                </div>
              ) : (
                <div className="space-y-3">
                  {profile.recommendations.map((rec) => (
                    <div
                      key={rec.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 text-[10px] uppercase font-bold rounded-md ${
                              rec.severity === 'high'
                                ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                : rec.severity === 'medium'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                            }`}
                          >
                            {rec.severity} severity
                          </span>
                          <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                            {rec.title}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {rec.message}
                        </p>
                      </div>

                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setActiveTab('cleaning');
                          info('Action Prepared', `Configuring cleaning studio for: ${rec.title}`);
                        }}
                        className="shrink-0 text-xs"
                      >
                        Configure Action
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 2: DATA PREVIEW */}
      {/* ======================================================== */}
      {activeTab === 'preview' && profile && (
        <Card className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-base">
                Dataset Sample Preview
              </h3>
              <p className="text-xs text-slate-500">
                Displaying first {profile.preview_rows.length} rows with detected column types.
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search sample preview..."
                value={previewSearch}
                onChange={(e) => setPreviewSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[540px] rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/80 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800 shadow-xs">
                <tr>
                  <th className="px-3 py-2.5 font-bold text-slate-500 uppercase tracking-wider w-12 text-center">
                    #
                  </th>
                  {profile.column_names.map((col) => (
                    <th key={col} className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-300">
                      <div className="flex items-center gap-2">
                        <span>{col}</span>
                        {profile.column_types && profile.column_types[col] && (
                          <span
                            className={`px-1.5 py-0.5 text-[9px] uppercase font-bold rounded-md border ${getColTypeBadge(
                              profile.column_types[col]
                            )}`}
                          >
                            {profile.column_types[col]}
                          </span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-slate-900/60 font-mono">
                {filteredPreviewRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={profile.column_names.length + 1}
                      className="text-center py-8 text-slate-400 font-sans"
                    >
                      No records matched search term "{previewSearch}".
                    </td>
                  </tr>
                ) : (
                  filteredPreviewRows.map((row, idx) => (
                    <tr
                      key={idx}
                      className="hover:bg-blue-50/40 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="px-3 py-2 text-center text-slate-400 text-[10px]">{idx + 1}</td>
                      {profile.column_names.map((col) => {
                        const cellVal = row[col];
                        const isNull = cellVal === null || cellVal === undefined || cellVal === '';
                        return (
                          <td
                            key={col}
                            className={`px-4 py-2 truncate max-w-xs ${
                              isNull ? 'text-amber-500/80 italic text-[11px]' : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {isNull ? 'null' : String(cellVal)}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ======================================================== */}
      {/* TAB 3: MISSING VALUES & DUPLICATES */}
      {/* ======================================================== */}
      {activeTab === 'missing' && profile && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <span className="text-[11px] font-semibold text-slate-500 uppercase">
                Cells with Missing Data
              </span>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {profile.missing_summary.total_missing_cells.toLocaleString()}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {profile.missing_summary.missing_percentage.toFixed(2)}% of all matrix cells
              </p>
            </Card>

            <Card>
              <span className="text-[11px] font-semibold text-slate-500 uppercase">
                Rows Impacted by Nulls
              </span>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {profile.missing_summary.rows_with_any_missing.toLocaleString()}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {(
                  (profile.missing_summary.rows_with_any_missing / (profile.total_rows || 1)) *
                  100
                ).toFixed(2)}
                % of all observations
              </p>
            </Card>

            <Card>
              <span className="text-[11px] font-semibold text-slate-500 uppercase">
                Exact Duplicate Rows
              </span>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {profile.duplicate_summary.duplicate_rows_count.toLocaleString()}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {profile.duplicate_summary.duplicate_percentage.toFixed(2)}% of dataset rows
              </p>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Column-by-Column Missing Value Analysis</CardTitle>
              <CardDescription>
                Detailed breakdown of missing cells and completeness ratio across all columns.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Column Name</TableHead>
                    <TableHead>Detected Type</TableHead>
                    <TableHead className="text-right">Missing Cells</TableHead>
                    <TableHead className="w-48">Missing %</TableHead>
                    <TableHead>Quality Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {profile.column_names.map((col) => {
                    const colDetail = profile.missing_summary.columns_with_missing.find(
                      (c) => c.column === col
                    );
                    const missingCount = colDetail ? colDetail.missing_count : 0;
                    const missingPct = colDetail ? colDetail.missing_percentage : 0.0;
                    const colType = profile.column_types ? profile.column_types[col] : 'unknown';
                    return (
                      <TableRow key={col}>
                        <TableCell className="font-semibold text-slate-900 dark:text-slate-100">
                          {col}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`px-2 py-0.5 text-[10px] uppercase font-bold rounded-md border ${getColTypeBadge(
                              colType
                            )}`}
                          >
                            {colType}
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {missingCount.toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="w-24 bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  missingPct === 0
                                    ? 'bg-emerald-500'
                                    : missingPct < 15
                                    ? 'bg-amber-500'
                                    : 'bg-red-500'
                                }`}
                                style={{ width: `${Math.min(100, missingPct)}%` }}
                              />
                            </div>
                            <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                              {missingPct.toFixed(1)}%
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          {missingPct === 0 ? (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> 100% Complete
                            </span>
                          ) : missingPct > 50 ? (
                            <span className="inline-flex items-center gap-1 text-xs text-red-600 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" /> Severe Missing (&gt;50%)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-amber-600 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" /> Moderate Missing
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 4: DESCRIPTIVE STATISTICS & OUTLIERS */}
      {/* ======================================================== */}
      {activeTab === 'statistics' && (
        loadingStats ? (
          <div className="py-16 text-center text-slate-400">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-2 text-blue-600" />
            Computing descriptive statistics with SciPy and NumPy...
          </div>
        ) : stats ? (
          <div className="space-y-6">
            {/* Numerical Column Statistics Table */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-blue-600" />
                  Numerical Feature Statistics & Outlier Anomaly Detection
                </CardTitle>
                <CardDescription>
                  Sample mean, median, mode, sample standard deviation (ddof=1), IQR-based bounds (1.5×IQR), and Z-score anomaly indicators (|z| &gt; 3).
                </CardDescription>
              </CardHeader>
              <CardContent>
                {Object.keys(stats.numeric_stats).length === 0 ? (
                  <div className="py-8 text-center text-slate-400 text-sm">
                    No numerical columns detected in this dataset.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] uppercase font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-3 sticky left-0 bg-slate-50 dark:bg-slate-800/80 z-10">
                            Metric Feature
                          </th>
                          <th className="px-3 py-3 text-right">Mean</th>
                          <th className="px-3 py-3 text-right">Median</th>
                          <th className="px-3 py-3 text-right">Std Dev</th>
                          <th className="px-3 py-3 text-right">Min</th>
                          <th className="px-3 py-3 text-right">Max</th>
                          <th className="px-3 py-3 text-right">Skewness</th>
                          <th className="px-3 py-3 text-right">IQR Bounds</th>
                          <th className="px-3 py-3 text-right">IQR Outliers</th>
                          <th className="px-3 py-3 text-right">Z-Score Anomalies</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-xs">
                        {Object.entries(stats.numeric_stats).map(([col, s]) => (
                          <tr key={col} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                            <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 sticky left-0 bg-white dark:bg-slate-900 font-sans z-10">
                              {col}
                            </td>
                            <td className="px-3 py-3 text-right text-slate-700 dark:text-slate-300">
                              {s.mean !== null ? s.mean.toLocaleString(undefined, { maximumFractionDigits: 3 }) : '—'}
                            </td>
                            <td className="px-3 py-3 text-right text-slate-700 dark:text-slate-300">
                              {s.median !== null ? s.median.toLocaleString(undefined, { maximumFractionDigits: 3 }) : '—'}
                            </td>
                            <td className="px-3 py-3 text-right text-slate-700 dark:text-slate-300">
                              {s.std !== null ? s.std.toLocaleString(undefined, { maximumFractionDigits: 3 }) : '—'}
                            </td>
                            <td className="px-3 py-3 text-right text-slate-700 dark:text-slate-300">
                              {s.min !== null ? s.min.toLocaleString(undefined, { maximumFractionDigits: 3 }) : '—'}
                            </td>
                            <td className="px-3 py-3 text-right text-slate-700 dark:text-slate-300">
                              {s.max !== null ? s.max.toLocaleString(undefined, { maximumFractionDigits: 3 }) : '—'}
                            </td>
                            <td className="px-3 py-3 text-right text-slate-700 dark:text-slate-300">
                              {s.skewness !== null ? s.skewness.toFixed(2) : '—'}
                            </td>
                            <td className="px-3 py-3 text-right text-[11px] text-slate-500">
                              [{s.iqr_lower_bound !== null ? s.iqr_lower_bound.toFixed(1) : '—'},{' '}
                              {s.iqr_upper_bound !== null ? s.iqr_upper_bound.toFixed(1) : '—'}]
                            </td>
                            <td className="px-3 py-3 text-right">
                              {s.iqr_outliers_count > 0 ? (
                                <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
                                  {s.iqr_outliers_count} ({s.iqr_outliers_percentage.toFixed(1)}%)
                                </span>
                              ) : (
                                <span className="text-slate-400">0</span>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right">
                              {s.z_score_anomalies_count > 0 ? (
                                <span className="inline-flex items-center gap-1 text-red-600 font-bold">
                                  {s.z_score_anomalies_count} ({s.z_score_anomalies_percentage.toFixed(1)}%)
                                </span>
                              ) : (
                                <span className="text-slate-400">0</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Categorical Feature Frequency Breakdown */}
            {Object.keys(stats.categorical_stats).length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Categorical Frequency Distributions</CardTitle>
                  <CardDescription>
                    Unique values, mode, and top value frequencies across categorical columns.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {Object.entries(stats.categorical_stats).map(([col, cs]) => (
                      <div
                        key={col}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                            {col}
                          </span>
                          <span className="text-xs text-slate-500 font-mono">
                            {cs.unique_count} distinct ({cs.total_count} valid)
                          </span>
                        </div>

                        <div className="text-xs text-slate-500">
                          Mode (most frequent):{' '}
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {cs.mode || 'N/A'}
                          </span>
                        </div>

                        <div className="space-y-1.5 pt-1">
                          <div className="text-[11px] font-semibold text-slate-400 uppercase">
                            Top Frequencies
                          </div>
                          {cs.top_frequencies.slice(0, 5).map((freqItem) => (
                            <div key={freqItem.value} className="flex items-center justify-between text-xs">
                              <span className="truncate max-w-[180px] text-slate-700 dark:text-slate-300">
                                {freqItem.value}
                              </span>
                              <div className="flex items-center gap-2 font-mono">
                                <span className="text-slate-500">{freqItem.count}</span>
                                <span className="text-slate-400 text-[10px]">
                                  ({freqItem.percentage.toFixed(1)}%)
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        ) : null
      )}

      {/* ======================================================== */}
      {/* TAB 5: CORRELATION MATRIX HEATMAP */}
      {/* ======================================================== */}
      {activeTab === 'correlation' && (
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600" />
                  Pairwise Correlation Heatmap
                </CardTitle>
                <CardDescription>
                  Quantifies bivariate relationship intensity between numerical features (-1.0 to +1.0).
                </CardDescription>
              </div>

              {/* Method Switcher */}
              <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                <button
                  onClick={() => handleCorrelationMethodChange('pearson')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    correlationMethod === 'pearson'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  Pearson (Linear)
                </button>
                <button
                  onClick={() => handleCorrelationMethodChange('spearman')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    correlationMethod === 'spearman'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  Spearman (Rank Monotonic)
                </button>
              </div>
            </CardHeader>

            <CardContent>
              {loadingCorrelations ? (
                <div className="py-16 text-center text-slate-400">
                  <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-2 text-blue-600" />
                  Computing correlation matrix with SciPy...
                </div>
              ) : !correlations || correlations.columns.length < 2 ? (
                <div className="py-12 text-center text-slate-400 text-sm">
                  At least 2 numerical features are required to compute a bivariate correlation matrix.
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Correlation Matrix Table */}
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 p-2">
                    <table className="w-full text-center border-collapse">
                      <thead>
                        <tr>
                          <th className="p-2.5 text-xs font-semibold text-slate-500 uppercase text-left w-36">
                            Feature
                          </th>
                          {correlations.columns.map((col) => (
                            <th
                              key={col}
                              className="p-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 max-w-[120px] truncate"
                              title={col}
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {correlations.columns.map((rowCol) => {
                          const matrix =
                            correlationMethod === 'pearson'
                              ? correlations.pearson_matrix
                              : correlations.spearman_matrix;
                          return (
                            <tr key={rowCol}>
                              <td className="p-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 text-left max-w-[140px] truncate">
                                {rowCol}
                              </td>
                              {correlations.columns.map((colCol) => {
                                const val = matrix?.[rowCol]?.[colCol];
                                return (
                                  <td key={colCol} className="p-1.5">
                                    <div
                                      className={`py-2 px-1 rounded-lg text-xs font-mono transition-transform hover:scale-105 cursor-pointer ${getCorrelationColor(
                                        val
                                      )}`}
                                      title={`${rowCol} vs ${colCol}: ${
                                        val !== null && val !== undefined ? val.toFixed(4) : 'N/A'
                                      }`}
                                    >
                                      {val !== null && val !== undefined ? val.toFixed(2) : '—'}
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Top Correlated Pairs Leaderboard */}
                  {correlations.top_correlations.length > 0 && (
                    <div className="pt-2">
                      <h4 className="text-xs uppercase font-bold text-slate-400 tracking-wider mb-3">
                        Strongest Pairwise Associations
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {correlations.top_correlations.map((pair, idx) => {
                          const corrVal =
                            correlationMethod === 'pearson' ? pair.pearson : pair.spearman;
                          const isPos = corrVal >= 0;
                          return (
                            <div
                              key={idx}
                              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between"
                            >
                              <div className="text-xs truncate pr-2">
                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                  {pair.column_x}
                                </span>
                                <span className="text-slate-400 mx-1">↔</span>
                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                  {pair.column_y}
                                </span>
                              </div>
                              <span
                                className={`px-2 py-0.5 text-xs font-mono font-bold rounded-md ${
                                  isPos
                                    ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                    : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                }`}
                              >
                                {isPos ? '+' : ''}
                                {corrVal.toFixed(3)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 6: DATA CLEANING STUDIO */}
      {/* ======================================================== */}
      {activeTab === 'cleaning' && profile && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wand2 className="w-5 h-5 text-blue-600" />
                Insight AI Data Cleaning Studio
              </CardTitle>
              <CardDescription>
                Configure deterministic missing-value imputation, duplicate row pruning, and outlier clipping.
                Original dataset is strictly preserved; cleaned dataset is saved separately and registered in Supabase.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Cleaning Result Banner if just executed */}
              {cleaningResult && (
                <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-bold">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      Cleaned Dataset Generated: {cleaningResult.cleaned_dataset.filename}
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleDownloadCleaned}
                      isLoading={downloadingCleaned}
                      leftIcon={<Download className="w-3.5 h-3.5" />}
                    >
                      Download Cleaned File
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1 border-t border-emerald-200 dark:border-emerald-800/60">
                    <div>
                      <span className="text-slate-500 block">Original Records:</span>
                      <span className="font-bold font-mono text-slate-800 dark:text-slate-200">
                        {cleaningResult.changes_summary.rows_before.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Cleaned Records:</span>
                      <span className="font-bold font-mono text-emerald-700 dark:text-emerald-400">
                        {cleaningResult.changes_summary.rows_after.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Duplicates Removed:</span>
                      <span className="font-bold font-mono text-slate-800 dark:text-slate-200">
                        {cleaningResult.changes_summary.duplicates_removed.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Missing Resolved:</span>
                      <span className="font-bold font-mono text-slate-800 dark:text-slate-200">
                        {cleaningResult.changes_summary.missing_resolved.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {cleaningResult.changes_summary.transformations_applied.length > 0 && (
                    <div className="text-[11px] text-emerald-800 dark:text-emerald-300">
                      <span className="font-semibold">Applied Actions:</span>{' '}
                      {cleaningResult.changes_summary.transformations_applied.join(' • ')}
                    </div>
                  )}
                </div>
              )}

              {/* Cleaning Configuration Form */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Section 1: Duplicate Rows */}
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-blue-600" />
                      Duplicate Row Pruning
                    </span>
                    <input
                      type="checkbox"
                      checked={dropDuplicates}
                      onChange={(e) => setDropDuplicates(e.target.checked)}
                      className="w-4 h-4 text-blue-600 rounded-md cursor-pointer"
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    Remove exact duplicate row records ({profile.duplicate_summary.duplicate_rows_count} currently detected).
                  </p>
                  {dropDuplicates && (
                    <div className="flex items-center gap-4 text-xs pt-1">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="keep"
                          checked={duplicateKeep === 'first'}
                          onChange={() => setDuplicateKeep('first')}
                        />
                        <span>Keep first occurrence</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="keep"
                          checked={duplicateKeep === 'last'}
                          onChange={() => setDuplicateKeep('last')}
                        />
                        <span>Keep last occurrence</span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Section 2: Missing Column Drop Threshold */}
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Trash2 className="w-4 h-4 text-rose-600" />
                      Severe Missing Column Pruning
                    </span>
                    <input
                      type="checkbox"
                      checked={dropMissingColumns}
                      onChange={(e) => setDropMissingColumns(e.target.checked)}
                      className="w-4 h-4 text-blue-600 rounded-md cursor-pointer"
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    Automatically drop columns with greater than 50% missing values to prevent distortion.
                  </p>
                  <label className="flex items-center gap-2 text-xs pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dropMissingRows}
                      onChange={(e) => setDropMissingRows(e.target.checked)}
                      className="w-4 h-4 text-blue-600 rounded-md"
                    />
                    <span>Also drop any rows containing remaining missing values</span>
                  </label>
                </div>

                {/* Section 3: Outlier Treatment */}
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 md:col-span-2">
                  <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    IQR Outlier Treatment (1.5 × IQR Rule)
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <label className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <input
                        type="radio"
                        name="outlier"
                        checked={outlierHandling === 'none'}
                        onChange={() => setOutlierHandling('none')}
                      />
                      <span>Leave outliers untouched</span>
                    </label>
                    <label className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <input
                        type="radio"
                        name="outlier"
                        checked={outlierHandling === 'clip'}
                        onChange={() => setOutlierHandling('clip')}
                      />
                      <span>Clip numeric outliers to [Q1 - 1.5×IQR, Q3 + 1.5×IQR]</span>
                    </label>
                    <label className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <input
                        type="radio"
                        name="outlier"
                        checked={outlierHandling === 'drop'}
                        onChange={() => setOutlierHandling('drop')}
                      />
                      <span>Drop observations with extreme outliers</span>
                    </label>
                  </div>
                </div>

                {/* Section 4: Missing Value Imputation Strategies */}
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 md:col-span-2">
                  <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Wand2 className="w-4 h-4 text-blue-600" />
                    Column-Specific Missing Imputation Strategies
                  </span>
                  <p className="text-xs text-slate-500">
                    Select how missing cells should be imputed for each individual feature.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                    {profile.column_names.map((col) => {
                      const isNum = stats?.numeric_columns.includes(col);
                      const currentStrat =
                        columnMissingStrategies[col] || (isNum ? 'impute_median' : 'impute_mode');
                      const colType = profile.column_types ? profile.column_types[col] : 'unknown';
                      return (
                        <div
                          key={col}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2"
                        >
                          <div className="truncate text-xs">
                            <span className="font-semibold text-slate-800 dark:text-slate-200 block truncate">
                              {col}
                            </span>
                            <span className="text-[10px] text-slate-400">{colType}</span>
                          </div>

                          <select
                            value={currentStrat}
                            onChange={(e) =>
                              setColumnMissingStrategies((prev) => ({
                                ...prev,
                                [col]: e.target.value,
                              }))
                            }
                            className="text-xs px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none"
                          >
                            {isNum ? (
                              <>
                                <option value="impute_median">Median</option>
                                <option value="impute_mean">Mean</option>
                                <option value="impute_mode">Mode</option>
                                <option value="impute_zero">Zero</option>
                              </>
                            ) : (
                              <>
                                <option value="impute_mode">Mode (Most Frequent)</option>
                                <option value="impute_unknown">Placeholder "Unknown"</option>
                              </>
                            )}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500">
                  Cleaned dataset will be saved into Supabase Storage with original file intact.
                </div>
                <Button
                  variant="primary"
                  size="md"
                  onClick={handleExecuteCleaning}
                  isLoading={cleaningInProgress}
                  disabled={cleaningInProgress}
                  leftIcon={<Sparkles className="w-4 h-4" />}
                >
                  Apply & Generate Cleaned Dataset
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 7: ANALYSIS HISTORY */}
      {/* ======================================================== */}
      {activeTab === 'history' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              Analysis & Transformation Audit Trail
            </CardTitle>
            <CardDescription>
              Logged profiling jobs, data quality audits, and cleaning operations executed on this dataset.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loadingHistory ? (
              <div className="py-12 text-center text-slate-400">Loading audit history...</div>
            ) : historyJobs.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                No previous analysis jobs recorded for this dataset.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Job ID</TableHead>
                    <TableHead>Operation Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Summary Metrics</TableHead>
                    <TableHead className="text-right">Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {historyJobs.map((job) => (
                    <TableRow key={job.id}>
                      <TableCell className="font-mono text-xs text-slate-400">
                        {job.id.slice(0, 8)}...
                      </TableCell>
                      <TableCell>
                        <span
                          className={`px-2 py-0.5 text-xs font-semibold rounded-md uppercase ${
                            job.analysis_type === 'cleaning'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                          }`}
                        >
                          {job.analysis_type}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {job.status}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 dark:text-slate-400 font-mono">
                        {job.summary ? (
                          job.analysis_type === 'cleaning'
                            ? `${job.summary.cleaned_rows} rows (${job.summary.duplicates_removed || 0} dups dropped)`
                            : `Quality: ${job.summary.quality_score || 'N/A'}`
                        ) : (
                          'Job finished'
                        )}
                      </TableCell>
                      <TableCell className="text-right text-xs text-slate-400 font-mono">
                        {new Date(job.created_at).toLocaleString()}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* ======================================================== */}
      {/* TAB 6: INTERACTIVE DATA VISUALIZER (RECHARTS & PLOTLY) */}
      {/* ======================================================== */}
      {activeTab === 'visualization' && (
        <VisualizerStudio
          initialDatasetId={selectedDatasetId}
          datasets={datasets}
          onSelectDataset={setSelectedDatasetId}
        />
      )}
      </div>

      {/* ======================================================== */}
      {/* QUALITY METHODOLOGY MODAL */}
      {/* ======================================================== */}
      {showMethodologyModal && profile && (
        <Modal
          isOpen={true}
          onClose={() => setShowMethodologyModal(false)}
          title="Data Quality Scoring Methodology"
          description="Deterministic 4-dimension weighted index computed across all rows and columns."
          maxWidth="2xl"
          footer={
            <Button size="sm" variant="primary" onClick={() => setShowMethodologyModal(false)}>
              Got It
            </Button>
          }
        >
          <div className="space-y-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200">
              <div className="font-bold text-sm mb-1">Mathematical Formula:</div>
              <div className="font-mono text-xs">
                Quality Index (0-100) = (0.40 × Completeness) + (0.30 × Uniqueness) + (0.20 × Validity) + (0.10 × Consistency)
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  1. Completeness Dimension (Weight: 40%)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Evaluates the presence of required attributes. Computed as 100 minus the overall missing cell percentage across all rows and columns.
                </p>
              </div>

              <div>
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  2. Uniqueness Dimension (Weight: 30%)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Evaluates observation distinctness. Computed as 100 minus the duplicate row percentage. Prevents bias in statistical models.
                </p>
              </div>

              <div>
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  3. Validity Dimension (Weight: 20%)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Evaluates numerical conformity with standard interquartile range (IQR) boundaries [Q1 - 1.5×IQR, Q3 + 1.5×IQR].
                </p>
              </div>

              <div>
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  4. Consistency Dimension (Weight: 10%)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Assesses non-trivial variance across attributes. Penalizes columns with zero variance or single unique values.
                </p>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
