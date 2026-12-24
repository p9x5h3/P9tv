import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  terminate,
  type Firestore,
} from 'firebase/firestore';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
}

export const P9TV_PROJECT_DEFAULTS = {
  projectId: 'p9tv-4a279',
  authDomain: 'p9tv-4a279.firebaseapp.com',
  storageBucket: 'p9tv-4a279.firebasestorage.app',
  messagingSenderId: '82379970933',
  appId: '1:82379970933:web:4342fcb5a7577883f8db3c',
  measurementId: 'G-S72D7ZL2DX',
} as const;

const RUNTIME_FIREBASE_CONFIG_KEY = 'p9tv.firebase.config.v1';

function stripSurroundingQuotes(val: string): string {
  return val.trim().replace(/^['"`]+|['"`]+$/g, '').trim();
}

export function isPlausibleFirebaseWebApiKey(apiKey: string): boolean {
  const clean = stripSurroundingQuotes(apiKey);
  return /^AIza[0-9A-Za-z_-]{20,}$/.test(clean);
}

function readBuildEnvConfig(): FirebaseWebConfig | null {
  const apiKey = stripSurroundingQuotes(String(import.meta.env.VITE_FIREBASE_API_KEY || ''));
  const authDomain = stripSurroundingQuotes(
    String(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || P9TV_PROJECT_DEFAULTS.authDomain)
  );
  const projectId = stripSurroundingQuotes(
    String(import.meta.env.VITE_FIREBASE_PROJECT_ID || P9TV_PROJECT_DEFAULTS.projectId)
  );
  const storageBucket = stripSurroundingQuotes(
    String(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || P9TV_PROJECT_DEFAULTS.storageBucket)
  );
  const messagingSenderId = stripSurroundingQuotes(
    String(
      import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || P9TV_PROJECT_DEFAULTS.messagingSenderId
    )
  );
  const appId = stripSurroundingQuotes(
    String(import.meta.env.VITE_FIREBASE_APP_ID || P9TV_PROJECT_DEFAULTS.appId)
  );
  const measurementId = stripSurroundingQuotes(
    String(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || P9TV_PROJECT_DEFAULTS.measurementId)
  );

  if (!apiKey || !authDomain || !projectId || !appId || !isPlausibleFirebaseWebApiKey(apiKey)) {
    return null;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket: storageBucket || undefined,
    messagingSenderId: messagingSenderId || undefined,
    appId,
    measurementId: measurementId || undefined,
  };
}

export function getRuntimeFirebaseConfig(): FirebaseWebConfig | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(RUNTIME_FIREBASE_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FirebaseWebConfig>;
    const apiKey = stripSurroundingQuotes(String(parsed.apiKey || ''));
    const authDomain = stripSurroundingQuotes(String(parsed.authDomain || ''));
    const projectId = stripSurroundingQuotes(String(parsed.projectId || ''));
    const appId = stripSurroundingQuotes(String(parsed.appId || ''));
    if (apiKey && authDomain && projectId && appId && isPlausibleFirebaseWebApiKey(apiKey)) {
      return {
        apiKey,
        authDomain,
        projectId,
        storageBucket: parsed.storageBucket
          ? stripSurroundingQuotes(String(parsed.storageBucket))
          : undefined,
        messagingSenderId: parsed.messagingSenderId
          ? stripSurroundingQuotes(String(parsed.messagingSenderId))
          : undefined,
        appId,
        measurementId: parsed.measurementId
          ? stripSurroundingQuotes(String(parsed.measurementId))
          : undefined,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function resolveFirebaseWebConfig(): FirebaseWebConfig | null {
  return readBuildEnvConfig() || getRuntimeFirebaseConfig();
}

export function isFirebaseConfigured(): boolean {
  return resolveFirebaseWebConfig() !== null;
}

export function validateFirebaseWebConfigInput(
  rawInput: unknown
): { ok: true; config: FirebaseWebConfig } | { ok: false; error: string } {
  if (!rawInput || typeof rawInput !== 'object') {
    return { ok: false, error: 'Invalid Firebase config object.' };
  }
  const obj = rawInput as Record<string, unknown>;

  // Hard security block against pasting private Admin/Service Account keys into frontend
  if ('private_key' in obj || 'private_key_id' in obj || obj.type === 'service_account') {
    return {
      ok: false,
      error:
        'Security block: Never paste a Google Service Account private key into P9TV. Only paste the public Firebase Web App config (apiKey, authDomain, projectId, appId).',
    };
  }

  const apiKey = stripSurroundingQuotes(String(obj.apiKey || ''));
  const authDomain = stripSurroundingQuotes(
    String(obj.authDomain || P9TV_PROJECT_DEFAULTS.authDomain)
  );
  const projectId = stripSurroundingQuotes(
    String(obj.projectId || P9TV_PROJECT_DEFAULTS.projectId)
  );
  const appId = stripSurroundingQuotes(String(obj.appId || P9TV_PROJECT_DEFAULTS.appId));
  const storageBucket = obj.storageBucket
    ? stripSurroundingQuotes(String(obj.storageBucket))
    : undefined;
  const messagingSenderId = obj.messagingSenderId
    ? stripSurroundingQuotes(String(obj.messagingSenderId))
    : undefined;
  const measurementId = obj.measurementId
    ? stripSurroundingQuotes(String(obj.measurementId))
    : undefined;

  if (!apiKey || !authDomain || !projectId || !appId) {
    return {
      ok: false,
      error: 'Firebase Web Config requires apiKey, authDomain, projectId, and appId.',
    };
  }

  if (!isPlausibleFirebaseWebApiKey(apiKey)) {
    return {
      ok: false,
      error:
        'Invalid Firebase Web API Key format. Copy the exact Web API Key (starts with AIza...) from Firebase Console → Project Settings → Your apps.',
    };
  }

  return {
    ok: true,
    config: {
      apiKey,
      authDomain,
      projectId,
      storageBucket,
      messagingSenderId,
      appId,
      measurementId,
    },
  };
}

let cachedSignature = '';
let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

/**
 * Terminates and clears the cached Firestore instance when switching accounts / signing out,
 * preventing stale per-document Watch targets or rejected target state from leaking into a new user or QR session.
 */
export async function resetFirestoreClient(): Promise<void> {
  const prev = cachedDb;
  cachedDb = null;
  if (prev) {
    await terminate(prev).catch(() => undefined);
  }
}

export function saveRuntimeFirebaseConfig(rawInput: unknown): {
  ok: boolean;
  error?: string;
} {
  const checked = validateFirebaseWebConfigInput(rawInput);
  if (!checked.ok) return checked;

  try {
    localStorage.setItem(RUNTIME_FIREBASE_CONFIG_KEY, JSON.stringify(checked.config));
    // Force re-binding to a fresh FirebaseApp instance if the API key or project changed
    cachedSignature = '';
    cachedApp = null;
    cachedAuth = null;
    cachedDb = null;
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to store Firebase config locally.',
    };
  }
}

export function clearRuntimeFirebaseConfig(): void {
  try {
    localStorage.removeItem(RUNTIME_FIREBASE_CONFIG_KEY);
    cachedSignature = '';
    cachedApp = null;
    cachedAuth = null;
    cachedDb = null;
  } catch {
    // ignore
  }
}

export function getFirebaseServices(): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  config: FirebaseWebConfig;
} | null {
  const config = resolveFirebaseWebConfig();
  if (!config) return null;

  const sig = `${config.projectId}::${config.apiKey}::${config.appId}`;
  if (cachedApp && cachedAuth && cachedDb && cachedSignature === sig) {
    return { app: cachedApp, auth: cachedAuth, db: cachedDb, config };
  }

  // Name the FirebaseApp instance by short hash/suffix of config so fixing an invalid API key
  // at runtime immediately initializes cleanly instead of returning a stale FirebaseApp.
  const appName = `p9tv-${config.projectId}-${config.apiKey.slice(-6)}`;
  const existing = getApps().find((a) => a.name === appName);
  const app = existing || initializeApp(config, appName);

  let auth: Auth;
  try {
    // Prefer IndexedDB + localStorage so Electron (file://) and Android Capacitor WebView persist reliably
    auth = initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    });
  } catch {
    auth = getAuth(app);
  }

  let db: Firestore;
  try {
    db = initializeFirestore(app, {
      ignoreUndefinedProperties: true,
    });
  } catch {
    db = getFirestore(app);
  }

  cachedSignature = sig;
  cachedApp = app;
  cachedAuth = auth;
  cachedDb = db;

  return { app, auth, db, config };
}
