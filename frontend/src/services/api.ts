import axios, { AxiosError, type AxiosInstance } from 'axios';
import { getFirebaseIdToken } from './firebase';
import type { HealthResponse } from '../types/api';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

export interface StorageFileItem {
  id: string;
  user_id: string;
  category: 'dataset' | 'document' | 'report';
  filename: string;
  storage_path: string;
  file_type: string;
  file_size: number;
  status: string;
  row_count?: number | null;
  column_count?: number | null;
  created_at: string;
}

export interface DatasetPreviewData {
  category: 'dataset';
  filename: string;
  file_type: string;
  total_rows: number;
  total_columns: number;
  column_names: string[];
  data_types: Record<string, string>;
  preview_rows: Record<string, any>[];
}

export interface DocumentPreviewData {
  category: 'document';
  filename: string;
  file_type: string;
  extracted_text: string;
  page_count: number | null;
  character_count: number;
  word_count: number;
  needs_ocr: boolean;
  ocr_message: string | null;
  processing_status: string;
}

export type FilePreviewUnion = DatasetPreviewData | DocumentPreviewData;

export interface FilePreviewResponse {
  success: boolean;
  file_id: string;
  category: string;
  preview: FilePreviewUnion;
}

export interface FileUploadResponse {
  success: boolean;
  message: string;
  file: StorageFileItem;
  preview?: FilePreviewUnion;
}

export interface FileListResponse {
  total: number;
  files: StorageFileItem[];
}

export interface SignedUrlResponse {
  signed_url: string;
  expires_in: number;
  filename: string;
  storage_path: string;
  bucket: string;
}

export interface FileDeleteResponse {
  success: boolean;
  message: string;
  file_id: string;
}

// ==========================================
// Analytics Engine Types & Interfaces
// ==========================================

export interface ColumnMissingDetail {
  column: string;
  missing_count: number;
  missing_percentage: number;
}

export interface MissingSummary {
  total_missing_cells: number;
  total_cells: number;
  missing_percentage: number;
  rows_with_any_missing: number;
  columns_with_missing: ColumnMissingDetail[];
}

export interface DuplicateSummary {
  duplicate_rows_count: number;
  duplicate_percentage: number;
}

export interface DataQualityScore {
  overall_score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F' | string;
  completeness_score: number;
  uniqueness_score: number;
  validity_score: number;
  consistency_score: number;
  methodology: string;
}

export interface CleaningRecommendation {
  id: string;
  type: string;
  severity: 'high' | 'medium' | 'low' | 'info' | string;
  column: string | null;
  title: string;
  message: string;
  suggested_action: string;
}

export interface DatasetProfileResponse {
  success: boolean;
  dataset_id: string;
  filename: string;
  total_rows: number;
  total_columns: number;
  file_size_bytes: number;
  column_names: string[];
  column_types: Record<string, string>;
  raw_dtypes: Record<string, string>;
  missing_summary: MissingSummary;
  duplicate_summary: DuplicateSummary;
  data_quality: DataQualityScore;
  recommendations: CleaningRecommendation[];
  preview_rows: Record<string, any>[];
  profiled_at: string;
}

export interface NumericColumnStats {
  column: string;
  count: number;
  missing_count: number;
  mean: number | null;
  median: number | null;
  mode: number | null;
  min: number | null;
  max: number | null;
  std: number | null;
  variance: number | null;
  skewness: number | null;
  kurtosis: number | null;
  q1: number | null;
  q3: number | null;
  iqr: number | null;
  iqr_lower_bound: number | null;
  iqr_upper_bound: number | null;
  iqr_outliers_count: number;
  iqr_outliers_percentage: number;
  z_score_anomalies_count: number;
  z_score_anomalies_percentage: number;
}

export interface CategoryFrequency {
  value: string;
  count: number;
  percentage: number;
}

export interface CategoricalColumnStats {
  column: string;
  total_count: number;
  missing_count: number;
  unique_count: number;
  cardinality_ratio: number;
  mode: string | null;
  top_frequencies: CategoryFrequency[];
}

