import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';

// Protected Route Guard
import { ProtectedRoute } from './components/common/ProtectedRoute';

// Layouts
import { AppLayout } from './components/layout/AppLayout';
import { AuthLayout } from './components/layout/AuthLayout';

// Public & SaaS Pages
import { HomePage } from './pages/home/HomePage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { UploadDataPage } from './pages/upload/UploadDataPage';
import { DataAnalyticsPage } from './pages/analytics/DataAnalyticsPage';
import { AIAssistantPage } from './pages/assistant/AIAssistantPage';
import { DocumentIntelligencePage } from './pages/documents/DocumentIntelligencePage';
import { ForecastingPage } from './pages/forecasting/ForecastingPage';
import { ReportsPage } from './pages/reports/ReportsPage';
import { SettingsPage } from './pages/settings/SettingsPage';

// Auth Pages
import { LoginPage } from './pages/auth/LoginPage';
import { SignUpPage } from './pages/auth/SignUpPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              {/* Public Landing Homepage */}
              <Route path="/" element={<HomePage />} />

              {/* Authenticated & Protected SaaS Dashboard Shell */}
              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/upload" element={<UploadDataPage />} />
                <Route path="/analytics" element={<DataAnalyticsPage />} />
                <Route path="/assistant" element={<AIAssistantPage />} />
                <Route path="/documents" element={<DocumentIntelligencePage />} />
                <Route path="/forecasting" element={<ForecastingPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>

              {/* Public Authentication Shell */}
              <Route element={<AuthLayout />}>
                <Route path="login" element={<LoginPage />} />
                <Route path="signup" element={<SignUpPage />} />
                <Route path="forgot-password" element={<ForgotPasswordPage />} />
              </Route>

              {/* Catch-all redirect */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
};

export default App;
