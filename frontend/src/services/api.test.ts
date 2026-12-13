import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiService, apiClient } from './api';

describe('Frontend API Service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('correctly configures apiClient with default headers', () => {
    expect(apiClient.defaults.headers['Content-Type']).toBe('application/json');
    expect(apiClient.defaults.headers['Accept']).toBe('application/json');
    expect(apiClient.defaults.timeout).toBe(8000);
  });

  it('calls /health when checkRootHealth is invoked', async () => {
    const mockHealth = {
      status: 'healthy',
      app_name: 'Insight AI API',
      version: '0.1.0',
      environment: 'development',
      timestamp: '2026-10-26T12:00:00Z',
      uptime_seconds: 42.0,
    };

    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: mockHealth,
    });

    const result = await apiService.checkRootHealth();
    expect(getSpy).toHaveBeenCalledWith('/health');
    expect(result.status).toBe('healthy');
    expect(result.app_name).toBe('Insight AI API');
  });

  it('calls /api/v1/health when checkV1Health is invoked', async () => {
    const mockV1Health = {
      status: 'healthy',
      app_name: 'Insight AI API',
      version: '0.1.0',
      environment: 'development',
      timestamp: '2026-10-26T12:00:00Z',
      uptime_seconds: 42.0,
      services: {
        database: 'configured',
        gemini: 'configured',
      },
    };

    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: mockV1Health,
    });

    const result = await apiService.checkV1Health();
    expect(getSpy).toHaveBeenCalledWith('/api/v1/health');
    expect(result.services?.database).toBe('configured');
  });

  it('calls /api/v1/me when getCurrentUser is invoked', async () => {
    const mockUser = {
      id: 'f1dbaeb8-f424-464f-9fca-e596dc8595e5',
      firebase_uid: 'firebase-uid-test',
      email: 'test@insightflow-1109.firebaseapp.com',
      display_name: 'Test Analyst',
      photo_url: null,
    };

    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: mockUser,
    });

    const result = await apiService.getCurrentUser();
    expect(getSpy).toHaveBeenCalledWith('/api/v1/me');
    expect(result.firebase_uid).toBe('firebase-uid-test');
  });

  it('calls /api/v1/storage/upload with multipart form data', async () => {
    const mockUploadResponse = {
      success: true,
      message: 'File uploaded and registered successfully.',
      file: {
        id: 'file-123',
        user_id: 'user-123',
        category: 'dataset',
        filename: 'data.csv',
        storage_path: 'user-123/dataset/data.csv',
        file_type: 'csv',
        file_size: 1024,
        status: 'ready',
        row_count: 50,
        column_count: 5,
        created_at: '2026-10-27T12:00:00Z',
      },
      preview: {
        category: 'dataset',
        filename: 'data.csv',
        file_type: 'csv',
        total_rows: 50,
        total_columns: 5,
        column_names: ['id', 'name'],
        data_types: { id: 'int64', name: 'object' },
        preview_rows: [{ id: 1, name: 'Alice' }],
      },
    };

    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: mockUploadResponse,
    });

    const fakeFile = new File(['col1,col2\n1,2'], 'data.csv', { type: 'text/csv' });
    const result = await apiService.uploadFile(fakeFile, 'dataset');

    expect(postSpy).toHaveBeenCalledWith(
      '/api/v1/storage/upload',
      expect.any(FormData),
      expect.objectContaining({
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000,
      })
    );
    expect(result.success).toBe(true);
    expect(result.file.filename).toBe('data.csv');
  });

  it('calls /api/v1/storage/preview/:category/:id for file preview', async () => {
    const mockPreviewResponse = {
      success: true,
      file_id: 'file-doc-123',
      category: 'document',
      preview: {
        category: 'document',
        filename: 'report.pdf',
        file_type: 'pdf',
        extracted_text: 'Preview content from document intelligence.',
        page_count: 3,
        character_count: 42,
        word_count: 6,
        needs_ocr: false,
        ocr_message: null,
        processing_status: 'indexed',
      },
    };

    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: mockPreviewResponse,
    });

    const result = await apiService.getFilePreview('document', 'file-doc-123');
    expect(getSpy).toHaveBeenCalledWith('/api/v1/storage/preview/document/file-doc-123');
    expect(result.preview.category).toBe('document');
    expect((result.preview as any).page_count).toBe(3);
  });

  it('calls /api/v1/storage/files/:category/:id for deletion', async () => {
    const mockDeleteResponse = {
      success: true,
      message: 'File deleted from storage and metadata removed.',
      file_id: 'file-del-123',
    };

    const deleteSpy = vi.spyOn(apiClient, 'delete').mockResolvedValueOnce({
      data: mockDeleteResponse,
    });

    const result = await apiService.deleteFile('dataset', 'file-del-123');
    expect(deleteSpy).toHaveBeenCalledWith('/api/v1/storage/files/dataset/file-del-123');
    expect(result.success).toBe(true);
  });

  // ==========================================
  // Google Gemini AI Assistant Unit Tests
  // ==========================================

  it('calls /api/v1/chat/models when getChatModels is invoked', async () => {
    const mockModels = [
      { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', description: 'Next-gen', is_default: true },
      { id: 'gemini-flash-latest', name: 'Gemini Flash Latest', description: 'Low-latency', is_default: false },
    ];

    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: mockModels,
    });

    const result = await apiService.getChatModels();
    expect(getSpy).toHaveBeenCalledWith('/api/v1/chat/models');
    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('gemini-3.8-flash');
  });

  it('calls /api/v1/chat/sessions when getChatSessions is invoked', async () => {
    const mockSessions = [
      { id: 'sess-1', user_id: 'u-1', title: 'Sales Analysis', created_at: '2026-10-30T10:00:00Z' },
    ];

    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: mockSessions,
    });

    const result = await apiService.getChatSessions(0, 10);
    expect(getSpy).toHaveBeenCalledWith('/api/v1/chat/sessions', {
      params: { skip: 0, limit: 10 },
    });
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Sales Analysis');
  });

  it('calls /api/v1/chat/sessions POST when createChatSession is invoked', async () => {
    const mockCreated = {
      id: 'sess-new',
      user_id: 'u-1',
      title: 'New Chat Title',
      created_at: '2026-10-30T10:00:00Z',
    };

    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: mockCreated,
    });

    const result = await apiService.createChatSession('New Chat Title');
    expect(postSpy).toHaveBeenCalledWith('/api/v1/chat/sessions', {
      title: 'New Chat Title',
    });
    expect(result.id).toBe('sess-new');
  });

  it('calls /api/v1/chat/message when sendChatMessage is invoked with grounding', async () => {
    const mockResponse = {
      session_id: 'sess-1',
      message_id: 'msg-resp-1',
      user_message: {
        id: 'msg-u-1',
        session_id: 'sess-1',
        role: 'user',
        content: 'Calculate average revenue',
        created_at: '2026-10-30T10:00:00Z',
      },
      assistant_message: {
        id: 'msg-a-1',
        session_id: 'sess-1',
        role: 'assistant',
        content: 'The average revenue is **$124,500**.',
        created_at: '2026-10-30T10:00:01Z',
      },
      tool_calls: ['compute_verified_stats(["revenue"])'],
      suggested_actions: ['Show revenue distribution', 'Check outliers'],
      model_used: 'gemini-3.8-flash',
    };

    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: mockResponse,
    });

    const payload = {
      prompt: 'Calculate average revenue',
      session_id: 'sess-1',
      dataset_id: 'dataset-123',
      model: 'gemini-3.8-flash',
    };

    const result = await apiService.sendChatMessage(payload);
    expect(postSpy).toHaveBeenCalledWith('/api/v1/chat/message', payload, {
      timeout: 120000,
    });
    expect(result.model_used).toBe('gemini-3.8-flash');
    expect(result.tool_calls).toContain('compute_verified_stats(["revenue"])');
    expect(result.suggested_actions).toHaveLength(2);
  });
});
