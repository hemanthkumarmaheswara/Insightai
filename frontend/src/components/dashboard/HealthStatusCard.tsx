import React, { useEffect, useState, useCallback } from 'react';
import {
  Activity,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Clock,
  Server,
  Layers,
  Database,
  Cpu,
  Flame,
  HardDrive,
} from 'lucide-react';
import { apiService } from '../../services/api';
import type { ConnectionStatus, HealthResponse } from '../../types/api';

export const HealthStatusCard: React.FC = () => {
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [rootHealth, setRootHealth] = useState<HealthResponse | null>(null);
  const [v1Health, setV1Health] = useState<HealthResponse | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<string | null>(null);

  const fetchHealth = useCallback(async () => {
    setStatus('checking');
    setErrorMsg(null);
    const start = performance.now();

    try {
      const [rootData, v1Data] = await Promise.all([
        apiService.checkRootHealth(),
        apiService.checkV1Health(),
      ]);

      const duration = Math.round(performance.now() - start);
      setLatencyMs(duration);
      setRootHealth(rootData);
      setV1Health(v1Data);
      setStatus('connected');
      setLastChecked(new Date().toLocaleTimeString());
    } catch (err: unknown) {
      setStatus('error');
      const msg = err instanceof Error ? err.message : 'Failed to reach API server';
      setErrorMsg(msg);
      setLatencyMs(null);
      setLastChecked(new Date().toLocaleTimeString());
    }
  }, []);

  useEffect(() => {
    fetchHealth();
  }, [fetchHealth]);

  return (
    <div className="glass-panel-glow rounded-2xl p-6 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-white tracking-tight">Backend Connectivity Status</h2>
            <p className="text-xs text-slate-400">
              Live telemetry between React frontend and FastAPI backend
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchHealth}
            disabled={status === 'checking'}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600/90 hover:bg-blue-600 text-white text-xs font-medium transition-all shadow-md hover:shadow-blue-500/20 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${status === 'checking' ? 'animate-spin' : ''}`} />
            {status === 'checking' ? 'Pinging...' : 'Ping Backend'}
          </button>
        </div>
      </div>

      {/* Main Connection Status Banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Status Pill */}
        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {status === 'connected' && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
            {status === 'error' && <XCircle className="w-5 h-5 text-red-400" />}
            {status === 'checking' && <RefreshCw className="w-5 h-5 text-amber-400 animate-spin" />}
            {status === 'idle' && <Clock className="w-5 h-5 text-slate-400" />}
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Service Status</div>
              <div className="text-sm font-semibold text-white capitalize">
                {status === 'connected' ? 'FastAPI Online' : status === 'error' ? 'Disconnected' : status}
              </div>
            </div>
          </div>
          {status === 'connected' && (
            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              HTTP 200
            </span>
          )}
        </div>

        {/* Latency */}
        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Round-trip Latency</div>
            <div className="text-sm font-mono font-semibold text-white">
              {latencyMs !== null ? `${latencyMs} ms` : '—'}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-slate-800/60 text-cyan-400">
            <Clock className="w-4 h-4" />
          </div>
        </div>

        {/* Server Uptime */}
        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Server Uptime</div>
            <div className="text-sm font-mono font-semibold text-white">
              {rootHealth ? `${rootHealth.uptime_seconds.toFixed(1)} s` : '—'}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-slate-800/60 text-indigo-400">
            <Server className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Error State Banner */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-500/30 text-red-300 text-xs flex items-start gap-3">
          <XCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-red-200">API Connection Failed</p>
            <p className="font-mono text-[11px] text-red-300/90">{errorMsg}</p>
            <p className="text-[11px] text-slate-400">
              Verify FastAPI backend is running via <code className="text-slate-200">uvicorn app.main:app --reload</code> on port 8000.
            </p>
          </div>
        </div>
      )}

      {/* API Endpoint Verification Details */}
      {rootHealth && (
        <div className="space-y-3">
          <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-400" />
            <span>Verified Endpoints & Environment</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-900/40 border border-slate-800/60">
              <span className="text-slate-500 block">App Name</span>
              <span className="text-slate-200 font-mono font-medium">{rootHealth.app_name}</span>
            </div>
            <div className="p-3 rounded-lg bg-slate-900/40 border border-slate-800/60">
              <span className="text-slate-500 block">Version</span>
              <span className="text-slate-200 font-mono font-medium">v{rootHealth.version}</span>
            </div>
            <div className="p-3 rounded-lg bg-slate-900/40 border border-slate-800/60">
              <span className="text-slate-500 block">Environment</span>
              <span className="text-slate-200 font-mono font-medium capitalize">{rootHealth.environment}</span>
            </div>
            <div className="p-3 rounded-lg bg-slate-900/40 border border-slate-800/60">
              <span className="text-slate-500 block">Last Ping</span>
              <span className="text-slate-200 font-mono font-medium">{lastChecked || 'Just now'}</span>
            </div>
          </div>
        </div>
      )}

      {/* Subsystem Readiness Indicators */}
      {v1Health?.services && (
        <div className="space-y-3 pt-2">
          <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-2">
            <Database className="w-4 h-4 text-indigo-400" />
            <span>Subsystem Configuration Registry</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            {Object.entries(v1Health.services).map(([service, state]) => (
              <div
                key={service}
                className="p-3 rounded-lg bg-slate-900/40 border border-slate-800/60 flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  {service === 'database' && <Database className="w-3.5 h-3.5 text-blue-400" />}
                  {service === 'storage' && <HardDrive className="w-3.5 h-3.5 text-teal-400" />}
                  {service === 'gemini' && <Cpu className="w-3.5 h-3.5 text-purple-400" />}
                  {service === 'firebase' && <Flame className="w-3.5 h-3.5 text-amber-400" />}
                  <span className="capitalize text-slate-300 font-medium">{service}</span>
                </div>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded font-mono ${
                    state === 'configured'
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {state}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
