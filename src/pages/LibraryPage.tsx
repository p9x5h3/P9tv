import { useState } from 'react';
import { Bookmark, Clock, History, PlayCircle, Trash2 } from 'lucide-react';
import { ContinueWatchingCard, PosterCard } from '../components/MediaCard';
import { useApp } from '../context/AppContext';
import { DEMO_CATALOG } from '../data/platformsAndCompanies';
import type { MediaItem } from '../types';

export function LibraryPage() {
  const {
    account,
    activeProfile,
    clearWatchHistory,
    openMediaDetails,
    goToTab,
    t,
  } = useApp();

  const [subTab, setSubTab] = useState<'mylist' | 'continue' | 'history'>('mylist');

  if (!account || !activeProfile) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            {activeProfile.name} • {t('library.titleSuffix')}
          </h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">{t('library.subtitle')}</p>
        </div>

        <div className="glass-pill flex gap-2 rounded-2xl p-1">
          {(
            [
              { id: 'mylist', label: `${t('library.myList')} (${activeProfile.myList.length})`, icon: Bookmark },
              {
                id: 'continue',
                label: `${t('library.continue')} (${activeProfile.continueWatching.length})`,
                icon: PlayCircle,
              },
              {
                id: 'history',
                label: `${t('library.history')} (${activeProfile.watchHistory.length})`,
                icon: History,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`tv-focusable inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                  subTab === tab.id
                    ? 'bg-p9-accent text-white'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {subTab === 'mylist' && (
        <>
          {activeProfile.myList.length > 0 ? (
            <div className="flex flex-wrap gap-4">
              {activeProfile.myList.map((item) => (
                <PosterCard key={`${item.mediaType}-${item.id}`} item={item} />
              ))}
            </div>
          ) : (
            <div className="glass-panel rounded-3xl p-8 text-center">
              <Bookmark className="mx-auto h-8 w-8 text-p9-accent" />
              <h2 className="mt-3 text-base font-bold text-white">{t('library.emptyList')}</h2>
              <p className="mt-1 text-sm text-[#A1A1AA]">
                {activeProfile.name}
              </p>
              <button
                type="button"
                onClick={() => goToTab('home')}
                className="tv-focusable mt-4 rounded-xl bg-p9-accent px-5 py-2 text-xs font-bold text-white"
              >
                {t('library.browseHome')}
              </button>
            </div>
          )}
        </>
      )}

      {subTab === 'continue' && (
        <>
          {activeProfile.continueWatching.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {activeProfile.continueWatching.map((entry) => {
                const mediaObj: MediaItem =
                  DEMO_CATALOG.find(
                    (m) => m.id === entry.mediaId && m.mediaType === entry.mediaType
                  ) || {
                    id: entry.mediaId,
                    mediaType: entry.mediaType,
                    title: entry.title,
                    overview: 'Resuming from your Continue Watching queue.',
                    genres: [entry.mediaType === 'tv' ? 'Series' : 'Movie'],
                    releaseYear: '2026',
                    rating: 8.5,
                    posterPath: entry.posterPath,
                    backdropPath: entry.backdropPath,
                    posterTheme: entry.posterTheme,
                  };
                return (
                  <div key={`${entry.mediaType}-${entry.mediaId}`} className="relative">
                    <ContinueWatchingCard
                      entry={entry}
                      onOpen={() => openMediaDetails(mediaObj)}
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-3xl border border-white/10 bg-[#171116] p-8 text-center text-sm text-[#A1A1AA]">
              Nothing in Continue Watching right now.
            </div>
          )}
        </>
      )}

      {subTab === 'history' && (
        <div className="space-y-4">
          {activeProfile.watchHistory.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={clearWatchHistory}
                className="tv-focusable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#171116] px-3.5 py-2 text-xs font-semibold text-[#A1A1AA] hover:text-p9-accent"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('library.clearHistory')}
              </button>
            </div>
          )}

          {activeProfile.watchHistory.length > 0 ? (
            <div className="space-y-2.5">
              {activeProfile.watchHistory.map((h) => (
                <button
                  key={`${h.mediaType}-${h.mediaId}-${h.watchedAt}`}
                  type="button"
                  onClick={() =>
                    openMediaDetails({
                      id: h.mediaId,
                      mediaType: h.mediaType,
                      title: h.title,
                      overview: 'Previously watched title.',
                      genres: [h.mediaType === 'tv' ? 'Series' : 'Movie'],
                      releaseYear: h.releaseYear,
                      rating: h.rating,
                      posterPath: h.posterPath,
                      backdropPath: h.backdropPath,
                      posterTheme: h.posterTheme,
                    })
                  }
                  className="tv-focusable flex w-full items-center justify-between rounded-2xl border border-white/10 bg-[#171116] p-4 text-left hover:border-p9-accent/60"
                >
                  <div>
                    <p className="text-sm font-bold text-white">
                      {h.title}
                      {h.seasonNumber && h.episodeNumber
                        ? ` • S${h.seasonNumber}:E${h.episodeNumber}`
                        : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-[#A1A1AA]">
                      Watched {new Date(h.watchedAt).toLocaleString()} • {h.progressPercent}%
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-p9-crimson/50 px-3 py-1 text-xs font-semibold text-white">
                    <Clock className="h-3 w-3 text-p9-accent" />
                    Completed
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-white/10 bg-[#171116] p-8 text-center text-sm text-[#A1A1AA]">
              Watch history is empty. Titles are logged once playback crosses your{' '}
              {account.settings.tracking.completionThreshold}% completion threshold.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
