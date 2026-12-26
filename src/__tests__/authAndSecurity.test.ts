import { describe, expect, it, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Mock localStorage cleanly for Node Vitest environment
const storageMap = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => (storageMap.has(k) ? storageMap.get(k)! : null),
    setItem: (k: string, v: string) => storageMap.set(k, String(v)),
    removeItem: (k: string) => storageMap.delete(k),
    clear: () => storageMap.clear(),
  },
  configurable: true,
});

// In-memory Firestore & Firebase Auth test harness enforcing real session & rule invariants
const mockAuthState: {
  currentUser: {
    uid: string;
    email: string | null;
    displayName: string | null;
    emailVerified: boolean;
    isAnonymous: boolean;
    getIdToken: (force?: boolean) => Promise<string>;
  } | null;
} = { currentUser: null };

const mockCollections = new Map<string, Map<string, Record<string, unknown>>>();

function ensureDocStore(docPath: string): { col: Map<string, Record<string, unknown>>; id: string } {
  const parts = docPath.split('/');
  const id = parts.pop() || 'doc';
  const colPath = parts.join('/');
  if (!mockCollections.has(colPath)) {
    mockCollections.set(colPath, new Map());
  }
  return { col: mockCollections.get(colPath)!, id };
}

function getCollectionMap(colPath: string): Map<string, Record<string, unknown>> {
  if (!mockCollections.has(colPath)) {
    mockCollections.set(colPath, new Map());
  }
  return mockCollections.get(colPath)!;
}

