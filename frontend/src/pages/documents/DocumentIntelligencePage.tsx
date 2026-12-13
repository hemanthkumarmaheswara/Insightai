import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Search,
  Sparkles,
  Upload,
  Trash2,
  RefreshCw,
  Eye,
  CheckCircle2,
  AlertTriangle,
  FileQuestion,
  Database,
  Layers,
  Info,
  Send,
  Loader2,
  FileCheck,
  CheckSquare,
  Square,
  ShieldCheck,
} from 'lucide-react';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '../../components/common/Table';
import { Modal } from '../../components/common/Modal';
import { MarkdownRenderer } from '../../components/common/MarkdownRenderer';
import { useToast } from '../../context/ToastContext';
import {
  apiService,
  type DocumentItemRecord,
  type DocumentQueryResponse,
  type DocumentMetricsResponse,
} from '../../services/api';

export const DocumentIntelligencePage: React.FC = () => {
  const { info, success, error: toastError } = useToast();

  // State
  const [documents, setDocuments] = useState<DocumentItemRecord[]>([]);
  const [metrics, setMetrics] = useState<DocumentMetricsResponse>({
    total_documents: 0,
    total_chunks: 0,
    embedding_model: 'models/gemini-embedding-001',
    persist_directory: './data/chroma_db',
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  // RAG Chat State
  const [chatQuery, setChatQuery] = useState<string>('');
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [queryResponse, setQueryResponse] = useState<DocumentQueryResponse | null>(null);
  const [expandedCitationIdx, setExpandedCitationIdx] = useState<number | null>(null);

  // Upload Modal State
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Inspect Modal State
  const [inspectDoc, setInspectDoc] = useState<DocumentItemRecord | null>(null);

  // Delete Modal State
  const [deleteDoc, setDeleteDoc] = useState<DocumentItemRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Re-indexing State tracking
  const [reindexingDocId, setReindexingDocId] = useState<string | null>(null);

  // Fetch documents and vector metrics
  const fetchDocumentsAndMetrics = async () => {
    try {
      setLoading(true);
      const [docsRes, metricsRes] = await Promise.allSettled([
        apiService.getDocuments(),
        apiService.getDocumentMetrics(),
      ]);

      if (docsRes.status === 'fulfilled') {
        setDocuments(docsRes.value.documents);
      }
      if (metricsRes.status === 'fulfilled') {
        setMetrics(metricsRes.value);
      }
    } catch (err: any) {
      console.error('Failed to fetch documents and metrics:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocumentsAndMetrics();
  }, []);

  // Filtered document list based on search box
  const filteredDocuments = documents.filter((doc) =>
    doc.filename.toLowerCase().includes(searchFilter.toLowerCase())
  );

  // Checkbox selection
  const handleToggleSelectDoc = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((dId) => dId !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedDocIds.length === filteredDocuments.length) {
      setSelectedDocIds([]);
    } else {
      setSelectedDocIds(filteredDocuments.map((d) => d.id));
    }
  };

  // Upload Handler
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      toastError('Missing File', 'Please select a PDF, DOCX, or TXT file to upload.');
      return;
    }

    try {
      setIsUploading(true);
      const newDoc = await apiService.uploadDocument(uploadFile);
      success(
        'Document Ingested & Vectorized',
        `Successfully indexed "${newDoc.filename}" into ChromaDB (${newDoc.chunk_count} vector chunks).`
      );
      setIsUploadModalOpen(false);
      setUploadFile(null);
      await fetchDocumentsAndMetrics();
    } catch (err: any) {
      toastError('Upload Failed', err?.message || 'Could not process document.');
    } finally {
      setIsUploading(false);
    }
  };

  // Re-index Handler
  const handleReindex = async (doc: DocumentItemRecord) => {
    try {
      setReindexingDocId(doc.id);
      info('Re-indexing Vector Store', `Re-extracting and embedding "${doc.filename}"...`);
      const updated = await apiService.reindexDocument(doc.id);
      success(
        'Re-indexing Complete',
        `Refreshed vector embeddings for "${updated.filename}" (${updated.chunk_count} chunks).`
      );
      await fetchDocumentsAndMetrics();
    } catch (err: any) {
      toastError('Re-indexing Failed', err?.message || 'Could not re-index document.');
    } finally {
      setReindexingDocId(null);
    }
  };

  // Delete Handler
  const handleDeleteConfirm = async () => {
    if (!deleteDoc) return;
    try {
      setIsDeleting(true);
      await apiService.deleteDocument(deleteDoc.id);
      success('Document Deleted', `Removed "${deleteDoc.filename}" from database and ChromaDB.`);
      setSelectedDocIds((prev) => prev.filter((id) => id !== deleteDoc.id));
      setDeleteDoc(null);
      await fetchDocumentsAndMetrics();
    } catch (err: any) {
      toastError('Deletion Failed', err?.message || 'Could not delete document.');
    } finally {
      setIsDeleting(false);
    }
  };

  // RAG Semantic Query Handler
  const handleExecuteRAGQuery = async (queryText?: string) => {
    const q = (queryText || chatQuery).trim();
    if (!q) {
      toastError('Empty Query', 'Please enter a question to ask your documents.');
      return;
    }

    try {
      setChatLoading(true);
      setChatQuery(q);
      const res = await apiService.queryDocuments({
        query: q,
        document_ids: selectedDocIds.length > 0 ? selectedDocIds : null,
        top_k: 5,
      });
      setQueryResponse(res);
      setExpandedCitationIdx(null);
      if (res.insufficient_evidence) {
        info('Insufficient Evidence', 'No sufficiently relevant passages were found to answer this question.');
      } else {
        success('Answer Grounded', `Retrieved ${res.retrieved_chunk_count} chunk(s) across ${res.used_documents.length} document(s).`);
      }
    } catch (err: any) {
      toastError('RAG Query Failed', err?.message || 'Semantic search encountered an error.');
    } finally {
      setChatLoading(false);
    }
  };

  // Format file size helper
  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  // Icon for format
  const getFormatIcon = (ext: string) => {
    const lower = ext.toLowerCase();
    if (lower === 'pdf') return <FileText className="w-4 h-4 text-rose-500" />;
    if (lower === 'docx') return <FileText className="w-4 h-4 text-blue-500" />;
    return <FileText className="w-4 h-4 text-amber-500" />;
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Document Intelligence & Semantic RAG
            </h1>
            <span className="px-2.5 py-0.5 text-[10px] uppercase font-bold tracking-wider rounded-md bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
              ChromaDB + Gemini
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Unstructured PDF, DOCX, and TXT parsing, persistent vector indexing, and grounded multi-document question answering with citations.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={fetchDocumentsAndMetrics}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
          >
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsUploadModalOpen(true)}
            leftIcon={<Upload className="w-3.5 h-3.5" />}
          >
            Upload Document
          </Button>
        </div>
      </div>

      {/* Vector Store Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-fade-in-up stagger-1">
        <Card className="p-4 space-y-1 bg-gradient-to-br from-purple-50/50 to-indigo-50/50 dark:from-slate-900 dark:to-slate-800/80 border-purple-200/60 dark:border-slate-800 card-surface-hover">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Total Vector Chunks</span>
            <Layers className="w-4 h-4 text-purple-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            {metrics.total_chunks.toLocaleString()}
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> Tenant-isolated vector store
          </div>
        </Card>

        <Card className="p-4 space-y-1 card-surface-hover">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Indexed Documents</span>
            <FileCheck className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            {documents.length}
          </div>
          <div className="text-[11px] text-slate-500">
            PDF, DOCX, and TXT files
          </div>
        </Card>

        <Card className="p-4 space-y-1 card-surface-hover">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Embedding Model</span>
            <Sparkles className="w-4 h-4 text-cyan-500" />
          </div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100 font-mono truncate">
            {metrics.embedding_model.replace('models/', '')}
          </div>
          <div className="text-[11px] text-slate-500">
            Dense semantic vectors
          </div>
        </Card>

        <Card className="p-4 space-y-1 card-surface-hover">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Vector Storage</span>
            <Database className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100 font-mono truncate pt-1">
            {metrics.persist_directory}
          </div>
          <div className="text-[11px] text-slate-500 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-emerald-500" /> Persistent ChromaDB
          </div>
        </Card>
      </div>

      {/* Semantic RAG Document Chat Assistant Section */}
      <Card className="p-5 space-y-5 border-blue-200/60 dark:border-slate-800 bg-gradient-to-b from-blue-50/30 to-transparent dark:from-slate-900/60 animate-fade-in-up stagger-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                Grounded Document Question Answering (RAG)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Retrieves verified chunk passages and answers strictly using document evidence with inline citations.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs px-2.5 py-1 rounded-full bg-blue-100/70 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-medium">
              {selectedDocIds.length > 0
                ? `Targeting ${selectedDocIds.length} Selected Document(s)`
                : 'Targeting All Documents'}
            </span>
          </div>
        </div>

        {/* Suggestion Prompt Chips */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 flex items-center gap-1">
            <Info className="w-3 h-3" /> Quick Prompts:
          </span>
          {[
            'Summarize key conclusions and strategic recommendations',
            'What are the compliance, liability, and termination clauses?',
            'List all financial numbers, margins, and key performance metrics',
          ].map((promptText, idx) => (
            <button
              key={idx}
              onClick={() => handleExecuteRAGQuery(promptText)}
              className="text-xs px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-400 dark:hover:border-blue-500 transition-colors"
            >
              {promptText}
            </button>
          ))}
        </div>

        {/* Query Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleExecuteRAGQuery();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Ask a question across your documents (e.g. 'What is the net revenue in Q3?')"
              value={chatQuery}
              onChange={(e) => setChatQuery(e.target.value)}
              disabled={chatLoading}
              className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
          <Button
            type="submit"
            size="md"
            disabled={chatLoading || !chatQuery.trim()}
            leftIcon={chatLoading ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Send className="w-4 h-4 text-white" />}
          >
            {chatLoading ? 'Retrieving Chunks...' : 'Ask Documents'}
          </Button>
        </form>

        {/* Loading State Animation */}
        {chatLoading && (
          <div className="p-4 rounded-xl bg-blue-50/50 dark:bg-slate-900/50 border border-blue-200/50 dark:border-slate-800 flex items-center gap-3 animate-pulse">
            <Loader2 className="w-5 h-5 text-blue-500 animate-spin" />
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Searching ChromaDB vector collection and synthesizing grounded answer using Google Gemini...
            </div>
          </div>
        )}

        {/* Grounded RAG Answer Display */}
        {queryResponse && !chatLoading && (
          <div className="space-y-4 pt-2">
            {/* Insufficient Evidence Warning Banner */}
            {queryResponse.insufficient_evidence && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                    Insufficient Evidence in Document Store
                  </div>
                  <div className="text-xs text-amber-700 dark:text-amber-400">
                    The uploaded documents did not contain sufficiently similar passages to ground a factual answer without hallucinating.
                  </div>
                </div>
              </div>
            )}

            {/* Answer Card */}
            <div className="p-5 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700/60 pb-3">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                    Grounded Response
                  </span>
                  <span className="text-xs text-slate-400">
                    Derived from {queryResponse.used_documents.length} document(s) &bull; {queryResponse.retrieved_chunk_count} chunk(s)
                  </span>
                </div>
              </div>

              <div className="prose prose-sm dark:prose-invert max-w-none">
                <MarkdownRenderer content={queryResponse.answer} />
              </div>

              {/* Citations & Source References */}
              {queryResponse.citations && queryResponse.citations.length > 0 && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-700/60 space-y-3">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <FileCheck className="w-3.5 h-3.5 text-purple-500" />
                    Verified Document Citations ({queryResponse.citations.length}):
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {queryResponse.citations.map((cite, cIdx) => {
                      const isExpanded = expandedCitationIdx === cIdx;
                      return (
                        <div
                          key={cIdx}
                          onClick={() => setExpandedCitationIdx(isExpanded ? null : cIdx)}
                          className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/80 hover:border-purple-300 dark:hover:border-purple-700 cursor-pointer transition-all space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200 truncate">
                              <FileText className="w-3.5 h-3.5 text-purple-500 flex-shrink-0" />
                              <span className="truncate">{cite.filename}</span>
                            </div>
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 font-mono">
                              Page {cite.page || 1}
                            </span>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>Chunk #{cite.chunk_index + 1}</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                              {Math.round(cite.relevance_score * 100)}% relevance
                            </span>
                          </div>

                          {/* Excerpt preview */}
                          <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 italic pt-1">
                            "{cite.excerpt}"
                          </p>

                          {isExpanded && (
                            <div className="text-xs text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-200 dark:border-slate-700 font-mono text-[11px] bg-slate-100/60 dark:bg-slate-950/40 p-2 rounded">
                              {cite.excerpt}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Document Library Catalog */}
      <div className="space-y-4 animate-fade-in-up stagger-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Document Catalog ({documents.length})
            </h2>
            {selectedDocIds.length > 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 font-medium">
                {selectedDocIds.length} selected for query
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {/* Filter Search */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Filter catalog..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            {selectedDocIds.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedDocIds([])}
                className="text-xs"
              >
                Clear Selection
              </Button>
            )}
          </div>
        </div>

        {/* Empty Catalog State */}
        {documents.length === 0 && !loading && (
          <Card className="p-8 text-center space-y-4 border-dashed border-2 border-slate-200 dark:border-slate-800">
            <div className="w-12 h-12 mx-auto rounded-full bg-purple-50 dark:bg-purple-950/50 flex items-center justify-center text-purple-600 dark:text-purple-400">
              <FileQuestion className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No documents uploaded yet
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Upload PDF, DOCX, or TXT documents to extract text, create vector embeddings in ChromaDB, and enable semantic RAG chat.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setIsUploadModalOpen(true)}
              leftIcon={<Upload className="w-3.5 h-3.5" />}
            >
              Upload Document
            </Button>
          </Card>
        )}

        {/* Document Table */}
        {documents.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <button
                    onClick={handleSelectAll}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {selectedDocIds.length === filteredDocuments.length && filteredDocuments.length > 0 ? (
                      <CheckSquare className="w-4 h-4 text-blue-600" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </TableHead>
                <TableHead>Document Title</TableHead>
                <TableHead>Format</TableHead>
                <TableHead>Vectors / Chunks</TableHead>
                <TableHead>Indexing Status</TableHead>
                <TableHead>Date Added</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredDocuments.map((doc) => {
                const isSelected = selectedDocIds.includes(doc.id);
                const isReindexing = reindexingDocId === doc.id;

                return (
                  <TableRow
                    key={doc.id}
                    className={isSelected ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''}
                  >
                    {/* Checkbox */}
                    <TableCell className="w-10">
                      <button
                        onClick={() => handleToggleSelectDoc(doc.id)}
                        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-blue-600" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </TableCell>

                    {/* Document Title */}
                    <TableCell className="font-medium text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-2">
                        {getFormatIcon(doc.file_type)}
                        <span className="truncate max-w-xs sm:max-w-md">{doc.filename}</span>
                      </div>
                    </TableCell>

                    {/* Format */}
                    <TableCell className="uppercase font-mono text-xs text-slate-500">
                      {doc.file_type}
                    </TableCell>

                    {/* Vectors / Chunks */}
                    <TableCell className="text-xs font-mono">
                      {doc.chunk_count > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                          {doc.chunk_count} chunk(s)
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleReindex(doc)}
                          disabled={isReindexing}
                          className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-medium hover:bg-amber-200 dark:hover:bg-amber-900/60 transition-colors flex items-center gap-1"
                          title="Click to vectorize this document into ChromaDB"
                        >
                          <RefreshCw className={`w-3 h-3 ${isReindexing ? 'animate-spin' : ''}`} />
                          <span>0 chunks &bull; Index Now</span>
                        </button>
                      )}
                    </TableCell>

                    {/* Status */}
                    <TableCell>
                      <StatusBadge status={doc.indexing_status === 'ocr_required' ? 'failed' : doc.indexing_status} />
                    </TableCell>

                    {/* Date */}
                    <TableCell className="text-xs text-slate-500">
                      {new Date(doc.created_at).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setInspectDoc(doc)}
                          title="Inspect Metadata"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-500" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleReindex(doc)}
                          disabled={isReindexing}
                          title="Re-index Vector Chunks"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 text-blue-500 ${isReindexing ? 'animate-spin' : ''}`} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteDoc(doc)}
                          title="Delete Document"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Upload Document Modal */}
      <Modal
        isOpen={isUploadModalOpen}
        onClose={() => {
          if (!isUploading) {
            setIsUploadModalOpen(false);
            setUploadFile(null);
          }
        }}
        title="Upload & Vectorize Document"
        description="Ingest PDF, DOCX, or TXT documents. Text is automatically chunked, embedded with Google Gemini, and indexed into persistent ChromaDB."
        maxWidth="lg"
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4 pt-2">
          {/* Dropzone */}
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-purple-400 dark:hover:border-purple-500 rounded-xl p-8 text-center cursor-pointer transition-colors space-y-3"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  setUploadFile(e.target.files[0]);
                }
              }}
            />

            <div className="w-12 h-12 mx-auto rounded-full bg-purple-50 dark:bg-purple-950/50 flex items-center justify-center text-purple-600 dark:text-purple-400">
              <Upload className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {uploadFile ? uploadFile.name : 'Click or drag document to upload'}
              </div>
              <div className="text-xs text-slate-500">
                Supports PDF, DOCX, and TXT files up to 20 MB
              </div>
            </div>

            {uploadFile && (
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-xs font-mono">
                <FileCheck className="w-3.5 h-3.5" />
                {formatBytes(uploadFile.size)} &bull; {uploadFile.name.split('.').pop()?.toUpperCase()}
              </div>
            )}
          </div>

          {/* Uploading progress notification */}
          {isUploading && (
            <div className="p-3.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 flex items-center gap-3">
              <Loader2 className="w-4 h-4 text-purple-600 animate-spin flex-shrink-0" />
              <div className="text-xs text-purple-700 dark:text-purple-300">
                Parsing text, computing Google Gemini embeddings, and persisting vector chunks to ChromaDB...
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isUploading}
              onClick={() => {
                setIsUploadModalOpen(false);
                setUploadFile(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={isUploading || !uploadFile}
              leftIcon={isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            >
              {isUploading ? 'Vectorizing Document...' : 'Upload & Index'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Inspect Document Modal */}
      {inspectDoc && (
        <Modal
          isOpen={true}
          onClose={() => setInspectDoc(null)}
          title={`Document Details: ${inspectDoc.filename}`}
          description="Vector index properties, tenant isolation metadata, and persistent storage identifiers."
          maxWidth="lg"
        >
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                <span className="text-slate-400">Document ID</span>
                <div className="font-mono text-slate-800 dark:text-slate-200 truncate">{inspectDoc.id}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                <span className="text-slate-400">Format & Chunks</span>
                <div className="font-medium text-slate-800 dark:text-slate-200">
                  {inspectDoc.file_type.toUpperCase()} &bull; {inspectDoc.chunk_count} vector chunk(s)
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1 col-span-2">
                <span className="text-slate-400">Storage Path</span>
                <div className="font-mono text-slate-800 dark:text-slate-200 truncate">{inspectDoc.storage_path}</div>
              </div>
            </div>

            <div className="flex items-center justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button variant="secondary" size="sm" onClick={() => setInspectDoc(null)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Delete Confirmation Modal */}
      {deleteDoc && (
        <Modal
          isOpen={true}
          onClose={() => {
            if (!isDeleting) setDeleteDoc(null);
          }}
          title="Delete Document & Vector Embeddings"
          description={`Are you sure you want to delete "${deleteDoc.filename}"? This permanently cleans up all associated vector chunks from ChromaDB and storage.`}
          maxWidth="md"
        >
          <div className="flex items-center justify-end gap-2.5 pt-4">
            <Button
              variant="secondary"
              size="sm"
              disabled={isDeleting}
              onClick={() => setDeleteDoc(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={isDeleting}
              onClick={handleDeleteConfirm}
              leftIcon={isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            >
              {isDeleting ? 'Deleting...' : 'Permanently Delete'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
};
