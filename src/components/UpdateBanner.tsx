import { ArrowUpCircle, Download, ExternalLink, X } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { GITHUB_RELEASES_PAGE_URL } from '../version';

export function UpdateBanner() {
  const { availableUpdate, applyingUpdate, updateProgress, applyAvailableUpdate, t } = useApp();
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);

  if (!availableUpdate || dismissedVersion === availableUpdate.version) {
    return null;
  }

  return (
    <div className="mb-5 glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-p9-accent/50 bg-p9-crimson/30 px-4 py-3">
      <div className="flex items-center gap-3 min-w-0">
        <ArrowUpCircle className="h-5 w-5 shrink-0 text-p9-accent" />
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-extrabold text-white">
            {t('about.updateReady')} v{availableUpdate.version}
            {availableUpdate.assetName ? ` • ${availableUpdate.assetName}` : ''}
          </p>
          <p className="truncate text-[11px] sm:text-xs text-zinc-300">
            {availableUpdate.changelog}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={applyingUpdate}
          onClick={() => void applyAvailableUpdate()}
          className="tv-focusable inline-flex items-center gap-1.5 rounded-xl bg-p9-accent px-3.5 py-2 text-xs font-bold text-white shadow-crimson-glow hover:brightness-110 disabled:opacity-50"
        >
          <Download className={`h-3.5 w-3.5 ${applyingUpdate ? 'animate-bounce' : ''}`} />
          <span>
            {applyingUpdate
              ? updateProgress !== null
                ? `Updating ${updateProgress}%...`
                : 'Updating Inside App...'
              : t('about.updateNow')}
          </span>
        </button>
        <a
          href={availableUpdate.releasePageUrl || GITHUB_RELEASES_PAGE_URL}
          target="_blank"
          rel="noreferrer"
          className="tv-focusable inline-flex items-center gap-1 rounded-xl border border-white/15 bg-[#09090B]/80 px-3 py-2 text-xs font-semibold text-white hover:border-p9-accent"
        >
          <span>GitHub</span>
          <ExternalLink className="h-3 w-3" />
        </a>
        <button
          type="button"
          onClick={() => setDismissedVersion(availableUpdate.version)}
          aria-label="Dismiss update banner"
          className="tv-focusable rounded-lg p-1.5 text-[#A1A1AA] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
