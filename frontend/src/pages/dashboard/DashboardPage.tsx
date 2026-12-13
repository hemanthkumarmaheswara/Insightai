import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Database,
  FileText,
  Activity,
  UploadCloud,
  Bot,
  ArrowUpRight,
  Clock,
  Sparkles,
  BarChart3,
  RefreshCw,
  TrendingUp,
  FileSpreadsheet,
  Layers,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell, EmptyState } from '../../components/common/Table';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useChartTheme, formatChartNumber } from '../../components/visualization/chartTheme';
import {
  apiService,
  type StorageFileItem,
  type DocumentMetricsResponse,
  type ForecastListItem,
  type ReportListItem,
  type ChatSessionItem,
} from '../../services/api';
import type { HealthResponse } from '../../types/api';

interface LiveActivityItem {
  id: string;
  type: 'upload' | 'document' | 'forecast' | 'report' | 'chat';
  description: string;
  timestamp: string;
  rawDate: number;
  targetPath: string;
}

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { info } = useToast();
  const chartTheme = useChartTheme();

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [datasets, setDatasets] = useState<StorageFileItem[]>([]);
  const [docCount, setDocCount] = useState<number>(0);
  const [docChunks, setDocChunks] = useState<number>(0);
  const [forecasts, setForecasts] = useState<ForecastListItem[]>([]);
  const [reports, setReports] = useState<ReportListItem[]>([]);
  const [chatSessions, setChatSessions] = useState<ChatSessionItem[]>([]);
  const [v1Health, setV1Health] = useState<HealthResponse | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<number>(() => Date.now());

  const loadWorkspaceTelemetry = useCallback(async (showToast = false) => {
    try {
      const [filesRes, docsRes, metricsRes, fcRes, repRes, chatRes, healthRes] =
        await Promise.allSettled([
          apiService.listFiles('dataset'),
          apiService.getDocuments(0, 100),
          apiService.getDocumentMetrics(),
          apiService.listForecasts(0, 50),
          apiService.listReports(0, 50),
          apiService.getChatSessions(0, 50),
          apiService.checkV1Health(),
        ]);

      if (filesRes.status === 'fulfilled') {
        setDatasets(filesRes.value.files || []);
      }
      if (docsRes.status === 'fulfilled') {
        setDocCount(docsRes.value.total ?? docsRes.value.documents?.length ?? 0);
      }
      if (metricsRes.status === 'fulfilled') {
        const m: DocumentMetricsResponse = metricsRes.value;
        setDocChunks(m.total_chunks || 0);
        if (docsRes.status !== 'fulfilled') {
          setDocCount(m.total_documents || 0);
        }
      }
      if (fcRes.status === 'fulfilled') {
        setForecasts(fcRes.value || []);
      }
      if (repRes.status === 'fulfilled') {
        setReports(repRes.value || []);
      }
      if (chatRes.status === 'fulfilled') {
        setChatSessions(chatRes.value || []);
      }
      if (healthRes.status === 'fulfilled') {
        setV1Health(healthRes.value);
      }

      if (showToast) {
        info('Dashboard Refreshed', 'Live workspace telemetry and catalogs updated.');
      }
      setRefreshedAt(Date.now());
    } catch (err) {
      console.warn('Workspace telemetry load warning:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [info]);

  useEffect(() => {
    void loadWorkspaceTelemetry(false);
  }, [loadWorkspaceTelemetry]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    void loadWorkspaceTelemetry(true);
  };

  const handleOpenDatasetInAnalytics = (file: StorageFileItem) => {
    localStorage.setItem('insight_ai_active_dataset_id', file.id);
    localStorage.setItem('insight_ai_active_dataset_name', file.filename);
    navigate('/analytics');
  };

  const formatFileSize = (bytes: number): string => {
    if (!bytes || bytes === 0) return '0 B';
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
    if (bytes >= 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return bytes + ' B';
  };

  const formatRelativeTime = useCallback(
    (isoDate: string): string => {
      try {
        const normalized =
          isoDate && !/[Zz]|[+-]\d{2}:?\d{2}$/.test(isoDate) ? `${isoDate}Z` : isoDate;
        const date = new Date(normalized);
        const diffSec = Math.max(0, Math.floor((refreshedAt - date.getTime()) / 1000));
        if (diffSec < 60) return 'Just now';
        if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
        if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      } catch {
        return isoDate;
      }
    },
    [refreshedAt]
  );

  const totalRows = useMemo(
    () => datasets.reduce((acc, d) => acc + (d.row_count || 0), 0),
    [datasets]
  );

  const firstName = useMemo(() => {
    const name = user?.name?.trim();
    if (!name) return 'Analyst';
    return name.split(' ')[0];
  }, [user?.name]);

  const stats = [
    {
      title: 'Datasets Indexed',
      count: isLoading ? '—' : datasets.length.toLocaleString(),
      change: totalRows > 0 ? `${totalRows.toLocaleString()} total rows` : 'Ready for CSV / XLSX',
      icon: Database,
      color: 'text-blue-600 dark:text-blue-400',
      bg: 'bg-blue-50 dark:bg-blue-900/20',
      border: 'border-blue-100 dark:border-blue-900/40',
      path: '/upload',
    },
    {
      title: 'Documents Vectorized',
      count: isLoading ? '—' : docCount.toLocaleString(),
      change: `${docChunks.toLocaleString()} ChromaDB chunks`,
      icon: FileText,
      color: 'text-indigo-600 dark:text-indigo-400',
      bg: 'bg-indigo-50 dark:bg-indigo-900/20',
      border: 'border-indigo-100 dark:border-indigo-900/40',
      path: '/documents',
    },
    {
      title: 'Forecasts & Reports',
      count: isLoading ? '—' : (forecasts.length + reports.length).toLocaleString(),
      change: `${forecasts.length} models • ${reports.length} PDFs`,
      icon: Activity,
      color: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-50 dark:bg-emerald-900/20',
      border: 'border-emerald-100 dark:border-emerald-900/40',
      path: '/forecasting',
    },
    {
      title: 'AI Copilot Sessions',
      count: isLoading ? '—' : chatSessions.length.toLocaleString(),
      change: 'Google ADK Multi-Agent',
      icon: Sparkles,
      color: 'text-purple-600 dark:text-purple-400',
      bg: 'bg-purple-50 dark:bg-purple-900/20',
      border: 'border-purple-100 dark:border-purple-900/40',
      path: '/assistant',
    },
  ];

  // Live dataset chart data (top 8 datasets by row count)
  const datasetChartData = useMemo(() => {
    return datasets.slice(0, 8).map((d) => ({
      name: d.filename.length > 16 ? `${d.filename.slice(0, 14)}…` : d.filename,
      fullName: d.filename,
      rows: d.row_count || 0,
      columns: d.column_count || 0,
    }));
  }, [datasets]);

  // Real chronological activity feed from actual workspace items
  const recentActivities = useMemo<LiveActivityItem[]>(() => {
    const items: LiveActivityItem[] = [];

    datasets.slice(0, 4).forEach((d) => {
      items.push({
        id: `ds_${d.id}`,
        type: 'upload',
        description: `Uploaded dataset ${d.filename}${d.row_count ? ` (${d.row_count.toLocaleString()} rows)` : ''}`,
        timestamp: formatRelativeTime(d.created_at),
        rawDate: new Date(d.created_at).getTime() || 0,
        targetPath: '/analytics',
      });
    });

    forecasts.slice(0, 3).forEach((fc) => {
      items.push({
        id: `fc_${fc.id}`,
        type: 'forecast',
        description: `Trained ${fc.model_name} on ${fc.dataset_name || 'dataset'} (${fc.horizon || 14} steps)`,
        timestamp: formatRelativeTime(fc.created_at),
        rawDate: new Date(fc.created_at).getTime() || 0,
        targetPath: '/forecasting',
      });
    });

    reports.slice(0, 3).forEach((rep) => {
      items.push({
        id: `rep_${rep.id}`,
        type: 'report',
        description: `Compiled executive PDF: ${rep.filename}`,
        timestamp: formatRelativeTime(rep.created_at),
        rawDate: new Date(rep.created_at).getTime() || 0,
        targetPath: '/reports',
      });
    });

    chatSessions.slice(0, 2).forEach((chat) => {
      items.push({
        id: `chat_${chat.id}`,
        type: 'chat',
        description: `AI Copilot session: "${chat.title}"`,
        timestamp: formatRelativeTime(chat.created_at),
        rawDate: new Date(chat.created_at).getTime() || 0,
        targetPath: '/assistant',
      });
    });

    return items.sort((a, b) => b.rawDate - a.rawDate).slice(0, 6);
  }, [datasets, forecasts, reports, chatSessions, formatRelativeTime]);

  const services = v1Health?.services || {};

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Welcome & Quick Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Analytics Overview
            </h1>
            <span className="px-2 py-0.5 text-[10px] uppercase font-bold tracking-wider rounded-md bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
              {v1Health ? 'Live' : 'Workspace'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Welcome back, {firstName}. Monitor datasets, vector documents, forecasts, and autonomous agents.
          </p>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            isLoading={isRefreshing}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />}
          >
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/upload')}
            leftIcon={<UploadCloud className="w-3.5 h-3.5" />}
          >
            Upload Data
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => navigate('/assistant')}
            leftIcon={<Bot className="w-3.5 h-3.5" />}
          >
            Ask AI Assistant
          </Button>
        </div>
      </div>

      {/* Top 4 Metric KPI Cards (Clickable for Quick Navigation) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <Card
              key={stat.title}
              onClick={() => navigate(stat.path)}
              className={`card-surface-hover relative overflow-hidden cursor-pointer animate-fade-in-up stagger-${idx + 1}`}
            >
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {stat.title}
                  </span>
                  <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                    {stat.count}
                  </div>
                </div>
                <div
                  className={`p-2.5 rounded-xl ${stat.bg} ${stat.color} border ${stat.border} transition-transform duration-200 hover:scale-110`}
                >
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="text-emerald-600 dark:text-emerald-400 font-medium truncate">
                  {stat.change}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>
            </Card>
          );
        })}
      </div>

      {/* Live Dataset Volume Chart & Live System Stack */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in-up stagger-5">
        {/* Dataset Row Volume Visualization */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle>Indexed Dataset Scale</CardTitle>
              <CardDescription>
                Live row volume across your uploaded tabular datasets in Supabase Storage
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/analytics')}
              rightIcon={<ArrowUpRight className="w-3.5 h-3.5" />}
            >
              Open Visualizer
            </Button>
          </CardHeader>
          <CardContent className="pt-2">
            {datasetChartData.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={datasetChartData} margin={{ top: 12, right: 16, left: 4, bottom: 20 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={chartTheme.gridStroke}
                      strokeOpacity={chartTheme.gridOpacity}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: chartTheme.tickFill }}
                      stroke={chartTheme.axisStroke}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: chartTheme.tickFill }}
                      stroke={chartTheme.axisStroke}
                      tickFormatter={formatChartNumber}
                    />
                    <Tooltip
                      contentStyle={chartTheme.tooltipStyle}
                      itemStyle={chartTheme.tooltipItemStyle}
                      labelStyle={chartTheme.tooltipLabelStyle}
                      formatter={(val: any) => [Number(val).toLocaleString() + ' rows', 'Dataset Rows']}
                      labelFormatter={(_label, payload) => payload?.[0]?.payload?.fullName || ''}
                    />
                    <Bar
                      dataKey="rows"
                      name="Rows"
                      fill="#3b82f6"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                className="h-64 py-6"
                icon={<BarChart3 className="w-6 h-6" />}
                title="No Datasets Uploaded Yet"
                description="Upload a CSV or Excel dataset to view live ingestion metrics and launch automated profiling."
                action={
                  <Button
                    size="sm"
                    onClick={() => navigate('/upload')}
                    leftIcon={<UploadCloud className="w-3.5 h-3.5" />}
                  >
                    Upload Dataset
                  </Button>
                }
              />
            )}
          </CardContent>
        </Card>

        {/* Live Multi-Agent & Service Stack Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-purple-500" />
              <span>Multi-Agent & Service Stack</span>
            </CardTitle>
            <CardDescription>Live telemetry from FastAPI subsystems</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              {
                name: 'Google Gemini & ADK',
                desc: 'Multi-Agent Synthesis & Chat',
                status: services.gemini === 'configured' ? 'Ready' : v1Health ? 'Standby' : 'Checking',
              },
              {
                name: 'PostgreSQL Database',
                desc: 'Metadata, Sessions & Audits',
                status: services.database === 'healthy' ? 'Active' : v1Health ? 'Degraded' : 'Checking',
              },
              {
                name: 'ChromaDB Vector Store',
                desc: `${docChunks.toLocaleString()} Embedded Chunks`,
                status: docChunks > 0 ? 'Indexed' : 'Ready',
              },
              {
                name: 'Private Object Storage',
                desc: 'Datasets, Docs & PDF Reports',
                status: services.storage === 'configured' ? 'Active' : 'Local Mode',
              },
            ].map((item) => (
              <div
                key={item.name}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 flex items-center justify-between"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</div>
                </div>
                <StatusBadge status={item.status} size="sm" />
              </div>
            ))}

            <div className="pt-2 grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                size="sm"
                className="justify-between text-xs"
                onClick={() => navigate('/forecasting')}
                rightIcon={<TrendingUp className="w-3.5 h-3.5" />}
              >
                Forecasting
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="justify-between text-xs"
                onClick={() => navigate('/reports')}
                rightIcon={<FileSpreadsheet className="w-3.5 h-3.5" />}
              >
                PDF Reports
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Two-column layout: Real Recent Datasets Table + Real Recent Activity Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in-up stagger-6">
        {/* Recent Uploaded Datasets */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Recent Uploaded Datasets
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any dataset to launch profiling, visualizations, and data cleaning
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/upload')}
              rightIcon={<ArrowUpRight className="w-3.5 h-3.5" />}
            >
              Manage All
            </Button>
          </div>

          {datasets.length === 0 ? (
            <Card>
              <EmptyState
                title="No datasets found"
                description="Upload CSV or Excel datasets to see them here with instant 1-click profiling."
                action={
                  <Button size="sm" onClick={() => navigate('/upload')}>
                    Upload Data
                  </Button>
                }
              />
            </Card>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dataset Name</TableHead>
                  <TableHead>Rows / Cols</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {datasets.slice(0, 5).map((file) => (
                  <TableRow key={file.id}>
                    <TableCell className="font-medium text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-[10px] font-bold uppercase">
                          {file.file_type}
                        </span>
                        <span className="truncate max-w-[200px]" title={file.filename}>
                          {file.filename}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs font-mono">
                      {file.row_count ? `${file.row_count.toLocaleString()} × ${file.column_count || 0}` : '—'}
                    </TableCell>
                    <TableCell className="text-xs text-slate-500 font-mono">
                      {formatFileSize(file.file_size)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={file.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenDatasetInAnalytics(file)}
                        leftIcon={<Layers className="w-3.5 h-3.5 text-blue-500" />}
                      >
                        Analyze
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        {/* Real Recent Activity Log */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Recent Workspace Activity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live audit across datasets, models, and reports
              </p>
            </div>
          </div>

          <Card className="divide-y divide-slate-100 dark:divide-slate-800 p-0 overflow-hidden">
            {recentActivities.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No workspace activity recorded yet. Upload a dataset or run an analysis to begin.
              </div>
            ) : (
              recentActivities.map((act) => (
                <div
                  key={act.id}
                  onClick={() => navigate(act.targetPath)}
                  className="p-4 space-y-1.5 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      {act.type}
                    </span>
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {act.timestamp}
                    </span>
                  </div>
                  <p className="text-xs text-slate-800 dark:text-slate-200 leading-snug line-clamp-2">
                    {act.description}
                  </p>
                </div>
              ))
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};
