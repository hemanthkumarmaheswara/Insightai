import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft, CheckCircle2, Send, AlertCircle } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export const ForgotPasswordPage: React.FC = () => {
  const { resetPassword, authError, clearAuthError } = useAuth();
  const { success, error } = useToast();

  const [email, setEmail] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    if (!email.trim()) {
      setLocalError('Please enter your account email address.');
      return;
    }

    setIsLoading(true);
    try {
      await resetPassword(email);
      setIsSubmitted(true);
      success('Reset Dispatched', `Firebase password recovery link sent to ${email}`);
    } catch (err: any) {
      const msg = err.message || 'Unable to dispatch reset email. Please verify your address.';
      setLocalError(msg);
      error('Reset Failed', msg);
    } finally {
      setIsLoading(false);
    }
  };

  const activeError = localError || authError;

  return (
    <Card className="shadow-2xl border-slate-200 dark:border-slate-800">
      <CardHeader className="text-center pb-2">
        <CardTitle className="text-xl sm:text-2xl">Reset your password</CardTitle>
        <CardDescription>
          {isSubmitted
            ? 'Check your inbox for password reset instructions'
            : 'Enter the email associated with your Firebase account'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-3">
        {activeError && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1">
              <span className="font-semibold">Notice: </span>
              {activeError}
            </div>
          </div>
        )}

        {isSubmitted ? (
          <div className="space-y-4 text-center py-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                Firebase recovery link dispatched to:
              </p>
              <p className="font-mono text-blue-600 dark:text-blue-400">{email}</p>
              <p className="text-slate-500 pt-2">
                Click the link in the email to set a new password, then return to sign in.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setIsSubmitted(false);
                setLocalError(null);
              }}
              className="mt-2"
            >
              Try another email
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Account Email Address"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="name@company.com"
              leftIcon={<Mail className="w-4 h-4" />}
              required
              disabled={isLoading}
            />

            <Button
              type="submit"
              size="md"
              className="w-full"
              isLoading={isLoading}
              rightIcon={<Send className="w-3.5 h-3.5" />}
            >
              Send Password Reset Link
            </Button>
          </form>
        )}

        <div className="text-center pt-2">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
          </Link>
        </div>
      </CardContent>
    </Card>
  );
};
