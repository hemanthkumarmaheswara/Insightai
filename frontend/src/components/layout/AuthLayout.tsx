import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sparkles, Sun, Moon } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { ToastContainer } from '../common/ToastContainer';

export const AuthLayout: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();

  return (
    <div className="relative overflow-hidden min-h-screen bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100 flex flex-col justify-between p-4 sm:p-6 transition-colors duration-200">
      {/* Subtle Ambient Background Motion */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10" aria-hidden="true">
        <div className="absolute inset-0 bg-dot-grid opacity-55 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
        <div className="absolute -top-28 -left-24 w-96 h-96 rounded-full bg-blue-400/18 dark:bg-blue-600/12 blur-3xl animate-blob" />
        <div
          className="absolute -bottom-32 -right-24 w-[28rem] h-[28rem] rounded-full bg-indigo-400/18 dark:bg-indigo-600/12 blur-3xl animate-blob"
          style={{ animationDelay: '-5s' }}
        />
      </div>

      {/* Top Header */}
      <div className="relative z-10 flex items-center justify-between max-w-6xl w-full mx-auto animate-fade-in-down">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="flex items-center gap-2.5 group cursor-pointer text-left focus:outline-none"
          title="Refresh page"
          aria-label="Refresh Insight AI"
        >
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-400 p-[1px] shadow-sm transition-transform duration-200 group-hover:scale-105 group-active:scale-95">
            <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[11px] flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
            </div>
          </div>
          <span className="font-bold text-base tracking-tight text-slate-900 dark:text-slate-100">
            Insight AI
          </span>
        </button>

        <button
          onClick={toggleTheme}
          className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label="Toggle theme"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-400" />}
        </button>
      </div>

      {/* Centered Auth Card Area */}
      <div className="relative z-10 flex-1 flex items-center justify-center py-8">
        <div key={location.pathname} className="w-full max-w-md animate-scale-in">
          <Outlet />
        </div>
      </div>

      {/* Footer */}
      <div className="text-center text-xs text-slate-400 dark:text-slate-500 py-2">
        <p>© 2026 Insight AI – AI-Powered Data Analytics Assistant. All rights reserved.</p>
      </div>

      {/* Toast notifications */}
      <ToastContainer />
    </div>
  );
};