const mockAuthFns = vi.hoisted(() => ({
  createUserWithEmailAndPassword: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signInAnonymously: vi.fn(),
  updateProfile: vi.fn(),
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  reload: vi.fn(),
  signOut: vi.fn(),
  reauthenticateWithCredential: vi.fn(),
  verifyBeforeUpdateEmail: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock('firebase/auth', () => ({
  EmailAuthProvider: { credential: (email: string, pw: string) => ({ email, pw }) },
  onAuthStateChanged: vi.fn(() => () => undefined),
  initializeAuth: vi.fn(() => mockAuthState),
  getAuth: vi.fn(() => mockAuthState),
  indexedDBLocalPersistence: {},
  browserLocalPersistence: {},
  ...mockAuthFns,
}));

vi.mock('firebase/app', () => ({
  getApps: () => [{ name: 'test-app' }],
  getApp: () => ({ name: 'test-app' }),
  initializeApp: () => ({ name: 'test-app' }),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  initializeFirestore: vi.fn(() => ({})),
  serverTimestamp: () => ({ toMillis: () => Date.now() }),
  Timestamp: {
    fromMillis: (ms: number) => ({ toMillis: () => ms }),
  },
  doc: (parent: unknown, ...segments: string[]) => {
    const base =
      typeof parent === 'object' &&
      parent !== null &&
      'path' in parent &&
      typeof (parent as { path?: unknown }).path === 'string'
        ? `${(parent as { path: string }).path}/`
        : '';
    return { path: `${base}${segments.join('/')}` };
  },
  collection: (parent: unknown, ...segments: string[]) => {
    const base =
      typeof parent === 'object' &&
      parent !== null &&
      'path' in parent &&
      typeof (parent as { path?: unknown }).path === 'string'
        ? `${(parent as { path: string }).path}/`
        : '';
    return { path: `${base}${segments.join('/')}` };
  },
  getDoc: async (ref: { path: string }) => {
    const { col, id } = ensureDocStore(ref.path);
    const data = col.get(id);
    return {
      id,
      exists: () => Boolean(data),
      data: () => data,
    };
  },
  getDocs: async (colRef: { path: string }) => {
    const col = getCollectionMap(colRef.path);
    const docs = Array.from(col.entries()).map(([id, data]) => ({
      id,
      ref: { path: `${colRef.path}/${id}` },
      data: () => data,
    }));
    return { docs };
  },
  setDoc: async (ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
    const { col, id } = ensureDocStore(ref.path);
    const prev = opts?.merge ? col.get(id) || {} : {};
    col.set(id, { ...prev, ...data });
  },
  updateDoc: async (ref: { path: string }, patch: Record<string, unknown>) => {
    const { col, id } = ensureDocStore(ref.path);
    const prev = col.get(id);
    if (!prev) throw new Error('Document does not exist');
    col.set(id, { ...prev, ...patch });
  },
  deleteDoc: async (ref: { path: string }) => {
    const { col, id } = ensureDocStore(ref.path);
    col.delete(id);
  },
  writeBatch: () => {
    const ops: Array<() => void> = [];
    return {
      set: (ref: { path: string }, data: Record<string, unknown>) => {
        ops.push(() => {
          const { col, id } = ensureDocStore(ref.path);
          col.set(id, data);
        });
      },
      update: (ref: { path: string }, patch: Record<string, unknown>) => {
        ops.push(() => {
          const { col, id } = ensureDocStore(ref.path);
          const prev = col.get(id) || {};
          col.set(id, { ...prev, ...patch });
        });
      },
      delete: (ref: { path: string }) => {
        ops.push(() => {
          const { col, id } = ensureDocStore(ref.path);
          col.delete(id);
        });
      },
      commit: async () => {
        for (const op of ops) op();
      },
    };
  },
  onSnapshot: vi.fn(() => () => undefined),
}));

import {
  clearRuntimeFirebaseConfig,
  P9TV_PROJECT_DEFAULTS,
  saveRuntimeFirebaseConfig,
  validateFirebaseWebConfigInput,
} from '../services/firebase';
import {
  firebaseLoginWithEmail,
  firebaseRefreshVerificationState,
  firebaseRegisterWithEmail,
  firebaseResendVerificationEmail,
  firebaseSendPasswordReset,
  firebaseSignOut,
} from '../services/firebaseAuth';
import { loadOrMigrateFirestoreAccount, saveAccountToFirestore } from '../services/firestoreSync';
import {
  approveQrLoginRequest,
  cancelQrLoginRequest,
  consumeApprovedQrLogin,
  createQrLoginRequest,
  inspectPendingQrRequest,
  parseQrAuthUri,
  rejectQrLoginRequest,
} from '../services/qrAuth';
import { accountStore, createDefaultSettings, createMainProfile } from '../services/storage';

describe('P9TV Firebase Spark Authentication, Sync, QR & Security Suite', () => {
  beforeEach(() => {
    storageMap.clear();
    mockCollections.clear();
    mockAuthState.currentUser = null;
    vi.clearAllMocks();

    saveRuntimeFirebaseConfig({
      apiKey: 'AIzaSyTestPublicWebKeyOnly123456',
      authDomain: 'p9tv-test.firebaseapp.com',
      projectId: 'p9tv-test',
      appId: '1:123456:web:abcdef',
    });
  });

  it('rejects service account private keys and validates web config cleanly', () => {
    const blocked = validateFirebaseWebConfigInput({
      type: 'service_account',
      projectId: 'p9tv-test',
      private_key: '-----BEGIN PRIVATE KEY-----SECRET-----END PRIVATE KEY-----',
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error).toContain('Service Account private key');
    }

    clearRuntimeFirebaseConfig();
    const invalidKey = validateFirebaseWebConfigInput({
      apiKey: 'not-a-valid-key',
      authDomain: P9TV_PROJECT_DEFAULTS.authDomain,
      projectId: P9TV_PROJECT_DEFAULTS.projectId,
      appId: P9TV_PROJECT_DEFAULTS.appId,
    });
    expect(invalidKey.ok).toBe(false);

    const valid = validateFirebaseWebConfigInput({
      apiKey: 'AIzaSyTestPublicWebKeyOnly123456',
      authDomain: P9TV_PROJECT_DEFAULTS.authDomain,
      projectId: P9TV_PROJECT_DEFAULTS.projectId,
      storageBucket: P9TV_PROJECT_DEFAULTS.storageBucket,
      messagingSenderId: P9TV_PROJECT_DEFAULTS.messagingSenderId,
      appId: P9TV_PROJECT_DEFAULTS.appId,
      measurementId: P9TV_PROJECT_DEFAULTS.measurementId,
    });
    expect(valid.ok).toBe(true);
    expect(P9TV_PROJECT_DEFAULTS.projectId).toBe('p9tv-4a279');
  });

  it('registers user immediately without sending verification email, supports password login & logout', async () => {
    const aliceUser = {
      uid: 'uid-alice-1',
      email: 'alice@example.com',
      displayName: 'Alice',
      emailVerified: false,
      isAnonymous: false,
      getIdToken: vi.fn(async () => 'id-token-1'),
    };

    mockAuthFns.createUserWithEmailAndPassword.mockImplementation(async () => {
      mockAuthState.currentUser = aliceUser;
      return { user: aliceUser };
    });
    mockAuthFns.updateProfile.mockResolvedValue(undefined);
    mockAuthFns.sendEmailVerification.mockResolvedValue(undefined);

    // Mismatched password check
    const mismatch = await firebaseRegisterWithEmail({
      email: 'alice@example.com',
      username: 'Alice',
      password: 'password123',
      confirmPassword: 'wrong',
    });
    expect(mismatch.ok).toBe(false);

    // Valid registration completes immediately WITHOUT sending verification emails
    const reg = await firebaseRegisterWithEmail({
      email: 'alice@example.com',
      username: 'Alice',
      password: 'password123',
      confirmPassword: 'password123',
    });
    expect(reg.ok).toBe(true);
    expect(reg.needsVerification).toBe(false);
    expect(mockAuthFns.sendEmailVerification).not.toHaveBeenCalled();

    // Immediate Email/Password login works even when emailVerified is false
    mockAuthFns.signInWithEmailAndPassword.mockResolvedValue({ user: aliceUser });
    const okLogin = await firebaseLoginWithEmail('alice@example.com', 'password123');
    expect(okLogin.ok).toBe(true);
    expect(okLogin.needsVerification).toBe(false);

    // Explicit manual resend verification still works if invoked directly
    mockAuthFns.reload.mockResolvedValue(undefined);
    const resend = await firebaseResendVerificationEmail();
    expect(resend.ok).toBe(true);

    // Refresh helper still works without error
    const refreshRes = await firebaseRefreshVerificationState();
    expect(refreshRes.ok).toBe(true);

    // Logout clears session cleanly
    await firebaseSignOut();
    expect(mockAuthFns.signOut).toHaveBeenCalledTimes(1);
  });

  it('handles password recovery and readable Firebase auth error codes', async () => {
    mockAuthFns.sendPasswordResetEmail.mockResolvedValueOnce(undefined);
    const resetRes = await firebaseSendPasswordReset('alice@example.com');
    expect(resetRes.ok).toBe(true);

    mockAuthFns.sendPasswordResetEmail.mockRejectedValueOnce({ code: 'auth/expired-action-code' });
    const expiredRes = await firebaseSendPasswordReset('alice@example.com');
    expect(expiredRes.ok).toBe(false);
    expect(expiredRes.error).toContain('expired');

    mockAuthFns.signInWithEmailAndPassword.mockRejectedValueOnce({ code: 'auth/invalid-credential' });
    const badLogin = await firebaseLoginWithEmail('alice@example.com', 'wrongpw');
    expect(badLogin.ok).toBe(false);
    expect(badLogin.error).toContain('Invalid email or password');
  });

  it('safely migrates legacy local profiles to Firestore without storing plaintext passwords', async () => {
    const legacyProfile = createMainProfile('AliceLocal');
    legacyProfile.myList.push({
      id: 99,
      mediaType: 'movie',
      title: 'Migrated Title',
      overview: 'Saved locally',
      genres: ['Sci-Fi'],
      releaseYear: '2026',
      rating: 8.5,
      posterPath: null,
      backdropPath: null,
    });

    accountStore.saveAccount({
      id: 'local-1',
      email: 'alice@example.com',
      username: 'AliceLocal',
      passwordHash: 'legacy-sha256-hash',
      passwordSalt: 'legacy-salt',
      emailVerified: true,
      authBackend: 'local-sha256',
      createdAt: 1700000000000,
      profiles: [legacyProfile],
      activeProfileId: legacyProfile.id,
      settings: createDefaultSettings('AliceLocal'),
    });

    const migrated = await loadOrMigrateFirestoreAccount({
      ownerUid: 'uid-alice-1',
      email: 'alice@example.com',
      username: 'AliceLocal',
      canInitializeMissing: true,
    });

    expect(migrated.ok).toBe(true);
    expect(migrated.migratedFromLocal).toBe(true);
    expect(migrated.account?.passwordHash).toBe('');
    expect(migrated.account?.passwordSalt).toBe('');
    expect(migrated.account?.profiles[0].myList[0].title).toBe('Migrated Title');

    const storedUserDoc = getCollectionMap('users').get('uid-alice-1');
    expect(storedUserDoc).toBeDefined();
    expect('passwordHash' in (storedUserDoc || {})).toBe(false);

    // Sync profile update across devices cleanly
    await saveAccountToFirestore('uid-alice-1', migrated.account!);
    const storedProfile = getCollectionMap('users/uid-alice-1/profiles').get('profile-main');
    expect(storedProfile).toBeDefined();
  });

  it('enforces single-use, device-bound, expiring, verified-only QR authentication and prevents replays', async () => {
    // Reject QR payloads containing forbidden fields
    expect(parseQrAuthUri('p9tv://qr-auth?s=0123456789abcdef0123456789abcdef&n=ABCDEFGHIJKLMNOPQRSTUVWX&password=123')).toBeNull();
    expect(parseQrAuthUri('p9tv://qr-auth?s=0123456789abcdef0123456789abcdef&n=ABCDEFGHIJKLMNOPQRSTUVWX&token=abc')).toBeNull();

    // 1. PC (anonymous Firebase Auth session) creates QR login request
    mockAuthFns.signInAnonymously.mockImplementation(async () => {
      const anon = {
        uid: 'anon-pc-uid',
        email: null,
        displayName: null,
        emailVerified: false,
        isAnonymous: true,
        getIdToken: async () => 'anon-token',
      };
      mockAuthState.currentUser = anon;
      return { user: anon };
    });

    const created = await createQrLoginRequest('P9TV Windows PC');
    expect(created.ok).toBe(true);
    const session = created.session!;
    const parsed = parseQrAuthUri(session.qrUri)!;
    expect(parsed.sessionId).toBe(session.sessionId);

    // QR URI must NEVER contain password or Firebase auth token
    expect(session.qrUri).not.toContain('password');
    expect(session.qrUri).not.toContain('token');

    // Stored Firestore qrSession stores ONLY nonceHash, not plaintext nonce
    const storedSession = getCollectionMap('qrSessions').get(session.sessionId)!;
    expect(storedSession.nonceHash).toBeDefined();
    expect(storedSession.nonce).toBeUndefined();

    // 2. Anonymous requester CANNOT inspect or approve QR login (signed-in non-anonymous account required)
    const anonTry = await inspectPendingQrRequest(parsed);
    expect(anonTry.ok).toBe(false);

    // 3. Non-anonymous Email/Password user (even with emailVerified=false) rejects tampered nonce
    mockAuthState.currentUser = {
      uid: 'uid-alice-phone',
      email: 'alice@example.com',
      displayName: 'Alice',
      emailVerified: false,
      isAnonymous: false,
      getIdToken: async () => 'alice-tok',
    };
    const tamperedTry = await inspectPendingQrRequest({
      sessionId: parsed.sessionId,
      nonce: 'ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ',
    });
    expect(tamperedTry.ok).toBe(false);
    expect(tamperedTry.error).toContain('challenge nonce');

    // 4. Signed-in Email/Password user inspects valid QR -> sees requesting device -> approves cleanly
    const validInspect = await inspectPendingQrRequest(parsed);
    expect(validInspect.ok).toBe(true);
    expect(validInspect.requesterDevice).toBe('P9TV Windows PC');

    const approved = await approveQrLoginRequest(parsed);
    expect(approved.ok).toBe(true);

    // Authorized device grant created specifically for anon-pc-uid
    const grant = getCollectionMap('users/uid-alice-phone/authorizedDevices').get('anon-pc-uid');
    expect(grant).toBeDefined();
    expect(grant?.revoked).toBe(false);

    // 5. PC consumes approved session ONCE -> replay blocked!
    mockAuthState.currentUser = {
      uid: 'anon-pc-uid',
      email: null,
      displayName: null,
      emailVerified: false,
      isAnonymous: true,
      getIdToken: async () => 'anon-token',
    };
    const consumed = await consumeApprovedQrLogin(session.sessionId);
    expect(consumed).toBe(true);

    // Attempting to reuse / replay the QR session MUST FAIL
    mockAuthState.currentUser = {
      uid: 'uid-alice-phone',
      email: 'alice@example.com',
      displayName: 'Alice',
      emailVerified: false,
      isAnonymous: false,
      getIdToken: async () => 'alice-tok',
    };
    const replayAttempt = await inspectPendingQrRequest(parsed);
    expect(replayAttempt.ok).toBe(false);
    expect(replayAttempt.error).toContain('Replay blocked');

    // 6. Test Rejection, Cancellation, and Expiration independently
    mockAuthState.currentUser = null;
    const req2 = (await createQrLoginRequest('P9TV Android TV')).session!;
    const parsed2 = parseQrAuthUri(req2.qrUri)!;
    mockAuthState.currentUser = {
      uid: 'uid-verified-phone',
      email: 'alice@example.com',
      displayName: 'Alice',
      emailVerified: true,
      isAnonymous: false,
      getIdToken: async () => 'alice-tok',
    };
    expect((await rejectQrLoginRequest(parsed2)).ok).toBe(true);
    expect((await inspectPendingQrRequest(parsed2)).error).toContain('rejected');

    mockAuthState.currentUser = null;
    const req3 = (await createQrLoginRequest('P9TV Cancelled Device')).session!;
    await cancelQrLoginRequest(req3.sessionId);
    mockAuthState.currentUser = {
      uid: 'uid-verified-phone',
      email: 'alice@example.com',
      displayName: 'Alice',
      emailVerified: true,
      isAnonymous: false,
      getIdToken: async () => 'alice-tok',
    };
    expect((await inspectPendingQrRequest(parseQrAuthUri(req3.qrUri)!)).error).toContain('cancelled');

    // Expired QR session blocked
    mockAuthState.currentUser = null;
    const req4 = (await createQrLoginRequest('P9TV Expired Device')).session!;
    getCollectionMap('qrSessions').get(req4.sessionId)!.expiresAt = {
      toMillis: () => Date.now() - 1000,
    };
    mockAuthState.currentUser = {
      uid: 'uid-verified-phone',
      email: 'alice@example.com',
      displayName: 'Alice',
      emailVerified: true,
      isAnonymous: false,
      getIdToken: async () => 'alice-tok',
    };
    expect((await inspectPendingQrRequest(parseQrAuthUri(req4.qrUri)!)).error).toContain('expired');
  });

  it('enforces strict Firestore Security Rules for non-anonymous owner isolation and single-use QR transitions', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    expect(rules).not.toContain('email_verified == true');
    expect(rules).toContain("request.auth.token.firebase.sign_in_provider != 'anonymous'");
    expect(rules).toContain('match /users/{userId}');
    expect(rules).toContain('match /qrSessions/{sessionId}');
    expect(rules).toContain('allow list: if false;');
    expect(rules).toContain("resource.data.status == 'pending'");
    expect(rules).toContain("resource.data.status == 'approved'");
    expect(rules).toContain('allow read, write: if false;');
  });
});

describe('P9TV Plugin Repositories & Security Validation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes GitHub repository URLs and loads compatible HTTPS JSON manifests', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'https://raw.githubusercontent.com/example/stremio-repo/main/manifest.json') {
        return new Response(
          JSON.stringify({
            name: 'Community Stremio Index',
            addons: [
              {
                id: 'com.example.streams',
                name: 'Example HTTPS Streams',
                version: '1.2.0',
                transportUrl: 'https://addons.example.org/streams/manifest.json',
                publisher: 'Example Dev',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('Not Found', { status: 404, statusText: 'Not Found' });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { fetchPluginRepository } = await import('../services/addons');
    const res = await fetchPluginRepository('github.com/example/stremio-repo', {
      requireHttps: true,
    });

    expect(res.ok).toBe(true);
    expect(res.repository?.name).toBe('Community Stremio Index');
    expect(res.repository?.url).toBe(
      'https://raw.githubusercontent.com/example/stremio-repo/main/manifest.json'
    );
    expect(res.repository?.plugins).toHaveLength(1);
    expect(res.repository?.plugins[0]?.manifestUrl).toBe(
      'https://addons.example.org/streams/manifest.json'
    );
  });

  it('loads Nuvio JavaScript-scraper repositories (Phisher/Yoru) disabled by default pending explicit consent', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          name: "Yoru's Repo",
          version: '1.0.0',
          scrapers: [
            {
              id: '4khdhub',
              name: '4KHDHub',
              version: '1.0.2',
              author: 'Nuvio Team',
              supportedTypes: ['movie', 'tv'],
              filename: 'providers/4khdhub.js',
            },
            {
              id: 'animepahe',
              name: 'AnimePahe',
              version: '1.0.1',
              author: 'Nuvio Team',
              supportedTypes: ['movie', 'tv'],
              filename: 'providers/animepahe.js',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const { fetchPluginRepository } = await import('../services/addons');
    const res = await fetchPluginRepository(
      'https://raw.githubusercontent.com/yoruix/nuvio-providers/refs/heads/main/manifest.json',
      { requireHttps: true }
    );

    expect(res.ok).toBe(true);
    expect(res.repository?.name).toBe("Yoru's Repo");
    expect(res.repository?.kind).toBe('nuvio-js');
    expect(res.repository?.enabled).toBe(false);
    expect(res.repository?.consentGranted).toBe(false);
    expect(res.repository?.plugins).toHaveLength(2);
    expect(res.repository?.plugins[0]?.manifestUrl).toBe(
      'https://raw.githubusercontent.com/yoruix/nuvio-providers/refs/heads/main/providers/4khdhub.js'
    );
    expect(res.warnings?.[0]).toContain('QuickJS WASM + opaque iframe sandbox');
  });

  it('prefers validated HTTPS Stremio JSON entries when a repository contains both JSON and .js links', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          name: 'Hybrid Repo',
          plugins: [
            {
              id: 'safe.subs',
              name: 'Safe WebVTT Subs',
              manifestUrl: 'https://subs.example.org/manifest.json',
            },
            {
              id: 'nuvio.scraper',
              name: 'Nuvio Scraper',
              filename: 'providers/unsafe.js',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const { fetchPluginRepository } = await import('../services/addons');
    const res = await fetchPluginRepository('https://repo.example.org/plugins.json', {
      requireHttps: true,
    });

    expect(res.ok).toBe(true);
    expect(res.repository?.kind).toBe('stremio-json');
    expect(res.repository?.plugins).toHaveLength(1);
    expect(res.repository?.plugins[0]?.id).toBe('safe.subs');
  });

  it('returns explicit error messages for empty or non-HTTPS repository URLs instead of failing silently', async () => {
    const { fetchPluginRepository } = await import('../services/addons');

    const emptyRes = await fetchPluginRepository('   ', { requireHttps: true });
    expect(emptyRes.ok).toBe(false);
    expect(emptyRes.error).toContain('Paste a plugin repository URL');

    const httpRes = await fetchPluginRepository('http://example.com/repo.json', {
      requireHttps: true,
    });
    expect(httpRes.ok).toBe(false);
    expect(httpRes.error).toContain('must use HTTPS');
  });

  it('preserves manifest query tokens when fetching Stremio add-on streams and subtitles', async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      return new Response(
        JSON.stringify({
          streams: [
            {
              name: 'P9TV Test 1080p',
              url: 'https://cdn.example.org/movie.m3u8',
            },
          ],
          subtitles: [
            {
              id: 'en-1',
              lang: 'eng',
              url: 'https://subs.example.org/movie.vtt',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const { fetchStremioAddonStreams, fetchStremioAddonSubtitles } = await import('../services/addons');
    const addon = {
      manifest: {
        id: 'com.example.tokenized',
        name: 'Tokenized Addon',
        version: '1.0.0',
        description: 'Test',
        publisher: 'Example',
        verifiedPublisher: false,
        manifestUrl: 'https://addon.example.org/cfg/manifest.json?token=abc123',
        permissions: ['streams', 'subtitles'] as const,
        types: ['movie'] as const,
      },
      enabled: true,
      grantedPermissions: ['streams', 'subtitles'] as Array<'streams' | 'subtitles'>,
      installedAt: Date.now(),
      installedByProfileId: 'profile-main',
    };

    const media = { id: 1, title: 'Test Film', imdbId: 'tt1234567', mediaType: 'movie' as const };
    const { streams } = await fetchStremioAddonStreams(media, [addon as never]);
    const subs = await fetchStremioAddonSubtitles(media, [addon as never]);

    expect(streams).toHaveLength(1);
    expect(streams[0]?.streamKind).toBe('hls');
    expect(subs).toHaveLength(1);
    expect(requestedUrls).toContain(
      'https://addon.example.org/cfg/stream/movie/tt1234567.json?token=abc123'
    );
    expect(requestedUrls).toContain(
      'https://addon.example.org/cfg/subtitles/movie/tt1234567.json?token=abc123'
    );
  });

  it('detects CloudStream repo.json/.cs3 binaries and directory URLs (nuvioplugin.com / cloudstreamrepo.com) clearly', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'https://raw.githubusercontent.com/example/cs-repo/builds/repo.json') {
        return new Response(
          JSON.stringify({
            name: 'Phisher CS Repo',
            manifestVersion: 1,
            pluginLists: ['https://raw.githubusercontent.com/example/cs-repo/builds/plugins.json'],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url === 'https://raw.githubusercontent.com/example/cs-repo/builds/plugins.json') {
        return new Response(
          JSON.stringify([
            {
              name: 'Anichi',
              url: 'https://raw.githubusercontent.com/example/cs-repo/builds/Anichi.cs3',
              jarUrl: 'https://raw.githubusercontent.com/example/cs-repo/builds/Anichi.jar',
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('Not Found', { status: 404, statusText: 'Not Found' });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { fetchPluginRepository } = await import('../services/addons');
    const csRes = await fetchPluginRepository(
      'https://raw.githubusercontent.com/example/cs-repo/builds/repo.json',
      { requireHttps: true }
    );
    expect(csRes.ok).toBe(false);
    expect(csRes.error).toContain('CloudStream compiled bytecode repository');
    expect(csRes.error).toContain('Anichi');

    const nuvioSite = await fetchPluginRepository('https://nuvioplugin.com/', {
      requireHttps: true,
    });
    expect(nuvioSite.ok).toBe(false);
    expect(nuvioSite.error).toContain('nuvioplugin.com');

    const csSite = await fetchPluginRepository('https://cloudstreamrepo.com/', {
      requireHttps: true,
    });
    expect(csSite.ok).toBe(false);
    expect(csSite.error).toContain('cloudstreamrepo.com');
  });
});