export interface DescriptiveStatisticsResponse {
  success: boolean;
  dataset_id: string;
  filename: string;
  numeric_columns: string[];
  categorical_columns: string[];
  numeric_stats: Record<string, NumericColumnStats>;
  categorical_stats: Record<string, CategoricalColumnStats>;
}

export interface CorrelationPair {
  column_x: string;
  column_y: string;
  pearson: number;
  spearman: number;
  relationship: string;
}

export interface CorrelationResponse {
  success: boolean;
  dataset_id: string;
  filename: string;
  columns: string[];
  pearson_matrix: Record<string, Record<string, number | null>>;
  spearman_matrix: Record<string, Record<string, number | null>>;
  top_correlations: CorrelationPair[];
}

export interface DataCleaningRequest {
  drop_duplicates?: boolean;
  drop_duplicate_keep?: 'first' | 'last';
  global_missing_strategy?: string | null;
  drop_columns_threshold_pct?: number;
  column_missing_strategies?: Record<string, string>;
  outlier_handling?: Record<string, 'clip' | 'drop'>;
  type_conversions?: Record<string, 'numeric' | 'integer' | 'string' | 'datetime' | 'boolean'>;
}

export interface CleaningChangesSummary {
  rows_before: number;
  rows_after: number;
  rows_removed: number;
  cols_before: number;
  cols_after: number;
  cols_removed: number;
  missing_before: number;
  missing_after: number;
  missing_resolved: number;
  duplicates_before: number;
  duplicates_after: number;
  duplicates_removed: number;
  quality_score_before: number;
  quality_score_after: number;
  transformations_applied: string[];
}

export interface DataCleaningResponse {
  success: boolean;
  message: string;
  original_dataset_id: string;
  cleaned_dataset: StorageFileItem;
  changes_summary: CleaningChangesSummary;
  preview_rows: Record<string, any>[];
}

export interface AnalysisJobItem {
  id: string;
  dataset_id: string;
  analysis_type: string;
  status: string;
  created_at: string;
  summary?: Record<string, any>;
}

export interface AnalysisHistoryResponse {
  success: boolean;
  dataset_id: string;
  total: number;
  jobs: AnalysisJobItem[];
}

// ==========================================
// Interactive Data Visualization Types
// ==========================================

export interface ChartFilter {
  column: string;
  operator: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'in';
  value: any;
}

export interface ChartDataRequest {
  chart_type: string;
  x_column?: string | null;
  y_column?: string | null;
  group_by_column?: string | null;
  aggregation?: 'none' | 'sum' | 'mean' | 'median' | 'count' | 'min' | 'max';
  filters?: ChartFilter[];
  sort_by?: string | null;
  sort_order?: 'asc' | 'desc';
  max_points?: number;
  bins?: number;
  top_n?: number;
}

export interface ChartDataResponse {
  success: boolean;
  chart_type: string;
  title: string;
  x_column?: string | null;
  y_column?: string | null;
  x_label?: string | null;
  y_label?: string | null;
  data: Record<string, any>[];
  series_keys: string[];
  metadata: Record<string, any>;
  plotly_spec?: {
    data: any[];
    layout?: Record<string, any>;
    config?: Record<string, any>;
  } | null;
  warnings: string[];
}

export interface ChartSuggestion {
  chart_type: string;
  title: string;
  description: string;
  x_column?: string | null;
  y_column?: string | null;
  aggregation?: string;
  badge: string;
}

export interface ChartSuggestionsResponse {
  success: boolean;
  dataset_id: string;
  filename: string;
  suggestions: ChartSuggestion[];
}

