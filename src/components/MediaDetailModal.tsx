import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Film,
  Play,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Star,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  fetchNuvioRepositoryStreams,
  fetchStremioAddonStreams,
  resolveAuthorizedStreamsForItem,
} from '../services/addons';
import { fetchMediaDetails, fetchSeasonEpisodes, getTmdbPosterUrl } from '../services/tmdb';
import type { EpisodeItem, MediaItem, NuvioDiscoveryReport, StreamSource } from '../types';
import { HorizontalShelf } from './HorizontalShelf';
import { MediaArtwork } from './MediaArtwork';

export function MediaDetailModal() {
  const {
    account,
    activeProfile,
    selectedMedia,
    closeMediaDetails,
    openActorProfile,
    isInMyList,
    isWatched,
    toggleMyList,
    markAsWatched,
    startPlayback,
    openWatchPartyModal,
    setLastNuvioDiscoveryReport,
    t,
  } = useApp();

  const [detailed, setDetailed] = useState<MediaItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [seasonEpisodes, setSeasonEpisodes] = useState<EpisodeItem[]>([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [stremioStreams, setStremioStreams] = useState<StreamSource[]>([]);
  const [nuvioStreams, setNuvioStreams] = useState<StreamSource[]>([]);
  const [scanningStreams, setScanningStreams] = useState(false);
  const [selectedStremioProvider, setSelectedStremioProvider] = useState<string>('');
  const [selectedNuvioProvider, setSelectedNuvioProvider] = useState<string>('');
  const [discoveryReport, setDiscoveryReport] = useState<NuvioDiscoveryReport | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [rescanEpoch, setRescanEpoch] = useState(0);
  const [showTrailerPlayer, setShowTrailerPlayer] = useState(false);
  const [selectedTrailerIndex, setSelectedTrailerIndex] = useState(0);

  const repoStateSignature = useMemo(() => {
    const repos = account?.settings.integrations.repositories || [];
    return `${account?.settings.integrations.nuvioPluginsEnabled !== false}::${repos
      .map(
        (r) =>
          `${r.id}:${r.enabled ? 1 : 0}:${r.consentGranted ? 1 : 0}:${r.plugins
            .filter((p) => p.enabled !== false)
            .map((p) => p.id)
            .join(',')}`
      )
      .join('|')}`;
  }, [account?.settings.integrations.nuvioPluginsEnabled, account?.settings.integrations.repositories]);

  useEffect(() => {
    if (!selectedMedia || !account) {
      setDetailed(null);
      setSeasonEpisodes([]);
      setStremioStreams([]);
      setNuvioStreams([]);
      setDiscoveryReport(null);
      setScanningStreams(false);
      return;
    }

    let cancelled = false;
    setDetailed(selectedMedia);
    setStremioStreams([]);
    setNuvioStreams([]);
    setDiscoveryReport(null);
    setShowTrailerPlayer(false);
    setSelectedTrailerIndex(0);
    setLoading(true);
    setScanningStreams(true);

    fetchMediaDetails(selectedMedia, account.settings.content).then((full) => {
      if (cancelled) return;
      setDetailed(full);
      setLoading(false);
      if (full.seasons && full.seasons.length > 0) {
        const first = full.seasons[0];
        setSelectedSeason(first.seasonNumber);
        setSeasonEpisodes(first.episodes);
      } else {
        setSeasonEpisodes([]);
      }
      const firstEp = full.seasons?.[0]?.episodes?.[0];
      Promise.all([
        fetchStremioAddonStreams(
          full,
          account.settings.integrations.sharedAddons,
          firstEp?.seasonNumber,
          firstEp?.episodeNumber
        ).then((stremioRes) => {
          if (!cancelled) {
            setStremioStreams(stremioRes.streams);
            if (stremioRes.resolvedImdbId && !full.imdbId) {
              setDetailed((prev) => (prev ? { ...prev, imdbId: stremioRes.resolvedImdbId } : prev));
            }
          }
          return stremioRes;
        }),
        fetchNuvioRepositoryStreams(
          full,
          account.settings.integrations.repositories,
          firstEp?.seasonNumber,
          firstEp?.episodeNumber,
          account.settings.integrations.requireHttpsManifests,
          {
            globalEnabled: account.settings.integrations.nuvioPluginsEnabled !== false,
            onProgress: (partialStreams, partialReport) => {
              if (cancelled) return;
              setNuvioStreams(partialStreams);
              setDiscoveryReport(partialReport);
              setLastNuvioDiscoveryReport(partialReport);
            },
          }
        ).then((nuvioRes) => {
          if (!cancelled) {
            setNuvioStreams(nuvioRes.streams);
            setDiscoveryReport(nuvioRes.report);
            setLastNuvioDiscoveryReport(nuvioRes.report);
          }
          return nuvioRes;
        }),
      ]).finally(() => {
        if (!cancelled) setScanningStreams(false);
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    selectedMedia?.id,
    selectedMedia?.mediaType,
    account?.id,
    activeProfile?.id,
    repoStateSignature,
    rescanEpoch,
    setLastNuvioDiscoveryReport,
  ]);

  const activeItem =
    selectedMedia &&
    detailed &&
    detailed.id === selectedMedia.id &&
    detailed.mediaType === selectedMedia.mediaType
      ? detailed
      : selectedMedia;

  const stremioAndDemoSources = useMemo(() => {
    if (!activeItem || !account) return [];
    const demoSources = resolveAuthorizedStreamsForItem(
      activeItem.title,
      account.settings.integrations.sharedAddons
    );
    return [...stremioStreams, ...demoSources];
  }, [activeItem, account, stremioStreams]);

  const authorizedSources = useMemo(
    () => [...stremioAndDemoSources, ...nuvioStreams],
    [stremioAndDemoSources, nuvioStreams]
  );

  const groupedStremioProviders = useMemo(() => {
    const map = new Map<string, StreamSource[]>();
    for (const src of stremioAndDemoSources) {
      const list = map.get(src.providerName) || [];
      list.push(src);
      map.set(src.providerName, list);
    }
    return Array.from(map.entries()).map(([providerName, streams]) => ({
      providerName,
      streams,
    }));
  }, [stremioAndDemoSources]);

  const groupedNuvioProviders = useMemo(() => {
    const map = new Map<string, StreamSource[]>();
    for (const src of nuvioStreams) {
      const list = map.get(src.providerName) || [];
      list.push(src);
      map.set(src.providerName, list);
    }
    return Array.from(map.entries()).map(([providerName, streams]) => ({
      providerName,
      streams,
    }));
  }, [nuvioStreams]);

  if (!selectedMedia || !account || !activeProfile || !activeItem) return null;

  const item = activeItem;
  const inList = isInMyList(item.id, item.mediaType);
  const watched = isWatched(item.id, item.mediaType);
  const playableAddonStreams = authorizedSources.filter((s) => Boolean(s.url));
  const existingProgress = activeProfile.continueWatching.find(
    (c) => c.mediaId === item.id && c.mediaType === item.mediaType
  );

  const activeStremioGroup =
    groupedStremioProviders.find((g) => g.providerName === selectedStremioProvider) ||
    groupedStremioProviders[0] ||
    null;
  const activeNuvioGroup =
    groupedNuvioProviders.find((g) => g.providerName === selectedNuvioProvider) ||
    groupedNuvioProviders[0] ||
    null;

  const handleSeasonSelect = async (seasonNum: number) => {
    setSelectedSeason(seasonNum);
    const localSeason = item.seasons?.find((s) => s.seasonNumber === seasonNum);
    if (localSeason && localSeason.episodes.length > 0) {
      setSeasonEpisodes(localSeason.episodes);
      return;
    }
    if (!account.settings.content.tmdbApiKey.trim()) {
      setSeasonEpisodes([]);
      return;
    }
    setLoadingEpisodes(true);
    try {
      const eps = await fetchSeasonEpisodes(item.id, seasonNum, account.settings.content);
      setSeasonEpisodes(eps);
    } catch {
      setSeasonEpisodes([]);
    } finally {
      setLoadingEpisodes(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/85 p-3 sm:p-6 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
    >
      <div className="glass-panel relative my-4 w-full max-w-4xl overflow-hidden rounded-3xl">
        {/* Top Backdrop Hero */}
        <div className="relative h-64 sm:h-80 w-full">
          <MediaArtwork item={item} variant="backdrop" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#171116] via-[#171116]/45 to-transparent" />

          <button
            type="button"
            onClick={closeMediaDetails}
            aria-label="Close details"
            className="tv-focusable absolute top-4 right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#09090B]/80 text-white hover:border-p9-accent"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="absolute bottom-5 left-5 right-5 sm:left-8 sm:right-8 flex items-end gap-4 sm:gap-6">
            <div className="hidden sm:block aspect-[2/3] w-24 md:w-28 shrink-0 overflow-hidden rounded-xl border border-white/20 bg-[#09090B] shadow-2xl">
              <MediaArtwork item={item} variant="poster" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#A1A1AA]">
                <span className="inline-flex items-center gap-1 rounded-md bg-p9-crimson/70 px-2.5 py-0.5 text-white border border-p9-accent/30">
                  {item.mediaType === 'tv' ? <Tv className="h-3 w-3" /> : <Film className="h-3 w-3" />}
                  {item.mediaType === 'tv' ? 'TV Series' : 'Feature Film'}
                </span>
                <span>{item.releaseYear}</span>
                {item.runtimeMinutes && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {item.runtimeMinutes}m
                  </span>
                )}
                {item.rating > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 text-amber-300 font-bold">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    IMDb {item.rating.toFixed(1)}
                  </span>
                )}
                {item.isDemoFallback && (
                  <span className="rounded-md border border-p9-accent/40 bg-p9-crimson/30 px-2 py-0.5 text-[11px] text-white">
                    Hollywood Showcase
                  </span>
                )}
              </div>

              <h2 className="mt-2 text-2xl sm:text-4xl font-black tracking-tight text-white">
                {item.title}
              </h2>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-6 p-5 sm:p-8 pt-2">
          {/* Primary Actions: Watch, Put to List, Mark as Watched */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                startPlayback({ ...item, authorizedStreams: playableAddonStreams });
              }}
              className="tv-focusable inline-flex items-center gap-2 rounded-xl bg-p9-accent px-6 py-3 text-sm font-bold text-white shadow-crimson-glow hover:brightness-110"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>
                {existingProgress
                  ? `${t('modal.resume')} (${Math.round(existingProgress.progressPercent)}%)`
                  : t('modal.watch')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => toggleMyList(item)}
              className={`tv-focusable inline-flex items-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold ${
                inList
                  ? 'border-p9-accent bg-p9-crimson/40 text-white'
                  : 'border-white/15 bg-[#09090B] text-white hover:border-p9-accent/60'
              }`}
            >
              {inList ? <Check className="h-4 w-4 text-p9-accent" /> : <Plus className="h-4 w-4" />}
              <span>{inList ? t('modal.inList') : t('modal.putList')}</span>
            </button>

            <button
              type="button"
              onClick={() =>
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
                })
              }
              className={`tv-focusable inline-flex items-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold ${
                watched
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/15 bg-[#09090B] text-white hover:border-emerald-500/60'
              }`}
            >
              <CheckCircle2 className={`h-4 w-4 ${watched ? 'text-emerald-400' : 'text-[#A1A1AA]'}`} />
              <span>{watched ? t('modal.watched') : t('modal.markWatched')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const trailersList =
                  item.trailers && item.trailers.length > 0
                    ? item.trailers
                    : item.trailerKey
                    ? [{ key: item.trailerKey, title: `${item.title} Trailer` }]
                    : [];
                if (trailersList.length > 0) {
                  setShowTrailerPlayer((s) => !s);
                } else {
                  const q = encodeURIComponent(
                    `${item.title} ${item.releaseYear !== '—' ? item.releaseYear : ''} official trailer`
                  );
                  window.open(`https://www.google.com/search?q=${q}`, '_blank', 'noopener,noreferrer');
                }
              }}
              className={`tv-focusable inline-flex items-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold ${
                showTrailerPlayer
                  ? 'border-p9-accent bg-p9-crimson/50 text-white'
                  : 'border-white/15 bg-[#09090B] text-white hover:border-p9-accent/60'
              }`}
            >
              <Radio className="h-4 w-4 text-p9-accent" />
              <span>{showTrailerPlayer ? t('modal.hideTrailer') : t('modal.watchTrailer')}</span>
            </button>

            <button
              type="button"
              onClick={() => openWatchPartyModal(item)}
              className="tv-focusable inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#09090B] px-5 py-3 text-sm font-semibold text-white hover:border-p9-accent/60"
            >
              <Users className="h-4 w-4 text-p9-accent" />
              <span>Watch Party</span>
            </button>
          </div>

          {/* Embedded No-Login YouTube / Google Trailer Player */}
          {showTrailerPlayer && (item.trailers?.length || item.trailerKey) && (
            <div className="glass-card rounded-2xl p-3 space-y-3">
              {(() => {
                const list =
                  item.trailers && item.trailers.length > 0
                    ? item.trailers
                    : item.trailerKey
                    ? [{ key: item.trailerKey, title: `${item.title} Trailer` }]
                    : [];
                const activeTrailer = list[selectedTrailerIndex] || list[0];
                if (!activeTrailer) return null;
                const googleTrailerSearch = `https://www.google.com/search?q=${encodeURIComponent(
                  `${item.title} ${item.releaseYear !== '—' ? item.releaseYear : ''} official trailer`
                )}`;
                return (
                  <>
                    <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                          activeTrailer.key
                        )}?autoplay=1&rel=0`}
                        title={activeTrailer.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                        className="h-full w-full border-0"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap gap-1.5">
                        {list.map((tr, i) => (
                          <button
                            key={tr.key}
                            type="button"
                            onClick={() => setSelectedTrailerIndex(i)}
                            className={`tv-focusable rounded-lg px-2.5 py-1 font-semibold ${
                              selectedTrailerIndex === i
                                ? 'bg-p9-accent text-white'
                                : 'bg-[#09090B] text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            Trailer {i + 1}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-3">
                        <a
                          href={`https://www.youtube.com/watch?v=${encodeURIComponent(activeTrailer.key)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="tv-focusable font-semibold text-p9-accent hover:underline"
                        >
                          {t('modal.openYoutube')}
                        </a>
                        <a
                          href={googleTrailerSearch}
                          target="_blank"
                          rel="noreferrer"
                          className="tv-focusable font-semibold text-zinc-300 hover:text-white hover:underline"
                        >
                          {t('modal.searchGoogleTrailer')}
                        </a>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          )}

          {/* Genres & Synopsis */}
          <div>
            <div className="mb-3 flex flex-wrap gap-2">
              {item.genres.map((g) => (
                <span
                  key={g}
                  className="rounded-full border border-white/10 bg-[#09090B] px-3 py-1 text-xs font-medium text-[#A1A1AA]"
                >
                  {g}
                </span>
              ))}
            </div>
            <p className="text-sm sm:text-base leading-relaxed text-zinc-200">{item.overview}</p>
            {loading && (
              <p className="mt-2 text-xs text-[#A1A1AA]">Loading full TMDB metadata &amp; cast...</p>
            )}
          </div>

          {/* Streams Separated: Regular Stremio JSON Add-ons vs Sandboxed Nuvio Plugin Repositories */}
          <div className="rounded-2xl border border-white/10 bg-[#09090B] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-p9-accent" />
                <h3 className="text-sm font-bold text-white">
                  {t('modal.streamsByAddon')} ({authorizedSources.length})
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
                {scanningStreams && (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <RefreshCw className="h-3 w-3 animate-spin" />
                    Scanning...
                  </span>
                )}
                <span>
                  {discoveryReport
                    ? `TMDB ${discoveryReport.resolvedTmdbId}${discoveryReport.resolvedImdbId ? ` • ${discoveryReport.resolvedImdbId}` : ''}`
                    : item.imdbId
                    ? `IMDb: ${item.imdbId}`
                    : `ID: ${item.id}`}
                </span>
                <button
                  type="button"
                  onClick={() => setShowDiagnostics((s) => !s)}
                  className={`tv-focusable inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                    showDiagnostics
                      ? 'border-p9-accent bg-p9-crimson/45 text-white'
                      : 'border-white/15 bg-[#171116] text-zinc-200 hover:border-p9-accent'
                  }`}
                >
                  <Activity className="h-3 w-3 text-p9-accent" />
                  <span>
                    Diagnostics{discoveryReport ? ` (${discoveryReport.providers.length})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setRescanEpoch((n) => n + 1)}
                  className="tv-focusable inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#171116] px-2.5 py-1 text-[11px] font-bold text-white hover:border-p9-accent"
                >
                  <RefreshCw className={`h-3 w-3 ${scanningStreams ? 'animate-spin' : ''}`} />
                  <span>Rescan</span>
                </button>
              </div>
            </div>

            {/* Diagnostic Panel */}
            {showDiagnostics && (
              <div className="rounded-xl border border-p9-accent/40 bg-[#171116]/90 p-3.5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-extrabold text-white">
                    Plugin Stream Discovery Diagnostics
                  </p>
                  {discoveryReport && (
                    <span className="font-mono text-[11px] text-[#A1A1AA]">
                      {discoveryReport.mediaType.toUpperCase()} • TMDB #{discoveryReport.resolvedTmdbId}
                      {discoveryReport.seasonNumber ? ` S${discoveryReport.seasonNumber}E${discoveryReport.episodeNumber}` : ''}
                    </span>
                  )}
                </div>

                {discoveryReport ? (
                  <>
                    <div className="grid gap-2 sm:grid-cols-4 text-[11px]">
                      <div className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-2">
                        <span className="text-[#A1A1AA]">Global Toggle:</span>{' '}
                        <strong className={discoveryReport.globalEnabled ? 'text-emerald-300' : 'text-amber-300'}>
                          {discoveryReport.globalEnabled ? 'Enabled' : 'Disabled'}
                        </strong>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-2">
                        <span className="text-[#A1A1AA]">Active Repos:</span>{' '}
                        <strong className="text-white">{discoveryReport.activeRepoCount}</strong>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-2">
                        <span className="text-[#A1A1AA]">Providers Run:</span>{' '}
                        <strong className="text-white">{discoveryReport.providers.length}</strong>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-2">
                        <span className="text-[#A1A1AA]">Plugin Results:</span>{' '}
                        <strong className="text-emerald-300">{discoveryReport.totalStreamsReturned}</strong>
                      </div>
                    </div>

                    {discoveryReport.providers.length === 0 ? (
                      <p className="text-[11px] text-amber-200">
                        {!discoveryReport.globalEnabled
                          ? 'Global Nuvio sandbox plugins toggle is OFF in Content & Discovery → Add-ons.'
                          : discoveryReport.activeRepoCount === 0
                          ? 'No consented & enabled Nuvio repository is active for this account.'
                          : 'No enabled provider inside your Nuvio repositories supports this media type.'}
                      </p>
                    ) : (
                      <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                        {discoveryReport.providers.map((diag) => (
                          <div
                            key={`${diag.repositoryId}-${diag.providerId}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#09090B] px-3 py-2 text-[11px]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-white">{diag.providerName}</span>
                                <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-[#A1A1AA]">
                                  {diag.repositoryName}
                                </span>
                                {diag.durationMs > 0 && (
                                  <span className="font-mono text-[10px] text-zinc-500">
                                    {diag.durationMs}ms
                                  </span>
                                )}
                              </div>
                              {diag.error && (
                                <p className="mt-0.5 truncate text-[10px] text-amber-300">
                                  {diag.error}
                                </p>
                              )}
                              {diag.httpTrace.length > 0 && (
                                <p className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
                                  HTTP:{' '}
                                  {diag.httpTrace
                                    .slice(0, 4)
                                    .map((h) => `${h.host}(${h.status || 'ERR'})`)
                                    .join(' → ')}
                                </p>
                              )}
                            </div>
                            <span
                              className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                diag.status === 'success'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : diag.status === 'running'
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : diag.status === 'timeout' || diag.status === 'error'
                                  ? 'bg-red-500/20 text-red-300'
                                  : 'bg-white/10 text-[#A1A1AA]'
                              }`}
                            >
                              {diag.status === 'success'
                                ? `${diag.sanitizedCount} stream${diag.sanitizedCount === 1 ? '' : 's'}`
                                : diag.status === 'running'
                                ? 'Running...'
                                : diag.status === 'empty'
                                ? '0 streams'
                                : diag.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-[11px] text-[#A1A1AA]">
                    Preparing diagnostic report...
                  </p>
                )}
              </div>
            )}

            {/* Section 1: Regular Stremio HTTPS JSON Add-ons */}
            {groupedStremioProviders.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Stremio HTTPS JSON Add-ons ({stremioAndDemoSources.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {groupedStremioProviders.map((group) => {
                    const isSelected = activeStremioGroup?.providerName === group.providerName;
                    return (
                      <button
                        key={group.providerName}
                        type="button"
                        onClick={() => setSelectedStremioProvider(group.providerName)}
                        className={`tv-focusable inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                          isSelected
                            ? 'border-p9-accent bg-p9-accent text-white shadow-sm'
                            : 'border-white/10 bg-[#171116] text-[#A1A1AA] hover:border-p9-accent/60 hover:text-white'
                        }`}
                      >
                        <span>{group.providerName}</span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                            isSelected ? 'bg-black/25 text-white' : 'bg-[#09090B] text-white'
                          }`}
                        >
                          {group.streams.length}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeStremioGroup && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {activeStremioGroup.streams.map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => {
                          if (src.url) {
                            startPlayback(
                              { ...item, authorizedStreams: playableAddonStreams },
                              { preferredSourceId: src.id }
                            );
                          } else if (src.externalUrl) {
                            window.open(src.externalUrl, '_blank', 'noopener,noreferrer');
                          }
                        }}
                        className="tv-focusable flex items-center justify-between rounded-xl border border-white/10 bg-[#171116] p-3 text-left hover:border-p9-accent"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-white">{src.label}</p>
                          <p className="mt-0.5 truncate text-[11px] text-[#A1A1AA]">
                            <span className="font-semibold text-zinc-200">{src.providerName}</span>
                            {' • '}
                            {src.streamKind === 'external'
                              ? 'External Link'
                              : src.streamKind === 'hls'
                              ? 'HLS Stream'
                              : src.verified
                              ? 'Verified JSON Add-on'
                              : 'Direct HTTPS Stream'}
                          </p>
                        </div>
                        <span className="ml-2 shrink-0 rounded-md bg-p9-crimson/60 px-2 py-0.5 text-[11px] font-bold text-white">
                          {src.quality}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Section 2: Sandboxed Nuvio Plugin Repositories (Completely Separate from JSON Add-ons) */}
            {groupedNuvioProviders.length > 0 && (
              <div className="space-y-2.5 border-t border-white/10 pt-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  Sandboxed Nuvio Plugin Repositories ({nuvioStreams.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {groupedNuvioProviders.map((group) => {
                    const isSelected = activeNuvioGroup?.providerName === group.providerName;
                    return (
                      <button
                        key={group.providerName}
                        type="button"
                        onClick={() => setSelectedNuvioProvider(group.providerName)}
                        className={`tv-focusable inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                          isSelected
                            ? 'border-emerald-400 bg-emerald-600 text-white shadow-sm'
                            : 'border-white/10 bg-[#171116] text-[#A1A1AA] hover:border-emerald-400/60 hover:text-white'
                        }`}
                      >
                        <span>{group.providerName}</span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                            isSelected ? 'bg-black/25 text-white' : 'bg-[#09090B] text-white'
                          }`}
                        >
                          {group.streams.length}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeNuvioGroup && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {activeNuvioGroup.streams.map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => {
                          if (src.url) {
                            startPlayback(
                              { ...item, authorizedStreams: playableAddonStreams },
                              { preferredSourceId: src.id }
                            );
                          }
                        }}
                        className="tv-focusable flex items-center justify-between rounded-xl border border-emerald-500/25 bg-[#171116] p-3 text-left hover:border-emerald-400"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-white">{src.label}</p>
                          <p className="mt-0.5 truncate text-[11px] text-[#A1A1AA]">
                            <span className="font-semibold text-emerald-300">
                              {src.pluginName || src.providerName}
                            </span>
                            {src.repositoryName ? ` • ${src.repositoryName}` : ''}
                            {' • '}
                            {src.streamKind === 'hls' ? 'HLS Sandbox Stream' : 'Direct HTTPS'}
                          </p>
                        </div>
                        <span className="ml-2 shrink-0 rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                          {src.quality}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {authorizedSources.length === 0 && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  {scanningStreams
                    ? 'Querying Stremio JSON add-ons and sandboxed Nuvio plugin providers...'
                    : 'No enabled add-on or Nuvio provider returned streams for this title yet. Tap Diagnostics above to inspect every provider run.'}
                </span>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#171116] px-3 py-2 text-xs">
              <span className="flex items-center gap-2 text-[#A1A1AA]">
                <Radio className="h-3.5 w-3.5 text-p9-accent" />
                {item.trailerKey ? 'Official Trailer Ready (No Login Needed)' : 'Find Trailer on YouTube / Google'}
              </span>
              <div className="flex items-center gap-3">
                {item.trailerKey ? (
                  <button
                    type="button"
                    onClick={() => setShowTrailerPlayer(true)}
                    className="tv-focusable font-semibold text-p9-accent hover:underline"
                  >
                    {t('modal.watchTrailer')}
                  </button>
                ) : (
                  <a
                    href={`https://www.youtube.com/results?search_query=${encodeURIComponent(
                      `${item.title} ${item.releaseYear !== '—' ? item.releaseYear : ''} official trailer`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="tv-focusable font-semibold text-p9-accent hover:underline"
                  >
                    {t('modal.openYoutube')}
                  </a>
                )}
                <a
                  href={`https://www.google.com/search?q=${encodeURIComponent(
                    `${item.title} ${item.releaseYear !== '—' ? item.releaseYear : ''} official trailer`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="tv-focusable font-semibold text-zinc-300 hover:text-white hover:underline"
                >
                  {t('modal.searchGoogleTrailer')}
                </a>
              </div>
            </div>
          </div>

          {/* Full Cast with Photos & Click-through Filmography */}
          {item.cast && item.cast.length > 0 && (
            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#A1A1AA]">
                  {t('modal.cast')} ({item.cast.length})
                </h3>
                <span className="text-[11px] text-[#A1A1AA]">
                  Drag or use arrows • Click any actor for full filmography
                </span>
              </div>
              <HorizontalShelf className="gap-3">
                {item.cast.map((c) => {
                  const portrait = getTmdbPosterUrl(c.profilePath, 'w342');
                  const initials = c.name
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase() || '')
                    .join('');
                  return (
                    <button
                      key={`${c.id}-${c.name}`}
                      type="button"
                      onClick={() =>
                        openActorProfile({
                          id: c.id,
                          name: c.name,
                          profilePath: c.profilePath,
                          knownFor: c.character && c.character !== 'Cast' ? `Played ${c.character}` : 'Actor / Cast',
                        })
                      }
                      className="tv-focusable group flex w-32 sm:w-36 shrink-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#09090B] text-left transition-colors hover:border-p9-accent/70"
                    >
                      <div className="relative aspect-[3/4] w-full overflow-hidden bg-gradient-to-br from-p9-crimson/50 to-[#171116]">
                        {portrait ? (
                          <img
                            src={portrait}
                            alt={c.name}
                            loading="lazy"
                            className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-xl font-black tracking-wider text-white/80">
                            {initials || '?'}
                          </div>
                        )}
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090B] via-transparent to-transparent" />
                      </div>
                      <div className="p-2.5">
                        <p className="truncate text-xs font-bold text-white group-hover:text-p9-accent">
                          {c.name}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-[#A1A1AA]">
                          {c.character || 'Cast'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </HorizontalShelf>
            </div>
          )}

          {/* Episodes for TV Series */}
          {item.mediaType === 'tv' && item.seasons && item.seasons.length > 0 && (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#A1A1AA]">
                  {t('modal.episodes')}
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {item.seasons.map((s) => (
                    <button
                      key={s.seasonNumber}
                      type="button"
                      onClick={() => handleSeasonSelect(s.seasonNumber)}
                      className={`tv-focusable rounded-lg px-3 py-1 text-xs font-semibold ${
                        selectedSeason === s.seasonNumber
                          ? 'bg-p9-accent text-white'
                          : 'bg-[#09090B] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>

              {loadingEpisodes ? (
                <p className="text-xs text-[#A1A1AA]">Loading season episodes...</p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {seasonEpisodes.map((ep) => (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={async () => {
                        const [epRes, nuvioEpRes] = await Promise.all([
                          fetchStremioAddonStreams(
                            item,
                            account.settings.integrations.sharedAddons,
                            ep.seasonNumber,
                            ep.episodeNumber
                          ),
                          fetchNuvioRepositoryStreams(
                            item,
                            account.settings.integrations.repositories,
                            ep.seasonNumber,
                            ep.episodeNumber,
                            account.settings.integrations.requireHttpsManifests,
                            {
                              globalEnabled: account.settings.integrations.nuvioPluginsEnabled !== false,
                            }
                          ),
                        ]);
                        setLastNuvioDiscoveryReport(nuvioEpRes.report);
                        const epPlayable = [...epRes.streams, ...nuvioEpRes.streams].filter((s) =>
                          Boolean(s.url)
                        );
                        startPlayback(
                          { ...item, authorizedStreams: epPlayable },
                          {
                            startAtSeconds: 0,
                            seasonNumber: ep.seasonNumber,
                            episodeNumber: ep.episodeNumber,
                            episodeTitle: ep.name,
                          }
                        );
                      }}
                      className="tv-focusable flex items-start gap-3 rounded-2xl border border-white/10 bg-[#09090B] p-3.5 text-left hover:border-p9-accent"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-p9-crimson/50 text-xs font-extrabold text-white">
                        E{ep.episodeNumber}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-white">{ep.name}</p>
                          <span className="shrink-0 text-[11px] text-[#A1A1AA]">
                            {ep.runtimeMinutes}m
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-[#A1A1AA]">
                          {ep.overview || 'Play episode with authorized add-on source.'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
