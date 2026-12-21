import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  ArrowRight,
  UploadCloud,
  LineChart,
  Bot,
  FileSearch,
  TrendingUp,
  FileSpreadsheet,
  ShieldCheck,
  Database,
  Layers,
  CheckCircle2,
  Sun,
  Moon,
  BarChart3,
  Cpu,
  Zap,
  LayoutDashboard,
  ChevronRight,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/common/Button';
import { ToastContainer } from '../../components/common/ToastContainer';

type PreviewTabId = 'analytics' | 'assistant' | 'forecasting' | 'documents';

interface PreviewTab {
  id: PreviewTabId;
  label: string;
  title: string;
  subtitle: string;
  badge: string;
  route: string;
  ctaLabel: string;
  highlights: { label: string; value: string; tone: string }[];
  bullets: string[];
}

const PREVIEW_TABS: PreviewTab[] = [
  {
    id: 'analytics',
    label: '9-Chart Visualizer',
    title: 'Automated Schema Profiling & Interactive Analytics',
    subtitle:
      'Inspect Pandas dtypes, correlations, outlier counts, and missing-value cleaning alongside 9 Recharts visualizations with PNG and CSV export.',
    badge: 'Analytics Engine',
    route: '/analytics',
    ctaLabel: 'Open Analytics Studio',
    highlights: [
      { label: 'Chart Types', value: '9 Interactive', tone: 'text-blue-600 dark:text-blue-400' },
      { label: 'Auto Cleaning', value: 'Outliers & Nulls', tone: 'text-emerald-600 dark:text-emerald-400' },
      { label: 'Exports', value: 'PNG & CSV', tone: 'text-indigo-600 dark:text-indigo-400' },
    ],
    bullets: [
      'Zero-code filtering, aggregation (Sum, Mean, Count), and group-by controls',
      'Instant statistical summary: skewness, kurtosis, variance, and correlation matrix',
      'Clean missing values or cap numeric outliers in one click with before/after telemetry',
    ],
  },
  {
    id: 'assistant',
    label: 'ADK Multi-Agent',
    title: 'Google ADK & Gemini Analytics Copilot',
    subtitle:
      'Converse directly with your active datasets through orchestrated analytical agents that compute statistics, detect anomalies, and synthesize findings.',
    badge: 'Google ADK',
    route: '/assistant',
    ctaLabel: 'Launch AI Assistant',
    highlights: [
      { label: 'Orchestration', value: 'Multi-Agent', tone: 'text-purple-600 dark:text-purple-400' },
      { label: 'Model', value: 'Gemini Flash/Pro', tone: 'text-blue-600 dark:text-blue-400' },
      { label: 'Context', value: 'Dataset-Grounded', tone: 'text-cyan-600 dark:text-cyan-400' },
    ],
    bullets: [
      'Grounded responses computed against your uploaded CSV & Excel datasets',
      'Suggested analytical prompts tailored to workspace datasets',
      'Persistent chat thread context ready for follow-up exploration',
    ],
  },
  {
    id: 'forecasting',
    label: 'Time-Series',
    title: 'Multi-Model Forecasting & Leaderboard',
    subtitle:
      'Train and benchmark forecasting models with temporal train/validation splits, horizon intervals, confidence bands, and side-by-side error metrics.',
    badge: 'Predictive ML',
    route: '/forecasting',
    ctaLabel: 'Run Forecasting',
    highlights: [
      { label: 'Evaluation', value: 'MAE / RMSE / MAPE', tone: 'text-amber-600 dark:text-amber-400' },
      { label: 'Intervals', value: '90% & 95% CI', tone: 'text-emerald-600 dark:text-emerald-400' },
      { label: 'Leakage Check', value: 'Chronological Split', tone: 'text-blue-600 dark:text-blue-400' },
    ],
    bullets: [
      'Supports daily, weekly, and monthly seasonal frequencies with customizable horizons',
      'Visualizes historical actuals, validation fit, and projected upper/lower bounds',
      'Ranks candidate models automatically so the strongest trajectory wins',
    ],
  },
  {
    id: 'documents',
    label: 'Document RAG & PDF',
    title: 'Semantic Document Search & 11-Section Executive Reports',
    subtitle:
      'Index PDF, DOCX, and TXT files into ChromaDB for cited question-answering, then compile datasets and forecasts into formatted executive PDFs.',
    badge: 'RAG + PDF Builder',
    route: '/documents',
    ctaLabel: 'Explore Document Hub',
    highlights: [
      { label: 'Vector Store', value: 'ChromaDB RAG', tone: 'text-indigo-600 dark:text-indigo-400' },
      { label: 'Citations', value: 'Source Chunks', tone: 'text-emerald-600 dark:text-emerald-400' },
      { label: 'Executive PDF', value: '11 Structured Sections', tone: 'text-rose-600 dark:text-rose-400' },
    ],
    bullets: [
      'Upload PDF, DOCX, and TXT briefs with instant chunk indexing and source grounding',
      'Compile executive-ready PDFs combining KPIs, anomalies, forecasts, and notes',
      'Private per-user file isolation with one-click archive downloads',
    ],
  },
];

