import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Home,
  LayoutDashboard,
  UploadCloud,
  LineChart,
  Bot,
  FileSearch,
  TrendingUp,
  FileSpreadsheet,
  Settings,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Zap,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useAuth } from '../../context/AuthContext';

interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  name: string;
  path: string;
  icon: React.ElementType;
  badge?: string;
}

const navItems: NavItem[] = [
  { name: 'Home', path: '/', icon: Home },
  { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
  { name: 'Upload Data', path: '/upload', icon: UploadCloud },
  { name: 'Data Analytics', path: '/analytics', icon: LineChart },
  { name: 'AI Assistant', path: '/assistant', icon: Bot, badge: 'ADK' },
  { name: 'Document Intelligence', path: '/documents', icon: FileSearch },
  { name: 'Forecasting', path: '/forecasting', icon: TrendingUp },
  { name: 'Reports', path: '/reports', icon: FileSpreadsheet },
  { name: 'Settings', path: '/settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
}) => {
  const { user } = useAuth();

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-40 flex flex-col bg-white border-r border-slate-200 transition-all duration-300 ease-in-out',
          'dark:bg-slate-900 dark:border-slate-800',
          // Desktop collapse widths
          isCollapsed ? 'lg:w-20' : 'lg:w-64',
          // Mobile open/close transforms
          isMobileOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Brand Header */}
        <div
          className={clsx(
            'relative flex items-center h-16 border-b border-slate-100 dark:border-slate-800/80 transition-all',
            isCollapsed && !isMobileOpen
              ? 'justify-center px-2'
              : 'justify-between px-4'
          )}
        >
          {isCollapsed && !isMobileOpen ? (
            /* Collapsed Brand Header: Centered Logo with Border Expand Button */
            <>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-shrink-0 w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-400 p-[1px] shadow-sm cursor-pointer hover:scale-105 active:scale-95 hover:shadow-md hover:shadow-blue-500/20 transition-all duration-200"
                title="Refresh page"
                aria-label="Refresh Insight AI"
              >
                <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[11px] flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
                </div>
              </button>

              {/* Floating border expand button anchored to sidebar boundary */}
              <button
                onClick={onToggleCollapse}
                className="hidden lg:flex items-center justify-center absolute -right-3 top-5 w-6 h-6 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-all cursor-pointer z-50 hover:bg-slate-50 dark:hover:bg-slate-700 hover:scale-105"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            /* Expanded Brand Header: Logo + Brand Name + Collapse Toggle */
            <>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex items-center gap-3 overflow-hidden group cursor-pointer text-left focus:outline-none"
                title="Refresh page"
                aria-label="Refresh Insight AI"
              >
                <div className="flex-shrink-0 w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-400 p-[1px] shadow-sm transition-transform duration-200 group-hover:scale-105 group-active:scale-95">
                  <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[11px] flex items-center justify-center">
                    <Sparkles className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
                  </div>
                </div>
                <div className="flex flex-col min-w-0 transition-opacity duration-200">
                  <span className="font-bold text-sm tracking-tight text-slate-900 dark:text-slate-100 truncate">
                    Insight AI
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                    Analytics Assistant
                  </span>
                </div>
              </button>

              {/* Desktop collapse toggle button */}
              <button
                onClick={onToggleCollapse}
                className="hidden lg:flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        {/* Navigation Menu */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                onClick={onCloseMobile}
                className={({ isActive }) =>
                  clsx(
                    'flex items-center rounded-xl text-xs font-medium transition-all duration-200 group relative active:scale-[0.98]',
                    isCollapsed && !isMobileOpen
                      ? 'justify-center py-2.5 px-0'
                      : 'gap-3 px-3 py-2.5',
                    isActive
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 font-semibold shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200 hover:translate-x-0.5'
                  )
                }
                title={isCollapsed && !isMobileOpen ? item.name : undefined}
              >
                <Icon
                  className={clsx(
                    'w-4 h-4 flex-shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3',
                    'group-hover:text-blue-600 dark:group-hover:text-blue-400'
                  )}
                />

                {(!isCollapsed || isMobileOpen) && (
                  <span className="truncate flex-1">{item.name}</span>
                )}

                {(!isCollapsed || isMobileOpen) && item.badge && (
                  <span className="px-1.5 py-0.5 text-[9px] uppercase font-bold tracking-wider rounded-md bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Plan & System Tier Callout */}
        {(!isCollapsed || isMobileOpen) && (
          <div className="p-3 mx-3 mb-2 rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50/60 border border-blue-100 dark:from-slate-800/60 dark:to-slate-800/20 dark:border-slate-700/60 text-xs">
            <div className="flex items-center gap-2 font-semibold text-blue-900 dark:text-blue-300 mb-1">
              <Zap className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{user?.plan || 'Pro'} Workspace</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-tight">
              Google ADK Multi-Agent & Gemini 1.5 Pro Enabled
            </p>
          </div>
        )}

        {/* User Footer Profile */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800/80">
          <div
            className={clsx(
              'flex items-center',
              isCollapsed && !isMobileOpen ? 'justify-center' : 'gap-3'
            )}
          >
            <div
              className="w-8 h-8 rounded-full bg-blue-600 text-white font-semibold text-xs flex items-center justify-center flex-shrink-0 shadow-sm"
              title={isCollapsed && !isMobileOpen ? (user?.name || 'User') : undefined}
            >
              {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
            </div>
            {(!isCollapsed || isMobileOpen) && (
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {user?.name || 'Guest User'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {user?.email || 'guest@insightai.io'}
                </span>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
};
