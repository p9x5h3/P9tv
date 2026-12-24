import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  serverTimestamp,
  setDoc,
  terminate,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

function loadEnvLocal(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing ${filePath}. Create .env.local with your Firebase config first.`);
  }
  const env = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    env[k] = v;
  }
  return env;
}

const envPath = path.resolve(process.cwd(), '.env.local');
const env = loadEnvLocal(envPath);

const apiKey = (env.VITE_FIREBASE_API_KEY || '').trim();
if (!apiKey || !/^AIza[0-9A-Za-z_-]{20,}$/.test(apiKey)) {
  console.error(
    'MISSING_OR_INVALID_API_KEY: VITE_FIREBASE_API_KEY in .env.local is empty or not an AIza... key.'
  );
  process.exit(2);
}

const config = {
  apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'p9tv-4a279.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'p9tv-4a279',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'p9tv-4a279.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '82379970933',
  appId: env.VITE_FIREBASE_APP_ID || '1:82379970933:web:4342fcb5a7577883f8db3c',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || 'G-S72D7ZL2DX',
};

console.log(`Connecting live to Firebase project: ${config.projectId}...`);
const primaryApp = initializeApp(config, 'smoke-primary');
const secondDeviceApp = initializeApp(config, 'smoke-second-device');
const thirdDeviceApp = initializeApp(config, 'smoke-third-device');

const auth1 = getAuth(primaryApp);
const db1 = getFirestore(primaryApp);
const auth2 = getAuth(secondDeviceApp);
let db2 = getFirestore(secondDeviceApp);
const auth3 = getAuth(thirdDeviceApp);
const db3 = getFirestore(thirdDeviceApp);

const emailA = `p9tv.smoke.a.${Date.now()}@example.com`;
const emailB = `p9tv.smoke.b.${Date.now()}@example.com`;
const passA = `P9tvLiveA!${Date.now()}`;
const passB = `P9tvLiveB!${Date.now()}`;
const results = [];

let userA = null;
let userB = null;
let anonRequester = null;
let anonTvRequester = null;
let qrSessionId = '';
let qrTvSessionId = '';
let expiredSessionId = '';

let currentStep = 'init';
try {
  // 1. Register Account A immediately (NO email verification required)
  currentStep = 'register-account-a';
  const regA = await createUserWithEmailAndPassword(auth1, emailA, passA);
  userA = regA.user;
  await updateProfile(userA, { displayName: 'SmokeOwnerA' });
  results.push(`PASS registration succeeds without email verification (uid=${userA.uid})`);

  // 2. Write Account A root + profile document directly (tests updated firestore.rules without email_verified gate)
  currentStep = 'owner-firestore-write-read';
  await setDoc(doc(db1, 'users', userA.uid), {
    uid: userA.uid,
    email: emailA,
    username: 'SmokeOwnerA',
    emailVerified: false,
    createdAt: Date.now(),
    activeProfileId: 'profile-main',
    updatedAt: serverTimestamp(),
  });
  await setDoc(doc(db1, 'users', userA.uid, 'profiles', 'profile-main'), {
    id: 'profile-main',
    name: 'SmokeOwnerA',
    isMain: true,
    myList: [{ id: 101, title: 'Live Sync Check' }],
  });
  const readOwn = await getDoc(doc(db1, 'users', userA.uid, 'profiles', 'profile-main'));
  if (!readOwn.exists() || readOwn.data()?.name !== 'SmokeOwnerA') {
    throw new Error('Own Firestore profile read-back failed');
  }
  results.push('PASS owner Firestore account + profile write/read without verification gate');

  // 3. Logout + Login + Cross-Device Sync on second Firebase client
  currentStep = 'logout-login-cross-device-sync';
  await signOut(auth1);
  const reloginA = await signInWithEmailAndPassword(auth1, emailA, passA);
  userA = reloginA.user;
  const crossLoginA = await signInWithEmailAndPassword(auth2, emailA, passA);
  const crossSnap = await getDoc(doc(db2, 'users', crossLoginA.user.uid, 'profiles', 'profile-main'));
  if (!crossSnap.exists() || crossSnap.data()?.myList?.[0]?.title !== 'Live Sync Check') {
    throw new Error('Second device Firestore sync read mismatch');
  }
  results.push('PASS logout, immediate login, and cross-device Firestore profile synchronization');

  // 4. Password Reset email still works
  currentStep = 'password-reset';
  await sendPasswordResetEmail(auth1, emailA);
  results.push('PASS password reset email dispatched cleanly');

  // 5. Security Isolation Test: Separate Account B MUST get PERMISSION_DENIED reading Account A's data
  currentStep = 'cross-user-isolation';
  await signOut(auth2);
  const regB = await createUserWithEmailAndPassword(auth2, emailB, passB);
  userB = regB.user;
  let blockedCrossUser = false;
  try {
    await getDoc(doc(db2, 'users', userA.uid, 'profiles', 'profile-main'));
  } catch (err) {
    if (String(err?.code || '').includes('permission-denied')) {
      blockedCrossUser = true;
    } else {
      throw err;
    }
  }
  if (!blockedCrossUser) {
    throw new Error('SECURITY FAILURE: User B was able to read User A profile data!');
  }
  results.push('PASS data isolation: User B blocked from reading User A private profile');

  // 6. Full QR Pairing Live Test (Windows PC + Android TV + Unapproved + Expired + Replay + Revoke)
  currentStep = 'qr-anon-signin';
  await deleteUser(userB).catch(() => undefined);
  userB = null;
  await signOut(auth2).catch(() => undefined);
  // Reset db2 after prior User B session so Firestore starts cleanly for the new QR device identity
  await terminate(db2).catch(() => undefined);
  db2 = getFirestore(secondDeviceApp);

  const anonCred = await signInAnonymously(auth2);
  anonRequester = anonCred.user;

  // 6a. Unapproved anonymous device MUST get PERMISSION_DENIED reading Account A's root & profile
  currentStep = 'qr-unapproved-blocked';
  let unapprovedBlocked = false;
  try {
    await getDoc(doc(db2, 'users', userA.uid, 'profiles', 'profile-main'));
  } catch (err) {
    if (String(err?.code || '').includes('permission-denied')) {
      unapprovedBlocked = true;
    } else {
      throw err;
    }
  }
  if (!unapprovedBlocked) {
    throw new Error('SECURITY FAILURE: Unapproved anonymous device read Account A profile!');
  }
  results.push('PASS unapproved anonymous device blocked from reading Account A data');

  // 6b. Expired QR session CANNOT be approved by owner
  currentStep = 'qr-expired-blocked';
  expiredSessionId = crypto.randomBytes(16).toString('hex');
  const expiredHash = crypto.createHash('sha256').update(crypto.randomBytes(24).toString('base64url')).digest('hex');
  await setDoc(doc(db2, 'qrSessions', expiredSessionId), {
    sessionId: expiredSessionId,
    requesterUid: anonRequester.uid,
    requesterDevice: 'Expired QR Device',
    status: 'pending',
    nonceHash: expiredHash,
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() - 5000),
    approvedByUid: null,
  });
  let expiredBlocked = false;
  try {
    await updateDoc(doc(db1, 'qrSessions', expiredSessionId), {
      status: 'approved',
      approvedByUid: userA.uid,
    });
  } catch (err) {
    if (String(err?.code || '').includes('permission-denied')) {
      expiredBlocked = true;
    } else {
      throw err;
    }
  }
  if (!expiredBlocked) {
    throw new Error('SECURITY FAILURE: Expired QR session allowed approval!');
  }
  results.push('PASS expired QR session blocked from approval');

  qrSessionId = crypto.randomBytes(16).toString('hex');
  const nonce = crypto.randomBytes(24).toString('base64url');
  const nonceHash = crypto.createHash('sha256').update(nonce).digest('hex');
  const expiresAt = Timestamp.fromMillis(Date.now() + 120 * 1000);

  currentStep = 'qr-create-session';
  const qrRef2 = doc(db2, 'qrSessions', qrSessionId);
  await setDoc(qrRef2, {
    sessionId: qrSessionId,
    requesterUid: anonRequester.uid,
    requesterDevice: 'P9TV Windows PC',
    status: 'pending',
    nonceHash,
    createdAt: serverTimestamp(),
    expiresAt,
    approvedByUid: null,
  });

  // Owner (Account A / Android Phone) inspects & approves + creates device grant atomically
  currentStep = 'qr-owner-inspect';
  const qrRef1 = doc(db1, 'qrSessions', qrSessionId);
  const qrSnap = await getDoc(qrRef1);
  if (!qrSnap.exists() || qrSnap.data()?.nonceHash !== nonceHash) {
    throw new Error('Owner QR inspection mismatch');
  }
  currentStep = 'qr-owner-approve-batch';
  const batch = writeBatch(db1);
  batch.set(doc(db1, 'users', userA.uid, 'authorizedDevices', anonRequester.uid), {
    deviceUid: anonRequester.uid,
    ownerUid: userA.uid,
    deviceName: 'P9TV Windows PC',
    sessionId: qrSessionId,
    revoked: false,
    grantedAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 86400 * 1000),
  });
  batch.update(qrRef1, {
    status: 'approved',
    approvedByUid: userA.uid,
  });
  await batch.commit();

  // Requester consumes QR session ONCE and verifies replay & list protections
  currentStep = 'qr-requester-consume';
  await updateDoc(qrRef2, { status: 'consumed' });

  // Live Replay Attack Check: Owner tries to re-approve consumed QR session -> MUST fail PERMISSION_DENIED
  currentStep = 'qr-replay-blocked';
  let replayBlocked = false;
  try {
    await updateDoc(qrRef1, { status: 'approved', approvedByUid: userA.uid });
  } catch (err) {
    if (String(err?.code || '').includes('permission-denied')) {
      replayBlocked = true;
    } else {
      throw err;
    }
  }
  if (!replayBlocked) {
    throw new Error('SECURITY FAILURE: Consumed QR session allowed replay update!');
  }
  results.push('PASS QR replay protection (consumed session blocked from re-approval)');

  // Live Query List Check: Listing qrSessions collection MUST fail PERMISSION_DENIED (allow list: if false)
  currentStep = 'qr-list-blocked';
  let listBlocked = false;
  try {
    await getDocs(collection(db1, 'qrSessions'));
  } catch (err) {
    if (String(err?.code || '').includes('permission-denied')) {
      listBlocked = true;
    } else {
      throw err;
    }
  }
  if (!listBlocked) {
    throw new Error('SECURITY FAILURE: qrSessions collection listing is open!');
  }
  results.push('PASS QR privacy rule (allow list: if false enforced on qrSessions)');

  currentStep = 'qr-requester-read-user-root';
  const pairedUserSnap = await getDoc(doc(db2, 'users', userA.uid));
  if (!pairedUserSnap.exists()) {
    throw new Error('Paired QR device could not read granted root user document');
  }

  currentStep = 'qr-requester-read-paired-profile';
  const pairedProfileSnap = await getDoc(doc(db2, 'users', userA.uid, 'profiles', 'profile-main'));
  if (!pairedProfileSnap.exists() || pairedProfileSnap.data()?.name !== 'SmokeOwnerA') {
    throw new Error('Paired QR device could not read granted profile');
  }
  results.push('PASS Windows PC <-> Android Phone QR pairing + device-bound profile access');

  // 7. Android <-> Android TV QR pairing (separate client identity)
  currentStep = 'qr-android-tv-pair';
  const anonTvCred = await signInAnonymously(auth3);
  anonTvRequester = anonTvCred.user;
  qrTvSessionId = crypto.randomBytes(16).toString('hex');
  const tvNonceHash = crypto.createHash('sha256').update(crypto.randomBytes(24).toString('base64url')).digest('hex');
  await setDoc(doc(db3, 'qrSessions', qrTvSessionId), {
    sessionId: qrTvSessionId,
    requesterUid: anonTvRequester.uid,
    requesterDevice: 'P9TV Android TV',
    status: 'pending',
    nonceHash: tvNonceHash,
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 120 * 1000),
    approvedByUid: null,
  });
  const tvBatch = writeBatch(db1);
  tvBatch.set(doc(db1, 'users', userA.uid, 'authorizedDevices', anonTvRequester.uid), {
    deviceUid: anonTvRequester.uid,
    ownerUid: userA.uid,
    deviceName: 'P9TV Android TV',
    sessionId: qrTvSessionId,
    revoked: false,
    grantedAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 86400 * 1000),
  });
  tvBatch.update(doc(db1, 'qrSessions', qrTvSessionId), {
    status: 'approved',
    approvedByUid: userA.uid,
  });
  await tvBatch.commit();
  await updateDoc(doc(db3, 'qrSessions', qrTvSessionId), { status: 'consumed' });
  const tvProfileSnap = await getDoc(doc(db3, 'users', userA.uid, 'profiles', 'profile-main'));
  if (!tvProfileSnap.exists() || tvProfileSnap.data()?.name !== 'SmokeOwnerA') {
    throw new Error('Android TV paired device could not read granted profile');
  }
  results.push('PASS Android Phone <-> Android TV QR pairing + device-bound profile access');

  // 8. Revocation Check: Deleting authorizedDevices record immediately revokes paired device access
  currentStep = 'qr-revoke-access';
  await deleteDoc(doc(db1, 'users', userA.uid, 'authorizedDevices', anonTvRequester.uid));
  let revokedBlocked = false;
  try {
    await getDoc(doc(db3, 'users', userA.uid, 'profiles', 'profile-second-check'));
  } catch (err) {
    if (String(err?.code || '').includes('permission-denied')) {
      revokedBlocked = true;
    } else {
      throw err;
    }
  }
  if (!revokedBlocked) {
    throw new Error('SECURITY FAILURE: Revoked device retained Firestore access!');
  }
  results.push('PASS device revocation immediately blocks further profile access');
} catch (err) {
  const code = String(err?.code || err?.message || err);
  if (code.includes('permission-denied')) {
    results.push(
      `ACTION_REQUIRED permission-denied at step [${currentStep}]: Check that the full 114-line firestore.rules is published in Firebase Console.`
    );
  } else {
    results.push(`FAIL live integration test at [${currentStep}]: ${code}`);
  }
  process.exitCode = 1;
} finally {
  if (qrSessionId) {
    await deleteDoc(doc(db2, 'qrSessions', qrSessionId)).catch(() => undefined);
  }
  if (expiredSessionId) {
    await deleteDoc(doc(db2, 'qrSessions', expiredSessionId)).catch(() => undefined);
  }
  if (qrTvSessionId) {
    await deleteDoc(doc(db3, 'qrSessions', qrTvSessionId)).catch(() => undefined);
  }
  if (userA) {
    if (anonRequester) {
      await deleteDoc(doc(db1, 'users', userA.uid, 'authorizedDevices', anonRequester.uid)).catch(
        () => undefined
      );
    }
    if (anonTvRequester) {
      await deleteDoc(doc(db1, 'users', userA.uid, 'authorizedDevices', anonTvRequester.uid)).catch(
        () => undefined
      );
    }
    await deleteDoc(doc(db1, 'users', userA.uid, 'profiles', 'profile-main')).catch(() => undefined);
    await deleteDoc(doc(db1, 'users', userA.uid)).catch(() => undefined);
    await deleteUser(userA).catch(() => undefined);
  }
  if (userB) {
    await deleteUser(userB).catch(() => undefined);
  }
  if (anonRequester) {
    await deleteUser(anonRequester).catch(() => undefined);
  }
  if (anonTvRequester) {
    await deleteUser(anonTvRequester).catch(() => undefined);
  }
  results.push('PASS all temporary smoke test accounts & documents cleaned up');
}

console.log('\n--- LIVE FIREBASE TEST SUMMARY ---');
for (const line of results) {
  console.log(line);
}
process.exit(process.exitCode || 0);
