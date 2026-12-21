import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Sun,
  Moon,
  Bell,
  AlertCircle,
  LogOut,
  User as UserIcon,
  Settings,
  X,
  ExternalLink,
  Database,
  FileText,
  TrendingUp,
  FileSpreadsheet,
  ArrowRight,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiService } from '../../services/api';
import type { HealthResponse } from '../../types/api';

interface TopNavbarProps {
  onOpenMobile: () => void;
}

interface QuickSearchItem {
  id: string;
  title: string;
  subtitle: string;
  category: 'Page' | 'Dataset' | 'Document' | 'Forecast' | 'Report';
  path: string;
  datasetId?: string;
  datasetName?: string;
}

const STATIC_PAGES: QuickSearchItem[] = [
  { id: 'nav_home', title: 'Home', subtitle: 'Public overview & module showcase', category: 'Page', path: '/' },
  { id: 'nav_dash', title: 'Dashboard', subtitle: 'Workspace overview & telemetry', category: 'Page', path: '/dashboard' },
  { id: 'nav_upload', title: 'Upload Data', subtitle: 'Upload & preview CSV, XLSX, PDF, DOCX', category: 'Page', path: '/upload' },
  { id: 'nav_analytics', title: 'Data Analytics & Visualizer', subtitle: 'Profiling, stats, 9 interactive charts, cleaning', category: 'Page', path: '/analytics' },
  { id: 'nav_assistant', title: 'AI Assistant (ADK)', subtitle: 'Multi-agent Gemini analytics copilot', category: 'Page', path: '/assistant' },
  { id: 'nav_docs', title: 'Document Intelligence (RAG)', subtitle: 'Semantic document Q&A with citations', category: 'Page', path: '/documents' },
  { id: 'nav_forecast', title: 'Time-Series Forecasting', subtitle: 'Predictive modeling & validation', category: 'Page', path: '/forecasting' },
  { id: 'nav_reports', title: 'Executive Reports', subtitle: 'Compile & download 11-section PDFs', category: 'Page', path: '/reports' },
  { id: 'nav_settings', title: 'Settings', subtitle: 'Profile, theme, integrations & preferences', category: 'Page', path: '/settings' },
];

