import { useEffect, useState } from 'react';
import { Building2, Film, Flame, PlayCircle, Sparkles, TrendingUp, Tv, Users } from 'lucide-react';
import { CompanyLogo, PlatformLogo } from '../components/BrandLogo';
import { HeroCarousel } from '../components/HeroCarousel';
import { HorizontalShelf } from '../components/HorizontalShelf';
import { ContinueWatchingCard, PosterCard } from '../components/MediaCard';
import { useApp } from '../context/AppContext';
import {
  DEMO_CATALOG,
  POPULAR_COMPANIES,
  POPULAR_PLATFORMS,
} from '../data/platformsAndCompanies';
import {
  fetchPopularActorsSuggestions,
  getLocalDateKey,
  getTmdbPosterUrl,
} from '../services/tmdb';
import type { ContinueWatchingItem, MediaItem } from '../types';

export function HomePage() {
  const {
    account,
    activeProfile,
    homeCatalog,
    homeLoading,
    setView,
    openMediaDetails,
    openActorProfile,
    refreshHomeCatalog,
    t,
  } = useApp();

  const [todayKey, setTodayKey] = useState(() => getLocalDateKey());
  const [spotlightActors, setSpotlightActors] = useState<
    Array<{ id: number; name: string; knownFor: string; profilePath: string | null }>
  >([]);

  useEffect(() => {
    if (!account) return;
    let cancelled = false;
    fetchPopularActorsSuggestions(account.settings.content).then((list) => {
      if (!cancelled) setSpotlightActors(list);
    });
    return () => {
      cancelled = true;
    };
  }, [account?.settings.content.tmdbApiKey]);

  useEffect(() => {
    const checkDayRollover = () => {
      const nextKey = getLocalDateKey();
      setTodayKey((prev) => {
        if (prev !== nextKey) {
          void refreshHomeCatalog();
          return nextKey;
        }
        return prev;
      });
    };
    const interval = setInterval(checkDayRollover, 60_000);
    return () => clearInterval(interval);
  }, [refreshHomeCatalog]);

  if (!account || !activeProfile) return null;

  const showWeeklyRankings = account.settings.layout.showWeeklyRankings;
  const continueList = activeProfile.continueWatching;

  const handleOpenContinueItem = (entry: ContinueWatchingItem) => {
    const allKnown: MediaItem[] = [
      ...homeCatalog.featured,
      ...homeCatalog.trendingMovies,
      ...homeCatalog.trendingTv,
      ...DEMO_CATALOG,
    ];
    const matched = allKnown.find(
      (m) => m.id === entry.mediaId && m.mediaType === entry.mediaType
    );

    const mediaObj: MediaItem = matched || {
      id: entry.mediaId,
      mediaType: entry.mediaType,
      title: entry.title,
      overview: 'Continue watching or pick another available stream.',
      genres: [entry.mediaType === 'tv' ? 'Series' : 'Movie'],
      releaseYear: '2026',
      rating: 8.5,
      posterPath: entry.posterPath,
      backdropPath: entry.backdropPath,
      posterTheme: entry.posterTheme,
      isDemoFallback: !account.settings.content.tmdbApiKey,
    };

    openMediaDetails(mediaObj);
  };

  return (
    <div className="space-y-9">
      {/* 1. Featured Recommendation Banner (auto-rotates every 7 seconds) */}
      <HeroCarousel items={homeCatalog.featured} />

      {/* 2. Continue Watching */}
      <section aria-label="Continue Watching">
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PlayCircle className="h-5 w-5 text-p9-accent" />
            <h2 className="text-lg sm:text-xl font-bold text-white">{t('home.continueWatching')}</h2>
          </div>
          <span className="text-xs text-[#A1A1AA]">{activeProfile.name}</span>
        </div>

        {continueList.length > 0 ? (
          <HorizontalShelf className="gap-4">
            {continueList.map((entry) => (
              <ContinueWatchingCard
                key={`${entry.mediaType}-${entry.mediaId}`}
                entry={entry}
                onOpen={() => handleOpenContinueItem(entry)}
              />
            ))}
          </HorizontalShelf>
        ) : (
          <div className="glass-card rounded-2xl p-5 text-sm text-[#A1A1AA]">
            {t('home.noProgress')}
          </div>
        )}
      </section>

      {/* 3. Trending TV Shows */}
      <section aria-label="Trending TV Shows">
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tv className="h-5 w-5 text-p9-accent" />
            <h2 className="text-lg sm:text-xl font-bold text-white">{t('home.trendingTv')}</h2>
          </div>
          {homeLoading && <span className="text-xs text-[#A1A1AA]">Syncing TMDB...</span>}
        </div>
        <HorizontalShelf className="gap-3.5">
          {homeCatalog.trendingTv.map((show) => (
            <PosterCard key={`tv-${show.id}`} item={show} />
          ))}
        </HorizontalShelf>
      </section>

      {/* 4. Trending Hollywood Movies */}
      <section aria-label="Trending Movies">
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-p9-accent" />
            <h2 className="text-lg sm:text-xl font-bold text-white">{t('home.trendingMovies')}</h2>
          </div>
          <span className="text-xs text-[#A1A1AA]">US Releases &amp; New Drops</span>
        </div>
        <HorizontalShelf className="gap-3.5">
          {homeCatalog.trendingMovies.map((movie) => (
            <PosterCard key={`movie-${movie.id}`} item={movie} />
          ))}
        </HorizontalShelf>
      </section>

      {/* New Released Movies (Live Daily Auto-Updating Feed) */}
      <section aria-label="New Released Movies">
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="h-5 w-5 text-p9-accent" />
            <h2 className="text-lg sm:text-xl font-bold text-white">{t('home.newReleases')}</h2>
          </div>
          <span className="text-xs text-[#A1A1AA]">
            Live {new Date().getFullYear()} releases • {todayKey}
          </span>
        </div>
        {homeCatalog.newReleases.length > 0 ? (
          <HorizontalShelf className="gap-3.5">
            {homeCatalog.newReleases.map((movie) => (
              <PosterCard
                key={`new-${movie.mediaType}-${movie.id}-${movie.title}`}
                item={movie}
                badgeText={movie.releaseDate ? movie.releaseDate : `${movie.releaseYear} Release`}
              />
            ))}
          </HorizontalShelf>
        ) : (
          <div className="glass-card rounded-2xl p-5 text-sm text-[#A1A1AA]">
            Loading live {new Date().getFullYear()} movie releases...
          </div>
        )}
      </section>

      {/* Anime & Cartoons Shelf */}
      {homeCatalog.animeAndCartoons.length > 0 && (
        <section aria-label="Anime and Cartoons">
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-p9-accent" />
              <h2 className="text-lg sm:text-xl font-bold text-white">{t('home.animeCartoons')}</h2>
            </div>
            <span className="text-xs text-[#A1A1AA]">Animated Series &amp; Films</span>
          </div>
          <HorizontalShelf className="gap-3.5">
            {homeCatalog.animeAndCartoons.map((item) => (
              <PosterCard key={`anim-${item.mediaType}-${item.id}`} item={item} />
            ))}
          </HorizontalShelf>
        </section>
      )}

      {/* 5. Popular Platforms */}
      <section aria-label="Popular Platforms">
        <div className="mb-3.5 flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-bold text-white">{t('home.popularPlatforms')}</h2>
          <span className="text-xs text-[#A1A1AA]">
            Region: {account.settings.account.regionCode}
          </span>
        </div>
        <HorizontalShelf className="gap-3.5">
          {POPULAR_PLATFORMS.map((platform) => (
            <button
              key={platform.id}
              type="button"
              onClick={() => setView({ kind: 'platform', platformId: platform.id })}
              className="tv-focusable glass-card group flex w-52 sm:w-56 shrink-0 items-center gap-3.5 rounded-2xl p-3.5 text-left hover:border-p9-accent/60"
            >
              <PlatformLogo id={platform.id} className="h-11 w-14 shrink-0 rounded-xl shadow-md" />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white group-hover:text-p9-accent">
                  {platform.name}
                </p>
                <p className="truncate text-[11px] text-[#A1A1AA]">Hub &amp; Originals</p>
              </div>
            </button>
          ))}
        </HorizontalShelf>
      </section>

      {/* 6. Popular Companies */}
      <section aria-label="Popular Companies">
        <div className="mb-3.5 flex items-center gap-2">
          <Building2 className="h-5 w-5 text-p9-accent" />
          <h2 className="text-lg sm:text-xl font-bold text-white">{t('home.popularCompanies')}</h2>
        </div>
        <HorizontalShelf className="gap-3.5">
          {POPULAR_COMPANIES.map((company) => (
            <button
              key={company.id}
              type="button"
              onClick={() => setView({ kind: 'company', companyId: company.id })}
              className="tv-focusable glass-card group flex w-52 sm:w-56 shrink-0 flex-col justify-between rounded-2xl p-4 text-left hover:border-p9-accent/60"
            >
              <div className="flex items-center justify-between">
                <CompanyLogo id={company.id} className="h-9 w-28" />
                <span className="text-[11px] text-[#A1A1AA]">Est. {company.founded}</span>
              </div>
              <div className="mt-2.5">
                <p className="truncate text-sm font-bold text-white group-hover:text-p9-accent">
                  {company.name}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#A1A1AA]">{company.tagline}</p>
              </div>
            </button>
          ))}
        </HorizontalShelf>
      </section>

      {/* 7. Actor Spotlight (Option 2 Circular Portraits) */}
      {spotlightActors.length > 0 && (
        <section aria-label="Actor Spotlight">
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-p9-accent" />
              <h2 className="text-lg sm:text-xl font-bold text-white">Actor Spotlight</h2>
            </div>
            <button
              type="button"
              onClick={() => setView({ kind: 'tab', tab: 'search' })}
              className="tv-focusable text-xs font-semibold text-p9-accent hover:underline"
            >
              Explore Actors →
            </button>
          </div>
          <HorizontalShelf className="gap-4">
            {spotlightActors.map((actor) => {
              const photo = getTmdbPosterUrl(actor.profilePath, 'w342');
              return (
                <button
                  key={`spot-${actor.id}-${actor.name}`}
                  type="button"
                  onClick={() => openActorProfile(actor)}
                  className="tv-focusable glass-card group flex w-28 sm:w-32 shrink-0 flex-col items-center rounded-2xl p-3 text-center hover:border-p9-accent/60"
                >
                  {photo ? (
                    <img
                      src={photo}
                      alt={actor.name}
                      loading="lazy"
                      className="h-16 w-16 sm:h-20 sm:w-20 rounded-full object-cover object-top ring-2 ring-p9-accent/40 group-hover:ring-p9-accent"
                    />
                  ) : (
                    <div className="flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-full bg-p9-crimson/60 text-sm font-black text-white ring-2 ring-p9-accent/40">
                      {actor.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <p className="mt-2 w-full truncate text-xs font-bold text-white group-hover:text-p9-accent">
                    {actor.name}
                  </p>
                  <p className="w-full truncate text-[10px] text-[#A1A1AA]">
                    {actor.knownFor.split('•')[0]}
                  </p>
                </button>
              );
            })}
          </HorizontalShelf>
        </section>
      )}

      {/* 8. Weekly Rankings (toggleable in Layout settings) */}
      {showWeeklyRankings && (
        <section aria-label="Weekly Rankings" className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="h-5 w-5 text-p9-accent" />
              <h2 className="text-lg sm:text-xl font-bold text-white">{t('home.weeklyRankings')}</h2>
            </div>
            <button
              type="button"
              onClick={() => openMediaDetails(homeCatalog.weeklyMovies[0] || DEMO_CATALOG[0])}
              className="tv-focusable text-xs font-semibold text-p9-accent hover:underline"
            >
              Top #1–#5
            </button>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="glass-panel rounded-3xl p-4 sm:p-5">
              <h3 className="mb-3.5 text-sm font-extrabold uppercase tracking-wider text-[#A1A1AA]">
                {t('home.topMoviesWeek')}
              </h3>
              <HorizontalShelf className="gap-3.5">
                {homeCatalog.weeklyMovies.slice(0, 5).map((movie, idx) => (
                  <PosterCard key={`wk-m-${movie.id}`} item={movie} rank={idx + 1} />
                ))}
              </HorizontalShelf>
            </div>

            <div className="glass-panel rounded-3xl p-4 sm:p-5">
              <h3 className="mb-3.5 text-sm font-extrabold uppercase tracking-wider text-[#A1A1AA]">
                {t('home.topTvWeek')}
              </h3>
              <HorizontalShelf className="gap-3.5">
                {homeCatalog.weeklyTv.slice(0, 5).map((tv, idx) => (
                  <PosterCard key={`wk-tv-${tv.id}`} item={tv} rank={idx + 1} />
                ))}
              </HorizontalShelf>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
