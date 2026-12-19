import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { isOwnerEmail } from '../config/owner';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import type { RegisteredStudent } from '../types';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  isBlocked: boolean;
  blockedReason: string;
  myYtHandle: string;
  isPreviewMode: boolean;
  authLoading: boolean;
  authError: string | null;
  signInWithGmail: () => Promise<void>;
  enterGuestPreview: () => void;
  exitGuestPreview: () => void;
  updateYtHandle: (handle: string) => Promise<void>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockedReason, setBlockedReason] = useState('');
  const [myYtHandle, setMyYtHandle] = useState('');
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      if (!firebaseUser) {
        setUser(null);
        setIsAdmin(false);
        setIsBlocked(false);
        setBlockedReason('');
        setMyYtHandle('');
        setAuthReady(true);
        return;
      }

      setIsPreviewMode(false);
      setUser(firebaseUser);

      // Strict Owner-only access locked to OWNER_EMAILS exact case-insensitive match
      const ownerFlag = isOwnerEmail(firebaseUser.email, firebaseUser.emailVerified);
      setIsAdmin(ownerFlag);

      // Sync private user profile in /users/{uid} and listen for live Block/Unblock status
      const userRef = doc(db, 'users', firebaseUser.uid);
      try {
        const existingSnap = await getDoc(userRef);
        const displayName = (
          firebaseUser.displayName ||
          (firebaseUser.email || '').split('@')[0] ||
          'Student'
        ).slice(0, 100);
        const photoURL = (firebaseUser.photoURL || '').slice(0, 500);
        const email = (firebaseUser.email || 'student@gmail.com').slice(0, 254);

        if (!existingSnap.exists()) {
          await setDoc(userRef, {
            uid: firebaseUser.uid,
            email,
            displayName,
            photoURL,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(
            userRef,
            {
              displayName,
              photoURL,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      } catch (err) {
        console.warn('Profile sync warning:', err);
      }

      unsubProfile = onSnapshot(
        userRef,
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as RegisteredStudent;
            setMyYtHandle(data.ytHandle || '');
            if (!ownerFlag) {
              setIsBlocked(data.status === 'blocked');
              setBlockedReason(data.blockedReason || '');
            } else {
              setIsBlocked(false);
              setBlockedReason('');
            }
          } else {
            setIsBlocked(false);
            setBlockedReason('');
            setMyYtHandle('');
          }
        },
        () => {
          // ignore if deleted by admin
        }
      );

      setAuthReady(true);
    });

    return () => {
      if (unsubProfile) unsubProfile();
      unsubscribe();
    };
  }, []);

  const signInWithGmail = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setIsPreviewMode(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Gmail.';
      setAuthError(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const enterGuestPreview = () => {
    setAuthError(null);
    setIsPreviewMode(true);
  };

  const exitGuestPreview = () => {
    setIsPreviewMode(false);
  };

  const updateYtHandle = async (handle: string) => {
    if (!user) return;
    const cleanHandle = handle.trim().slice(0, 80);
    await setDoc(
      doc(db, 'users', user.uid),
      {
        ytHandle: cleanHandle,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    setMyYtHandle(cleanHandle);
  };

  const logout = async () => {
    if (isPreviewMode && !user) {
      setIsPreviewMode(false);
      return;
    }
    try {
      await signOut(auth);
      setIsPreviewMode(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'auth/signOut');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        isAdmin,
        isBlocked,
        blockedReason,
        myYtHandle,
        isPreviewMode,
        authLoading,
        authError,
        signInWithGmail,
        enterGuestPreview,
        exitGuestPreview,
        updateYtHandle,
        logout,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
