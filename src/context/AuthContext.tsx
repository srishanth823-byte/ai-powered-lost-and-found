import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider, BOOTSTRAP_ADMIN_EMAIL } from '../lib/firebase';
import { checkIsAdminInDb, syncUserProfile } from '../lib/firestoreService';
import type { UserProfile } from '../types';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  isEmailVerified: boolean;
  signInWithGoogle: () => Promise<void>;
  registerWithEmail: (
    name: string,
    email: string,
    password: string,
    campusRole: UserProfile['campusRole'],
    organization: string
  ) => Promise<{ needsVerification: boolean }>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const PENDING_REG_KEY = 'retrace_pending_reg';

  const loadUserContext = async (fbUser: FirebaseUser | null) => {
    if (!fbUser) {
      setProfile(null);
      setIsAdmin(false);
      return;
    }
    try {
      let pendingOverrides:
        | Partial<Pick<UserProfile, 'displayName' | 'campusRole' | 'organization'>>
        | undefined;
      try {
        const raw = sessionStorage.getItem(PENDING_REG_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.uid === fbUser.uid) {
            pendingOverrides = {
              displayName: parsed.displayName,
              campusRole: parsed.campusRole,
              organization: parsed.organization,
            };
          }
        }
      } catch {
        // ignore storage errors
      }

      const synced = await syncUserProfile(fbUser, pendingOverrides);
      if (fbUser.emailVerified && pendingOverrides) {
        try {
          sessionStorage.removeItem(PENDING_REG_KEY);
        } catch {
          // ignore
        }
      }
      setProfile(synced);
      const bootstrapAdmin =
        fbUser.emailVerified && fbUser.email === BOOTSTRAP_ADMIN_EMAIL;
      const dbAdmin = fbUser.emailVerified ? await checkIsAdminInDb(fbUser.uid) : false;
      setIsAdmin(bootstrapAdmin || dbAdmin);
    } catch (err) {
      console.error('Error hydrating user profile:', err);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      await loadUserContext(fbUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    const result = await signInWithPopup(auth, googleProvider);
    await loadUserContext(result.user);
  };

  const registerWithEmail = async (
    name: string,
    email: string,
    password: string,
    campusRole: UserProfile['campusRole'],
    organization: string
  ) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: name.trim() });
    await sendEmailVerification(cred.user);
    const overrides = {
      displayName: name.trim(),
      campusRole,
      organization: organization.trim() || 'University Campus',
    };
    try {
      sessionStorage.setItem(
        PENDING_REG_KEY,
        JSON.stringify({ uid: cred.user.uid, ...overrides })
      );
    } catch {
      // ignore
    }
    const synced = await syncUserProfile(cred.user, overrides);
    setProfile(synced);
    return { needsVerification: !cred.user.emailVerified };
  };

  const loginWithEmail = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    await loadUserContext(cred.user);
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshProfile = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setFirebaseUser(auth.currentUser);
      await loadUserContext(auth.currentUser);
    }
  };

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
    setIsAdmin(false);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        isAdmin,
        isEmailVerified: Boolean(firebaseUser?.emailVerified),
        signInWithGoogle,
        registerWithEmail,
        loginWithEmail,
        resendVerificationEmail,
        refreshProfile,
        logout,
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
