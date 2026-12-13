import React, { useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  AlertTriangle,
  Download,
  Copy,
  Check,
  Database,
  Hash,
  Columns,
  Eye,
  FileCheck,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { StatusBadge } from '../common/StatusBadge';
import { useToast } from '../../context/ToastContext';
import type { StorageFileItem, FilePreviewUnion, DatasetPreviewData, DocumentPreviewData } from '../../services/api';

interface FilePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  fileItem: StorageFileItem | null;
  previewData: FilePreviewUnion | null;
  isLoading: boolean;
  isSelectedDataset?: boolean;
  onSelectDataset?: (file: StorageFileItem) => void;
  onDownload?: (file: StorageFileItem) => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  isOpen,
  onClose,
  fileItem,
  previewData,
  isLoading,
  isSelectedDataset = false,
  onSelectDataset,
  onDownload,
}) => {
  const { success } = useToast();
  const [copied, setCopied] = useState(false);

  if (!isOpen || !fileItem) return null;

  const isDataset = previewData?.category === 'dataset' || fileItem.category === 'dataset';
  const datasetPreview = previewData && previewData.category === 'dataset' ? (previewData as DatasetPreviewData) : null;
  const documentPreview = previewData && previewData.category === 'document' ? (previewData as DocumentPreviewData) : null;

  const handleCopyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    success('Text Copied', 'Extracted document preview text copied to clipboard.');
    setTimeout(() => setCopied(false), 2000);
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
    if (bytes >= 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return bytes + ' B';
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title=""
      maxWidth={isDataset ? '6xl' : '4xl'}
      footer={
        <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300 font-medium flex items-center gap-2 truncate max-w-full sm:max-w-md">
            <span className="font-mono text-[11px] truncate text-slate-600 dark:text-slate-300" title={fileItem.storage_path}>
              {fileItem.storage_path}
            </span>
            <span className="text-slate-400 dark:text-slate-500">•</span>
            <span className="shrink-0 text-slate-500 dark:text-slate-400 font-semibold">{formatFileSize(fileItem.file_size)}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isDataset && onSelectDataset && (
              <Button
                variant={isSelectedDataset ? 'secondary' : 'primary'}
                size="sm"
                onClick={() => {
                  onSelectDataset(fileItem);
                }}
                className={isSelectedDataset ? 'border-blue-500 text-blue-600 dark:text-blue-400' : ''}
              >
                <Database className="w-3.5 h-3.5 mr-1.5" />
                {isSelectedDataset ? 'Selected for Analytics' : 'Select for Analytics'}
              </Button>
            )}

            {onDownload && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onDownload(fileItem)}
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Download
              </Button>
            )}

            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Modal Custom Header Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800 pr-10 sm:pr-12">
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-xl ${
              isDataset
                ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
                : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400'
            }`}>
              {isDataset ? <FileSpreadsheet className="w-6 h-6" /> : <FileText className="w-6 h-6" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-mono break-all">
                  {fileItem.filename}
                </h3>
                <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {fileItem.file_type}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isDataset ? 'Structured Tabular Dataset' : 'Unstructured Document Intelligence Extraction'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <StatusBadge status={fileItem.status} />
          </div>
        </div>

        {/* Loading Spinner */}
        {isLoading && (
          <div className="py-16 text-center space-y-3">
            <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              Retrieving and parsing file from Supabase Storage...
            </p>
            <p className="text-xs text-slate-400">
              Generating safe preview without executing embedded content.
            </p>
          </div>
        )}

        {/* STRUCTURED DATASET PREVIEW */}
        {!isLoading && isDataset && datasetPreview && (
          <div className="space-y-5">
            {/* Dataset Metadata Metrics Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Hash className="w-3.5 h-3.5 text-blue-500" />
                  <span>Total Rows</span>
                </div>
                <div className="mt-1 text-xl font-bold font-mono text-slate-900 dark:text-slate-100">
                  {datasetPreview.total_rows.toLocaleString()}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Columns className="w-3.5 h-3.5 text-blue-500" />
                  <span>Total Columns</span>
                </div>
                <div className="mt-1 text-xl font-bold font-mono text-slate-900 dark:text-slate-100">
                  {datasetPreview.total_columns}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Eye className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Preview Rows</span>
                </div>
                <div className="mt-1 text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {datasetPreview.preview_rows.length} rows
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <FileCheck className="w-3.5 h-3.5 text-purple-500" />
                  <span>File Format</span>
                </div>
                <div className="mt-1 text-xl font-bold font-mono uppercase text-slate-900 dark:text-slate-100">
                  {datasetPreview.file_type}
                </div>
              </div>
            </div>

            {/* Column Names & Inferred Data Types */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>Column Names & Inferred Data Types ({datasetPreview.column_names.length}):</span>
                <span className="text-[11px] text-slate-400 font-normal">Pandas engine schema</span>
              </div>
              <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-700/60">
                {datasetPreview.column_names.map((col) => {
                  const dtype = datasetPreview.data_types[col] || 'unknown';
                  return (
                    <div
                      key={col}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs shadow-2xs"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200 font-mono">{col}</span>
                      <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900">
                        {dtype}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* First 20 Rows Formatted Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>Tabular Data Sample (Showing First {datasetPreview.preview_rows.length} Rows):</span>
                <span className="text-[11px] text-slate-500">Horizontal scroll enabled</span>
              </div>

              <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden max-h-96 overflow-y-auto">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800/80 sticky top-0 z-10 shadow-2xs">
                      <tr>
                        <th className="py-2.5 px-3 border-b border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-400 font-bold text-center w-12">
                          #
                        </th>
                        {datasetPreview.column_names.map((col) => (
                          <th
                            key={col}
                            className="py-2.5 px-3 border-b border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 font-mono whitespace-nowrap"
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                      {datasetPreview.preview_rows.map((row, idx) => (
                        <tr
                          key={idx}
                          className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-colors"
                        >
                          <td className="py-2 px-3 text-slate-400 text-center font-mono text-[11px] bg-slate-50/50 dark:bg-slate-800/30">
                            {idx + 1}
                          </td>
                          {datasetPreview.column_names.map((col) => {
                            const val = row[col];
                            return (
                              <td
                                key={col}
                                className="py-2 px-3 whitespace-nowrap text-slate-800 dark:text-slate-200"
                              >
                                {val === null || val === undefined ? (
                                  <span className="text-slate-400 italic font-sans text-[11px]">null</span>
                                ) : typeof val === 'boolean' ? (
                                  <span className={val ? 'text-emerald-600 font-semibold' : 'text-slate-400'}>
                                    {String(val)}
                                  </span>
                                ) : (
                                  String(val)
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* UNSTRUCTURED DOCUMENT PREVIEW */}
        {!isLoading && !isDataset && documentPreview && (
          <div className="space-y-5">
            {/* Document Metrics Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span>Page Count</span>
                </div>
                <div className="mt-1 text-xl font-bold font-mono text-slate-900 dark:text-slate-100">
                  {documentPreview.page_count !== null ? `${documentPreview.page_count} page(s)` : 'Reflowable'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span>Word Count</span>
                </div>
                <div className="mt-1 text-xl font-bold font-mono text-slate-900 dark:text-slate-100">
                  {documentPreview.word_count.toLocaleString()}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span>Characters</span>
                </div>
                <div className="mt-1 text-xl font-bold font-mono text-slate-900 dark:text-slate-100">
                  {documentPreview.character_count.toLocaleString()}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span>Processing Status</span>
                </div>
                <div className="mt-1">
                  <StatusBadge status={documentPreview.processing_status} />
                </div>
              </div>
            </div>

            {/* SCANNED PDF / OCR WARNING BANNER */}
            {documentPreview.needs_ocr && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h4 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                    Scanned Document Detected — OCR Processing Required
                  </h4>
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    {documentPreview.ocr_message ||
                      'This document contains scanned image pages without selectable text streams. Optical Character Recognition (OCR) is required to index text contents.'}
                  </p>
                </div>
              </div>
            )}

            {/* Extracted Text Viewer */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Extracted Text Preview:
                </span>
                <button
                  onClick={() => handleCopyText(documentPreview.extracted_text)}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Text</span>
                    </>
                  )}
                </button>
              </div>

              <div className="p-4 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs leading-relaxed max-h-96 overflow-y-auto whitespace-pre-wrap selection:bg-blue-600 selection:text-white border border-slate-800">
                {documentPreview.extracted_text || '[No text extracted]'}
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