export interface SavedVisualizationConfig {
  id: string;
  name: string;
  dataset_id: string;
  dataset_name: string;
  chart_type: string;
  x_column?: string | null;
  y_column?: string | null;
  group_by_column?: string | null;
  aggregation?: string;
  filters: ChartFilter[];
  created_at: string;
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 8000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

// Automatically attach Firebase ID tokens to authenticated API requests
apiClient.interceptors.request.use(
  async (config) => {
    try {
      let token = await getFirebaseIdToken();
      if (!token) {
        token = localStorage.getItem('insight_ai_dev_token') || 'dev-analyst-user';
      }
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (error) {
      console.warn('Failed to retrieve Firebase ID token for outgoing API request:', error);
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    let errorMessage = 'Network error: Unable to connect to Insight AI backend.';
    if (error.response?.data && typeof error.response.data === 'object') {
      const respData = error.response.data as any;
      if (respData.error?.message) {
        errorMessage = respData.error.message;
      } else if (respData.detail) {
        errorMessage = typeof respData.detail === 'string' ? respData.detail : JSON.stringify(respData.detail);
      }
    } else if (error.message) {
      errorMessage = error.message;
    }
    return Promise.reject(new Error(errorMessage));
  }
);

export const apiService = {
  async checkRootHealth(): Promise<HealthResponse> {
    const response = await apiClient.get<HealthResponse>('/health');
    return response.data;
  },

  async checkV1Health(): Promise<HealthResponse> {
    const response = await apiClient.get<HealthResponse>('/api/v1/health');
    return response.data;
  },

  async getRootMeta(): Promise<Record<string, string>> {
    const response = await apiClient.get<Record<string, string>>('/');
    return response.data;
  },

  async getCurrentUser(): Promise<any> {
    const response = await apiClient.get('/api/v1/me');
    return response.data;
  },

  async updateUserProfile(payload: { display_name?: string; photo_url?: string }): Promise<any> {
    const response = await apiClient.patch('/api/v1/users/me', payload);
    return response.data;
  },

  // Storage and File Upload API Endpoints
  async uploadFile(
    file: File,
    category?: 'dataset' | 'document' | 'report',
    onProgress?: (progressPercent: number) => void
  ): Promise<FileUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    if (category) {
      formData.append('category', category);
    }

    const response = await apiClient.post<FileUploadResponse>('/api/v1/storage/upload', formData, {
      timeout: 60000,
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      onUploadProgress: (progressEvent) => {
        if (progressEvent.total && onProgress) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(percent);
        }
      },
    });
    return response.data;
  },

  async listFiles(category?: string): Promise<FileListResponse> {
    const response = await apiClient.get<FileListResponse>('/api/v1/storage/files', {
      params: category ? { category } : undefined,
    });
    return response.data;
  },

  async getFilePreview(category: string, fileId: string): Promise<FilePreviewResponse> {
    const response = await apiClient.get<FilePreviewResponse>(
      `/api/v1/storage/preview/${category}/${fileId}`
    );
    return response.data;
  },

  async getSignedUrl(category: string, fileId: string, expiresIn = 300): Promise<SignedUrlResponse> {
    const response = await apiClient.post<SignedUrlResponse>(
      `/api/v1/storage/files/${category}/${fileId}/signed-url`,
      null,
      {
        params: { expires_in: expiresIn },
      }
    );
    return response.data;
  },

  async downloadFileDirect(category: string, fileId: string): Promise<Blob> {
    const response = await apiClient.get(
      `/api/v1/storage/files/${category}/${fileId}/download`,
      {
        responseType: 'blob',
      }
    );
    return response.data;
  },

  async deleteFile(category: string, fileId: string): Promise<FileDeleteResponse> {
    const response = await apiClient.delete<FileDeleteResponse>(
      `/api/v1/storage/files/${category}/${fileId}`
    );
    return response.data;
  },

  // ==========================================
  // Analytics Engine API Methods
  // ==========================================
  async getDatasetProfile(datasetId: string, forceFresh = false): Promise<DatasetProfileResponse> {
    const response = await apiClient.post<DatasetProfileResponse>(
      `/api/v1/analytics/profile/${datasetId}`,
      null,
      {
        params: { force_fresh: forceFresh },
        timeout: 60000,
      }
    );
    return response.data;
  },

  async getDescriptiveStats(datasetId: string): Promise<DescriptiveStatisticsResponse> {
    const response = await apiClient.get<DescriptiveStatisticsResponse>(
      `/api/v1/analytics/statistics/${datasetId}`,
      { timeout: 30000 }
    );
    return response.data;
  },

  async getCorrelations(
    datasetId: string,
    method: 'pearson' | 'spearman' = 'pearson'
  ): Promise<CorrelationResponse> {
    const response = await apiClient.get<CorrelationResponse>(
      `/api/v1/analytics/correlation/${datasetId}`,
      {
        params: { method },
        timeout: 30000,
      }
    );
    return response.data;
  },

  async cleanDataset(
    datasetId: string,
    request: DataCleaningRequest
  ): Promise<DataCleaningResponse> {
    const response = await apiClient.post<DataCleaningResponse>(
      `/api/v1/analytics/clean/${datasetId}`,
      request,
      { timeout: 60000 }
    );
    return response.data;
  },

  async getAnalysisHistory(datasetId: string): Promise<AnalysisHistoryResponse> {
    const response = await apiClient.get<AnalysisHistoryResponse>(
      `/api/v1/analytics/history/${datasetId}`,
      { timeout: 15000 }
    );
    return response.data;
  },

  // ==========================================
  // Interactive Data Visualization Methods
  // ==========================================
  async getChartData(
    datasetId: string,
    request: ChartDataRequest
  ): Promise<ChartDataResponse> {
    const response = await apiClient.post<ChartDataResponse>(
      `/api/v1/analytics/chart-data/${datasetId}`,
      request,
      { timeout: 45000 }
    );
    return response.data;
  },

  async getChartSuggestions(
    datasetId: string
  ): Promise<ChartSuggestionsResponse> {
    const response = await apiClient.get<ChartSuggestionsResponse>(
      `/api/v1/analytics/chart-suggestions/${datasetId}`,
      { timeout: 30000 }
    );
    return response.data;
  },

  // ==========================================
  // Google Gemini AI Assistant Methods
  // ==========================================
  async getChatModels(): Promise<ChatModelInfo[]> {
    const response = await apiClient.get<ChatModelInfo[]>('/api/v1/chat/models');
    return response.data;
  },

  async getChatAgents(): Promise<ADKAgentInfo[]> {
    const response = await apiClient.get<ADKAgentInfo[]>('/api/v1/chat/agents');
    return response.data;
  },

  async getChatSessions(skip = 0, limit = 50): Promise<ChatSessionItem[]> {
    const response = await apiClient.get<ChatSessionItem[]>('/api/v1/chat/sessions', {
      params: { skip, limit },
    });
    return response.data;
  },

  async createChatSession(title = 'New Analytics Chat'): Promise<ChatSessionItem> {
    const response = await apiClient.post<ChatSessionItem>('/api/v1/chat/sessions', {
      title,
    });
    return response.data;
  },

  async getChatSession(sessionId: string): Promise<ChatSessionItem> {
    const response = await apiClient.get<ChatSessionItem>(`/api/v1/chat/sessions/${sessionId}`);
    return response.data;
  },

  async deleteChatSession(sessionId: string): Promise<{ success: boolean; message: string }> {
    const response = await apiClient.delete<{ success: boolean; message: string }>(
      `/api/v1/chat/sessions/${sessionId}`
    );
    return response.data;
  },

  async sendChatMessage(request: SendChatMessageRequest): Promise<SendChatMessageResponse> {
    const response = await apiClient.post<SendChatMessageResponse>(
      '/api/v1/chat/message',
      request,
      {
        timeout: 120000,
      }
    );
    return response.data;
  },

  // ==========================================
  // Document Intelligence & Semantic RAG API Endpoints
  // ==========================================
  async getDocuments(skip = 0, limit = 100): Promise<DocumentListResponse> {
    const response = await apiClient.get<DocumentListResponse>('/api/v1/documents', {
      params: { skip, limit },
    });
    return response.data;
  },

  async uploadDocument(file: File): Promise<DocumentItemRecord> {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post<DocumentItemRecord>('/api/v1/documents/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      timeout: 120000,
    });
    return response.data;
  },

