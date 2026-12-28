import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';

interface ResolvedFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
}

// User-provided Firebase Web App config (public client keys for project: khmer-drama-vault)
const USER_FIREBASE_CONFIG: ResolvedFirebaseConfig = {
  apiKey: 'AIzaSyDpFnaMkjdhyGFuTiVEIvVj9o6BfCvfvCU',
  authDomain: 'khmer-drama-vault.firebaseapp.com',
  projectId: 'khmer-drama-vault',
  storageBucket: 'khmer-drama-vault.firebasestorage.app',
  messagingSenderId: '314845955808',
  appId: '1:314845955808:web:949ba519e9a3e47f383285',
  measurementId: 'G-XWM21EWEGJ',
};

const envApiKey = (import.meta.env.VITE_FIREBASE_API_KEY || '').trim();
const envAuthDomain = (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim();
const envProjectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim();
const envAppId = (import.meta.env.VITE_FIREBASE_APP_ID || '').trim();
const envStorageBucket = (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '').trim();
const envMessagingSenderId = (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim();
const envMeasurementId = (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '').trim();
const envDatabaseId = (import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || '').trim();

const useEnvConfig = Boolean(envApiKey && envAuthDomain && envProjectId && envAppId);

const resolvedConfig: ResolvedFirebaseConfig = useEnvConfig
  ? {
      apiKey: envApiKey,
      authDomain: envAuthDomain,
      projectId: envProjectId,
      storageBucket: envStorageBucket,
      messagingSenderId: envMessagingSenderId,
      appId: envAppId,
      measurementId: envMeasurementId || undefined,
      firestoreDatabaseId: envDatabaseId || undefined,
    }
  : USER_FIREBASE_CONFIG;

export const isFirebaseConfigured = Boolean(
  resolvedConfig.apiKey && resolvedConfig.projectId && resolvedConfig.appId
);
export const firebaseConfigSource: 'env' | 'project-config' = useEnvConfig
  ? 'env'
  : 'project-config';

export const activeProjectId = resolvedConfig.projectId || '';
export const activeDatabaseId = resolvedConfig.firestoreDatabaseId || '(default)';

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  appInstance = getApps().length ? getApps()[0] : initializeApp(resolvedConfig);
  authInstance = getAuth(appInstance);
  dbInstance = resolvedConfig.firestoreDatabaseId
    ? getFirestore(appInstance, resolvedConfig.firestoreDatabaseId)
    : getFirestore(appInstance);

  // Safely initialize Analytics only when supported by the browser environment
  if (typeof window !== 'undefined' && resolvedConfig.measurementId) {
    isAnalyticsSupported()
      .then((supported) => {
        if (supported && appInstance) {
          getAnalytics(appInstance);
        }
      })
      .catch(() => {
        // Ignore analytics initialization errors inside restricted iframes or ad blockers
      });
  }
}

export const app = appInstance;
export const auth = authInstance;
export const db = dbInstance;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionChecked = false;
export async function testConnection(): Promise<boolean> {
  if (!db) return false;
  if (connectionChecked) return true;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export async function fetchServerNowMs(): Promise<number> {
  try {
    const res = await fetch('/api/time', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (typeof data.serverTimeMs === 'number' && Number.isFinite(data.serverTimeMs)) {
        return data.serverTimeMs;
      }
    }
  } catch {
    // Fallback to device clock if offline
  }
  return Date.now();
}
