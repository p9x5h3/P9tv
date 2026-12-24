import { signInAnonymously } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { sha256Hex } from './crypto';
import { getFirebaseServices } from './firebase';

export const QR_SESSION_TTL_SECONDS = 120; // Strict 2-minute window
export const PAIRED_DEVICE_TTL_DAYS = 30;

export type QrSessionStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'consumed'
  | 'expired';

export interface ParsedQrAuthUri {
  sessionId: string;
  nonce: string;
}

export interface QrAuthSession {
  sessionId: string;
  nonce: string;
  requesterUid: string;
  requesterDevice: string;
  qrUri: string;
  pairCode: string;
  expiresAtMs: number;
}

export interface QrSessionInspectResult {
  ok: boolean;
  sessionId?: string;
  nonce?: string;
  requesterUid?: string;
  requesterDevice?: string;
  expiresAtMs?: number;
  error?: string;
}

export interface AuthorizedDeviceRecord {
  deviceUid: string;
  ownerUid: string;
  deviceName: string;
  sessionId: string;
  revoked: boolean;
  grantedAtMs: number;
  expiresAtMs: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Parses QR URIs strictly formatted as `p9tv://qr-auth?s=<sessionId>&n=<nonce>`
 * or `https://...?s=<sessionId>&n=<nonce>`. Rejects any payload embedding passwords or tokens.
 */
export function parseQrAuthUri(rawInput: string): ParsedQrAuthUri | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  try {
    const normalized = raw.startsWith('p9tv://')
      ? raw.replace('p9tv://', 'https://p9tv.local/')
      : raw;

    if (!normalized.startsWith('https://') && !normalized.startsWith('http://')) {
      return null;
    }

    const url = new URL(normalized);
    // Reject forbidden fields in QR payload
    if (url.searchParams.has('password') || url.searchParams.has('token')) {
      return null;
    }

    const s = (url.searchParams.get('s') || '').trim();
    const n = (url.searchParams.get('n') || '').trim();

    if (/^[0-9a-f]{16,64}$/i.test(s) && /^[A-Za-z0-9_-]{24,128}$/.test(n)) {
      return { sessionId: s.toLowerCase(), nonce: n };
    }
  } catch {
    // ignore malformed QR string
  }

  return null;
}

export async function createQrLoginRequest(
  deviceLabel: string
): Promise<{ ok: boolean; session?: QrAuthSession; error?: string }> {
  const fb = getFirebaseServices();
  if (!fb) {
    return { ok: false, error: 'Firebase is not configured yet.' };
  }

  try {
    let uid = fb.auth.currentUser?.uid || '';
    if (!uid) {
      const anonCred = await signInAnonymously(fb.auth);
      uid = anonCred.user.uid;
    }

    const idBytes = new Uint8Array(16);
    const nonceBytes = new Uint8Array(24);
    crypto.getRandomValues(idBytes);
    crypto.getRandomValues(nonceBytes);

    const sessionId = bytesToHex(idBytes);
    const nonce = bytesToBase64Url(nonceBytes);
    const nonceHash = await sha256Hex(nonce);
    const expiresAtMs = Date.now() + QR_SESSION_TTL_SECONDS * 1000;
    const pairCode = `P9-${sessionId.slice(0, 4).toUpperCase()}-${sessionId.slice(4, 8).toUpperCase()}`;
    const qrUri = `p9tv://qr-auth?s=${sessionId}&n=${nonce}`;

    await setDoc(doc(fb.db, 'qrSessions', sessionId), {
      sessionId,
      requesterUid: uid,
      requesterDevice: deviceLabel.slice(0, 64),
      status: 'pending',
      nonceHash,
      createdAt: serverTimestamp(),
      expiresAt: Timestamp.fromMillis(expiresAtMs),
      approvedByUid: null,
      approvedByEmail: null,
    });

    return {
      ok: true,
      session: {
        sessionId,
        nonce,
        requesterUid: uid,
        requesterDevice: deviceLabel,
        qrUri,
        pairCode,
        expiresAtMs,
      },
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
      return {
        ok: false,
        error:
          'Enable Anonymous authentication (100% free on Spark) in Firebase Console → Authentication → Sign-in method to use QR pairing.',
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to start QR login session.',
    };
  }
}

export function subscribeQrLoginRequest(
  sessionId: string,
  onUpdate: (state: {
    status: QrSessionStatus;
    approvedByUid?: string | null;
    approvedByEmail?: string | null;
    expiresAtMs?: number;
  }) => void,
  onError?: (error: string) => void
): Unsubscribe {
  const fb = getFirebaseServices();
  if (!fb) return () => undefined;

  return onSnapshot(
    doc(fb.db, 'qrSessions', sessionId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate({ status: 'expired' });
        return;
      }
      const data = snap.data() as {
        status?: QrSessionStatus;
        approvedByUid?: string | null;
        approvedByEmail?: string | null;
        expiresAt?: { toMillis?: () => number };
      };
      const expiresAtMs = data.expiresAt?.toMillis?.() ?? 0;
      const status = data.status || 'pending';
      if (status === 'pending' && expiresAtMs > 0 && Date.now() >= expiresAtMs) {
        onUpdate({ status: 'expired', expiresAtMs });
        return;
      }
      onUpdate({
        status,
        approvedByUid: data.approvedByUid || null,
        approvedByEmail: data.approvedByEmail || null,
        expiresAtMs,
      });
    },
    (err) => {
      onError?.(err.message);
    }
  );
}