  async getDocument(documentId: string): Promise<DocumentItemRecord> {
    const response = await apiClient.get<DocumentItemRecord>(`/api/v1/documents/${documentId}`);
    return response.data;
  },

  async deleteDocument(documentId: string): Promise<{ success: boolean; message: string; document_id: string }> {
    const response = await apiClient.delete<{ success: boolean; message: string; document_id: string }>(
      `/api/v1/documents/${documentId}`
    );
    return response.data;
  },

  async reindexDocument(documentId: string): Promise<DocumentItemRecord> {
    const response = await apiClient.post<DocumentItemRecord>(`/api/v1/documents/${documentId}/reindex`);
    return response.data;
  },

  async queryDocuments(request: DocumentQueryRequest): Promise<DocumentQueryResponse> {
    const response = await apiClient.post<DocumentQueryResponse>('/api/v1/documents/query', request, {
      timeout: 120000,
    });
    return response.data;
  },

  async getDocumentMetrics(): Promise<DocumentMetricsResponse> {
    const response = await apiClient.get<DocumentMetricsResponse>('/api/v1/documents/metrics');
    return response.data;
  },

  // ==========================================
  // Predictive Time-Series Forecasting Methods
  // ==========================================
  async runForecast(request: ForecastRunRequest): Promise<ForecastRunResponse> {
    const response = await apiClient.post<ForecastRunResponse>('/api/v1/forecasts/run', request, {
      timeout: 120000,
    });
    return response.data;
  },

