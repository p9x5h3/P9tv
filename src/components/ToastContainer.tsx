import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 z-[100] flex w-[min(92vw,380px)] flex-col gap-2.5 pointer-events-none"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.variant === 'success'
            ? CheckCircle2
            : toast.variant === 'warning'
            ? AlertTriangle
            : toast.variant === 'error'
            ? ShieldAlert
            : Info;

        const borderClass =
          toast.variant === 'success'
            ? 'border-emerald-500/40'
            : toast.variant === 'warning'
            ? 'border-amber-500/50'
            : toast.variant === 'error'
            ? 'border-p9-accent'
            : 'border-p9-crimson';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border ${borderClass} bg-[#171116]/95 p-3.5 text-white shadow-2xl backdrop-blur-xl`}
          >
            <Icon className="mt-0.5 h-5 w-5 shrink-0 text-p9-accent" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-snug">{toast.title}</p>
              {toast.description && (
                <p className="mt-1 text-xs text-[#A1A1AA] leading-relaxed">{toast.description}</p>
              )}
              {toast.codeBadge && (
                <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-p9-accent/40 bg-[#09090B] px-3 py-1.5">
                  <span className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                    Demo Code
                  </span>
                  <span className="font-mono text-base font-bold tracking-[0.25em] text-p9-accent">
                    {toast.codeBadge}
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="tv-focusable rounded-lg p-1 text-[#A1A1AA] hover:text-white"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
