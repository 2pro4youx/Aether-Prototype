export interface ResolvedFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
}

type PartialFirebaseConfig = Partial<ResolvedFirebaseConfig>;

// Optional local fallback: uses Vite glob import so builds NEVER fail when
// `firebase-applet-config.json` is gitignored/absent (e.g., on GitHub or CI)
// and credentials are supplied purely via VITE_FIREBASE_* environment variables.
const localConfigModules = import.meta.glob<PartialFirebaseConfig | { default?: PartialFirebaseConfig }>(
  '../../firebase-applet-config.json',
  { eager: true }
);

function readLocalFallbackConfig(): PartialFirebaseConfig {
  const firstEntry = Object.values(localConfigModules)[0];
  if (!firstEntry || typeof firstEntry !== 'object') return {};
  if ('default' in firstEntry && firstEntry.default && typeof firstEntry.default === 'object') {
    return firstEntry.default;
  }
  return firstEntry as PartialFirebaseConfig;
}

function cleanEnvValue(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.replace(/^["']|["']$/g, '').trim();
  if (
    !trimmed ||
    trimmed.startsWith('YOUR_') ||
    trimmed.startsWith('REPLACE_') ||
    trimmed === 'API_KEY'
  ) {
    return '';
  }
  return trimmed;
}

let cachedConfig: ResolvedFirebaseConfig | null = null;

/**
 * Resolves Firebase web configuration with environment variables taking priority
 * (`VITE_FIREBASE_*`) and falling back to local `firebase-applet-config.json`
 * when present in local/AI Studio environments.
 */
export function getFirebaseConfig(): ResolvedFirebaseConfig {
  if (cachedConfig) return cachedConfig;

  const env = (import.meta as unknown as { env?: Record<string, unknown> }).env || {};
  const fallback = readLocalFallbackConfig();

  const pick = (envKey: string, fallbackKey: keyof ResolvedFirebaseConfig): string => {
    return cleanEnvValue(env[envKey]) || cleanEnvValue(fallback[fallbackKey]);
  };

  const measurementId = pick('VITE_FIREBASE_MEASUREMENT_ID', 'measurementId');
  const firestoreDatabaseId = pick('VITE_FIREBASE_FIRESTORE_DATABASE_ID', 'firestoreDatabaseId');

  cachedConfig = {
    apiKey: pick('VITE_FIREBASE_API_KEY', 'apiKey'),
    authDomain: pick('VITE_FIREBASE_AUTH_DOMAIN', 'authDomain'),
    projectId: pick('VITE_FIREBASE_PROJECT_ID', 'projectId'),
    storageBucket: pick('VITE_FIREBASE_STORAGE_BUCKET', 'storageBucket'),
    messagingSenderId: pick('VITE_FIREBASE_MESSAGING_SENDER_ID', 'messagingSenderId'),
    appId: pick('VITE_FIREBASE_APP_ID', 'appId'),
    ...(measurementId ? { measurementId } : {}),
    ...(firestoreDatabaseId ? { firestoreDatabaseId } : {}),
  };

  return cachedConfig;
}

export function isFirebaseConfigured(): boolean {
  const cfg = getFirebaseConfig();
  return Boolean(cfg.apiKey && cfg.projectId && cfg.appId);
}