const CAPABILITIES = [
  {
    title: 'Upload & Schema Parsing',
    description:
      'Drop CSV, XLSX, PDF, DOCX, or TXT files up to 20 MB with automatic Pandas dtype inference and tabular row previews.',
    icon: UploadCloud,
    path: '/upload',
    accent: 'text-blue-600 bg-blue-50 dark:text-blue-400 dark:bg-blue-950/50',
  },
  {
    title: 'Statistical & Visual Analytics',
    description:
      'Explore distributions, Pearson correlations, anomaly flags, and 9 customizable Recharts chart visualizations.',
    icon: LineChart,
    path: '/analytics',
    accent: 'text-indigo-600 bg-indigo-50 dark:text-indigo-400 dark:bg-indigo-950/50',
  },
  {
    title: 'AI Assistant (Google ADK)',
    description:
      'Ask natural-language business questions answered by multi-agent Gemini tools bound to your dataset context.',
    icon: Bot,
    path: '/assistant',
    accent: 'text-cyan-600 bg-cyan-50 dark:text-cyan-400 dark:bg-cyan-950/50',
  },
  {
    title: 'Document Intelligence (RAG)',
    description:
      'Semantic ChromaDB retrieval over policy docs, reports, and briefs with inline page and chunk citations.',
    icon: FileSearch,
    path: '/documents',
    accent: 'text-purple-600 bg-purple-50 dark:text-purple-400 dark:bg-purple-950/50',
  },
  {
    title: 'Multi-Model Forecasting',
    description:
      'Time-series forecasting with out-of-sample validation splits, confidence intervals, and model error comparison.',
    icon: TrendingUp,
    path: '/forecasting',
    accent: 'text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/50',
  },
  {
    title: 'Executive PDF Reports',
    description:
      'Generate downloadable 11-section executive PDF reports uniting dataset diagnostics, forecasts, and AI commentary.',
    icon: FileSpreadsheet,
    path: '/reports',
    accent: 'text-amber-600 bg-amber-50 dark:text-amber-400 dark:bg-amber-950/50',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Ingest Datasets & Documents',
    description:
      'Upload spreadsheets for structural profiling or documents for vector indexing in an isolated user workspace.',
    icon: Database,
  },
  {
    step: '02',
    title: 'Analyze, Ask & Forecast',
    description:
      'Clean anomalies, build interactive charts, query the Google ADK copilot, and benchmark time-series horizons.',
    icon: Cpu,
  },
  {
    step: '03',
    title: 'Export Executive Reports',
    description:
      'Download chart PNGs, structured data, and compiled executive PDF reports ready for stakeholder review.',
    icon: Layers,
  },
];

const RevealOnScroll: React.FC<{
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}> = ({ children, className = '', delayMs = 0 }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (visible) return;
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -32px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div
      ref={ref}
      style={visible && delayMs > 0 ? { animationDelay: `${delayMs}ms` } : undefined}
      className={`${visible ? 'animate-fade-in-up' : 'opacity-0 translate-y-3'} ${className}`}
    >
      {children}
    </div>
  );
};

const PREVIEW_BAR_HEIGHTS = [38, 62, 54, 78, 68, 92, 84, 96];

const NAV_LINKS = [
  { id: 'features', label: 'Capabilities' },
  { id: 'showcase', label: 'Workspace Preview' },
  { id: 'workflow', label: 'Workflow' },
] as const;

type HomeSectionId = (typeof NAV_LINKS)[number]['id'];

