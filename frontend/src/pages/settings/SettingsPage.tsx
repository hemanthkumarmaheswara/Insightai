import React, { useState, useEffect, useCallback } from 'react';
import {
  Key,
  User,
  Palette,
  Bell,
  Save,
  CheckCircle2,
  Moon,
  Sun,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { Input, Select } from '../../components/common/Input';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { apiService } from '../../services/api';
import type { HealthResponse } from '../../types/api';

const NOTIF_PREFS_KEY = 'insight_ai_notification_prefs';

export const SettingsPage: React.FC = () => {
  const { user, sendEmailVerificationLink, updateUserProfile } = useAuth();
  const { theme, setTheme } = useTheme();
  const { success, error } = useToast();

  const [activeSection, setActiveSection] = useState<'profile' | 'api_keys' | 'appearance' | 'notifications'>('profile');

  // Form states
  const [name, setName] = useState(user?.name || '');
  const [email] = useState(user?.email || '');
  const [role, setRole] = useState(user?.role || 'Data Analyst');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Verification & test states
  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const [isTestingMe, setIsTestingMe] = useState(false);
  const [backendProfile, setBackendProfile] = useState<any>(null);

  // Live service health status (backend-only credentials)
  const [healthData, setHealthData] = useState<HealthResponse | null>(null);
  const [isLoadingHealth, setIsLoadingHealth] = useState(false);

  // Notification preferences persisted to localStorage
  const [notifIngestion, setNotifIngestion] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(NOTIF_PREFS_KEY);
      return saved ? JSON.parse(saved).ingestion !== false : true;
    } catch {
      return true;
    }
  });
  const [notifForecast, setNotifForecast] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(NOTIF_PREFS_KEY);
      return saved ? JSON.parse(saved).forecast !== false : true;
    } catch {
      return true;
    }
  });

  const fetchIntegrationHealth = useCallback(async () => {
    setIsLoadingHealth(true);
    try {
      const data = await apiService.checkV1Health();
      setHealthData(data);
    } catch (err: any) {
      console.warn('Could not load integration health:', err);
    } finally {
      setIsLoadingHealth(false);
    }
  }, []);

  useEffect(() => {
    if (activeSection === 'api_keys' && !healthData) {
      void fetchIntegrationHealth();
    }
  }, [activeSection, healthData, fetchIntegrationHealth]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      error('Validation Error', 'Display name cannot be empty.');
      return;
    }

    setIsSavingProfile(true);
    try {
      await updateUserProfile(name, role);
      success('Profile Updated', 'Your display name has been synced with Firebase & PostgreSQL.');
    } catch (err: any) {
      error('Update Failed', err.message || 'Could not update profile.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSaveNotifications = () => {
    localStorage.setItem(
      NOTIF_PREFS_KEY,
      JSON.stringify({ ingestion: notifIngestion, forecast: notifForecast })
    );
    success('Preferences Saved', 'Notification options updated.');
  };

  const handleSendVerification = async () => {
    setIsSendingVerification(true);
    try {
      await sendEmailVerificationLink();
      success('Verification Dispatched', 'Check your inbox for the Firebase confirmation link.');
    } catch (err: any) {
      error('Verification Error', err.message || 'Could not send verification email.');
    } finally {
      setIsSendingVerification(false);
    }
  };

  const handleTestProtectedEndpoint = async () => {
    setIsTestingMe(true);
    try {
      const data = await apiService.getCurrentUser();
      setBackendProfile(data);
      success('Token Verified (HTTP 200)', `Verified by FastAPI. PostgreSQL User ID: ${data.id}`);
    } catch (err: any) {
      error('Verification Failed', err.message || 'Protected endpoint rejected request.');
    } finally {
      setIsTestingMe(false);
    }
  };

  const services = healthData?.services || {};

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Workspace Settings & Configuration
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
          Manage your personal profile, verify backend AI/cloud integrations, and customize theme preferences.
        </p>
      </div>

      {/* Main Settings Layout: Navigation Tabs & Detail Panel */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {/* Left Navigation Tabs */}
        <div className="space-y-1">
          {[
            { id: 'profile', label: 'User Profile', icon: User },
            { id: 'api_keys', label: 'Backend Integrations', icon: Key },
            { id: 'appearance', label: 'Theme & Display', icon: Palette },
            { id: 'notifications', label: 'Notifications', icon: Bell },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSection(tab.id as typeof activeSection)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer text-left ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Settings Content */}
        <div key={activeSection} className="md:col-span-3 space-y-6 animate-fade-in">
          {/* Section 1: User Profile */}
          {activeSection === 'profile' && (
            <Card>
              <CardHeader>
                <CardTitle>Personal Profile</CardTitle>
                <CardDescription>Update your display name and inspect Firebase authentication details</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveProfile} className="space-y-4 max-w-lg">
                  <Input
                    label="Full Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />

                  <Input
                    label="Email Address"
                    type="email"
                    value={email}
                    disabled
                    helperText="Managed by your Firebase Authentication account"
                  />

                  <Select
                    label="Organization Role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as any)}
                    options={[
                      { value: 'Data Analyst', label: 'Data Analyst' },
                      { value: 'Data Scientist', label: 'Data Scientist' },
                      { value: 'Executive / Stakeholder', label: 'Executive / Stakeholder' },
                      { value: 'Admin', label: 'Workspace Administrator' },
                    ]}
                  />

                  <div className="pt-2">
                    <Button
                      type="submit"
                      size="md"
                      isLoading={isSavingProfile}
                      leftIcon={<Save className="w-4 h-4" />}
                    >
                      Save Changes
                    </Button>
                  </div>
                </form>

                {/* Firebase Authentication Security Details */}
                <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Firebase Authentication Status
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-1">
                      <span className="text-slate-500 font-medium block">Firebase UID</span>
                      <code className="text-blue-600 dark:text-blue-400 font-mono break-all text-[11px]">
                        {user?.uid || user?.id || 'Anonymous / Offline'}
                      </code>
                    </div>

                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-1">
                      <span className="text-slate-500 font-medium block">Email Verification</span>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1 font-semibold ${user?.emailVerified ? 'text-emerald-600' : 'text-amber-500'}`}>
                          {user?.emailVerified ? 'Verified' : 'Unverified'}
                        </span>
                        {!user?.emailVerified && (
                          <button
                            type="button"
                            onClick={handleSendVerification}
                            disabled={isSendingVerification}
                            className="text-xs text-blue-600 dark:text-blue-400 underline hover:opacity-80 cursor-pointer disabled:opacity-50"
                          >
                            {isSendingVerification ? 'Sending...' : 'Resend Link'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Test Protected API /api/v1/me */}
                  <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h5 className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                          Verify Protected Request (GET /api/v1/me)
                        </h5>
                        <p className="text-[11px] text-blue-700/80 dark:text-blue-300/80">
                          Calls FastAPI backend with your Firebase ID token attached in Authorization header.
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={handleTestProtectedEndpoint}
                        isLoading={isTestingMe}
                      >
                        Test /api/v1/me
                      </Button>
                    </div>

                    {backendProfile && (
                      <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono overflow-x-auto text-slate-800 dark:text-slate-200">
                        <pre>{JSON.stringify(backendProfile, null, 2)}</pre>
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Section 2: Backend Cloud & AI Integrations (Security-Verified Server-Side Status) */}
          {activeSection === 'api_keys' && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-3">
                <div>
                  <CardTitle>Cloud & AI Model Integrations</CardTitle>
                  <CardDescription>
                    Live status of server-side credentials for Gemini SDK, Supabase PostgreSQL, Storage, and Firebase
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={fetchIntegrationHealth}
                  isLoading={isLoadingHealth}
                  leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isLoadingHealth ? 'animate-spin' : ''}`} />}
                >
                  Check Status
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 text-xs flex items-start gap-2.5 text-emerald-900 dark:text-emerald-200">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Privileged API Keys Secured Server-Side</p>
                    <p className="text-[11px] opacity-90 mt-0.5">
                      Gemini API keys, Supabase service-role credentials, and Firebase Admin certificates are kept strictly on the FastAPI backend (<code className="font-mono">backend/.env</code>) and never exposed to client browsers.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {[
                    {
                      label: 'PostgreSQL Database',
                      status: services.database,
                      ok: services.database === 'healthy',
                      detail: 'SQLAlchemy 2 Async Engine & User Ownership',
                    },
                    {
                      label: 'Supabase Private Storage',
                      status: services.storage,
                      ok: services.storage === 'configured',
                      detail: 'user-uploads & generated-reports buckets',
                    },
                    {
                      label: 'Google Gemini & ADK',
                      status: services.gemini,
                      ok: services.gemini === 'configured',
                      detail: 'Copilot reasoning, embeddings & PDF synthesis',
                    },
                    {
                      label: 'Firebase Admin Auth',
                      status: services.firebase,
                      ok: services.firebase === 'configured',
                      detail: 'JWT verification & tenant isolation',
                    },
                  ].map((svc) => (
                    <div
                      key={svc.label}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 flex items-start justify-between gap-3"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{svc.label}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{svc.detail}</div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                          svc.ok
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                        }`}
                      >
                        {svc.ok ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                        {svc.status || 'Unknown'}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Section 3: Appearance & Theme */}
          {activeSection === 'appearance' && (
            <Card>
              <CardHeader>
                <CardTitle>Theme & Interface Aesthetics</CardTitle>
                <CardDescription>Switch between polished light theme and modern dark mode</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-md">
                  {/* Light theme option */}
                  <div
                    onClick={() => {
                      setTheme('light');
                      success('Theme Updated', 'Switched to polished light theme.');
                    }}
                    className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between ${
                      theme === 'light'
                        ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20 shadow-sm'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600">
                        <Sun className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Light Theme
                        </div>
                        <div className="text-[11px] text-slate-500">Crisp, clean corporate styling</div>
                      </div>
                    </div>
                    {theme === 'light' && <CheckCircle2 className="w-5 h-5 text-blue-600" />}
                  </div>

                  {/* Dark theme option */}
                  <div
                    onClick={() => {
                      setTheme('dark');
                      success('Theme Updated', 'Switched to modern dark theme.');
                    }}
                    className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between ${
                      theme === 'dark'
                        ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20 shadow-sm'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400">
                        <Moon className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Dark Mode
                        </div>
                        <div className="text-[11px] text-slate-500">High-contrast atmospheric night mode</div>
                      </div>
                    </div>
                    {theme === 'dark' && <CheckCircle2 className="w-5 h-5 text-blue-600" />}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Section 4: Notifications */}
          {activeSection === 'notifications' && (
            <Card>
              <CardHeader>
                <CardTitle>Notification Preferences</CardTitle>
                <CardDescription>Choose how Insight AI alerts you on background jobs</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 max-w-lg text-xs">
                <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifIngestion}
                    onChange={(e) => setNotifIngestion(e.target.checked)}
                    className="mt-0.5 rounded text-blue-600"
                  />
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                      Dataset Ingestion Alerts
                    </span>
                    <span className="text-slate-500">
                      Receive notifications when large CSV or Excel files finish schema validation.
                    </span>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifForecast}
                    onChange={(e) => setNotifForecast(e.target.checked)}
                    className="mt-0.5 rounded text-blue-600"
                  />
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                      Forecast Model Completion
                    </span>
                    <span className="text-slate-500">
                      Get pinged when time-series estimators finish fitting and evaluating.
                    </span>
                  </div>
                </label>

                <div className="pt-2">
                  <Button size="sm" onClick={handleSaveNotifications}>
                    Save Preferences
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};
