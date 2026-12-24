import { useEffect, useMemo, useState } from 'react';
import { Film, Sparkles, Tv, User, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchActorFilmography, getTmdbPosterUrl } from '../services/tmdb';
import type { MediaItem } from '../types';
import { PosterCard } from './MediaCard';

export function ActorFilmographyModal() {
  const {
    account,
    selectedActor,
    closeActorProfile,
    openMediaDetails,
  } = useApp();

  const [loading, setLoading] = useState(false);
  const [profileInfo, setProfileInfo] = useState<{
    id?: number;
    name: string;
    profilePath: string | null;
    knownFor: string;
    biography?: string;
  } | null>(null);
  const [credits, setCredits] = useState<MediaItem[]>([]);
  const [tab, setTab] = useState<'all' | 'movie' | 'tv' | 'anime'>('all');

  useEffect(() => {
    if (!selectedActor || !account) {
      setProfileInfo(null);
      setCredits([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setTab('all');
    setProfileInfo({
      id: selectedActor.id,
      name: selectedActor.name,
      profilePath: selectedActor.profilePath || null,
      knownFor: selectedActor.knownFor || 'Film, TV & Animation',
    });

    fetchActorFilmography(
      selectedActor,
      account.settings.content,
      account.settings.account.kidsRestricted
    )
      .then((res) => {
        if (!cancelled) {
          setProfileInfo(res.profile);
          setCredits(res.credits);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedActor?.name, selectedActor?.id, account]);

  const filteredCredits = useMemo(() => {
    if (tab === 'movie') return credits.filter((c) => c.mediaType === 'movie');
    if (tab === 'tv') return credits.filter((c) => c.mediaType === 'tv');
    if (tab === 'anime') {
      return credits.filter((c) =>
        c.genres.some((g) => {
          const low = g.toLowerCase();
          return low.includes('anim') || low.includes('cartoon');
        })
      );
    }
    return credits;
  }, [credits, tab]);

  if (!selectedActor || !account || !profileInfo) return null;

  const photoUrl = getTmdbPosterUrl(profileInfo.profilePath, 'w342');
  const movieCount = credits.filter((c) => c.mediaType === 'movie').length;
  const tvCount = credits.filter((c) => c.mediaType === 'tv').length;
  const animeCount = credits.filter((c) =>
    c.genres.some((g) => g.toLowerCase().includes('anim') || g.toLowerCase().includes('cartoon'))
  ).length;

  return (
    <div
      className="fixed inset-0 z-[55] flex items-start justify-center overflow-y-auto bg-black/85 p-3 sm:p-6 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`${profileInfo.name} Filmography`}
    >
      <div className="glass-panel relative my-4 w-full max-w-5xl overflow-hidden rounded-3xl">
        {/* Header Banner */}
        <div className="relative flex flex-col gap-5 border-b border-white/10 bg-gradient-to-br from-p9-crimson/40 via-[#171116] to-[#09090B] p-6 sm:flex-row sm:items-center sm:p-8">
          <button
            type="button"
            onClick={closeActorProfile}
            aria-label="Close actor filmography"
            className="tv-focusable absolute top-4 right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#09090B]/90 text-white hover:border-p9-accent"
          >
            <X className="h-5 w-5" />
          </button>

          {photoUrl ? (
            <img
              src={photoUrl}
              alt={profileInfo.name}
              className="h-28 w-24 sm:h-36 sm:w-28 shrink-0 rounded-2xl border border-white/15 object-cover shadow-2xl"
            />
          ) : (
            <div className="flex h-28 w-24 sm:h-36 sm:w-28 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-p9-crimson/40 text-2xl font-black text-white">
              <User className="h-10 w-10 text-p9-accent" />
            </div>
          )}

          <div className="min-w-0 flex-1 pr-10">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-p9-accent/30 bg-p9-crimson/50 px-2.5 py-0.5 text-[11px] font-bold text-white">
                {profileInfo.knownFor}
              </span>
              <span className="rounded-md border border-white/10 bg-[#09090B] px-2.5 py-0.5 text-[11px] text-[#A1A1AA]">
                {loading ? 'Loading full filmography...' : `${credits.length} credits`}
              </span>
            </div>
            <h2 className="mt-2 text-2xl sm:text-4xl font-black text-white">
              {profileInfo.name}
            </h2>
            {profileInfo.biography && (
              <p className="mt-2 line-clamp-3 text-xs sm:text-sm leading-relaxed text-[#A1A1AA]">
                {profileInfo.biography}
              </p>
            )}
          </div>
        </div>

        {/* Credits Filter + Grid */}
        <div className="space-y-5 p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: `All Appearances (${credits.length})`, icon: Sparkles },
                { id: 'movie', label: `Movies (${movieCount})`, icon: Film },
                { id: 'tv', label: `TV Shows (${tvCount})`, icon: Tv },
                { id: 'anime', label: `Anime & Cartoons (${animeCount})`, icon: Sparkles },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id as typeof tab)}
                    className={`tv-focusable inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                      tab === t.id
                        ? 'bg-p9-accent text-white'
                        : 'border border-white/10 bg-[#09090B] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="rounded-2xl border border-white/10 bg-[#09090B] p-8 text-center text-sm text-[#A1A1AA]">
              Scanning movies, series, anime, guest roles &amp; supporting credits for{' '}
              <strong className="text-white">{profileInfo.name}</strong>...
            </div>
          ) : filteredCredits.length > 0 ? (
            <div className="flex flex-wrap gap-4">
              {filteredCredits.map((credit) => (
                <PosterCard
                  key={`${credit.mediaType}-${credit.id}-${credit.title}`}
                  item={credit}
                  badgeText={credit.tagline ? credit.tagline : undefined}
                  onSelect={() => {
                    closeActorProfile();
                    openMediaDetails(credit);
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#09090B] p-8 text-center text-sm text-[#A1A1AA]">
              No matching credits found in this category for {profileInfo.name}.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
