export type ThemeMode = 'light' | 'dark';

export interface User {
  id: string;
  uid?: string;
  name: string;
  email: string;
  avatarUrl?: string;
  photoURL?: string;
  emailVerified?: boolean;
  role: 'Admin' | 'Data Analyst' | 'Viewer';
  plan: 'Enterprise' | 'Pro' | 'Free';
}

export type FileFormat = 'csv' | 'xlsx' | 'json' | 'parquet' | 'pdf';

export interface Dataset {
  id: string;
  name: string;
  sizeBytes: number;
  rowCount: number;
  columnCount: number;
  format: FileFormat;
  uploadedAt: string;
  status: 'ready' | 'processing' | 'error';
  tags?: string[];
}

export interface DocumentItem {
  id: string;
  title: string;
  pages: number;
  sizeBytes: number;
  format: 'pdf' | 'docx' | 'txt';
  status: 'indexed' | 'parsing' | 'failed';
  extractedEntitiesCount: number;
  indexedAt: string;
}

export interface ActivityItem {
  id: string;
  type: 'upload' | 'analysis' | 'report' | 'forecast' | 'chat';
  description: string;
  timestamp: string;
  actor: string;
  status: 'success' | 'in_progress' | 'failed';
}

export interface AnalysisProject {
  id: string;
  name: string;
  datasetName: string;
  analysisType: 'exploratory' | 'regression' | 'clustering' | 'correlation';
  status: 'completed' | 'queued' | 'running';
  createdAt: string;
  confidenceScore?: number;
}

export interface ForecastItem {
  id: string;
  metric: string;
  dataset: string;
  horizonDays: number;
  algorithm: 'Prophet' | 'ARIMA' | 'NeuralProphet' | 'Linear Regression';
  confidenceInterval: number; // e.g., 95
  lastRun: string;
}

export interface ReportItem {
  id: string;
  title: string;
  format: 'PDF' | 'HTML' | 'DOCX';
  generatedAt: string;
  sizeBytes: number;
  status: 'completed' | 'generating' | 'failed';
  summary: string;
  downloadUrl?: string;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  toolCalls?: string[];
  suggestedActions?: string[];
  agentName?: string;
}

export type ToastType = 'info' | 'success' | 'warning' | 'error';

export interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}
