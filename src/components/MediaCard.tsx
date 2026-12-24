import { useRef, useState } from 'react';
import { Check, CheckCircle2, Play, Plus, Star, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ContinueWatchingItem, MediaItem } from '../types';
import { MediaArtwork } from './MediaArtwork';

interface PosterCardProps {
  item: MediaItem;
  rank?: number;
  badgeText?: string;
  onSelect?: () => void;
}

export function PosterCard({ item, rank, badgeText, onSelect }: PosterCardProps) {
  const { openMediaDetails, account, isWatched, isInMyList, toggleMyList, markAsWatched, t } =
    useApp();
  const showRatings = account?.settings.appearance.showRatingsOnCards ?? true;
  const watched = isWatched(item.id, item.mediaType);
  const inList = isInMyList(item.id, item.mediaType);
  const [menuOpen, setMenuOpen] = useState(false);
  const longPressTimer = useRef<number | null>(null);
  const didLongPress = useRef(false);

  const startHold = () => {
    didLongPress.current = false;
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = window.setTimeout(() => {
      didLongPress.current = true;
      setMenuOpen(true);
    }, 480);
  };

  const cancelHold = () => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const openDetails = () => {
    if (onSelect) {
      onSelect();
    } else {
      openMediaDetails(item);
    }
  };

  return (
    <div className="relative w-[136px] sm:w-[158px] md:w-[172px] shrink-0">
      <button
        type="button"
        onClick={() => {
          if (didLongPress.current) {
            didLongPress.current = false;
            return;
          }
          openDetails();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenuOpen(true);
        }}
        onTouchStart={startHold}
        onTouchEnd={cancelHold}
        onTouchMove={cancelHold}
        className="tv-focusable glass-card group relative flex w-full flex-col overflow-hidden rounded-2xl text-left hover:border-p9-accent/70"
      >
        <div className="relative aspect-[2/3] w-full overflow-hidden">
          <MediaArtwork
            item={item}
            variant="poster"
            className="transition-transform duration-300 group-hover:scale-105"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090B]/90 via-transparent to-transparent" />

          {typeof rank === 'number' && (
            <div className="absolute top-2.5 left-2.5 flex h-7 min-w-[28px] items-center justify-center rounded-lg bg-p9-accent px-2 text-xs font-black text-white shadow-lg">
              #{rank}
            </div>
          )}

          {badgeText && (
            <div className="absolute bottom-2.5 left-2.5 right-2.5 flex justify-center">
              <span className="inline-flex items-center rounded-lg bg-p9-accent px-2.5 py-1 text-[11px] font-black tracking-wide text-white shadow-lg">
                {badgeText}
              </span>
            </div>
          )}

          {watched && (
            <div
              title="Watched"
              className="absolute bottom-2.5 right-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg ring-2 ring-[#09090B]"
            >
              <Check className="h-3.5 w-3.5 stroke-[3]" />
            </div>
          )}

          {showRatings && item.rating > 0 && (
            <div className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-[#09090B]/90 px-2 py-1 text-[11px] font-bold text-amber-400 backdrop-blur-md border border-white/10">
              <Star className="h-3 w-3 fill-amber-400" />
              <span>IMDb {item.rating.toFixed(1)}</span>
            </div>
          )}
        </div>

        <div className="p-2.5">
          <p className="truncate text-sm font-semibold text-white">{item.title}</p>
          <p className="mt-0.5 truncate text-xs text-[#A1A1AA]">
            {item.releaseYear} • {item.mediaType === 'tv' ? 'Series' : 'Movie'}
          </p>
        </div>
      </button>

      {/* Hold / Right-Click Action Menu: Watch, Put to List, Mark as Watched */}
      {menuOpen && (
        <div
          className="absolute inset-0 z-30 flex flex-col justify-center gap-2 rounded-2xl border border-p9-accent bg-[#09090B]/95 p-3 backdrop-blur-xl shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-1 pb-1 border-b border-white/10">
            <span className="truncate text-[11px] font-bold text-white">{item.title}</span>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="tv-focusable rounded-md p-0.5 text-[#A1A1AA] hover:text-white"
              aria-label="Close options"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              openDetails();
            }}
            className="tv-focusable flex items-center gap-2 rounded-xl bg-p9-accent px-2.5 py-2 text-xs font-bold text-white"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{t('modal.watch')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              toggleMyList(item);
              setMenuOpen(false);
            }}
            className="tv-focusable flex items-center gap-2 rounded-xl border border-white/15 bg-[#171116] px-2.5 py-2 text-xs font-bold text-white hover:border-p9-accent"
          >
            {inList ? (
              <Check className="h-3.5 w-3.5 text-p9-accent" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            <span>{inList ? t('modal.inList') : t('modal.putList')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              markAsWatched({
                mediaId: item.id,
                mediaType: item.mediaType,
                title: item.title,
                posterPath: item.posterPath,
                backdropPath: item.backdropPath,
                posterTheme: item.posterTheme,
                rating: item.rating,
                releaseYear: item.releaseYear,
                seasons: item.seasons,
              });
              setMenuOpen(false);
            }}
            className="tv-focusable flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{watched ? t('modal.watched') : t('modal.markWatched')}</span>
          </button>
        </div>
      )}
    </div>
  );
}

