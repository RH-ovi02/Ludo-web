import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
  type PopupRedirectResolver,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

type AuthEventConsumerLike = {
  pendingPromise: { resolve: (val: unknown) => void; reject: (err: unknown) => void } | null;
  pollId?: number | null;
  onAuthEvent: (event: unknown) => Promise<void>;
  onError: (error: unknown) => void;
  resolve: (cred: unknown) => void;
  reject: (error: unknown) => void;
  __safePatched?: boolean;
};

type AuthEventManagerLike = {
  registerConsumer: (consumer: AuthEventConsumerLike) => void;
  unregisterConsumer: (consumer: AuthEventConsumerLike) => void;
  __safeWrapped?: boolean;
};

const BasePopupRedirectResolver = browserPopupRedirectResolver as unknown as {
  new (): {
    _initialize(auth: unknown): Promise<AuthEventManagerLike>;
  };
};

class SafePopupRedirectResolver extends BasePopupRedirectResolver {
  async _initialize(authInstance: unknown): Promise<AuthEventManagerLike> {
    const manager = await super._initialize(authInstance);
    if (manager && !manager.__safeWrapped) {
      manager.__safeWrapped = true;
      const origRegister = manager.registerConsumer.bind(manager);
      manager.registerConsumer = (consumer: AuthEventConsumerLike) => {
        if (consumer && !consumer.__safePatched) {
          consumer.__safePatched = true;
          let authEventInFlight = false;
          const origOnAuthEvent = consumer.onAuthEvent.bind(consumer);
          const origResolve = consumer.resolve.bind(consumer);
          const origReject = consumer.reject.bind(consumer);
          const origOnError = consumer.onError.bind(consumer);

          consumer.resolve = (cred: unknown) => {
            if (!consumer.pendingPromise) return;
            origResolve(cred);
          };

          consumer.reject = (error: unknown) => {
            if (!consumer.pendingPromise) return;
            const code = (error as { code?: string })?.code || '';
            if (authEventInFlight && code === 'auth/popup-closed-by-user') {
              return;
            }
            origReject(error);
          };

          consumer.onError = (error: unknown) => {
            if (!consumer.pendingPromise) return;
            origOnError(error);
          };

          consumer.onAuthEvent = async (event: unknown) => {
            if (!consumer.pendingPromise || authEventInFlight) return;
            authEventInFlight = true;
            if (consumer.pollId) {
              window.clearTimeout(consumer.pollId);
              consumer.pollId = null;
            }
            try {
              await origOnAuthEvent(event);
            } catch (err) {
              if (consumer.pendingPromise) {
                consumer.reject(err);
              }
            }
          };
        }
        return origRegister(consumer);
      };
    }
    return manager;
  }
}

export const safePopupRedirectResolver: PopupRedirectResolver =
  typeof browserPopupRedirectResolver === 'function'
    ? (SafePopupRedirectResolver as unknown as PopupRedirectResolver)
    : browserPopupRedirectResolver;

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(
    app,
    {
      experimentalForceLongPolling: true,
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

let authInstance: Auth;
try {
  authInstance = initializeAuth(app, {
    popupRedirectResolver: safePopupRedirectResolver,
    persistence: [
      indexedDBLocalPersistence,
      browserLocalPersistence,
      browserSessionPersistence,
    ],
  });
} catch {
  authInstance = getAuth(app);
}

export const db = firestoreInstance;
export const auth = authInstance;
export const storage = getStorage(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isOfflineFirestoreError(error: unknown): boolean {
  const code = (error as { code?: string })?.code || '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('network-request-failed') ||
    msg.includes('failed to get document because the client is offline')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      console.warn('Firestore connection check: backend temporarily unreachable.');
    }
    return false;
  }
}

void testConnection();
