import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as fbSignOut,
  sendPasswordResetEmail as fbSendPasswordResetEmail,
  sendEmailVerification as fbSendEmailVerification,
  updateProfile as fbUpdateProfile,
  onAuthStateChanged,
  type User as FirebaseUser,
  type Auth,
} from 'firebase/auth';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyA9HNHMC9vaQIQ-ithDUf0nwILUcAsgJGQ',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'insightflow-1109.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'insightflow-1109',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'insightflow-1109.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '855813311506',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:855813311506:web:c44bffd85a2338c8569ccb',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-W554SHDHCP',
};

// Singleton App & Auth instances
export const app: FirebaseApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const auth: Auth = getAuth(app);

// Google OAuth Provider
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/**
 * Helper to fetch the current user's Firebase ID token for authenticating backend requests.
 */
export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  try {
    return await currentUser.getIdToken(forceRefresh);
  } catch (err) {
    console.error('Failed to retrieve Firebase ID token:', err);
    return null;
  }
}

export {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  fbSignOut,
  fbSendPasswordResetEmail,
  fbSendEmailVerification,
  fbUpdateProfile,
  onAuthStateChanged,
  type FirebaseUser,
};