interface ContinueWatchingCardProps {
  entry: ContinueWatchingItem;
  onOpen: () => void;
}

export function ContinueWatchingCard({ entry, onOpen }: ContinueWatchingCardProps) {
  const { removeContinueWatching, markAsWatched } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const longPressTimer = useRef<number | null>(null);
  const didLongPress = useRef(false);

  const remainingSeconds = Math.max(0, entry.durationSeconds - entry.positionSeconds);
  const remainingMins = Math.max(1, Math.round(remainingSeconds / 60));

  const subtitle =
    entry.mediaType === 'tv' && entry.seasonNumber && entry.episodeNumber
      ? entry.positionSeconds <= 5
        ? `Up Next • S${entry.seasonNumber} E${entry.episodeNumber}`
        : `S${entry.seasonNumber} • E${entry.episodeNumber} — ${remainingMins}m left`
      : `${remainingMins}m remaining`;

  const startHold = () => {
    didLongPress.current = false;
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = window.setTimeout(() => {
      didLongPress.current = true;
      setMenuOpen(true);
    }, 480);
  };

  const cancelHold = () => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  return (
    <div className="relative w-[250px] sm:w-[280px] shrink-0">
      <button
        type="button"
        onClick={() => {
          if (didLongPress.current) {
            didLongPress.current = false;
            return;
          }
          onOpen();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenuOpen(true);
        }}
        onTouchStart={startHold}
        onTouchEnd={cancelHold}
        onTouchMove={cancelHold}
        onMouseDown={(e) => {
          if (e.button === 0) startHold();
        }}
        onMouseUp={cancelHold}
        onMouseLeave={cancelHold}
        className="tv-focusable group relative w-full overflow-hidden rounded-2xl border border-white/10 bg-[#171116] text-left hover:border-p9-accent/60"
      >
        <div className="relative aspect-video w-full overflow-hidden">
          <MediaArtwork
            item={{
              title: entry.title,
              posterPath: entry.posterPath,
              backdropPath: entry.backdropPath,
              posterTheme: entry.posterTheme,
              mediaType: entry.mediaType,
            }}
            variant="backdrop"
            className="transition-transform duration-300 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/20 to-transparent" />

          <div className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-[#09090B]/75 text-white backdrop-blur-md transition-transform group-hover:scale-110 group-hover:border-p9-accent group-hover:bg-p9-accent">
              <Play className="ml-0.5 h-5 w-5 fill-current" />
            </span>
          </div>

          <span className="absolute bottom-2.5 right-2.5 rounded-md bg-[#09090B]/80 px-1.5 py-0.5 text-[11px] font-bold text-white">
            {Math.round(entry.progressPercent)}%
          </span>
        </div>

        {/* Progress Bar */}
        <div className="h-1 w-full bg-white/10">
          <div
            className="h-full bg-p9-accent"
            style={{ width: `${Math.min(100, Math.max(4, entry.progressPercent))}%` }}
          />
        </div>

        <div className="p-3">
          <p className="truncate text-sm font-semibold text-white">{entry.title}</p>
          <p className="mt-0.5 truncate text-xs text-[#A1A1AA]">{subtitle}</p>
        </div>
      </button>

      {/* Hold / Right-Click Action Menu */}
      {menuOpen && (
        <div
          className="absolute inset-0 z-30 flex flex-col justify-center gap-2 rounded-2xl border border-p9-accent bg-[#09090B]/95 p-3.5 backdrop-blur-xl shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-1 pb-1 border-b border-white/10">
            <span className="truncate text-xs font-bold text-white">{entry.title}</span>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="tv-focusable rounded-md p-1 text-[#A1A1AA] hover:text-white"
              aria-label="Close menu"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpen();
            }}
            className="tv-focusable flex items-center gap-2.5 rounded-xl bg-p9-accent px-3 py-2 text-xs font-bold text-white"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Continue</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              markAsWatched({
                mediaId: entry.mediaId,
                mediaType: entry.mediaType,
                title: entry.title,
                posterPath: entry.posterPath,
                backdropPath: entry.backdropPath,
                posterTheme: entry.posterTheme,
                seasonNumber: entry.seasonNumber,
                episodeNumber: entry.episodeNumber,
              });
            }}
            className="tv-focusable flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Mark as Watched</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              removeContinueWatching(entry.mediaId, entry.mediaType);
            }}
            className="tv-focusable flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#171116] px-3 py-2 text-xs font-semibold text-[#A1A1AA] hover:text-p9-accent"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove</span>
          </button>
        </div>
      )}
    </div>
  );
}
