import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UploadCloud,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  Trash2,
  Database,
  Search,
  RefreshCw,
  Eye,
  Download,
  AlertTriangle,
  Layers,
  Sparkles,
  TrendingUp,
  FileSpreadsheet as ReportIcon,
  Bot,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/common/Card';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell, EmptyState } from '../../components/common/Table';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { FilePreviewModal } from '../../components/upload/FilePreviewModal';
import {
  apiService,
  type StorageFileItem,
  type FilePreviewUnion,
} from '../../services/api';

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
const SUPPORTED_EXTENSIONS = ['csv', 'xlsx', 'xls', 'pdf', 'docx', 'txt'];

interface ActiveUploadItem {
  id: string;
  name: string;
  size: number;
  progress: number;
  status: 'uploading' | 'parsing' | 'completed' | 'error';
  errorMessage?: string;
  category: 'dataset' | 'document' | 'report';
  preview?: FilePreviewUnion;
}

export const UploadDataPage: React.FC = () => {
  const navigate = useNavigate();
  const { success, warning, error, info } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [activeUploads, setActiveUploads] = useState<ActiveUploadItem[]>([]);
  const [filesList, setFilesList] = useState<StorageFileItem[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'dataset' | 'document'>('all');

  // Preview Modal State
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewFileItem, setPreviewFileItem] = useState<StorageFileItem | null>(null);
  const [previewData, setPreviewData] = useState<FilePreviewUnion | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  // Delete Confirmation Modal State
  const [fileToDelete, setFileToDelete] = useState<StorageFileItem | null>(null);
  const [isDeletingFile, setIsDeletingFile] = useState(false);

  // Active Selected Dataset for Analytics & AI Assistant
  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(() => {
    return localStorage.getItem('insight_ai_active_dataset_id');
  });
  const [selectedDatasetName, setSelectedDatasetName] = useState<string | null>(() => {
    return localStorage.getItem('insight_ai_active_dataset_name');
  });

  // Fetch recent files from backend
  const fetchUserFiles = useCallback(async () => {
    setIsLoadingFiles(true);
    try {
      const response = await apiService.listFiles();
      setFilesList(response.files || []);
    } catch (err: any) {
      console.warn('Failed to fetch files from backend, checking connection:', err);
    } finally {
      setIsLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    fetchUserFiles();
  }, [fetchUserFiles]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesSelected(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFilesSelected(Array.from(e.target.files));
    }
    // Reset file input so user can re-upload identical filename if needed
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFilesSelected = (files: File[]) => {
    files.forEach((file) => {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';

      // 1. File Type Validation
      if (!SUPPORTED_EXTENSIONS.includes(ext)) {
        warning(
          'Unsupported File Type',
          `"${file.name}" is not supported. Supported file types: CSV, XLSX, PDF, DOCX, and TXT.`
        );
        return;
      }

      // 2. File Size Validation (20 MB limit)
      if (file.size > MAX_FILE_SIZE_BYTES) {
        warning(
          'File Size Limit Exceeded',
          `"${file.name}" exceeds the maximum allowed size of 20 MB (${(file.size / (1024 * 1024)).toFixed(1)} MB).`
        );
        return;
      }

      uploadSingleFile(file, ext);
    });
  };

  const uploadSingleFile = async (file: File, ext: string) => {
    const uploadId = `upload_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const inferredCategory: 'dataset' | 'document' = ['csv', 'xlsx', 'xls'].includes(ext)
      ? 'dataset'
      : 'document';

    const newItem: ActiveUploadItem = {
      id: uploadId,
      name: file.name,
      size: file.size,
      progress: 5,
      status: 'uploading',
      category: inferredCategory,
    };

    setActiveUploads((prev) => [newItem, ...prev]);

    try {
      const response = await apiService.uploadFile(file, inferredCategory, (progressPercent) => {
        setActiveUploads((prev) =>
          prev.map((item) =>
            item.id === uploadId
              ? {
                  ...item,
                  progress: Math.min(progressPercent, 95),
                  status: progressPercent >= 95 ? 'parsing' : 'uploading',
                }
              : item
          )
        );
      });

      // Mark upload item as complete and store preview
      setActiveUploads((prev) =>
        prev.map((item) =>
          item.id === uploadId
            ? {
                ...item,
                progress: 100,
                status: 'completed',
                preview: response.preview,
              }
            : item
        )
      );

      success(
        'Upload Successful',
        `"${file.name}" uploaded to Supabase Storage and parsed cleanly.`
      );

      // Refresh files list
      fetchUserFiles();
    } catch (err: any) {
      const msg = err.message || 'Upload failed.';
      setActiveUploads((prev) =>
        prev.map((item) =>
          item.id === uploadId
            ? {
                ...item,
                status: 'error',
                errorMessage: msg,
              }
            : item
        )
      );
      error('Upload Failed', `Could not upload "${file.name}": ${msg}`);
    }
  };

  const handleOpenPreview = async (fileItem: StorageFileItem) => {
    setPreviewFileItem(fileItem);
    setPreviewData(null);
    setIsPreviewLoading(true);
    setPreviewModalOpen(true);

    try {
      const response = await apiService.getFilePreview(fileItem.category, fileItem.id);
      setPreviewData(response.preview);
    } catch (err: any) {
      error('Preview Error', `Failed to load file preview: ${err.message}`);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const handleDownloadFile = async (fileItem: StorageFileItem) => {
    try {
      info('Preparing Download', `Retrieving "${fileItem.filename}" from Supabase Storage...`);
      const blob = await apiService.downloadFileDirect(fileItem.category, fileItem.id);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileItem.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      success('Download Started', `"${fileItem.filename}" saved to downloads.`);
    } catch (err: any) {
      error('Download Failed', `Could not download file: ${err.message}`);
    }
  };

  const handleDeleteFile = (fileItem: StorageFileItem) => {
    setFileToDelete(fileItem);
  };

  const handleConfirmDelete = async () => {
    if (!fileToDelete) return;

    setIsDeletingFile(true);
    try {
      await apiService.deleteFile(fileToDelete.category, fileToDelete.id);
      setFilesList((prev) => prev.filter((f) => f.id !== fileToDelete.id));

      if (selectedDatasetId === fileToDelete.id) {
        setSelectedDatasetId(null);
        setSelectedDatasetName(null);
        localStorage.removeItem('insight_ai_active_dataset_id');
        localStorage.removeItem('insight_ai_active_dataset_name');
      }

      success('File Deleted', `"${fileToDelete.filename}" removed from storage and database.`);
      setFileToDelete(null);
    } catch (err: any) {
      error('Deletion Failed', `Could not delete file: ${err.message}`);
    } finally {
      setIsDeletingFile(false);
    }
  };

  const handleSelectDataset = (fileItem: StorageFileItem) => {
    if (fileItem.category !== 'dataset') {
      warning('Selection Notice', 'Only structured tabular datasets can be selected for analytics.');
      return;
    }

    setSelectedDatasetId(fileItem.id);
    setSelectedDatasetName(fileItem.filename);
    localStorage.setItem('insight_ai_active_dataset_id', fileItem.id);
    localStorage.setItem('insight_ai_active_dataset_name', fileItem.filename);

    success(
      'Dataset Selected',
      `"${fileItem.filename}" is now set as the active dataset for analytics and AI queries.`
    );
  };

  const handleClearSelectedDataset = () => {
    setSelectedDatasetId(null);
    setSelectedDatasetName(null);
    localStorage.removeItem('insight_ai_active_dataset_id');
    localStorage.removeItem('insight_ai_active_dataset_name');
    info('Dataset Selection Cleared', 'No active dataset selected.');
  };

  const formatFileSize = (bytes: number): string => {
    if (!bytes || bytes === 0) return '—';
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
    if (bytes >= 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return bytes + ' B';
  };

  const formatDate = (dateStr: string): string => {
    try {
      const normalized =
        dateStr && !/[Zz]|[+-]\d{2}:?\d{2}$/.test(dateStr) ? `${dateStr}Z` : dateStr;
      const d = new Date(normalized);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  // Filtered files
  const filteredFiles = filesList.filter((item) => {
    const matchesSearch = item.filename.toLowerCase().includes(searchFilter.toLowerCase());
    const matchesCategory = categoryFilter === 'all' || item.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            File Upload & Preview Hub
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Securely upload CSV, XLSX, PDF, DOCX, and TXT files with safe schema parsing and text intelligence.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-mono px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <Database className="w-3.5 h-3.5 text-blue-500" />
            <span>Private Supabase Storage • 20 MB Limit</span>
          </span>
        </div>
      </div>

      {/* Active Selected Dataset Banner */}
      {selectedDatasetId && selectedDatasetName && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 border border-blue-200 dark:border-blue-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-600 text-white shadow-sm">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  Active Dataset Selected
                </span>
                <span className="px-2 py-0.2 rounded-full text-[10px] font-mono bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300">
                  Ready for Analytics
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono">
                {selectedDatasetName}
              </h3>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/analytics')}
              className="bg-white dark:bg-slate-900"
            >
              <Layers className="w-3.5 h-3.5 mr-1.5 text-blue-500" />
              Analytics
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/forecasting')}
              className="bg-white dark:bg-slate-900"
            >
              <TrendingUp className="w-3.5 h-3.5 mr-1.5 text-emerald-500" />
              Forecast
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/reports')}
              className="bg-white dark:bg-slate-900"
            >
              <ReportIcon className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
              PDF Report
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/assistant')}
              className="bg-white dark:bg-slate-900"
            >
              <Bot className="w-3.5 h-3.5 mr-1.5 text-purple-500" />
              Ask AI
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleClearSelectedDataset}
              className="text-xs text-slate-500 hover:text-slate-700"
            >
              Deselect
            </Button>
          </div>
        </div>
      )}

      {/* Drag & Drop Upload Zone */}
      <Card
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`border-2 border-dashed transition-all duration-300 text-center py-10 px-6 cursor-pointer group hover-lift ${
          isDragging
            ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-900/25 scale-[1.01] shadow-lg animate-pulse-glow'
            : 'border-slate-300 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 bg-white dark:bg-slate-900/60'
        }`}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".csv,.xlsx,.xls,.pdf,.docx,.txt"
          onChange={handleFileInputChange}
          className="hidden"
        />
        <div className="max-w-lg mx-auto space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-xs transition-transform duration-300 group-hover:scale-110 group-hover:-translate-y-1">
            <UploadCloud className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Drag & Drop your files here, or{' '}
              <span className="text-blue-600 dark:text-blue-400 underline font-medium">browse files</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              Supported file types: CSV, Microsoft Excel (.xlsx), PDF, Word (.docx), and plain text (.txt). Max file size limit: 20 MB.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-mono font-medium transition-transform duration-200 hover:scale-105">
              .CSV
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-mono font-medium transition-transform duration-200 hover:scale-105">
              .XLSX
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-mono font-medium transition-transform duration-200 hover:scale-105">
              .PDF
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-mono font-medium transition-transform duration-200 hover:scale-105">
              .DOCX
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-mono font-medium transition-transform duration-200 hover:scale-105">
              .TXT
            </span>
          </div>

          <div className="pt-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="cursor-pointer"
            >
              <UploadCloud className="w-4 h-4 mr-1.5" />
              Browse Files
            </Button>
          </div>
        </div>
      </Card>

      {/* Active Upload Queue (Live Progress Bars) */}
      {activeUploads.length > 0 && (
        <Card className="space-y-4">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-blue-500 animate-spin" />
                  <span>Upload & Ingestion Pipeline</span>
                </CardTitle>
                <CardDescription>
                  Streaming to private Supabase Storage and verifying schema without executing code
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveUploads([])}
                className="text-xs text-slate-500"
              >
                Clear Queue
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {activeUploads.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                    {item.category === 'dataset' ? (
                      <FileSpreadsheet className="w-4 h-4 text-blue-500 shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
                    )}
                    <span className="font-mono break-all">{item.name}</span>
                    <span className="text-slate-400 font-mono font-normal">
                      ({formatFileSize(item.size)})
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {item.status === 'completed' && (
                      <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium text-xs">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Complete
                      </span>
                    )}

                    {item.status === 'uploading' && (
                      <span className="text-blue-600 dark:text-blue-400 font-mono font-semibold">
                        {item.progress}%
                      </span>
                    )}

                    {item.status === 'parsing' && (
                      <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                        Parsing...
                      </span>
                    )}

                    {item.status === 'error' && (
                      <span className="text-rose-600 dark:text-rose-400 flex items-center gap-1 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5" /> Error
                      </span>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      item.status === 'completed'
                        ? 'bg-emerald-500'
                        : item.status === 'error'
                        ? 'bg-rose-500'
                        : 'bg-blue-600'
                    }`}
                    style={{ width: `${item.progress}%` }}
                  />
                </div>

                {/* Error message or Preview quick action */}
                {item.status === 'error' && item.errorMessage && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                    {item.errorMessage}
                  </p>
                )}

                {item.status === 'completed' && item.preview && (
                  <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
                    <span>
                      {item.category === 'dataset'
                        ? `Extracted ${(item.preview as any).total_rows} rows × ${(item.preview as any).total_columns} columns`
                        : `Extracted ${(item.preview as any).character_count} characters`}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Recent Uploads Table */}
      <div className="space-y-4 animate-fade-in-up stagger-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span>Recent Uploads & Files Catalog</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono">
                {filteredFiles.length}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Files stored in private Supabase Storage with metadata in PostgreSQL.
            </p>
          </div>

          {/* Filters & Actions */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search files..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as any)}
              className="py-1.5 px-3 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 focus:outline-none"
            >
              <option value="all">All Files</option>
              <option value="dataset">Datasets (CSV / XLSX)</option>
              <option value="document">Documents (PDF / DOCX / TXT)</option>
            </select>

            <Button
              variant="outline"
              size="sm"
              onClick={fetchUserFiles}
              disabled={isLoadingFiles}
              title="Refresh Files"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {filteredFiles.length === 0 ? (
          <EmptyState
            title="No uploaded files found"
            description="Upload your CSV, XLSX, PDF, DOCX, or TXT files above to inspect schemas and extract intelligence."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14 text-center">Select</TableHead>
                <TableHead>File Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Rows / Pages</TableHead>
                <TableHead>File Size</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Uploaded At</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredFiles.map((item) => {
                const isSelected = selectedDatasetId === item.id;
                const isDataset = item.category === 'dataset';

                return (
                  <TableRow
                    key={item.id}
                    className={isSelected ? 'bg-blue-50/30 dark:bg-blue-950/20' : ''}
                  >
                    {/* Dataset Selection Radio / Check */}
                    <TableCell className="w-14 text-center">
                      {isDataset ? (
                        <button
                          type="button"
                          onClick={() => handleSelectDataset(item)}
                          title={isSelected ? 'Active Dataset' : 'Select for Analysis'}
                          className={`w-5 h-5 mx-auto rounded-full border inline-flex items-center justify-center transition-all cursor-pointer ${
                            isSelected
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-300 dark:border-slate-600 hover:border-blue-500'
                          }`}
                        >
                          {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                        </button>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-700 text-xs">—</span>
                      )}
                    </TableCell>

                    {/* File Name & Type Icon */}
                    <TableCell className="font-medium text-slate-900 dark:text-slate-100 max-w-[200px] xl:max-w-[260px]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`p-1.5 rounded-lg shrink-0 ${
                            isDataset
                              ? 'bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400'
                              : 'bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400'
                          }`}
                        >
                          {isDataset ? (
                            <FileSpreadsheet className="w-4 h-4" />
                          ) : (
                            <FileText className="w-4 h-4" />
                          )}
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span
                            className="font-mono text-xs font-semibold truncate block"
                            title={item.filename}
                          >
                            {item.filename}
                          </span>
                          {isSelected && (
                            <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1 shrink-0">
                              ● Active Analysis Dataset
                            </span>
                          )}
                        </div>
                      </div>
                    </TableCell>

                    {/* File Type Pill */}
                    <TableCell>
                      <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        {item.file_type}
                      </span>
                    </TableCell>

                    {/* Category */}
                    <TableCell className="text-xs text-slate-500 capitalize">
                      {item.category}
                    </TableCell>

                    {/* Dimensions / Pages */}
                    <TableCell className="font-mono text-xs text-slate-600 dark:text-slate-300">
                      {isDataset && item.row_count !== null && item.row_count !== undefined ? (
                        <span>
                          {item.row_count.toLocaleString()} rows × {item.column_count || 0} cols
                        </span>
                      ) : (
                        <span className="text-slate-400">Document</span>
                      )}
                    </TableCell>

                    {/* Size */}
                    <TableCell className="text-xs font-mono text-slate-500">
                      {formatFileSize(item.file_size)}
                    </TableCell>

                    {/* Status Badge */}
                    <TableCell>
                      <StatusBadge status={item.status} />
                    </TableCell>

                    {/* Upload Date */}
                    <TableCell className="text-xs text-slate-500 whitespace-nowrap">
                      {formatDate(item.created_at)}
                    </TableCell>

                    {/* Actions: Preview, Download, Delete */}
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleOpenPreview(item)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors cursor-pointer"
                          title="Preview File"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => handleDownloadFile(item)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors cursor-pointer"
                          title="Download File"
                        >
                          <Download className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => handleDeleteFile(item)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                          title="Delete File"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>

      {/* File Preview Modal */}
      <FilePreviewModal
        isOpen={previewModalOpen}
        onClose={() => setPreviewModalOpen(false)}
        fileItem={previewFileItem}
        previewData={previewData}
        isLoading={isPreviewLoading}
        isSelectedDataset={previewFileItem?.id === selectedDatasetId}
        onSelectDataset={handleSelectDataset}
        onDownload={handleDownloadFile}
      />

      {/* Delete Confirmation Modal */}
      {fileToDelete && (
        <Modal
          isOpen={true}
          onClose={() => {
            if (!isDeletingFile) setFileToDelete(null);
          }}
          title="Delete File Permanently"
          description={`Are you sure you want to permanently delete "${fileToDelete.filename}"?`}
          maxWidth="md"
        >
          <div className="flex items-center justify-end gap-2.5 pt-4">
            <Button
              variant="secondary"
              size="sm"
              disabled={isDeletingFile}
              onClick={() => setFileToDelete(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={isDeletingFile}
              isLoading={isDeletingFile}
              onClick={handleConfirmDelete}
            >
              Delete Permanently
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
};
