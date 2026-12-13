import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Sparkles } from 'lucide-react';

interface ProtectedRouteProps {
  children?: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100">
        <div className="flex flex-col items-center gap-4 animate-fade-in">
          <div className="relative">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-xl shadow-blue-500/20 animate-pulse">
              <Sparkles className="w-7 h-7" />
            </div>
            <div className="absolute -inset-1 rounded-2xl bg-blue-500/30 blur-md -z-10 animate-ping opacity-30" />
          </div>
          <div className="text-center space-y-1">
            <h3 className="font-semibold text-base tracking-tight">Authenticating Insight AI</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Verifying secure Firebase credentials...</p>
          </div>
          <div className="w-48 h-1 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden mt-2">
            <div className="w-full h-full bg-blue-600 origin-left animate-indeterminate" />
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    // Preserve attempted destination for post-login redirect
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
};
