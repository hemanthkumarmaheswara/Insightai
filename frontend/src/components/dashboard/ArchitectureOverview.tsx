import React from 'react';
import { Layers, Bot, Database, BarChart3, ShieldCheck, FileSpreadsheet } from 'lucide-react';

export const ArchitectureOverview: React.FC = () => {
  const stack = [
    {
      title: 'Frontend Client',
      tech: 'React 19, TypeScript, Vite, Tailwind CSS',
      desc: 'Interactive UI, Recharts & Plotly data charts, responsive glassmorphic design',
      icon: Layers,
      color: 'text-cyan-400',
      border: 'border-cyan-500/20',
      bg: 'bg-cyan-500/5',
    },
    {
      title: 'API & Orchestration',
      tech: 'FastAPI, Python 3.12, Pydantic v2',
      desc: 'Async REST/WebSocket endpoints, structured logging, resilient error boundaries',
      icon: ShieldCheck,
      color: 'text-blue-400',
      border: 'border-blue-500/20',
      bg: 'bg-blue-500/5',
    },
    {
      title: 'AI Multi-Agent Core',
      tech: 'Google ADK, Gemini 1.5 Pro, ChromaDB',
      desc: 'Autonomous multi-agent analytical loops, prompt chaining, vector embeddings',
      icon: Bot,
      color: 'text-purple-400',
      border: 'border-purple-500/20',
      bg: 'bg-purple-500/5',
    },
    {
      title: 'Analytics & Compute',
      tech: 'Pandas, NumPy, SciPy, Scikit-learn',
      desc: 'High-performance statistical analysis, anomaly detection, regression forecasting',
      icon: BarChart3,
      color: 'text-emerald-400',
      border: 'border-emerald-500/20',
      bg: 'bg-emerald-500/5',
    },
    {
      title: 'Storage & Persistence',
      tech: 'Supabase PostgreSQL, SQLAlchemy, Alembic',
      desc: 'ACID schema migrations, dataset staging in Supabase Storage, Chroma vector store',
      icon: Database,
      color: 'text-amber-400',
      border: 'border-amber-500/20',
      bg: 'bg-amber-500/5',
    },
    {
      title: 'Reporting & Export',
      tech: 'ReportLab, Plotly Static Exporter',
      desc: 'Automated executive summary generation, PDF rendering, spreadsheet export',
      icon: FileSpreadsheet,
      color: 'text-rose-400',
      border: 'border-rose-500/20',
      bg: 'bg-rose-500/5',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-white">Full-Stack System Architecture</h3>
          <p className="text-xs text-slate-400">Modular building blocks of Insight AI</p>
        </div>
        <span className="text-xs font-mono text-slate-500">Monorepo: frontend/ & backend/</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {stack.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className={`p-5 rounded-xl border ${item.border} ${item.bg} glass-panel transition-all hover:translate-y-[-2px] duration-200`}
            >
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-lg bg-slate-900/80 ${item.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-semibold text-white">{item.title}</h4>
                  <div className="text-[11px] font-mono font-medium text-slate-300">{item.tech}</div>
                  <p className="text-xs text-slate-400 leading-relaxed pt-1">{item.desc}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
