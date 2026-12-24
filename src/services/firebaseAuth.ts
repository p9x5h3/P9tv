import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  verifyBeforeUpdateEmail,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import { getFirebaseServices } from './firebase';

export function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
      return 'Firebase Web API key is invalid or restricted in Google Cloud. Verify the exact Web API key (AIza...) in Project Settings and ensure Identity Toolkit API + HTTP referrers allow this app.';
    case 'auth/unauthorized-domain':
      return 'This domain is not listed under Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or resetting your password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 6 characters (10+ with mixed characters recommended).';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password. Double-check your credentials or reset your password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute before trying again.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase Authentication. Check your internet connection.';
    case 'auth/expired-action-code':
      return 'This verification or reset link has expired. Request a new email below.';
    case 'auth/invalid-action-code':
      return 'This verification link is invalid or already used.';
    case 'auth/requires-recent-login':
      return 'For your security, please enter your current password or sign in again before changing account credentials.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in your Firebase Authentication Console yet.';
    default:
      if (err instanceof Error && err.message) {
        return err.message.replace(/^Firebase:\s*/i, '');
      }
      return 'Authentication failed. Please try again.';
  }
}

export async function firebaseRegisterWithEmail(params: {
  email: string;
  username: string;
  password: string;
  confirmPassword: string;
}): Promise<{ ok: boolean; user?: User; needsVerification?: boolean; error?: string }> {
  const fb = getFirebaseServices();
  if (!fb) {
    return {
      ok: false,
      error: 'Firebase is not configured yet. Add your Firebase Spark project config first.',
    };
  }

  const cleanEmail = params.email.trim().toLowerCase();
  const cleanUsername = params.username.trim();

  if (cleanUsername.length < 3) {
    return { ok: false, error: 'Username must be at least 3 characters.' };
  }
  if (params.password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }
  if (params.password !== params.confirmPassword) {
    return { ok: false, error: 'Passwords do not match.' };
  }

  try {
    const cred = await createUserWithEmailAndPassword(fb.auth, cleanEmail, params.password);
    await updateProfile(cred.user, { displayName: cleanUsername });
    return { ok: true, user: cred.user, needsVerification: false };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function firebaseLoginWithEmail(
  emailInput: string,
  password: string
): Promise<{ ok: boolean; user?: User; needsVerification?: boolean; error?: string }> {
  const fb = getFirebaseServices();
  if (!fb) {
    return {
      ok: false,
      error: 'Firebase is not configured yet. Add your Firebase Spark project config first.',
    };
  }

  const cleanEmail = emailInput.trim().toLowerCase();
  if (!cleanEmail.includes('@')) {
    return { ok: false, error: 'Please sign in with the email address registered on your account.' };
  }

  try {
    const cred = await signInWithEmailAndPassword(fb.auth, cleanEmail, password);
    return { ok: true, user: cred.user, needsVerification: false };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function firebaseResendVerificationEmail(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const fb = getFirebaseServices();
  if (!fb?.auth.currentUser) {
    return { ok: false, error: 'No pending account session found. Sign in again first.' };
  }
  if (fb.auth.currentUser.isAnonymous) {
    return { ok: false, error: 'Guest pairing sessions cannot request email verification.' };
  }
  try {
    await reload(fb.auth.currentUser);
    if (fb.auth.currentUser.emailVerified) {
      return { ok: true };
    }
    await sendEmailVerification(fb.auth.currentUser);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function firebaseRefreshVerificationState(): Promise<{
  ok: boolean;
  verified: boolean;
  user: User | null;
  error?: string;
}> {
  const fb = getFirebaseServices();
  const current = fb?.auth.currentUser || null;
  if (!current) {
    return { ok: false, verified: false, user: null, error: 'No signed-in user.' };
  }
  try {
    await reload(current);
    // Force refresh ID token claims so email_verified=true propagates immediately to Firestore Rules
    if (current.emailVerified) {
      await current.getIdToken(true);
    }
    return { ok: true, verified: Boolean(current.emailVerified), user: current };
  } catch (err) {
    return { ok: false, verified: false, user: current, error: mapFirebaseAuthError(err) };
  }
}

export async function firebaseSendPasswordReset(email: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const fb = getFirebaseServices();
  if (!fb) {
    return { ok: false, error: 'Firebase is not configured yet.' };
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    return { ok: false, error: 'Enter your account email address first.' };
  }
  try {
    await sendPasswordResetEmail(fb.auth, cleanEmail);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function firebaseReauthenticateAndUpdateEmail(params: {
  newEmail: string;
  newUsername: string;
  password: string;
}): Promise<{ ok: boolean; verificationSentForNewEmail?: boolean; error?: string }> {
  const fb = getFirebaseServices();
  const user = fb?.auth.currentUser;
  if (!fb || !user || !user.email || user.isAnonymous) {
    return {
      ok: false,
      error: 'You must be signed in with your primary Email/Password account to change email or username.',
    };
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, params.password);
    await reauthenticateWithCredential(user, credential);

    if (params.newUsername.trim() && params.newUsername.trim() !== user.displayName) {
      await updateProfile(user, { displayName: params.newUsername.trim() });
    }

    const cleanNewEmail = params.newEmail.trim().toLowerCase();
    let verificationSentForNewEmail = false;
    if (cleanNewEmail && cleanNewEmail !== user.email.toLowerCase()) {
      await verifyBeforeUpdateEmail(user, cleanNewEmail);
      verificationSentForNewEmail = true;
    }

    return { ok: true, verificationSentForNewEmail };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function firebaseReauthenticateAndDeleteUser(password: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const fb = getFirebaseServices();
  const user = fb?.auth.currentUser;
  if (!fb || !user || !user.email || user.isAnonymous) {
    return {
      ok: false,
      error: 'Only the primary signed-in account owner can delete the Firebase account.',
    };
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, credential);
    await deleteUser(user);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function firebaseSignOut(): Promise<void> {
  const fb = getFirebaseServices();
  if (!fb) return;
  await signOut(fb.auth);
}

export function subscribeFirebaseAuthState(cb: (user: User | null) => void): Unsubscribe {
  const fb = getFirebaseServices();
  if (!fb) return () => undefined;
  return onAuthStateChanged(fb.auth, cb);
}
