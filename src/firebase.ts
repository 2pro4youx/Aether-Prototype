import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported, type Analytics } from 'firebase/analytics';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import { getFirebaseConfig } from './utils/firebaseConfig';

const firebaseConfig = getFirebaseConfig();
const app = initializeApp(firebaseConfig);

const firestoreDatabaseId = firebaseConfig.firestoreDatabaseId;
const normalizedDbId =
  firestoreDatabaseId && firestoreDatabaseId !== '(default)'
    ? firestoreDatabaseId
    : undefined;

function initResilientFirestore(): Firestore {
  try {
    return normalizedDbId
      ? initializeFirestore(
          app,
          { experimentalAutoDetectLongPolling: true },
          normalizedDbId
        )
      : initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  } catch {
    return normalizedDbId ? getFirestore(app, normalizedDbId) : getFirestore(app);
  }
}

export const db = initResilientFirestore();

// Safely initialize Firebase Analytics only in supported browser environments when measurementId is present
export let analytics: Analytics | null = null;
export const analyticsReady: Promise<Analytics | null> =
  typeof window !== 'undefined' && Boolean(firebaseConfig.measurementId)
    ? isAnalyticsSupported()
        .then((supported) => {
          if (!supported) return null;
          analytics = getAnalytics(app);
          return analytics;
        })
        .catch(() => null)
    : Promise.resolve(null);

// Prefer browserLocalPersistence (synchronous localStorage) with indexedDB fallback so auth sessions
// survive reloads and long idle/sleep periods cleanly even inside partitioned or sandboxed iframes.
function initPersistentAuth(): Auth {
  try {
    return initializeAuth(app, {
      persistence: [browserLocalPersistence, indexedDBLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = initPersistentAuth();

export async function ensureAuthPersistence(): Promise<void> {
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    try {
      await setPersistence(auth, indexedDBLocalPersistence);
    } catch {
      // Fallback to SDK default persistence if browser blocks storage APIs
    }
  }
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/calendar.events');
googleProvider.setCustomParameters({
  include_granted_scopes: 'true',
});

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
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

