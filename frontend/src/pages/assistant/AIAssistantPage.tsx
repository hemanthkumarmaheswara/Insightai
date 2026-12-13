import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Bot,
  User,
  Send,
  Sparkles,
  Terminal,
  Copy,
  Check,
  Database,
  Cpu,
  History,
  Trash2,
  Plus,
  AlertCircle,
  RefreshCw,
  FileSpreadsheet,
} from 'lucide-react';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { MarkdownRenderer } from '../../components/common/MarkdownRenderer';
import { useToast } from '../../context/ToastContext';
import {
  apiService,
  type ADKAgentInfo,
  type ChatModelInfo,
  type ChatSessionItem,
  type StorageFileItem,
} from '../../services/api';
import type { ChatMessage } from '../../types';

export const AIAssistantPage: React.FC = () => {
  const { info, error: toastError, success } = useToast();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Core Chat State
  const [inputPrompt, setInputPrompt] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [thinkingStep, setThinkingStep] = useState<string>('Analyzing query...');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [showSessionsDrawer, setShowSessionsDrawer] = useState(false);

  // Model & Dataset Grounding State
  const [models, setModels] = useState<ChatModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('gemini-flash-lite-latest');
  const [agents, setAgents] = useState<ADKAgentInfo[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('coordinator_agent');
  const [datasets, setDatasets] = useState<StorageFileItem[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');

  // Error State
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const initialWelcomeMessage: ChatMessage = {
    id: 'msg_welcome',
    sender: 'assistant',
    content:
      "### Welcome to Insight AI Copilot\n\nI am your autonomous data analytics and statistical reasoning assistant powered by **Google Gemini** and verified backend analytics engines.\n\n" +
      "I can assist you with:\n" +
      "- **Dataset-aware exploration**: Schema discovery, missing value audits, and distribution shapes\n" +
      "- **Verified statistics**: Exact means, medians, IQR bounds, and outlier counts computed via Pandas & Scipy\n" +
      "- **Correlation & Anomaly detection**: Multivariable Pearson & Spearman correlation testing\n" +
      "- **Data cleaning recommendations**: Imputation strategies and duplicate deduplication\n" +
      "- **Business impact translation**: Turning complex statistical patterns into executive strategic decisions\n\n" +
      "Select a dataset above to ground our conversation, or ask any statistical inquiry below!",
    timestamp: 'Just now',
    suggestedActions: [
      'What are the key statistical anomalies in my active dataset?',
      'Explain the difference between Pearson and Spearman correlation',
      'Recommend an automated data cleaning plan for missing values',
      'How does IQR outlier detection compare to Z-score filtering?',
    ],
  };

  const [messages, setMessages] = useState<ChatMessage[]>([initialWelcomeMessage]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isThinking]);

  // Load models, datasets, and previous sessions on mount
  useEffect(() => {
    const initializeAssistant = async () => {
      try {
        // 1. Fetch configurable Gemini models
        const modelList = await apiService.getChatModels();
        if (modelList && modelList.length > 0) {
          setModels(modelList);
          const defaultModel = modelList.find((m) => m.is_default);
          if (defaultModel) {
            setSelectedModel(defaultModel.id);
          }
        }
      } catch (err) {
        console.warn('Could not fetch Gemini models, using default registry:', err);
      }

      try {
        // 1b. Fetch Google ADK Multi-Agent Team
        const agentList = await apiService.getChatAgents();
        if (agentList && agentList.length > 0) {
          setAgents(agentList);
          const coord = agentList.find((a) => a.is_coordinator);
          if (coord) {
            setSelectedAgentId(coord.id);
          }
        }
      } catch (err) {
        console.warn('Could not fetch ADK agents, using default coordinator:', err);
      }

      try {
        // 2. Fetch user's uploaded datasets for grounding
        const datasetResp = await apiService.listFiles('dataset');
        if (datasetResp?.files) {
          setDatasets(datasetResp.files);
          if (datasetResp.files.length > 0) {
            const storedId = localStorage.getItem('insight_ai_active_dataset_id');
            const matched = datasetResp.files.find((d) => d.id === storedId);
            setSelectedDatasetId(matched ? matched.id : datasetResp.files[0].id);
          }
        }
      } catch (err) {
        console.warn('Could not fetch datasets for grounding:', err);
      }

      try {
        // 3. Fetch past conversation sessions from Supabase PostgreSQL
        const sessionList = await apiService.getChatSessions(0, 30);
        if (sessionList && sessionList.length > 0) {
          setSessions(sessionList);
        }
      } catch (err) {
        console.warn('Could not fetch past chat sessions:', err);
      }
    };

    initializeAssistant();
  }, []);

  // Switch to a previous session
  const handleSelectSession = async (sessionItem: ChatSessionItem) => {
    try {
      setIsThinking(true);
      setShowSessionsDrawer(false);
      setErrorMessage(null);
      const fullSession = await apiService.getChatSession(sessionItem.id);
      setActiveSessionId(fullSession.id);

      if (fullSession.messages && fullSession.messages.length > 0) {
        const loadedMsgs: ChatMessage[] = fullSession.messages.map((m) => ({
          id: m.id,
          sender: m.role === 'user' ? 'user' : 'assistant',
          content: m.content,
          timestamp: new Date(m.created_at).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          toolCalls: m.tool_calls,
          suggestedActions: m.suggested_actions,
        }));
        setMessages(loadedMsgs);
      } else {
        setMessages([initialWelcomeMessage]);
      }
      info('Session Switched', `Loaded conversation "${sessionItem.title}"`);
    } catch (err: any) {
      toastError('Failed to load session', err.message || 'Unable to retrieve messages.');
    } finally {
      setIsThinking(false);
    }
  };

  // Start a fresh chat session
  const handleStartNewSession = () => {
    setActiveSessionId(null);
    setMessages([initialWelcomeMessage]);
    setErrorMessage(null);
    setShowSessionsDrawer(false);
    info('New Chat', 'Started a new session. Send a message to begin.');
  };

  // Delete a chat session
  const handleDeleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiService.deleteChatSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        handleStartNewSession();
      }
      success('Session Deleted', 'Conversation history was removed.');
    } catch (err: any) {
      toastError('Delete Failed', err.message || 'Unable to delete chat session.');
    }
  };

  // Send message to backend Gemini endpoint
  const handleSendMessage = useCallback(
    async (textToSend?: string) => {
      const query = textToSend || inputPrompt;
      if (!query.trim() || isThinking) return;

      const userMessage: ChatMessage = {
        id: `msg_user_${Date.now()}`,
        sender: 'user',
        content: query,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, userMessage]);
      setInputPrompt('');
      setIsThinking(true);
      setErrorMessage(null);
      setLastFailedPrompt(null);

      // Thinking progress stages
      const activeAgentObj = agents.find((a) => a.id === selectedAgentId);
      const agentDisplayName = activeAgentObj?.name || 'Coordinator Agent';

      setThinkingStep(`Routing inquiry via Google ADK (${agentDisplayName})...`);
      const stepTimer1 = setTimeout(() => {
        setThinkingStep('Inspecting dataset schema & executing analytical tools...');
      }, 1200);

      const stepTimer2 = setTimeout(() => {
        setThinkingStep(`Synthesizing verified multi-agent response with ${agentDisplayName}...`);
      }, 2500);

      try {
        const response = await apiService.sendChatMessage({
          prompt: query,
          session_id: activeSessionId,
          dataset_id: selectedDatasetId || null,
          model: selectedModel,
          agent: selectedAgentId,
          use_multi_agent: true,
        });

        clearTimeout(stepTimer1);
        clearTimeout(stepTimer2);

        // Update active session ID
        if (!activeSessionId && response.session_id) {
          setActiveSessionId(response.session_id);
          // Refresh sessions list
          apiService.getChatSessions(0, 30).then(setSessions).catch(() => {});
        }

        const assistantMsg: ChatMessage = {
          id: response.assistant_message.id,
          sender: 'assistant',
          content: response.assistant_message.content,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          toolCalls: response.tool_calls,
          suggestedActions: response.suggested_actions,
          agentName: response.agent_used || agentDisplayName,
        };

        setMessages((prev) => [...prev, assistantMsg]);
      } catch (err: any) {
        clearTimeout(stepTimer1);
        clearTimeout(stepTimer2);
        console.error('Chat error:', err);

        const errorMsg =
          err.message || 'Failed to communicate with Google Gemini backend service.';
        setErrorMessage(errorMsg);
        setLastFailedPrompt(query);

        // Append error assistant message so user sees context
        const errorAssistantMsg: ChatMessage = {
          id: `msg_err_${Date.now()}`,
          sender: 'assistant',
          content: `⚠️ **Generation Error**: ${errorMsg}\n\nPlease check your Gemini configuration, verify model quota, or try re-running with a different model.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, errorAssistantMsg]);
      } finally {
        setIsThinking(false);
      }
    },
    [inputPrompt, isThinking, activeSessionId, selectedDatasetId, selectedModel, selectedAgentId, agents]
  );

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const selectedDatasetObj = datasets.find((d) => d.id === selectedDatasetId);

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] space-y-3 animate-fade-in">
      {/* Top Copilot Controls & Model Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 flex items-center justify-center shadow-sm">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Insight AI Analytics Copilot
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800 flex items-center gap-1">
                <Cpu className="w-3 h-3" />
                {selectedModel}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Autonomous reasoning over Supabase PostgreSQL datasets using Google Gemini SDK & verified statistics
            </p>
          </div>
        </div>

        {/* Controls: Model Selection, Dataset Grounding, and Session Drawer */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Dataset Selector */}
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-xl px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 text-xs">
            <Database className="w-3.5 h-3.5 text-blue-500" />
            <select
              value={selectedDatasetId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedDatasetId(nextId);
                const ds = datasets.find((d) => d.id === nextId);
                if (ds) {
                  localStorage.setItem('insight_ai_active_dataset_id', ds.id);
                  localStorage.setItem('insight_ai_active_dataset_name', ds.filename);
                }
              }}
              className="bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer text-xs"
              title="Select dataset to ground analytics"
            >
              <option value="" className="bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300">
                General Copilot (No active dataset)
              </option>
              {datasets.map((d) => (
                <option
                  key={d.id}
                  value={d.id}
                  className="bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                >
                  {d.filename} {d.row_count ? `(${d.row_count.toLocaleString()} rows)` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Model Selection Dropdown */}
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-xl px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 text-xs">
            <Cpu className="w-3.5 h-3.5 text-purple-500" />
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer text-xs font-mono"
              title="Select Gemini reasoning model"
            >
              {models.length > 0 ? (
                models.map((m) => (
                  <option
                    key={m.id}
                    value={m.id}
                    className="bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                  >
                    {m.name} {m.is_default ? '(Default)' : ''}
                  </option>
                ))
              ) : (
                <>
                  <option value="gemini-3.5-flash">Gemini 3.5 Flash (Default)</option>
                  <option value="gemini-flash-lite-latest">Gemini Flash Lite</option>
                  <option value="gemini-3.8-flash">Gemini 3.8 Flash</option>
                  <option value="gemini-flash-latest">Gemini Flash Latest</option>
                  <option value="gemini-pro-latest">Gemini Pro Latest</option>
                </>
              )}
            </select>
          </div>

          {/* Google ADK Multi-Agent Selector */}
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-xl px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 text-xs">
            <Bot className="w-3.5 h-3.5 text-indigo-500" />
            <select
              value={selectedAgentId}
              onChange={(e) => setSelectedAgentId(e.target.value)}
              className="bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer text-xs font-medium"
              title="Select Google ADK Autonomous Agent"
            >
              {agents.length > 0 ? (
                agents.map((ag) => (
                  <option
                    key={ag.id}
                    value={ag.id}
                    className="bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                  >
                    {ag.name} {ag.is_coordinator ? '(Auto-Route)' : ''}
                  </option>
                ))
              ) : (
                <>
                  <option value="coordinator_agent">Coordinator Agent (Auto-Route)</option>
                  <option value="data_analysis_agent">Data Analysis Agent</option>
                  <option value="visualization_agent">Visualization Agent</option>
                  <option value="forecasting_agent">Forecasting Agent</option>
                  <option value="document_rag_agent">Document RAG Agent</option>
                  <option value="research_agent">Research Agent</option>
                  <option value="report_generation_agent">Report Generation Agent</option>
                </>
              )}
            </select>
          </div>

          {/* History Sessions Drawer Toggle */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSessionsDrawer(!showSessionsDrawer)}
            leftIcon={<History className="w-3.5 h-3.5" />}
          >
            History ({sessions.length})
          </Button>

          {/* New Chat Button */}
          <Button
            variant="secondary"
            size="sm"
            onClick={handleStartNewSession}
            leftIcon={<Plus className="w-3.5 h-3.5" />}
          >
            New Chat
          </Button>
        </div>
      </div>

      {/* Active Dataset Status Strip */}
      {selectedDatasetObj && (
        <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-xs text-blue-800 dark:text-blue-300">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>
              Grounding analytical reasoning in <strong>{selectedDatasetObj.filename}</strong>
              {selectedDatasetObj.row_count
                ? ` (${selectedDatasetObj.row_count.toLocaleString()} rows × ${selectedDatasetObj.column_count || 0} cols)`
                : ''}
            </span>
          </div>
          <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
            Tenant Isolated
          </span>
        </div>
      )}

      {/* Past Sessions Drawer / Dropdown */}
      {showSessionsDrawer && (
        <Card className="p-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg animate-fade-in-down">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span className="flex items-center gap-1.5">
              <History className="w-4 h-4 text-purple-500" />
              Conversation History ({sessions.length})
            </span>
            <Button variant="ghost" size="sm" onClick={() => setShowSessionsDrawer(false)}>
              Close
            </Button>
          </div>
          {sessions.length === 0 ? (
            <p className="text-xs text-slate-400 py-3 text-center">No previous chat sessions found.</p>
          ) : (
            <div className="max-h-48 overflow-y-auto space-y-1">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => handleSelectSession(s)}
                  className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                    activeSessionId === s.id
                      ? 'bg-purple-100 dark:bg-purple-950/50 text-purple-900 dark:text-purple-200 font-medium'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-700/50 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="truncate flex-1 pr-2">
                    <p className="truncate font-medium">{s.title}</p>
                    <p className="text-[10px] text-slate-400">
                      {new Date(s.created_at).toLocaleDateString()} at{' '}
                      {new Date(s.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                  <button
                    onClick={(e) => handleDeleteSession(s.id, e)}
                    className="p-1 text-slate-400 hover:text-red-500 transition-colors"
                    title="Delete session"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Error Alert Banner */}
      {errorMessage && (
        <div className="flex items-center justify-between p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-300 animate-shake">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
          {lastFailedPrompt && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSendMessage(lastFailedPrompt)}
              leftIcon={<RefreshCw className="w-3 h-3" />}
            >
              Retry
            </Button>
          )}
        </div>
      )}

      {/* Messages Scroll Area */}
      <Card className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-slate-50/50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800">
        {messages.map((msg) => {
          const isUser = msg.sender === 'user';
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-3.5 ${isUser ? 'flex-row-reverse' : ''} animate-fade-in-up`}
            >
              {/* Avatar */}
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 text-xs font-semibold shadow-sm ${
                  isUser
                    ? 'bg-blue-600 text-white'
                    : 'bg-gradient-to-tr from-purple-600 to-indigo-600 text-white'
                }`}
              >
                {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>

              {/* Message Bubble */}
              <div className={`space-y-2 max-w-3xl ${isUser ? 'items-end' : 'items-start'}`}>
                <div
                  className={`p-4 rounded-2xl text-xs sm:text-sm leading-relaxed shadow-sm transition-all ${
                    isUser
                      ? 'bg-blue-600 text-white rounded-tr-none'
                      : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 rounded-tl-none'
                  }`}
                >
                  {isUser ? (
                    <p className="whitespace-pre-line text-white">{msg.content}</p>
                  ) : (
                    <>
                      {msg.agentName && (
                        <div className="flex items-center gap-1.5 mb-2.5 pb-2 border-b border-slate-100 dark:border-slate-700/60">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-indigo-950/60 dark:to-purple-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shadow-xs">
                            <Bot className="w-3 h-3 text-indigo-500" />
                            {msg.agentName}
                          </span>
                        </div>
                      )}
                      <MarkdownRenderer content={msg.content} />
                    </>
                  )}

                  {/* Backend Tool Execution Indicators */}
                  {msg.toolCalls && msg.toolCalls.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700/60 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-purple-600 dark:text-purple-400 font-semibold">
                        <Terminal className="w-3 h-3" />
                        <span>Verified Analytics Tools Executed:</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {msg.toolCalls.map((tool, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300"
                          >
                            {tool}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Message Copy and Timestamp */}
                  <div className="flex items-center justify-between mt-2 pt-1 text-[10px] text-slate-400 border-t border-slate-100 dark:border-slate-700/40">
                    <span>{msg.timestamp}</span>
                    {!isUser && (
                      <button
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="hover:text-slate-600 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
                        title="Copy message"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> Copy
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Suggested Action Pills (Follow-up Questions) */}
                {msg.suggestedActions && msg.suggestedActions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {msg.suggestedActions.map((action, i) => (
                      <button
                        key={i}
                        onClick={() => handleSendMessage(action)}
                        disabled={isThinking}
                        className="text-left px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-purple-500 hover:text-purple-600 dark:hover:border-purple-400 text-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xs cursor-pointer flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3 text-purple-500 flex-shrink-0" />
                        <span>{action}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Dynamic Thinking Indicator */}
        {isThinking && (
          <div className="flex items-start gap-3.5 animate-fade-in">
            <div className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center flex-shrink-0 animate-pulse">
              <Bot className="w-4 h-4" />
            </div>
            <div className="p-3.5 rounded-2xl rounded-tl-none bg-white dark:bg-slate-800 border border-purple-200 dark:border-purple-800/60 text-xs text-purple-800 dark:text-purple-300 flex items-center gap-2 shadow-xs">
              <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400 animate-spin flex-shrink-0" />
              <div>
                <p className="font-semibold">{thinkingStep}</p>
                <p className="text-[10px] text-slate-400">Grounding via Google GenAI ({selectedModel})</p>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </Card>

      {/* Prompt Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendMessage();
        }}
        className="relative flex items-center"
      >
        <input
          ref={inputRef}
          type="text"
          placeholder={
            selectedDatasetObj
              ? `Ask Insight AI about ${selectedDatasetObj.filename} (e.g., 'What is the average revenue?', 'Find outliers', 'Recommend cleaning')...`
              : "Ask Insight AI about correlations, statistical modeling, data cleaning, or upload a dataset..."
          }
          value={inputPrompt}
          onChange={(e) => setInputPrompt(e.target.value)}
          disabled={isThinking}
          className="w-full pl-4 pr-24 py-3 text-xs sm:text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 shadow-sm"
        />
        <div className="absolute right-2 flex items-center gap-1.5">
          <Button
            type="submit"
            size="sm"
            disabled={!inputPrompt.trim() || isThinking}
            rightIcon={<Send className="w-3.5 h-3.5" />}
          >
            Send
          </Button>
        </div>
      </form>
    </div>
  );
};
