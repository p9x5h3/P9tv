import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { Account, AccountAllSettings, Profile } from '../types';
import { getFirebaseServices } from './firebase';
import {
  accountStore,
  AVATAR_PRESETS,
  BANNER_PRESETS,
  createDefaultSettings,
  createMainProfile,
} from './storage';

const PAIRED_OWNER_STORAGE_KEY = 'p9tv.pairedOwnerUid.v1';
const MAX_INLINE_MEDIA_CHARS = 350_000;

export function getSavedPairedOwnerUid(): string | null {
  try {
    return localStorage.getItem(PAIRED_OWNER_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function setSavedPairedOwnerUid(ownerUid: string | null): void {
  try {
    if (ownerUid) {
      localStorage.setItem(PAIRED_OWNER_STORAGE_KEY, ownerUid);
    } else {
      localStorage.removeItem(PAIRED_OWNER_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

/**
 * Strips any oversized inline media (>350KB) so Firestore's 1 MiB Spark document limit
 * is never exceeded (keeping P9TV 100% free without Cloud Storage / Blaze billing).
 */
export function sanitizeProfileForFirestore(profile: Profile): Profile {
  const safeAvatarType =
    profile.avatarType === 'upload' && profile.avatarValue.length > MAX_INLINE_MEDIA_CHARS
      ? 'preset'
      : profile.avatarType;
  const safeAvatarValue =
    safeAvatarType === 'preset' && profile.avatarType === 'upload'
      ? AVATAR_PRESETS[0].id
      : profile.avatarValue;

  const bannerVal = profile.bannerValue || '';
  const safeBannerType =
    profile.bannerType === 'upload' && bannerVal.length > MAX_INLINE_MEDIA_CHARS
      ? 'preset'
      : profile.bannerType || 'preset';
  const safeBannerValue =
    safeBannerType === 'preset' && profile.bannerType === 'upload'
      ? BANNER_PRESETS[0].id
      : bannerVal || (profile.isMain ? BANNER_PRESETS[0].id : BANNER_PRESETS[1].id);

  return {
    id: profile.id,
    name: profile.name,
    isMain: Boolean(profile.isMain),
    avatarType: safeAvatarType,
    avatarValue: safeAvatarValue,
    bannerType: safeBannerType,
    bannerValue: safeBannerValue,
    pinEnabled: Boolean(profile.pinEnabled),
    pinHash: profile.pinHash || null,
    myList: (profile.myList || []).slice(0, 200),
    continueWatching: (profile.continueWatching || []).slice(0, 100),
    watchHistory: (profile.watchHistory || []).slice(0, 200),
    recentSearches: (profile.recentSearches || [])
      .map((s) => (typeof s === 'string' ? s.trim().slice(0, 80) : ''))
      .filter(Boolean)
      .slice(0, 12),
    preferences: profile.preferences || { preferredGenres: [], maturityFilter: 'all' },
    createdAt: Number(profile.createdAt || Date.now()),
  };
}

interface FirestoreUserDoc {
  uid: string;
  email: string;
  username: string;
  emailVerified: boolean;
  createdAt: number;
  activeProfileId: string;
  settings: AccountAllSettings;
}

function toPublicAccountModel(
  ownerUid: string,
  userData: FirestoreUserDoc,
  profiles: Profile[]
): Account {
  const sortedProfiles = [...profiles].sort((a, b) => {
    if (a.isMain && !b.isMain) return -1;
    if (!a.isMain && b.isMain) return 1;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });

  const safeProfiles =
    sortedProfiles.length > 0 ? sortedProfiles : [createMainProfile(userData.username)];
  const activeId = safeProfiles.some((p) => p.id === userData.activeProfileId)
    ? userData.activeProfileId
    : safeProfiles[0].id;

  return {
    id: ownerUid,
    email: userData.email,
    username: userData.username,
    // Passwords and hashes are NEVER stored in Firestore or exposed to clients
    passwordHash: '',
    passwordSalt: '',
    emailVerified: true,
    authBackend: 'firebase',
    createdAt: Number(userData.createdAt || Date.now()),
    profiles: safeProfiles,
    activeProfileId: activeId,
    settings: userData.settings || createDefaultSettings(userData.username),
  };
}

/**
 * Finds legacy local-only P9TV account data from localStorage matching this verified email
 * (or the sole legacy local account) so existing watchlists, profiles & settings are preserved.
 */
function findLegacyLocalAccountForMigration(email: string): Account | null {
  const locals = accountStore.getAllAccounts().filter((a) => a.authBackend !== 'firebase');
  const cleanEmail = email.trim().toLowerCase();
  const emailMatch = locals.find((a) => a.email.trim().toLowerCase() === cleanEmail);
  if (emailMatch) return emailMatch;
  if (locals.length === 1) return locals[0];
  return null;
}

export async function loadOrMigrateFirestoreAccount(params: {
  ownerUid: string;
  email: string;
  username: string;
  canInitializeMissing: boolean;
}): Promise<{ ok: boolean; account?: Account; migratedFromLocal?: boolean; error?: string }> {
  const fb = getFirebaseServices();
  if (!fb) return { ok: false, error: 'Firebase not configured.' };

  try {
    const userRef = doc(fb.db, 'users', params.ownerUid);
    const profilesCol = collection(fb.db, 'users', params.ownerUid, 'profiles');
    const [userSnap, profilesSnap] = await Promise.all([getDoc(userRef), getDocs(profilesCol)]);

    if (userSnap.exists()) {
      const userData = userSnap.data() as FirestoreUserDoc;
      const profiles = profilesSnap.docs.map((d) => d.data() as Profile);
      const account = toPublicAccountModel(params.ownerUid, userData, profiles);
      accountStore.saveAccount(account);
      accountStore.setActiveSessionAccountId(account.id);
      return { ok: true, account };
    }

    if (!params.canInitializeMissing) {
      return {
        ok: false,
        error: 'Account workspace does not exist yet. Sign in directly on the account first.',
      };
    }

    // First-time Firestore initialization for verified user (preserving legacy local data if present)
    const legacy = findLegacyLocalAccountForMigration(params.email);
    const resolvedUsername =
      params.username.trim() ||
      legacy?.username ||
      params.email.split('@')[0] ||
      'Viewer';

    const initialProfiles =
      legacy && legacy.profiles.length > 0
        ? legacy.profiles.map(sanitizeProfileForFirestore)
        : [createMainProfile(resolvedUsername)];

    const settings: AccountAllSettings = legacy?.settings
      ? {
          ...createDefaultSettings(resolvedUsername),
          ...legacy.settings,
          account: {
            ...createDefaultSettings(resolvedUsername).account,
            ...legacy.settings.account,
          },
        }
      : createDefaultSettings(resolvedUsername);

    const activeProfileId = initialProfiles.some((p) => p.id === legacy?.activeProfileId)
      ? legacy!.activeProfileId
      : initialProfiles[0].id;

    const rootDoc: FirestoreUserDoc & { updatedAt: unknown } = {
      uid: params.ownerUid,
      email: params.email.trim().toLowerCase(),
      username: resolvedUsername,
      emailVerified: true,
      createdAt: legacy?.createdAt || Date.now(),
      activeProfileId,
      settings,
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(fb.db);
    batch.set(userRef, rootDoc);
    for (const p of initialProfiles) {
      batch.set(doc(profilesCol, p.id), sanitizeProfileForFirestore(p));
    }
    await batch.commit();

    const account = toPublicAccountModel(params.ownerUid, rootDoc, initialProfiles);
    accountStore.saveAccount(account);
    accountStore.setActiveSessionAccountId(account.id);
    return { ok: true, account, migratedFromLocal: Boolean(legacy) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to load account from Cloud Firestore.',
    };
  }
}

export async function saveAccountToFirestore(
  ownerUid: string,
  next: Account,
  previousProfileIds?: string[]
): Promise<{ ok: boolean; error?: string }> {
  const fb = getFirebaseServices();
  if (!fb) return { ok: false, error: 'Firebase not configured.' };

  try {
    const userRef = doc(fb.db, 'users', ownerUid);
    const profilesCol = collection(fb.db, 'users', ownerUid, 'profiles');

    const batch = writeBatch(fb.db);
    batch.set(
      userRef,
      {
        uid: ownerUid,
        email: next.email.trim().toLowerCase(),
        username: next.username,
        emailVerified: true,
        createdAt: next.createdAt,
        activeProfileId: next.activeProfileId,
        settings: next.settings,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    const currentIds = new Set<string>();
    for (const p of next.profiles) {
      currentIds.add(p.id);
      batch.set(doc(profilesCol, p.id), {
        ...sanitizeProfileForFirestore(p),
        updatedAt: Date.now(),
      });
    }

    if (previousProfileIds) {
      for (const oldId of previousProfileIds) {
        if (!currentIds.has(oldId)) {
          batch.delete(doc(profilesCol, oldId));
        }
      }
    }

    await batch.commit();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to sync changes to Cloud Firestore.',
    };
  }
}

export async function deleteProfileFromFirestore(
  ownerUid: string,
  profileId: string
): Promise<void> {
  const fb = getFirebaseServices();
  if (!fb) return;
  await deleteDoc(doc(fb.db, 'users', ownerUid, 'profiles', profileId));
}

export async function deleteAllUserDataFromFirestore(ownerUid: string): Promise<void> {
  const fb = getFirebaseServices();
  if (!fb) return;

  const profilesSnap = await getDocs(collection(fb.db, 'users', ownerUid, 'profiles'));
  const devicesSnap = await getDocs(collection(fb.db, 'users', ownerUid, 'authorizedDevices'));
  const batch = writeBatch(fb.db);

  for (const d of profilesSnap.docs) {
    batch.delete(d.ref);
  }
  for (const d of devicesSnap.docs) {
    batch.delete(d.ref);
  }
  batch.delete(doc(fb.db, 'users', ownerUid));
  await batch.commit();
}

export async function checkDeviceAuthorizationActive(
  ownerUid: string,
  deviceUid: string
): Promise<boolean> {
  const fb = getFirebaseServices();
  if (!fb) return false;
  try {
    const snap = await getDoc(doc(fb.db, 'users', ownerUid, 'authorizedDevices', deviceUid));
    if (!snap.exists()) return false;
    const data = snap.data() as { revoked?: boolean; expiresAt?: { toMillis?: () => number } };
    if (data.revoked) return false;
    const expMs = data.expiresAt?.toMillis?.() ?? 0;
    return expMs > Date.now();
  } catch {
    return false;
  }
}

/**
 * Subscribes in real time to the user's Firestore account root & profiles subcollection
 * so updates sync live across Windows, Android Phone, and Android TV.
 */
export function subscribeFirestoreAccount(
  ownerUid: string,
  onAccountUpdate: (account: Account) => void,
  onAccessRevoked?: () => void
): Unsubscribe {
  const fb = getFirebaseServices();
  if (!fb) return () => undefined;

  let latestRoot: FirestoreUserDoc | null = null;
  let latestProfiles: Profile[] = [];
  let hasRoot = false;
  let hasProfiles = false;

  const emitIfReady = () => {
    if (!hasRoot || !hasProfiles || !latestRoot) return;
    const model = toPublicAccountModel(ownerUid, latestRoot, latestProfiles);
    accountStore.saveAccount(model);
    onAccountUpdate(model);
  };

  const unsubRoot = onSnapshot(
    doc(fb.db, 'users', ownerUid),
    (snap) => {
      if (!snap.exists()) {
        onAccessRevoked?.();
        return;
      }
      latestRoot = snap.data() as FirestoreUserDoc;
      hasRoot = true;
      emitIfReady();
    },
    (err) => {
      if (err.code === 'permission-denied') {
        onAccessRevoked?.();
      }
    }
  );

  const unsubProfiles = onSnapshot(
    collection(fb.db, 'users', ownerUid, 'profiles'),
    (snap) => {
      latestProfiles = snap.docs.map((d) => d.data() as Profile);
      hasProfiles = true;
      emitIfReady();
    },
    (err) => {
      if (err.code === 'permission-denied') {
        onAccessRevoked?.();
      }
    }
  );

  return () => {
    unsubRoot();
    unsubProfiles();
  };
}

/**
 * Client-side helper to resize/compress custom profile avatar photos (< 45 KB)
 * so custom profile pictures stay well within free Firestore Spark storage limits.
 */
export async function compressAvatarFileToDataUrl(file: File): Promise<string> {
  if (file.type === 'image/gif') {
    const raw = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read GIF file.'));
      reader.readAsDataURL(file);
    });
    if (raw.length > MAX_INLINE_MEDIA_CHARS) {
      throw new Error(
        'Animated GIF exceeds 250 KB free Spark sync limit. Pick a smaller GIF or static photo.'
      );
    }
    return raw;
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return dataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 220;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/webp', 0.82));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// Keep unused setDoc import tree-shakable or used for direct single-doc helpers if needed
export { setDoc };