export const TopNavbar: React.FC<TopNavbarProps> = ({ onOpenMobile }) => {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const { success } = useToast();
  const navigate = useNavigate();

  const [backendHealth, setBackendHealth] = useState<HealthResponse | null>(null);
  const [isBackendOnline, setIsBackendOnline] = useState<boolean | null>(null);

  // Notifications & menus
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);

  // Global Quick Search
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [searchCatalog, setSearchCatalog] = useState<QuickSearchItem[]>(STATIC_PAGES);

  const notificationsRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  // Check live /api/v1/health periodically
  useEffect(() => {
    let isMounted = true;
    const checkApi = async () => {
      try {
        const data = await apiService.checkV1Health();
        if (isMounted) {
          setBackendHealth(data);
          setIsBackendOnline(true);
        }
      } catch {
        if (isMounted) {
          setIsBackendOnline(false);
        }
      }
    };

    void checkApi();
    const interval = setInterval(checkApi, 20000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  // Load workspace assets for Quick Search on focus
  const refreshSearchCatalog = async () => {
    try {
      const [filesRes, fcRes, repRes] = await Promise.allSettled([
        apiService.listFiles(),
        apiService.listForecasts(0, 20),
        apiService.listReports(0, 20),
      ]);

      const items: QuickSearchItem[] = [...STATIC_PAGES];

      if (filesRes.status === 'fulfilled') {
        (filesRes.value.files || []).forEach((f) => {
          if (f.category === 'dataset') {
            items.push({
              id: `ds_${f.id}`,
              title: f.filename,
              subtitle: `Dataset • ${f.row_count ? `${f.row_count.toLocaleString()} rows` : f.file_type.toUpperCase()}`,
              category: 'Dataset',
              path: '/analytics',
              datasetId: f.id,
              datasetName: f.filename,
            });
          } else if (f.category === 'document') {
            items.push({
              id: `doc_${f.id}`,
              title: f.filename,
              subtitle: `Document • ${f.file_type.toUpperCase()}`,
              category: 'Document',
              path: '/documents',
            });
          }
        });
      }

      if (fcRes.status === 'fulfilled') {
        (fcRes.value || []).forEach((fc) => {
          items.push({
            id: `fc_${fc.id}`,
            title: `${fc.model_name} (${fc.target_column || 'Forecast'})`,
            subtitle: `Forecast • ${fc.dataset_name || 'Dataset'}`,
            category: 'Forecast',
            path: '/forecasting',
          });
        });
      }

      if (repRes.status === 'fulfilled') {
        (repRes.value || []).forEach((rep) => {
          items.push({
            id: `rep_${rep.id}`,
            title: rep.filename,
            subtitle: 'Generated Executive PDF Report',
            category: 'Report',
            path: '/reports',
          });
        });
      }

      setSearchCatalog(items);
    } catch {
      // Keep existing catalog silently
    }
  };

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notificationsRef.current && !notificationsRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setShowUserMenu(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSearchDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchCatalog.slice(0, 6);
    return searchCatalog
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [searchQuery, searchCatalog]);

  const handleSelectSearchItem = (item: QuickSearchItem) => {
    if (item.datasetId && item.datasetName) {
      localStorage.setItem('insight_ai_active_dataset_id', item.datasetId);
      localStorage.setItem('insight_ai_active_dataset_name', item.datasetName);
    }
    setSearchQuery('');
    setShowSearchDropdown(false);
    navigate(item.path);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (filteredSearchResults.length > 0) {
      handleSelectSearchItem(filteredSearchResults[0]);
    }
  };

  const handleLogout = async () => {
    setShowUserMenu(false);
    // Navigate off ProtectedRoute before clearing auth state so ProtectedRoute does not redirect to /login
    navigate('/', { replace: true });
    try {
      await logout();
      success('Logged out successfully', 'You have been signed out of Insight AI.');
    } catch (e) {
      console.error(e);
    }
  };

  const getCategoryIcon = (category: QuickSearchItem['category']) => {
    switch (category) {
      case 'Dataset':
        return <Database className="w-3.5 h-3.5 text-blue-500 shrink-0" />;
      case 'Document':
        return <FileText className="w-3.5 h-3.5 text-purple-500 shrink-0" />;
      case 'Forecast':
        return <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
      case 'Report':
        return <FileSpreadsheet className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
      default:
        return <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    }
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-colors">
      <div className="flex items-center justify-between h-full px-4 sm:px-6">
        {/* Left side: Mobile Toggle & Quick Search */}
        <div className="flex items-center gap-3 flex-1 max-w-lg" ref={searchRef}>
          <button
            onClick={onOpenMobile}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 lg:hidden cursor-pointer"
            aria-label="Open mobile navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Search bar with instant dropdown */}
          <form onSubmit={handleSearchSubmit} className="relative w-full hidden sm:block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Jump to datasets, forecasts, reports, or pages..."
              value={searchQuery}
              onFocus={() => {
                setShowSearchDropdown(true);
                void refreshSearchCatalog();
              }}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSearchDropdown(true);
              }}
              className="w-full pl-9 pr-8 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {showSearchDropdown && (
              <div className="absolute left-0 right-0 mt-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-2 z-50 animate-scale-in max-h-80 overflow-y-auto">
                {filteredSearchResults.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">
                    No matching workspace assets for "{searchQuery}"
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {filteredSearchResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectSearchItem(item)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/70 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {getCategoryIcon(item.category)}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {item.title}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {item.subtitle}
                            </p>
                          </div>
                        </div>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono uppercase bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                          {item.category}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </form>
        </div>

        {/* Right side utilities */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Backend Status indicator */}
          <div
            className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
              isBackendOnline === true
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800/60'
                : isBackendOnline === false
                ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800/60'
                : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
            }`}
            title={
              backendHealth
                ? `FastAPI ${backendHealth.version} • Uptime: ${backendHealth.uptime_seconds.toFixed(0)}s`
                : 'Pinging FastAPI backend...'
            }
          >
            {isBackendOnline ? (
              <span className="relative flex h-2 w-2 mr-0.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
            ) : isBackendOnline === false ? (
              <AlertCircle className="w-3.5 h-3.5 text-rose-500 animate-pulse" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-slate-400 animate-pulse" />
            )}
            <span className="font-mono text-[10px]">
              {isBackendOnline === true
                ? 'FastAPI Online'
                : isBackendOnline === false
                ? 'Backend Offline'
                : 'API Connecting'}
            </span>
          </div>

          {/* Theme mode toggle */}
          <button
            onClick={toggleTheme}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer"
            aria-label={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            title={`Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`}
          >
            {theme === 'light' ? (
              <Moon className="w-4 h-4 transition-transform duration-200" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400 transition-transform duration-200 rotate-90" />
            )}
          </button>

          {/* Notifications bell */}
          <div className="relative" ref={notificationsRef}>
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer"
              aria-label="View system status notifications"
            >
              <Bell className="w-4 h-4" />
              {isBackendOnline === false && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900 animate-pulse" />
              )}
              {isBackendOnline === true && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
              )}
            </button>

            {/* Notifications Popover */}
            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-3 z-50 animate-scale-in origin-top-right">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800 px-1">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    System Status & Telemetry
                  </h4>
                  <button
                    onClick={() => setShowNotifications(false)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="py-2 space-y-2 text-xs">
                  <div
                    className={`p-2.5 rounded-xl border ${
                      isBackendOnline
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900/40'
                        : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-100 dark:border-rose-900/40'
                    }`}
                  >
                    <p
                      className={`font-medium ${
                        isBackendOnline
                          ? 'text-emerald-900 dark:text-emerald-300'
                          : 'text-rose-900 dark:text-rose-300'
                      }`}
                    >
                      {isBackendOnline ? 'FastAPI Backend Connected' : 'FastAPI Backend Unreachable'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {isBackendOnline && backendHealth
                        ? `Database: ${backendHealth.services?.database || 'unknown'} • Gemini: ${backendHealth.services?.gemini || 'unknown'}`
                        : 'Start the backend server on port 8000 to enable analytics and AI.'}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      Storage & Auth Subsystems
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Storage: {backendHealth?.services?.storage || 'checking'} • Firebase: {backendHealth?.services?.firebase || 'checking'}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* User profile menu */}
          <div className="relative" ref={userMenuRef}>
            <button
              onClick={() => setShowUserMenu(!showUserMenu)}
              className="flex items-center gap-2 p-1 pl-1.5 pr-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="User profile options"
            >
              <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-semibold text-xs flex items-center justify-center shadow-sm">
                {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
              </div>
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 hidden sm:inline">
                {user?.name || 'Account'}
              </span>
            </button>

            {/* Dropdown Menu */}
            {showUserMenu && (
              <div className="absolute right-0 mt-2 w-52 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-1.5 z-50 animate-scale-in origin-top-right text-xs">
                <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {user?.name || 'Insight User'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {user?.email || 'Not signed in'}
                  </p>
                </div>
                <div className="py-1">
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      navigate('/settings');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                    <span>User Profile</span>
                  </button>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      navigate('/settings');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-slate-400" />
                    <span>Workspace Settings</span>
                  </button>
                  <a
                    href={`${import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'}/docs`}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                    <span>FastAPI OpenAPI Docs</span>
                  </a>
                </div>
                <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