export const HomePage: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const [activePreview, setActivePreview] = useState<PreviewTabId>('analytics');
  const [activeNav, setActiveNav] = useState<HomeSectionId | null>(null);

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, sectionId: HomeSectionId) => {
    e.preventDefault();
    setActiveNav(sectionId);
    const target = document.getElementById(sectionId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const currentTab = PREVIEW_TABS.find((t) => t.id === activePreview) || PREVIEW_TABS[0];

  return (
    <div
      id="top"
      className="relative min-h-screen overflow-x-hidden bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100 transition-colors duration-200"
    >
      {/* Subtle Ambient Background Orbs & Dot Grid */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10" aria-hidden="true">
        <div className="absolute inset-0 bg-dot-grid opacity-60 [mask-image:radial-gradient(ellipse_at_center,black_35%,transparent_80%)]" />
        <div className="absolute -top-36 -left-24 w-[28rem] h-[28rem] rounded-full bg-blue-400/18 dark:bg-blue-600/14 blur-3xl animate-blob" />
        <div
          className="absolute top-1/3 -right-32 w-[30rem] h-[30rem] rounded-full bg-indigo-400/18 dark:bg-indigo-600/12 blur-3xl animate-blob"
          style={{ animationDelay: '-4s' }}
        />
        <div
          className="absolute -bottom-32 left-1/3 w-[24rem] h-[24rem] rounded-full bg-cyan-400/12 dark:bg-cyan-500/12 blur-3xl animate-blob"
          style={{ animationDelay: '-8s' }}
        />
      </div>

      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-[#090d16]/85 backdrop-blur-md transition-colors duration-200 animate-fade-in-down">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex items-center gap-2.5 group cursor-pointer text-left focus:outline-none"
            title="Refresh page"
            aria-label="Refresh Insight AI"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-400 p-[1px] shadow-sm transition-transform duration-200 group-hover:scale-105 group-active:scale-95">
              <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[11px] flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
              </div>
            </div>
            <div className="flex flex-col">
              <span className="font-bold text-base tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
                Insight AI
              </span>
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
                Analytics Assistant
              </span>
            </div>
          </button>

          <nav
            aria-label="Homepage sections"
            className="hidden md:flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100/75 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800/80 shadow-xs"
          >
            {NAV_LINKS.map((item, idx) => {
              const isActive = activeNav === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => handleNavClick(e, item.id)}
                  className={`group relative px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 hover:-translate-y-px active:scale-[0.97] animate-fade-in-down stagger-${idx + 1} ${
                    isActive
                      ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-white/80 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span>{item.label}</span>
                  <span
                    className={`pointer-events-none absolute inset-x-3 bottom-0.5 h-[2px] rounded-full bg-gradient-to-r from-blue-600 via-indigo-500 to-cyan-400 origin-center transition-transform duration-200 ${
                      isActive ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
                    }`}
                  />
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Toggle theme"
              title="Toggle light / dark mode"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-400" />}
            </button>

            {isAuthenticated ? (
              <div className="flex items-center gap-2.5">
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  {user?.name || user?.email || 'Signed In'}
                </span>
                <Button size="sm" onClick={() => navigate('/dashboard')} rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                  Open Dashboard
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/login">
                  <Button variant="ghost" size="sm">
                    Sign In
                  </Button>
                </Link>
                <Link to="/signup">
                  <Button size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                    Get Started
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-20 space-y-24">
        {/* Hero Section */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200/80 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70 animate-fade-in-down stagger-1">
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
              <Zap className="w-3.5 h-3.5" />
              <span>Google ADK Multi-Agent • Gemini • ChromaDB RAG</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12] animate-fade-in-up stagger-2">
              Turn Raw Data & Documents Into{' '}
              <span className="bg-gradient-to-r from-blue-600 via-indigo-500 to-cyan-500 bg-clip-text text-transparent animate-gradient-text">
                Executive Intelligence
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl animate-fade-in-up stagger-3">
              Insight AI unifies dataset profiling, data cleaning, 9 interactive chart visualizations,
              natural-language Gemini analysis, cited document RAG, time-series forecasting, and automated
              11-section PDF reporting in a single workspace.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1 animate-fade-in-up stagger-4">
              {isAuthenticated ? (
                <>
                  <Button
                    size="lg"
                    onClick={() => navigate('/dashboard')}
                    className="group"
                    leftIcon={<LayoutDashboard className="w-4 h-4" />}
                    rightIcon={<ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />}
                  >
                    Go to Workspace Dashboard
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() => navigate('/upload')}
                    leftIcon={<UploadCloud className="w-4 h-4" />}
                  >
                    Upload Dataset
                  </Button>
                </>
              ) : (
                <>
                  <Link to="/signup" className="group">
                    <Button
                      size="lg"
                      rightIcon={<ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />}
                    >
                      Start Analyzing
                    </Button>
                  </Link>
                  <Link to="/login">
                    <Button size="lg" variant="outline">
                      Sign In to Workspace
                    </Button>
                  </Link>
                </>
              )}
            </div>

            {/* Trust / Scope Highlights */}
            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-200/80 dark:border-slate-800/80 animate-fade-in-up stagger-5">
              <div className="transition-transform duration-200 hover:-translate-y-0.5">
                <p className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">5 Formats</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">CSV, XLSX, PDF, DOCX, TXT</p>
              </div>
              <div className="transition-transform duration-200 hover:-translate-y-0.5">
                <p className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">9 Charts</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Interactive Recharts Suite</p>
              </div>
              <div className="transition-transform duration-200 hover:-translate-y-0.5">
                <p className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">11 Sections</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Executive PDF Reports</p>
              </div>
            </div>
          </div>

          {/* Interactive Module Showcase */}
          <div id="showcase" className="lg:col-span-6 scroll-mt-24 animate-scale-in stagger-2">
            <div className="card-surface rounded-3xl p-5 sm:p-6 shadow-xl space-y-5 relative overflow-hidden">
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-blue-600 via-indigo-500 to-cyan-400" />
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Interactive Platform Modules
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/70">
                  {currentTab.badge}
                </span>
              </div>

              {/* Module Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100/90 dark:bg-slate-900/90 p-1.5 rounded-2xl border border-slate-200/60 dark:border-slate-800">
                {PREVIEW_TABS.map((tab) => {
                  const active = tab.id === activePreview;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActivePreview(tab.id)}
                      className={`px-2.5 py-2 rounded-xl text-[11px] font-semibold transition-all duration-150 cursor-pointer truncate ${active
                          ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Active Module Detail Card */}
              <div key={currentTab.id} className="space-y-4 animate-fade-in-up">
                <div className="space-y-1.5">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                    {currentTab.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {currentTab.subtitle}
                  </p>
                </div>

                {/* Live Animated Module Strip */}
                <div className="rounded-2xl p-3.5 bg-slate-50/90 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800">
                  {currentTab.id === 'analytics' && (
                    <div className="flex items-end gap-2 h-14 px-1">
                      {PREVIEW_BAR_HEIGHTS.map((height, idx) => (
                        <div
                          key={idx}
                          style={{ height: `${height}%`, animationDelay: `${idx * 55}ms` }}
                          className="flex-1 rounded-t-md bg-gradient-to-t from-blue-600 to-cyan-400 animate-bar-rise"
                        />
                      ))}
                    </div>
                  )}
                  {currentTab.id === 'assistant' && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-100/80 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-medium animate-fade-in stagger-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                        Schema Profiler
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-100/80 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-medium animate-fade-in stagger-2">
                        Anomaly Detector
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-medium animate-fade-in stagger-3">
                        Gemini Synthesis
                      </span>
                    </div>
                  )}
                  {currentTab.id === 'forecasting' && (
                    <div className="flex items-end gap-1.5 h-14 px-1">
                      {[34, 42, 40, 52, 60, 68, 76, 86].map((val, idx) => (
                        <div
                          key={idx}
                          style={{ height: `${val}%`, animationDelay: `${idx * 50}ms` }}
                          className={`flex-1 rounded-t-md animate-bar-rise ${
                            idx >= 5
                              ? 'bg-gradient-to-t from-emerald-500/80 to-cyan-400/90 border border-dashed border-emerald-400/70'
                              : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                  {currentTab.id === 'documents' && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-100/80 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-medium animate-fade-in stagger-1">
                        Chunk #14 • Q3 Summary
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-medium animate-fade-in stagger-2">
                        11-Section Executive PDF
                      </span>
                    </div>
                  )}
                </div>

                {/* Metric Pills */}
                <div className="grid grid-cols-3 gap-2.5">
                  {currentTab.highlights.map((item, idx) => (
                    <div
                      key={item.label}
                      className={`rounded-xl p-3 bg-slate-50 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 animate-scale-in stagger-${idx + 1}`}
                    >
                      <p className="text-[10px] uppercase tracking-wider font-medium text-slate-500 dark:text-slate-400">
                        {item.label}
                      </p>
                      <p className={`text-xs sm:text-sm font-bold mt-0.5 ${item.tone}`}>{item.value}</p>
                    </div>
                  ))}
                </div>

                {/* Capability Checklist */}
                <ul className="space-y-2 pt-1">
                  {currentTab.bullets.map((bullet) => (
                    <li
                      key={bullet}
                      className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0 mt-0.5" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>

                <div className="pt-2 flex items-center justify-between border-t border-slate-200/80 dark:border-slate-800">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isAuthenticated ? 'Ready in your workspace' : 'Sign in to run on your files'}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => navigate(currentTab.route)}
                    rightIcon={<ChevronRight className="w-3.5 h-3.5" />}
                  >
                    {currentTab.ctaLabel}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities Grid */}
        <section id="features" className="space-y-8 scroll-mt-24">
          <RevealOnScroll className="text-center max-w-2xl mx-auto space-y-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              End-to-End Analytics Suite
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Everything You Need From Raw Upload to Final Brief
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Six tightly connected workspace modules designed for structured spreadsheets, unstructured
              documents, and predictive decision-making.
            </p>
          </RevealOnScroll>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {CAPABILITIES.map((cap, index) => {
              const Icon = cap.icon;
              return (
                <RevealOnScroll key={cap.title} delayMs={index * 65}>
                  <button
                    type="button"
                    onClick={() => navigate(cap.path)}
                    className="w-full h-full text-left card-surface card-surface-hover rounded-2xl p-6 space-y-3.5 group cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${cap.accent} transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 group-hover:translate-x-1 transition-all" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">{cap.title}</h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {cap.description}
                      </p>
                    </div>
                  </button>
                </RevealOnScroll>
              );
            })}
          </div>
        </section>

        {/* 3-Step Workflow Strip */}
        <section id="workflow" className="space-y-8 scroll-mt-24">
          <RevealOnScroll className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Streamlined Flow
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                From Upload to Board-Ready Insights in Three Steps
              </h2>
            </div>
            <Link to={isAuthenticated ? '/upload' : '/signup'}>
              <Button variant="outline" size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                {isAuthenticated ? 'Upload a File Now' : 'Create Free Account'}
              </Button>
            </Link>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {WORKFLOW_STEPS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <RevealOnScroll key={item.step} delayMs={idx * 90}>
                  <div className="card-surface card-surface-hover rounded-2xl p-6 space-y-4 relative overflow-hidden h-full group">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center transition-transform duration-200 group-hover:scale-110">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-2xl font-extrabold text-slate-200 dark:text-slate-800 group-hover:text-blue-500/30 transition-colors select-none">
                        {item.step}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">{item.title}</h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>
                </RevealOnScroll>
              );
            })}
          </div>
        </section>

        {/* Bottom CTA & Security Banner */}
        <RevealOnScroll>
          <section className="card-surface rounded-3xl p-7 sm:p-10 bg-gradient-to-br from-blue-600/10 via-indigo-600/5 to-cyan-500/10 dark:from-blue-600/15 dark:via-indigo-950/30 dark:to-cyan-900/15 border-blue-200/70 dark:border-blue-900/50">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Firebase Auth • Per-User Storage & Metadata Isolation</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Ready to Explore Your Datasets With Insight AI?
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Launch your workspace to upload files, clean schemas, ask the ADK assistant, and generate
                executive PDF reports.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 flex-shrink-0">
              {isAuthenticated ? (
                <Button
                  size="lg"
                  onClick={() => navigate('/dashboard')}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  Open Dashboard
                </Button>
              ) : (
                <>
                  <Link to="/signup">
                    <Button size="lg" rightIcon={<ArrowRight className="w-4 h-4" />}>
                      Create Account
                    </Button>
                  </Link>
                  <Link to="/login">
                    <Button size="lg" variant="outline">
                      Sign In
                    </Button>
                  </Link>
                </>
              )}
            </div>
          </div>
          </section>
        </RevealOnScroll>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 dark:border-slate-800/80 py-6 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <p>© 2026 Insight AI – AI-Powered Data Analytics Assistant. All rights reserved.</p>
          <div className="flex items-center gap-5">
            <Link to="/dashboard" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              Dashboard
            </Link>
            <Link to="/login" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              Sign In
            </Link>
            <Link to="/signup" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              Sign Up
            </Link>
          </div>
        </div>
      </footer>
      <ToastContainer />
    </div>
  );
};

export default HomePage;
