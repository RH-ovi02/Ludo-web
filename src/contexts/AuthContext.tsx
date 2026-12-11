import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isOfflineFirestoreError,
  OperationType,
  safePopupRedirectResolver,
} from '../lib/firebase';
import {
  adminSeedInitialDataIfEmpty,
  DEFAULT_PLATFORM_SETTINGS,
  subscribeSettings,
  subscribeUserNotifications,
} from '../lib/firestoreService';
import type { Language, PlatformSettings, UserNotification, UserProfile } from '../types';

const BOOTSTRAP_ADMIN_EMAIL = 'tttsg4498@gmail.com';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  settings: PlatformSettings;
  notifications: UserNotification[];
  unreadCount: number;
  isAdmin: boolean;
  isVerified: boolean;
  loading: boolean;
  connectionError: string | null;
  retryConnection: () => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithCredentials: (identifier: string, password: string) => Promise<void>;
  signUpWithCredentials: (params: {
    identifier: string;
    password: string;
    displayName: string;
    ludoUsername: string;
    phone?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshUserSession: () => Promise<void>;
  updateAccountDisplayName: (displayName: string) => Promise<void>;
  updateAccountPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  hasPasswordProvider: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeIdentifierToEmail(identifier: string): { email: string; isPhoneAlias: boolean; phone?: string } {
  const trimmed = identifier.trim();
  if (trimmed.includes('@')) {
    return { email: trimmed.toLowerCase(), isPhoneAlias: false };
  }
  const digits = trimmed.replace(/[^\d]/g, '');
  if (digits.length < 8) {
    throw new Error('Enter a valid email address or mobile phone number.');
  }
  return {
    email: `p${digits}@phone.ludoarena.app`,
    isPhoneAlias: true,
    phone: trimmed,
  };
}

async function getDocWithRetry(ref: ReturnType<typeof doc>, attempts = 3) {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await getDoc(ref);
    } catch (err) {
      lastError = err;
      if (!isOfflineFirestoreError(err) || i === attempts - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastError;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [settings, setSettings] = useState<PlatformSettings>(
    DEFAULT_PLATFORM_SETTINGS as PlatformSettings
  );
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [, setSessionTick] = useState(0);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const popupInFlightRef = useRef(false);
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem('ludoarena_lang');
    return saved === 'bn' ? 'bn' : 'en';
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('ludoarena_lang', lang);
  };

  const retryConnection = () => {
    setConnectionError(null);
    setRetryTick((n) => n + 1);
  };

  useEffect(() => {
    const unsubSettings = subscribeSettings(setSettings);
    return () => unsubSettings();
  }, [retryTick]);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubNotifs: (() => void) | null = null;
    let active = true;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) unsubProfile();
      if (unsubNotifs) unsubNotifs();

      if (!active) return;
      setFirebaseUser(user);
      setConnectionError(null);

      if (!user) {
        setProfile(null);
        setHasAdminDoc(false);
        setNotifications([]);
        setLoading(false);
        return;
      }

      try {
        const isBootstrapAdmin =
          user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified;

        const adminRef = doc(db, 'admins', user.uid);
        const adminSnap = await getDocWithRetry(adminRef);
        if (!active) return;

        if (adminSnap.exists()) {
          setHasAdminDoc(true);
        } else if (isBootstrapAdmin) {
          await setDoc(adminRef, {
            uid: user.uid,
            email: user.email || BOOTSTRAP_ADMIN_EMAIL,
            createdAt: serverTimestamp(),
          });
          setHasAdminDoc(true);
        } else {
          setHasAdminDoc(false);
        }

        const userRef = doc(db, 'users', user.uid);
        const userSnap = await getDocWithRetry(userRef);
        if (!active) return;

        if (!userSnap.exists()) {
          const initialRole = isBootstrapAdmin ? 'admin' : 'user';
          await setDoc(userRef, {
            uid: user.uid,
            displayName: (user.displayName || user.email?.split('@')[0] || 'Player').slice(0, 60),
            email: user.email || '',
            phone: user.phoneNumber || '',
            ludoUsername: '',
            role: initialRole,
            depositBalance: 0,
            winningBalance: 0,
            matchesPlayed: 0,
            matchesWon: 0,
            isBanned: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        if (isBootstrapAdmin || adminSnap.exists()) {
          await adminSeedInitialDataIfEmpty();
        }

        if (!active) return;

        unsubProfile = onSnapshot(
          userRef,
          (snap) => {
            if (snap.exists()) {
              setProfile(snap.data() as UserProfile);
            }
            setConnectionError(null);
            setLoading(false);
          },
          (err) => {
            if (isOfflineFirestoreError(err)) {
              setConnectionError('Unable to reach Firestore. Check your network and retry.');
              setLoading(false);
              return;
            }
            handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
          }
        );

        unsubNotifs = subscribeUserNotifications(user.uid, setNotifications);
      } catch (err) {
        if (!active) return;
        setLoading(false);
        if (isOfflineFirestoreError(err)) {
          setConnectionError(
            'Unable to reach Cloud Firestore right now. Please check your connection and click Retry.'
          );
          return;
        }
        console.error('Auth profile sync error:', err);
        setConnectionError(
          err instanceof Error ? err.message : 'Failed to load player profile.'
        );
      }
    });

    return () => {
      active = false;
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubNotifs) unsubNotifs();
    };
  }, [retryTick]);

  const signInWithGoogle = async () => {
    if (popupInFlightRef.current) {
      return;
    }
    popupInFlightRef.current = true;
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider, safePopupRedirectResolver);
      setAuthModalOpen(false);
    } finally {
      popupInFlightRef.current = false;
    }
  };

  const signInWithCredentials = async (identifier: string, password: string) => {
    await auth.authStateReady();
    const { email } = normalizeIdentifierToEmail(identifier);
    await signInWithEmailAndPassword(auth, email, password);
    setAuthModalOpen(false);
  };

  const signUpWithCredentials = async (params: {
    identifier: string;
    password: string;
    displayName: string;
    ludoUsername: string;
    phone?: string;
  }) => {
    await auth.authStateReady();
    const { email, isPhoneAlias, phone } = normalizeIdentifierToEmail(params.identifier);
    const cred = await createUserWithEmailAndPassword(auth, email, params.password);
    await updateProfile(cred.user, {
      displayName: params.displayName.trim().slice(0, 60),
    });

    const isBootstrapAdmin =
      cred.user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && cred.user.emailVerified;

    await setDoc(doc(db, 'users', cred.user.uid), {
      uid: cred.user.uid,
      displayName: params.displayName.trim().slice(0, 60),
      email: isPhoneAlias ? '' : email,
      phone: (params.phone || phone || '').trim().slice(0, 25),
      ludoUsername: params.ludoUsername.trim().slice(0, 40),
      role: isBootstrapAdmin ? 'admin' : 'user',
      depositBalance: 0,
      winningBalance: 0,
      matchesPlayed: 0,
      matchesWon: 0,
      isBanned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (!isPhoneAlias) {
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // Non-fatal if verification rate limit is hit
      }
    }
    setAuthModalOpen(false);
  };

  const logout = async () => {
    await signOut(auth);
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshUserSession = async () => {
    if (auth.currentUser) {
      await reload(auth.currentUser);
      await auth.currentUser.getIdToken(true);
      setFirebaseUser(auth.currentUser);
      setSessionTick((n) => n + 1);
    }
  };

  const updateAccountDisplayName = async (displayName: string) => {
    if (auth.currentUser) {
      const clean = displayName.trim().slice(0, 60);
      if (clean) {
        await updateProfile(auth.currentUser, { displayName: clean });
        setSessionTick((n) => n + 1);
      }
    }
  };

  const hasPasswordProvider = Boolean(
    firebaseUser?.providerData.some((p) => p.providerId === 'password')
  );

  const updateAccountPassword = async (currentPassword: string, newPassword: string) => {
    const user = auth.currentUser;
    if (!user || !user.email) {
      throw new Error('No authenticated email/phone credential found.');
    }
    if (newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters.');
    }
    const usesPassword = user.providerData.some((p) => p.providerId === 'password');
    if (usesPassword) {
      if (!currentPassword) {
        throw new Error('Please enter your current password.');
      }
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPassword);
    } else {
      const cred = EmailAuthProvider.credential(user.email, newPassword);
      await linkWithCredential(user, cred);
    }
    await reload(user);
    setSessionTick((n) => n + 1);
  };

  const isAdmin = Boolean(
    hasAdminDoc ||
      profile?.role === 'admin' ||
      (firebaseUser?.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
        firebaseUser.emailVerified)
  );

  const isPhoneAliasAccount = Boolean(
    firebaseUser?.email && /^p\d{8,20}@phone\.ludoarena\.app$/i.test(firebaseUser.email)
  );

  const isVerified = Boolean(
    firebaseUser &&
      (firebaseUser.emailVerified || Boolean(firebaseUser.phoneNumber) || isPhoneAliasAccount)
  );

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        settings,
        notifications,
        unreadCount,
        isAdmin,
        isVerified,
        loading,
        connectionError,
        retryConnection,
        language,
        setLanguage,
        authModalOpen,
        setAuthModalOpen,
        signInWithGoogle,
        signInWithCredentials,
        signUpWithCredentials,
        logout,
        resendVerificationEmail,
        refreshUserSession,
        updateAccountDisplayName,
        updateAccountPassword,
        hasPasswordProvider,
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