  async listForecasts(skip = 0, limit = 50): Promise<ForecastListItem[]> {
    const response = await apiClient.get<ForecastListItem[]>('/api/v1/forecasts', {
      params: { skip, limit },
    });
    return response.data;
  },

  async getForecast(id: string): Promise<any> {
    const response = await apiClient.get<any>(`/api/v1/forecasts/${id}`);
    return response.data;
  },

  async deleteForecast(id: string): Promise<void> {
    await apiClient.delete(`/api/v1/forecasts/${id}`);
  },

  getForecastExportUrl(id: string): string {
    return `${API_BASE_URL}/api/v1/forecasts/${id}/export`;
  },

  async downloadForecastCsvBlob(id: string): Promise<Blob> {
    const response = await apiClient.get(`/api/v1/forecasts/${id}/export`, {
      responseType: 'blob',
    });
    return response.data;
  },

  // ==========================================
  // Automated Executive PDF Reporting Methods
  // ==========================================
  async generateReport(request: ReportGenerateRequest): Promise<ReportResponse> {
    const response = await apiClient.post<ReportResponse>('/api/v1/reports/generate', request, {
      timeout: 180000,
    });
    return response.data;
  },

  async listReports(skip = 0, limit = 50): Promise<ReportListItem[]> {
    const response = await apiClient.get<ReportListItem[]>('/api/v1/reports', {
      params: { skip, limit },
    });
    return response.data;
  },

  async getReport(id: string): Promise<ReportResponse> {
    const response = await apiClient.get<ReportResponse>(`/api/v1/reports/${id}`);
    return response.data;
  },

  async deleteReport(id: string): Promise<void> {
    await apiClient.delete(`/api/v1/reports/${id}`);
  },

  getReportDownloadUrl(id: string): string {
    return `${API_BASE_URL}/api/v1/reports/${id}/download`;
  },

  async downloadReportBlob(id: string): Promise<Blob> {
    const response = await apiClient.get(`/api/v1/reports/${id}/download`, {
      responseType: 'blob',
    });
    return response.data;
  },
};

// ==========================================
// Document Intelligence & Semantic RAG Types
// ==========================================

export interface DocumentItemRecord {
  id: string;
  user_id: string;
  filename: string;
  file_type: string;
  file_size_bytes: number;
  storage_path: string;
  indexing_status: string;
  chunk_count: number;
  page_count: number | null;
  created_at: string;
}

export interface DocumentListResponse {
  total: number;
  documents: DocumentItemRecord[];
}

export interface DocumentCitation {
  document_id: string;
  filename: string;
  page: number | null;
  chunk_index: number;
  relevance_score: number;
  excerpt: string;
}

export interface DocumentQueryRequest {
  query: string;
  document_ids?: string[] | null;
  top_k?: number;
}

