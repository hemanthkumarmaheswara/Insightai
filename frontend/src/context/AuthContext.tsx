import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  fbSignOut,
  fbSendPasswordResetEmail,
  fbSendEmailVerification,
  fbUpdateProfile,
  onAuthStateChanged,
  type FirebaseUser,
} from '../services/firebase';
import type { User } from '../types';
import { apiService } from '../services/api';

export interface AuthContextType {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  login: (email: string, password?: string) => Promise<boolean>;
  signup: (name: string, email: string, password?: string) => Promise<boolean>;
  loginWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  sendEmailVerificationLink: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  loginAsDemo: () => Promise<boolean>;
  updateUserProfile: (displayName: string, role?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function mapFirebaseUserToUser(fbUser: FirebaseUser): User {
  return {
    id: fbUser.uid,
    uid: fbUser.uid,
    name: fbUser.displayName || (fbUser.email ? fbUser.email.split('@')[0] : 'Insight User'),
    email: fbUser.email || '',
    avatarUrl: fbUser.photoURL || undefined,
    photoURL: fbUser.photoURL || undefined,
    emailVerified: fbUser.emailVerified,
    role: 'Data Analyst',
    plan: 'Pro',
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<User | null>(() => {
    const devToken = localStorage.getItem('insight_ai_dev_token');
    if (devToken) {
      return {
        id: devToken,
        uid: devToken,
        name: 'Senior Data Analyst (Demo)',
        email: `${devToken}@insightflow-1109.firebaseapp.com`,
        role: 'Data Analyst',
        plan: 'Enterprise',
        emailVerified: true,
      };
    }
    return null;
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  // Subscribe to Firebase Authentication state persistence
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (currentFbUser) => {
        if (currentFbUser) {
          setFirebaseUser(currentFbUser);
          setUser(mapFirebaseUserToUser(currentFbUser));
        } else {
          setFirebaseUser(null);
          const devToken = localStorage.getItem('insight_ai_dev_token');
          if (devToken) {
            setUser({
              id: devToken,
              uid: devToken,
              name: 'Senior Data Analyst (Demo)',
              email: `${devToken}@insightflow-1109.firebaseapp.com`,
              role: 'Data Analyst',
              plan: 'Enterprise',
              emailVerified: true,
            });
          } else {
            setUser(null);
          }
        }
        setIsLoading(false);
      },
      (error) => {
        console.error('Firebase Auth state change error:', error);
        setAuthError(error.message);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  /**
   * Email and password sign in
   */
  const login = async (email: string, password?: string): Promise<boolean> => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const pwd = password || 'InsightAI@2026';
      const userCredential = await signInWithEmailAndPassword(auth, email.trim(), pwd);
      const appUser = mapFirebaseUserToUser(userCredential.user);
      setFirebaseUser(userCredential.user);
      setUser(appUser);
      return true;
    } catch (err: any) {
      const message = formatFirebaseAuthError(err);
      setAuthError(message);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Email and password sign up with automatic display name update and email verification
   */
  const signup = async (name: string, email: string, password?: string): Promise<boolean> => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const pwd = password || 'InsightAI@2026';
      const userCredential = await createUserWithEmailAndPassword(auth, email.trim(), pwd);
      const createdUser = userCredential.user;

      // Update Firebase Profile display name
      if (name.trim()) {
        try {
          await fbUpdateProfile(createdUser, {
            displayName: name.trim(),
          });
        } catch (profileErr) {
          console.warn('Could not update profile name on signup:', profileErr);
        }
      }

      // Send Firebase Email Verification
      try {
        await fbSendEmailVerification(createdUser);
      } catch (verifyErr) {
        console.warn('Could not dispatch initial email verification:', verifyErr);
      }

      const appUser = mapFirebaseUserToUser(createdUser);
      if (name.trim()) {
        appUser.name = name.trim();
      }
      setFirebaseUser(createdUser);
      setUser(appUser);
      return true;
    } catch (err: any) {
      const message = formatFirebaseAuthError(err);
      setAuthError(message);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Google OAuth Popup Sign In
   */
  const loginWithGoogle = async (): Promise<boolean> => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const appUser = mapFirebaseUserToUser(result.user);
      setFirebaseUser(result.user);
      setUser(appUser);
      return true;
    } catch (err: any) {
      const message = formatFirebaseAuthError(err);
      setAuthError(message);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Sign out
   */
  const logout = async (): Promise<void> => {
    setIsLoading(true);
    try {
      await fbSignOut(auth);
      setFirebaseUser(null);
      setUser(null);
      localStorage.removeItem('insight_ai_dev_token');
    } catch (err: any) {
      console.error('Firebase sign out failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * One-click Demo Analyst Login for instant testing & evaluation
   */
  const loginAsDemo = async (): Promise<boolean> => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const devToken = 'dev-analyst-user';
      localStorage.setItem('insight_ai_dev_token', devToken);
      setUser({
        id: devToken,
        uid: devToken,
        name: 'Senior Data Analyst (Demo)',
        email: `${devToken}@insightflow-1109.firebaseapp.com`,
        role: 'Data Analyst',
        plan: 'Enterprise',
        emailVerified: true,
      });
      return true;
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Password Reset
   */
  const resetPassword = async (email: string): Promise<void> => {
    setAuthError(null);
    try {
      await fbSendPasswordResetEmail(auth, email.trim());
    } catch (err: any) {
      const message = formatFirebaseAuthError(err);
      setAuthError(message);
      throw new Error(message);
    }
  };

  /**
   * Send Email Verification
   */
  const sendEmailVerificationLink = async (): Promise<void> => {
    if (!auth.currentUser) {
      throw new Error('No user is currently signed in to send verification email.');
    }
    setAuthError(null);
    try {
      await fbSendEmailVerification(auth.currentUser);
    } catch (err: any) {
      const message = formatFirebaseAuthError(err);
      setAuthError(message);
      throw new Error(message);
    }
  };

  /**
   * Retrieve refreshed Firebase token
   */
  const getIdToken = async (forceRefresh = false): Promise<string | null> => {
    if (!auth.currentUser) return null;
    return await auth.currentUser.getIdToken(forceRefresh);
  };

  /**
   * Update user display name (Firebase + Backend PostgreSQL + local state)
   */
  const updateUserProfile = async (displayName: string, role?: string): Promise<void> => {
    const trimmed = displayName.trim();
    if (!trimmed) {
      throw new Error('Display name cannot be empty.');
    }

    if (auth.currentUser) {
      await fbUpdateProfile(auth.currentUser, { displayName: trimmed });
    }

    try {
      await apiService.updateUserProfile({ display_name: trimmed });
    } catch (backendErr) {
      console.warn('Backend profile sync warning:', backendErr);
    }

    setUser((prev) =>
      prev
        ? {
            ...prev,
            name: trimmed,
            role: (role as User['role']) || prev.role,
          }
        : prev
    );
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        isAuthenticated: !!user,
        isLoading,
        authError,
        clearAuthError,
        login,
        signup,
        loginWithGoogle,
        logout,
        resetPassword,
        sendEmailVerificationLink,
        getIdToken,
        loginAsDemo,
        updateUserProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

function formatFirebaseAuthError(err: any): string {
  if (!err) return 'An unexpected authentication error occurred.';
  const code = err.code || '';
  switch (code) {
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password. Please verify your credentials.';
    case 'auth/email-already-in-use':
      return 'This email address is already registered. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters.';
    case 'auth/invalid-email':
      return 'Invalid email address format.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.';
    case 'auth/too-many-requests':
      return 'Too many unsuccessful attempts. Access temporarily disabled. Try again later or reset password.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before finishing authentication.';
    case 'auth/cancelled-popup-request':
      return 'Authentication request was cancelled.';
    case 'auth/network-request-failed':
      return 'Network error: Check your internet connection and Firebase domain settings.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Console.';
    default:
      return err.message || 'Authentication operation failed.';
  }
}