export async function cancelQrLoginRequest(sessionId: string): Promise<void> {
  const fb = getFirebaseServices();
  if (!fb || !fb.auth.currentUser) return;
  try {
    await updateDoc(doc(fb.db, 'qrSessions', sessionId), {
      status: 'cancelled',
    });
  } catch {
    // ignore if already expired/finalized
  }
}

export async function consumeApprovedQrLogin(sessionId: string): Promise<boolean> {
  const fb = getFirebaseServices();
  if (!fb || !fb.auth.currentUser) return false;
  try {
    await updateDoc(doc(fb.db, 'qrSessions', sessionId), {
      status: 'consumed',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Verifies that the scanned QR session exists, is still pending, has not expired,
 * matches the cryptographic challenge nonce, and that the approving device has a
 * verified non-anonymous Firebase Auth account.
 */
export async function inspectPendingQrRequest(
  parsed: ParsedQrAuthUri
): Promise<QrSessionInspectResult> {
  const fb = getFirebaseServices();
  if (!fb) {
    return { ok: false, error: 'Firebase is not configured.' };
  }

  const user = fb.auth.currentUser;
  if (!user || user.isAnonymous) {
    return {
      ok: false,
      error:
        'You must be signed in with an Email & Password account on this device before approving a QR login.',
    };
  }

  try {
    const snap = await getDoc(doc(fb.db, 'qrSessions', parsed.sessionId));
    if (!snap.exists()) {
      return { ok: false, error: 'QR login request not found or already deleted.' };
    }

    const data = snap.data() as {
      sessionId: string;
      requesterUid: string;
      requesterDevice?: string;
      status: QrSessionStatus;
      nonceHash: string;
      expiresAt?: { toMillis?: () => number };
    };

    if (data.requesterUid === user.uid) {
      return {
        ok: false,
        error: 'A device cannot approve its own QR login request.',
      };
    }

    if (data.status === 'consumed' || data.status === 'approved') {
      return {
        ok: false,
        error: 'Replay blocked: This QR code has already been used. Generate a new QR code.',
      };
    }
    if (data.status === 'rejected') {
      return { ok: false, error: 'This QR login request was already rejected.' };
    }
    if (data.status === 'cancelled') {
      return { ok: false, error: 'This QR login request was cancelled by the requesting device.' };
    }

    const expiresAtMs = data.expiresAt?.toMillis?.() ?? 0;
    if (!expiresAtMs || Date.now() >= expiresAtMs) {
      return { ok: false, error: 'This QR code has expired. Generate a fresh QR code.' };
    }

    const expectedHash = await sha256Hex(parsed.nonce);
    if (expectedHash !== data.nonceHash) {
      return { ok: false, error: 'Security verification failed: invalid QR challenge nonce.' };
    }

    return {
      ok: true,
      sessionId: data.sessionId,
      nonce: parsed.nonce,
      requesterUid: data.requesterUid,
      requesterDevice: data.requesterDevice || 'P9TV Device',
      expiresAtMs,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not inspect QR session.',
    };
  }
}

export async function approveQrLoginRequest(
  parsed: ParsedQrAuthUri
): Promise<{ ok: boolean; deviceName?: string; error?: string }> {
  const fb = getFirebaseServices();
  if (!fb) return { ok: false, error: 'Firebase is not configured.' };

  const inspected = await inspectPendingQrRequest(parsed);
  if (!inspected.ok || !inspected.requesterUid || !inspected.sessionId) {
    return { ok: false, error: inspected.error };
  }

  const approver = fb.auth.currentUser;
  if (!approver || approver.isAnonymous) {
    return { ok: false, error: 'Signed-in account required to approve device login.' };
  }

  try {
    const deviceGrantExpiresAt = Timestamp.fromMillis(
      Date.now() + PAIRED_DEVICE_TTL_DAYS * 24 * 60 * 60 * 1000
    );

    const batch = writeBatch(fb.db);
    // 1. Grant explicit revocable access ONLY to the exact requesting device Firebase UID
    batch.set(
      doc(fb.db, 'users', approver.uid, 'authorizedDevices', inspected.requesterUid),
      {
        deviceUid: inspected.requesterUid,
        ownerUid: approver.uid,
        deviceName: inspected.requesterDevice || 'P9TV Paired Device',
        sessionId: inspected.sessionId,
        revoked: false,
        grantedAt: serverTimestamp(),
        expiresAt: deviceGrantExpiresAt,
      }
    );

    // 2. Transition single-use session pending -> approved
    batch.update(doc(fb.db, 'qrSessions', inspected.sessionId), {
      status: 'approved',
      approvedByUid: approver.uid,
      approvedByEmail: approver.email || null,
      approvedAt: serverTimestamp(),
    });

    await batch.commit();
    return { ok: true, deviceName: inspected.requesterDevice };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Approval failed due to security rules or network.',
    };
  }
}

export async function rejectQrLoginRequest(
  parsed: ParsedQrAuthUri
): Promise<{ ok: boolean; error?: string }> {
  const fb = getFirebaseServices();
  if (!fb) return { ok: false, error: 'Firebase is not configured.' };

  const inspected = await inspectPendingQrRequest(parsed);
  if (!inspected.ok || !inspected.sessionId) {
    return { ok: false, error: inspected.error };
  }

  const approver = fb.auth.currentUser;
  if (!approver || approver.isAnonymous) {
    return { ok: false, error: 'Signed-in account required.' };
  }

  try {
    await updateDoc(doc(fb.db, 'qrSessions', inspected.sessionId), {
      status: 'rejected',
      approvedByUid: approver.uid,
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to reject QR request.',
    };
  }
}

export async function listAuthorizedDevices(
  ownerUid: string
): Promise<AuthorizedDeviceRecord[]> {
  const fb = getFirebaseServices();
  if (!fb) return [];
  try {
    const snap = await getDocs(collection(fb.db, 'users', ownerUid, 'authorizedDevices'));
    return snap.docs.map((d) => {
      const data = d.data() as {
        deviceUid: string;
        ownerUid: string;
        deviceName?: string;
        sessionId?: string;
        revoked?: boolean;
        grantedAt?: { toMillis?: () => number };
        expiresAt?: { toMillis?: () => number };
      };
      return {
        deviceUid: data.deviceUid || d.id,
        ownerUid: data.ownerUid || ownerUid,
        deviceName: data.deviceName || 'P9TV Paired Device',
        sessionId: data.sessionId || '',
        revoked: Boolean(data.revoked),
        grantedAtMs: data.grantedAt?.toMillis?.() ?? 0,
        expiresAtMs: data.expiresAt?.toMillis?.() ?? 0,
      };
    });
  } catch {
    return [];
  }
}

export async function revokeAuthorizedDevice(
  ownerUid: string,
  deviceUid: string
): Promise<{ ok: boolean; error?: string }> {
  const fb = getFirebaseServices();
  if (!fb) return { ok: false, error: 'Firebase not configured.' };
  try {
    await deleteDoc(doc(fb.db, 'users', ownerUid, 'authorizedDevices', deviceUid));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not revoke device access.',
    };
  }
}