export interface DocumentQueryResponse {
  answer: string;
  citations: DocumentCitation[];
  used_documents: string[];
  retrieved_chunk_count: number;
  insufficient_evidence: boolean;
}

export interface DocumentMetricsResponse {
  total_documents: number;
  total_chunks: number;
  embedding_model: string;
  persist_directory: string;
}

// ==========================================
// Google Gemini AI Assistant Chat Types
// ==========================================

export interface ChatModelInfo {
  id: string;
  name: string;
  description: string;
  is_default: boolean;
}

export interface ChatMessageItem {
  id: string;
  session_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: string;
  tool_calls?: string[];
  suggested_actions?: string[];
}

export interface ChatSessionItem {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  messages?: ChatMessageItem[];
}

export interface ADKAgentInfo {
  id: string;
  name: string;
  description: string;
  tools_count: number;
  sub_agents_count: number;
  is_coordinator: boolean;
}

export interface SendChatMessageRequest {
  prompt: string;
  session_id?: string | null;
  dataset_id?: string | null;
  model?: string | null;
  agent?: string | null;
  use_multi_agent?: boolean;
}

export interface SendChatMessageResponse {
  session_id: string;
  message_id: string;
  user_message: ChatMessageItem;
  assistant_message: ChatMessageItem;
  tool_calls: string[];
  suggested_actions: string[];
  model_used: string;
  agent_used?: string | null;
  structured_output?: Record<string, any> | null;
}

// ==========================================
// Forecasting Types & Interfaces
// ==========================================
export interface ForecastModelMetric {
  model_id: string;
  model_name: string;
  mae: number;
  rmse: number;
  mape: number;
  r2: number;
  is_best: boolean;
  training_time_ms: number;
  description: string;
}

export interface ForecastDataPoint {
  date: string;
  type: 'historical' | 'validation' | 'forecast';
  actual?: number | null;
  predicted?: number | null;
  forecast?: number | null;
  lower_ci?: number | null;
  upper_ci?: number | null;
}

export interface ForecastFeatureImportance {
  feature: string;
  importance: number;
}

export interface ForecastRunRequest {
  dataset_id: string;
  date_column: string;
  target_column: string;
  frequency?: string;
  horizon?: number;
  confidence_level?: number;
  selected_models?: string[];
}

export interface ForecastRunResponse {
  id: string;
  dataset_id: string;
  user_id: string;
  dataset_name?: string | null;
  date_column: string;
  target_column: string;
  frequency: string;
  frequency_name: string;
  horizon: number;
  confidence_level: number;
  best_model_name: string;
  total_data_points: number;
  train_points: number;
  validation_points: number;
  model_comparisons: ForecastModelMetric[];
  chart_data: ForecastDataPoint[];
  feature_importances: ForecastFeatureImportance[];
  explanation: string;
  trend_direction: string;
  projected_change_percent: number;
  created_at: string;
}

export interface ForecastListItem {
  id: string;
  dataset_id: string;
  dataset_name?: string | null;
  model_name: string;
  date_column?: string | null;
  target_column?: string | null;
  frequency?: string | null;
  horizon?: number | null;
  rmse?: number | null;
  r2?: number | null;
  mae?: number | null;
  created_at: string;
}

// ==========================================
// Executive PDF Reporting Types & Interfaces
// ==========================================
export interface ReportGenerateRequest {
  dataset_id: string;
  title?: string;
  subtitle?: string;
  target_column?: string;
  date_column?: string;
  forecast_id?: string;
  include_forecast?: boolean;
  forecast_horizon?: number;
  executive_notes?: string;
}

export interface ReportResponse {
  id: string;
  user_id: string;
  filename: string;
  storage_path: string;
  status: string;
  created_at: string;
  file_size_bytes?: number | null;
  download_url?: string | null;
  dataset_name?: string | null;
  total_pages?: number | null;
}

export interface ReportListItem {
  id: string;
  user_id: string;
  filename: string;
  storage_path: string;
  status: string;
  created_at: string;
  download_url?: string | null;
}



