import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  MonitorSmartphone,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import jsQR from 'jsqr';
import { useApp } from '../context/AppContext';
import { parseQrAuthUri } from '../services/qrAuth';

export function QrConfirmModal() {
  const {
    account,
    canApproveQrRequests,
    pendingQrConfirm,
    qrScannerOpen,
    closeQrScanner,
    submitQrUriInput,
    confirmPendingQrLogin,
    rejectPendingQrLogin,
    dismissQrConfirm,
  } = useApp();

  const [manualInput, setManualInput] = useState('');
  const [scanError, setScanError] = useState('');
  const [inspectBusy, setInspectBusy] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmSuccess, setConfirmSuccess] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Camera QR Scanner using getUserMedia + jsQR
  useEffect(() => {
    if (!qrScannerOpen) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    setScanError('');

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setScanError('Camera access is not available here. Paste the QR link below.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const vid = videoRef.current;
        if (!vid) return;
        vid.srcObject = stream;
        await vid.play();

        const tick = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState >= 2 && v.videoWidth > 0) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (code?.data && parseQrAuthUri(code.data)) {
                cancelled = true;
                stream?.getTracks().forEach((t) => t.stop());
                void submitQrUriInput(code.data).then((res) => {
                  if (res.ok) {
                    closeQrScanner();
                  } else {
                    setScanError(res.error || 'Unable to verify scanned QR session.');
                  }
                });
                return;
              }
            }
          }
          rafId = window.requestAnimationFrame(tick);
        };
        rafId = window.requestAnimationFrame(tick);
      } catch {
        if (!cancelled) {
          setScanError('Camera permission denied or unavailable. Paste the QR link below.');
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [qrScannerOpen, submitQrUriInput, closeQrScanner]);

  useEffect(() => {
    setConfirmError('');
    setConfirmSuccess(false);
    setConfirmBusy(false);
    if (!pendingQrConfirm?.inspected.expiresAtMs) return;

    const updateTimer = () => {
      const rem = Math.max(
        0,
        Math.floor(((pendingQrConfirm.inspected.expiresAtMs || 0) - Date.now()) / 1000)
      );
      setSecondsLeft(rem);
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [pendingQrConfirm]);

  if (!pendingQrConfirm && !qrScannerOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="QR Code Login Confirmation"
    >
      {pendingQrConfirm ? (
        <div className="glass-panel w-full max-w-md rounded-3xl p-6 sm:p-7 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-p9-accent/45 bg-p9-crimson/40">
                <QrCode className="h-5 w-5 text-p9-accent" />
              </span>
              <div>
                <h2 className="text-lg font-black text-white">Authorize Device Login</h2>
                <p className="text-xs text-[#A1A1AA]">
                  Session #{pendingQrConfirm.parsed.sessionId.slice(0, 8).toUpperCase()} • Expires{' '}
                  {secondsLeft}s
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissQrConfirm}
              aria-label="Close confirmation"
              className="tv-focusable flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#09090B] text-[#A1A1AA] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {confirmSuccess ? (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-center space-y-2">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
              <p className="text-sm font-extrabold text-white">Device Authorized!</p>
              <p className="text-xs text-emerald-200/80">
                {pendingQrConfirm.inspected.requesterDevice} is signing into {account?.username} right now.
              </p>
            </div>
          ) : account && canApproveQrRequests ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/10 bg-[#09090B]/90 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <MonitorSmartphone className="h-5 w-5 text-p9-accent" />
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                        Device Requesting Access
                      </p>
                      <p className="text-sm font-extrabold text-white">
                        {pendingQrConfirm.inspected.requesterDevice || 'P9TV Device'}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-p9-crimson/55 border border-p9-accent/40 px-2.5 py-1 text-[11px] font-bold text-white">
                    <ShieldCheck className="h-3.5 w-3.5 text-p9-accent" />
                    Signed-In Owner
                  </span>
                </div>

                <div className="border-t border-white/10 pt-2.5 text-xs text-[#A1A1AA]">
                  Signed in as <strong className="text-white">{account.username}</strong> ({account.email}).
                  Only approve if you personally initiated this login on that device.
                </div>
              </div>

              {confirmError && (
                <p className="text-xs font-medium text-p9-accent">{confirmError}</p>
              )}

              {secondsLeft === 0 && (
                <p className="text-xs font-semibold text-amber-300">
                  This QR request expired. Refresh the QR code on the other device.
                </p>
              )}

              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={async () => {
                    setConfirmError('');
                    setConfirmBusy(true);
                    const res = await rejectPendingQrLogin();
                    setConfirmBusy(false);
                    if (!res.ok) {
                      setConfirmError(res.error || 'Could not reject request.');
                    }
                  }}
                  className="tv-focusable inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-red-500/40 bg-red-950/30 py-3 text-sm font-bold text-red-200 hover:bg-red-900/40 disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" />
                  <span>Reject</span>
                </button>
                <button
                  type="button"
                  disabled={confirmBusy || secondsLeft === 0}
                  onClick={async () => {
                    setConfirmError('');
                    setConfirmBusy(true);
                    const res = await confirmPendingQrLogin();
                    setConfirmBusy(false);
                    if (res.ok) {
                      setConfirmSuccess(true);
                      setTimeout(() => {
                        dismissQrConfirm();
                      }, 1500);
                    } else {
                      setConfirmError(res.error || 'Could not authorize device.');
                    }
                  }}
                  className="tv-focusable flex-[1.5] rounded-2xl bg-p9-accent py-3 text-sm font-extrabold text-white shadow-crimson-glow hover:brightness-110 disabled:opacity-50"
                >
                  {confirmBusy ? 'Approving...' : 'Approve Login'}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-p9-accent/40 bg-p9-crimson/20 p-4 space-y-2 text-xs text-zinc-200">
              <div className="flex items-center gap-2 font-bold text-white">
                <ShieldAlert className="h-4 w-4 text-p9-accent" />
                <span>Signed-In Account Required</span>
              </div>
              <p className="leading-relaxed text-[#A1A1AA]">
                You must be signed in with an Email &amp; Password account before approving a QR
                device login.
              </p>
              <button
                type="button"
                onClick={dismissQrConfirm}
                className="tv-focusable mt-2 w-full rounded-xl bg-p9-accent py-2.5 text-xs font-bold text-white"
              >
                Close
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Camera QR Scanner / Paste Link Modal */
        <div className="glass-panel w-full max-w-md rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Camera className="h-5 w-5 text-p9-accent" />
              <h2 className="text-lg font-black text-white">Scan Device Login QR</h2>
            </div>
            <button
              type="button"
              onClick={closeQrScanner}
              aria-label="Close scanner"
              className="tv-focusable flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#09090B] text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!canApproveQrRequests && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
              Only a verified Email &amp; Password session can approve QR requests.
            </div>
          )}

          <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-p9-accent/40 bg-black">
            <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
            <canvas ref={canvasRef} className="hidden" />
            <div className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-p9-accent/80 shadow-[0_0_0_999px_rgba(0,0,0,0.45)]" />
          </div>

          {scanError && <p className="text-xs text-amber-300">{scanError}</p>}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setScanError('');
              setInspectBusy(true);
              const res = await submitQrUriInput(manualInput);
              setInspectBusy(false);
              if (res.ok) {
                setManualInput('');
                closeQrScanner();
              } else {
                setScanError(res.error || 'Invalid QR link (expected p9tv://qr-auth?...).');
              }
            }}
            className="space-y-2"
          >
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
              Or Paste QR URI (p9tv://qr-auth?...)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="p9tv://qr-auth?s=...&n=..."
                className="tv-focusable flex-1 rounded-xl border border-white/15 bg-[#09090B] px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={inspectBusy}
                className="tv-focusable rounded-xl bg-p9-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {inspectBusy ? 'Checking...' : 'Inspect'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
