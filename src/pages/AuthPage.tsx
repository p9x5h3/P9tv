import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  User,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { P9TV_PROJECT_DEFAULTS } from '../services/firebase';
import {
  cancelQrLoginRequest,
  createQrLoginRequest,
  subscribeQrLoginRequest,
  type QrAuthSession,
  type QrSessionStatus,
} from '../services/qrAuth';

function detectDeviceLabel(): string {
  if (Capacitor.isNativePlatform()) {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
    if (ua.includes('aft') || ua.includes('bravia') || ua.includes('android tv') || ua.includes('shield')) {
      return 'P9TV Android TV';
    }
    return 'P9TV Android Phone';
  }
  if ((window as unknown as { p9tvDesktop?: unknown }).p9tvDesktop) {
    return 'P9TV Windows PC';
  }
  return 'P9TV Web Browser';
}

export function AuthPage() {
  const {
    firebaseConfigured,
    firebaseConfigError,
    configureFirebaseProject,
    resetFirebaseProject,
    authInitializing,
    pendingVerificationUser,
    signUp,
    login,
    resendVerificationEmail,
    checkEmailVerificationNow,
    sendPasswordReset,
    logout,
    completeApprovedQrSession,
  } = useApp();

  const [mode, setMode] = useState<'login' | 'signup' | 'qr' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Email Verification Wait State
  const [resendCooldown, setResendCooldown] = useState(0);
  const [verifyFeedback, setVerifyFeedback] = useState('');

  // QR Login Session State (Single-Use Firestore Session)
  const [qrSession, setQrSession] = useState<QrAuthSession | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrStatus, setQrStatus] = useState<QrSessionStatus>('pending');
  const [qrError, setQrError] = useState('');
  const [qrSecondsLeft, setQrSecondsLeft] = useState(120);
  const [qrSeed, setQrSeed] = useState(0);

  // Firebase Spark Config Setup State (pre-filled with p9tv-4a279; requires exact Web API key)
  const [fbJsonPaste, setFbJsonPaste] = useState('');
  const [fbApiKey, setFbApiKey] = useState('');
  const [fbAuthDomain, setFbAuthDomain] = useState<string>(P9TV_PROJECT_DEFAULTS.authDomain);
  const [fbProjectId, setFbProjectId] = useState<string>(P9TV_PROJECT_DEFAULTS.projectId);
  const [fbStorageBucket, setFbStorageBucket] = useState<string>(
    P9TV_PROJECT_DEFAULTS.storageBucket
  );
  const [fbSenderId, setFbSenderId] = useState<string>(P9TV_PROJECT_DEFAULTS.messagingSenderId);
  const [fbAppId, setFbAppId] = useState<string>(P9TV_PROJECT_DEFAULTS.appId);
  const [fbMeasurementId, setFbMeasurementId] = useState<string>(
    P9TV_PROJECT_DEFAULTS.measurementId
  );
  const [fbSetupError, setFbSetupError] = useState('');

  // Resend cooldown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [resendCooldown]);

  // Automatic verification polling every 4 seconds + window focus while awaiting email confirmation
  useEffect(() => {
    if (!pendingVerificationUser) return;
    const check = () => {
      void checkEmailVerificationNow();
    };
    const interval = window.setInterval(check, 4000);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', check);
    };
  }, [pendingVerificationUser, checkEmailVerificationNow]);

  // QR Login Lifecycle when on QR tab
  useEffect(() => {
    if (!firebaseConfigured || pendingVerificationUser || mode !== 'qr') {
      return;
    }

    let cancelled = false;
    let activeSessionId = '';
    let unsubSnapshot: (() => void) | null = null;
    let countdownTimer: number | null = null;

    setQrError('');
    setQrStatus('pending');
    setQrDataUrl('');
    setQrSecondsLeft(120);

    const startQr = async () => {
      const created = await createQrLoginRequest(detectDeviceLabel());
      if (cancelled) return;
      if (!created.ok || !created.session) {
        setQrError(created.error || 'Could not start QR login session.');
        return;
      }

      const session = created.session;
      activeSessionId = session.sessionId;
      setQrSession(session);

      try {
        const url = await QRCode.toDataURL(session.qrUri, {
          width: 240,
          margin: 2,
          color: { dark: '#09090B', light: '#FFFFFF' },
        });
        if (!cancelled) setQrDataUrl(url);
      } catch {
        // ignore QR render error
      }

      unsubSnapshot = subscribeQrLoginRequest(
        session.sessionId,
        (state) => {
          if (cancelled) return;
          setQrStatus(state.status);
          if (state.status === 'approved' && state.approvedByUid) {
            void completeApprovedQrSession({
              sessionId: session.sessionId,
              approvedByUid: state.approvedByUid,
            }).then((res) => {
              if (!res.ok && !cancelled) {
                setQrError(res.error || 'Could not complete QR login.');
              }
            });
          } else if (state.status === 'rejected') {
            setQrError('Access request was declined on the approving device.');
          }
        },
        (errMsg) => {
          if (!cancelled) setQrError(errMsg);
        }
      );

      countdownTimer = window.setInterval(() => {
        const rem = Math.max(0, Math.floor((session.expiresAtMs - Date.now()) / 1000));
        setQrSecondsLeft(rem);
        if (rem === 0) {
          setQrStatus((prev) => (prev === 'pending' ? 'expired' : prev));
          if (countdownTimer !== null) window.clearInterval(countdownTimer);
        }
      }, 1000);
    };

    void startQr();

    return () => {
      cancelled = true;
      unsubSnapshot?.();
      if (countdownTimer !== null) window.clearInterval(countdownTimer);
      if (activeSessionId) {
        void cancelQrLoginRequest(activeSessionId);
      }
    };
  }, [firebaseConfigured, pendingVerificationUser, mode, qrSeed, completeApprovedQrSession]);

  const handleSaveFirebaseJsonPaste = (raw: string) => {
    setFbJsonPaste(raw);
    const trimmed = raw.trim();
    if (!trimmed) return;

    const extractField = (fieldName: string): string => {
      const m = trimmed.match(new RegExp(`["']?${fieldName}["']?\\s*:\\s*["'\`]([^"'\`]+)["'\`]`));
      return m ? m[1].trim() : '';
    };

    const apiKey = extractField('apiKey') || (trimmed.startsWith('AIza') && !trimmed.includes('\n') ? trimmed : '');
    const authDomain = extractField('authDomain');
    const projectId = extractField('projectId');
    const storageBucket = extractField('storageBucket');
    const messagingSenderId = extractField('messagingSenderId');
    const appId = extractField('appId');
    const measurementId = extractField('measurementId');

    if (apiKey) setFbApiKey(apiKey);
    if (authDomain) setFbAuthDomain(authDomain);
    if (projectId) setFbProjectId(projectId);
    if (storageBucket) setFbStorageBucket(storageBucket);
    if (messagingSenderId) setFbSenderId(messagingSenderId);
    if (appId) setFbAppId(appId);
    if (measurementId) setFbMeasurementId(measurementId);
    setFbSetupError('');
  };

  const handleConfigureFirebase = (e: React.FormEvent) => {
    e.preventDefault();
    setFbSetupError('');
    const res = configureFirebaseProject({
      apiKey: fbApiKey,
      authDomain: fbAuthDomain,
      projectId: fbProjectId,
      storageBucket: fbStorageBucket || undefined,
      messagingSenderId: fbSenderId || undefined,
      appId: fbAppId,
      measurementId: fbMeasurementId || undefined,
    });
    if (!res.ok) {
      setFbSetupError(res.error || 'Invalid Firebase Web configuration.');
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const res = await signUp({ email, username, password, confirmPassword });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Could not create account.');
    } else {
      setResendCooldown(60);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const res = await login(email, password);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Sign in failed.');
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const res = await sendPasswordReset(resetEmail);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Unable to send password reset email.');
    } else {
      setResetSent(true);
    }
  };

  const mins = Math.floor(qrSecondsLeft / 60);
  const secs = String(qrSecondsLeft % 60).padStart(2, '0');

  if (authInitializing) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#09090B] px-4 text-white">
        <div className="flex items-center gap-3">
          <span className="h-3.5 w-3.5 animate-ping rounded-full bg-p9-accent" />
          <span className="text-lg font-black tracking-tight">P9TV</span>
        </div>
        <p className="mt-3 text-xs text-[#A1A1AA]">Restoring encrypted Firebase session...</p>
      </div>
    );
  }

  // Firebase Web Config Setup Screen (Strictly Zero Credentials Invented & Zero Billing)
  if (!firebaseConfigured) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#09090B] px-4 py-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[780px] -translate-x-1/2 rounded-full bg-p9-crimson/30 blur-[140px]"
        />
        <div className="relative z-10 w-full max-w-xl rounded-3xl border border-white/10 bg-[#171116]/95 p-6 sm:p-8 shadow-2xl backdrop-blur-xl space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-p9-accent/40 bg-p9-crimson/40">
                <Flame className="h-4 w-4 text-p9-accent" />
              </span>
              <div>
                <h1 className="text-xl font-black text-white">Connect P9TV to Firebase (Free Spark Plan)</h1>
                <p className="text-xs text-[#A1A1AA]">
                  100% Free Authentication &amp; Cloud Sync • Zero Billing Required
                </p>
              </div>
            </div>
            <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
              Spark Free
            </span>
          </div>

          <div className="rounded-2xl border border-p9-accent/30 bg-[#09090B]/90 p-4 text-xs leading-relaxed text-[#A1A1AA] space-y-1.5">
            <p className="font-bold text-white">Quick 1-time setup (Never upgrade to Blaze):</p>
            <p>1. Open Firebase Console → create/select project on the free <strong className="text-white">Spark Plan</strong>.</p>
            <p>2. Enable <strong className="text-white">Authentication → Email/Password</strong> and <strong className="text-white">Anonymous</strong> (for QR pairing).</p>
            <p>3. Create a <strong className="text-white">Cloud Firestore</strong> database and deploy <span className="font-mono text-white">firestore.rules</span>.</p>
            <p>4. Copy your Web App <span className="font-mono text-white">firebaseConfig</span> snippet below (or put it in <span className="font-mono text-white">.env.local</span>).</p>
          </div>

          <form onSubmit={handleConfigureFirebase} className="space-y-3.5">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                Paste firebaseConfig Object / JSON (Auto-fills fields)
              </label>
              <textarea
                rows={4}
                value={fbJsonPaste}
                onChange={(e) => handleSaveFirebaseJsonPaste(e.target.value)}
                placeholder={'{\n  apiKey: "...",\n  authDomain: "...",\n  projectId: "...",\n  appId: "..."\n}'}
                className="tv-focusable mt-1.5 w-full rounded-xl border border-white/15 bg-[#09090B] p-3 font-mono text-xs text-white placeholder:text-zinc-600"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={fbApiKey}
                onChange={(e) => setFbApiKey(e.target.value)}
                placeholder="apiKey *"
                className="tv-focusable rounded-xl border border-white/15 bg-[#09090B] px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                required
                value={fbAuthDomain}
                onChange={(e) => setFbAuthDomain(e.target.value)}
                placeholder="authDomain * (project.firebaseapp.com)"
                className="tv-focusable rounded-xl border border-white/15 bg-[#09090B] px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                required
                value={fbProjectId}
                onChange={(e) => setFbProjectId(e.target.value)}
                placeholder="projectId *"
                className="tv-focusable rounded-xl border border-white/15 bg-[#09090B] px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                required
                value={fbAppId}
                onChange={(e) => setFbAppId(e.target.value)}
                placeholder="appId *"
                className="tv-focusable rounded-xl border border-white/15 bg-[#09090B] px-3 py-2 text-xs text-white"
              />
            </div>

            {(fbSetupError || firebaseConfigError) && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{fbSetupError || firebaseConfigError}</span>
              </div>
            )}

            <button
              type="submit"
              className="tv-focusable flex w-full items-center justify-center gap-2 rounded-xl bg-p9-accent py-3 text-sm font-bold text-white shadow-crimson-glow hover:brightness-110"
            >
              <span>Connect Firebase Project</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Dedicated Verification Gate Screen (Strictly blocks app access until emailVerified === true)
  if (pendingVerificationUser) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#09090B] px-4 py-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[780px] -translate-x-1/2 rounded-full bg-p9-crimson/35 blur-[140px]"
        />
        <div className="relative z-10 w-full max-w-md rounded-3xl border border-p9-accent/35 bg-[#171116]/95 p-6 sm:p-8 shadow-2xl backdrop-blur-xl space-y-5">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-p9-accent/50 bg-p9-crimson/45 text-p9-accent">
              <Mail className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-xl font-black text-white">Verify Your Email Address</h1>
              <p className="text-xs text-[#A1A1AA]">
                Required before accessing P9TV
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#09090B]/90 p-4 space-y-2 text-xs leading-relaxed text-[#A1A1AA]">
            <p>
              We sent a verification link to{' '}
              <strong className="text-white">{pendingVerificationUser.email}</strong>.
            </p>
            <p>
              1. Open your inbox (or spam/promotions folder) on any device.<br />
              2. Click the verification link inside the Firebase email.<br />
              3. Return to P9TV — it checks automatically every 4 seconds.
            </p>
            <p className="text-[11px] text-amber-300/90">
              If your link expired, click <strong>Resend Verification Email</strong> below to get a new one.
            </p>
          </div>

          {verifyFeedback && (
            <p className="text-xs font-medium text-p9-accent">{verifyFeedback}</p>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setVerifyFeedback('');
                setBusy(true);
                const res = await checkEmailVerificationNow();
                setBusy(false);
                if (!res.ok) {
                  setVerifyFeedback(res.error || 'Could not check status.');
                } else if (!res.verified) {
                  setVerifyFeedback('Not verified yet. Click the link in your email first, then tap again.');
                }
              }}
              className="tv-focusable flex w-full items-center justify-center gap-2 rounded-xl bg-p9-accent py-3 text-sm font-bold text-white shadow-crimson-glow hover:brightness-110 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{busy ? 'Checking...' : "I've Verified My Email"}</span>
            </button>

            <button
              type="button"
              disabled={busy || resendCooldown > 0}
              onClick={async () => {
                setVerifyFeedback('');
                setBusy(true);
                const res = await resendVerificationEmail();
                setBusy(false);
                if (res.ok) {
                  setResendCooldown(60);
                  setVerifyFeedback('A fresh verification link was sent to your inbox.');
                } else {
                  setVerifyFeedback(res.error || 'Could not resend email.');
                }
              }}
              className="tv-focusable flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#09090B] py-2.5 text-xs font-bold text-white hover:border-p9-accent disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5 text-p9-accent" />
              <span>
                {resendCooldown > 0
                  ? `Resend Available in ${resendCooldown}s`
                  : 'Resend Verification Email'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              className="tv-focusable flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold text-[#A1A1AA] hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out / Use Different Account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#09090B] px-4 py-10">
      {/* Atmospheric crimson radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[780px] -translate-x-1/2 rounded-full bg-p9-crimson/30 blur-[140px]"
      />

      <div className="relative z-10 w-full max-w-md rounded-3xl border border-white/10 bg-[#171116]/95 p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
        {/* Brand Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-p9-accent/40 bg-p9-crimson/40">
              <span className="h-3 w-3 rotate-45 rounded-[2px] bg-p9-accent" />
            </span>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-2xl font-black tracking-tight text-white">P9TV</span>
                <span className="h-2 w-2 rounded-full bg-p9-accent" />
              </div>
              <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Cinematic Discovery &amp; Streaming
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              resetFirebaseProject();
              setError('');
            }}
            title="Update Firebase Web API key"
            className="tv-focusable inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#09090B] px-2.5 py-1 text-[11px] font-medium text-[#A1A1AA] hover:border-p9-accent hover:text-white"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-p9-accent" />
            <span>p9tv-4a279</span>
          </button>
        </div>

        {/* Mode Switch: Sign In | Create Account | QR Login */}
        {mode !== 'forgot' && (
          <div className="mt-6 grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-[#09090B] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`tv-focusable inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs sm:text-sm font-semibold transition-colors ${
                mode === 'login'
                  ? 'bg-p9-accent text-white'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
              }}
              className={`tv-focusable rounded-xl py-2 text-xs sm:text-sm font-semibold transition-colors ${
                mode === 'signup'
                  ? 'bg-p9-accent text-white'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('qr');
                setError('');
              }}
              className={`tv-focusable inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs sm:text-sm font-semibold transition-colors ${
                mode === 'qr'
                  ? 'bg-p9-accent text-white'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>QR Login</span>
            </button>
          </div>
        )}

        {mode === 'qr' ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-3xl border border-p9-accent/35 bg-[#09090B]/90 p-5 text-center space-y-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1.5 text-emerald-300">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      qrStatus === 'pending'
                        ? 'bg-emerald-400 animate-pulse'
                        : qrStatus === 'approved'
                        ? 'bg-emerald-400'
                        : 'bg-p9-accent'
                    }`}
                  />
                  {qrStatus === 'pending'
                    ? 'Waiting for approval...'
                    : qrStatus === 'approved'
                    ? 'Approved! Signing in...'
                    : qrStatus === 'rejected'
                    ? 'Request Rejected'
                    : qrStatus === 'cancelled'
                    ? 'Cancelled'
                    : 'QR Expired'}
                </span>
                <span className="font-mono text-[#A1A1AA]">
                  Expires {mins}:{secs}
                </span>
              </div>

              <div className="mx-auto inline-flex rounded-2xl bg-white p-3 shadow-2xl">
                {qrStatus === 'pending' && qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Scan to Sign In to P9TV"
                    className="h-44 w-44 sm:h-48 sm:w-48"
                  />
                ) : (
                  <div className="flex h-44 w-44 flex-col items-center justify-center gap-2 text-xs text-zinc-700">
                    {qrStatus === 'rejected' || qrStatus === 'expired' || qrStatus === 'cancelled' ? (
                      <>
                        <XCircle className="h-8 w-8 text-p9-accent" />
                        <span className="font-bold">
                          {qrStatus === 'rejected'
                            ? 'Login Rejected'
                            : qrStatus === 'cancelled'
                            ? 'Login Cancelled'
                            : 'Code Expired'}
                        </span>
                      </>
                    ) : (
                      <span>Generating secure QR...</span>
                    )}
                  </div>
                )}
              </div>

              {qrSession && qrStatus === 'pending' && (
                <div className="space-y-1.5">
                  <p className="text-sm font-extrabold text-white">
                    Scan with P9TV on Your Phone
                  </p>
                  <p className="text-xs leading-relaxed text-[#A1A1AA]">
                    Open P9TV on your signed-in Phone → <strong className="text-white">Profile → Account → Scan Login QR</strong>, verify <strong className="text-white">{qrSession.requesterDevice}</strong>, and tap <strong className="text-white">Approve</strong>.
                  </p>
                  <p className="font-mono text-[11px] text-zinc-500">
                    Single-Use Session: {qrSession.pairCode}
                  </p>
                </div>
              )}

              {qrError && <p className="text-xs font-medium text-p9-accent">{qrError}</p>}

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setQrSeed((n) => n + 1)}
                  className="tv-focusable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#171116] px-3.5 py-2 text-xs font-bold text-white hover:border-p9-accent"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-p9-accent" />
                  <span>New QR Code</span>
                </button>
                {qrSession && qrStatus === 'pending' && (
                  <button
                    type="button"
                    onClick={() => {
                      void cancelQrLoginRequest(qrSession.sessionId);
                      setQrStatus('cancelled');
                      setMode('login');
                    }}
                    className="tv-focusable inline-flex items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-950/30 px-3.5 py-2 text-xs font-bold text-red-200 hover:bg-red-900/40"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>Cancel Login</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : mode === 'forgot' ? (
          <form onSubmit={handleForgotSubmit} className="mt-6 space-y-4">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setResetSent(false);
                setError('');
              }}
              className="tv-focusable inline-flex items-center gap-1.5 text-xs font-semibold text-[#A1A1AA] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Sign In</span>
            </button>

            <div>
              <h2 className="text-lg font-extrabold text-white">Reset Your Password</h2>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                Enter the email address for your P9TV account. Firebase will send a secure password reset link.
              </p>
            </div>

            {resetSent ? (
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2 text-xs text-emerald-100">
                <p className="font-bold text-white">Password Reset Email Sent</p>
                <p>
                  Check <strong className="text-white">{resetEmail}</strong> (and spam folder) for the link to choose a new password, then sign in.
                </p>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Account Email
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                    <input
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      className="tv-focusable w-full rounded-xl border border-white/15 bg-[#09090B] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-600"
                    />
                  </div>
                </div>

                {error && <p className="text-xs font-medium text-p9-accent">{error}</p>}

                <button
                  type="submit"
                  disabled={busy}
                  className="tv-focusable flex w-full items-center justify-center gap-2 rounded-xl bg-p9-accent py-3 text-sm font-bold text-white shadow-crimson-glow hover:brightness-110 disabled:opacity-50"
                >
                  <span>{busy ? 'Sending Reset Link...' : 'Send Password Reset Email'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            )}
          </form>
        ) : mode === 'signup' ? (
          <form onSubmit={handleSignUpSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Email Address
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  className="tv-focusable w-full rounded-xl border border-white/15 bg-[#09090B] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Username (Main Profile Name)
              </label>
              <div className="relative mt-1.5">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                <input
                  type="text"
                  required
                  minLength={3}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="cinephile_kw"
                  className="tv-focusable w-full rounded-xl border border-white/15 bg-[#09090B] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="tv-focusable w-full rounded-xl border border-white/15 bg-[#09090B] py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-zinc-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="tv-focusable absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#A1A1AA] hover:text-white"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Confirm Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="tv-focusable w-full rounded-xl border border-white/15 bg-[#09090B] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-600"
                />
              </div>
            </div>

            {error && <p className="text-xs font-medium text-p9-accent">{error}</p>}

            <button
              type="submit"
              disabled={busy}
              className="tv-focusable flex w-full items-center justify-center gap-2 rounded-xl bg-p9-accent py-3 text-sm font-bold text-white shadow-crimson-glow hover:brightness-110 disabled:opacity-50"
            >
              <span>{busy ? 'Creating Account...' : 'Create Account & Launch P9TV'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Email Address
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  className="tv-focusable w-full rounded-xl border border-white/15 bg-[#09090B] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-600"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(email);
                    setResetSent(false);
                    setError('');
                    setMode('forgot');
                  }}
                  className="tv-focusable rounded-md px-1.5 py-0.5 text-xs font-semibold text-p9-accent hover:underline"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="tv-focusable w-full rounded-xl border border-white/15 bg-[#09090B] py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-zinc-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="tv-focusable absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#A1A1AA] hover:text-white"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && <p className="text-xs font-medium text-p9-accent">{error}</p>}

            <button
              type="submit"
              disabled={busy}
              className="tv-focusable flex w-full items-center justify-center gap-2 rounded-xl bg-p9-accent py-3 text-sm font-bold text-white shadow-crimson-glow hover:brightness-110 disabled:opacity-50"
            >
              <span>{busy ? 'Signing In...' : 'Sign In'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
