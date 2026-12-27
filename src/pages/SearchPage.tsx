import { useEffect, useMemo, useState } from 'react';
import { Building2, Clock, Film, History, Search, Sparkles, Tv, UserCheck, X } from 'lucide-react';
import { PosterCard } from '../components/MediaCard';
import { useApp } from '../context/AppContext';
import { POPULAR_COMPANIES, POPULAR_PLATFORMS } from '../data/platformsAndCompanies';
import { ALL_GENRES, fetchActorFilmography, fetchPopularActorsSuggestions, getTmdbPosterUrl, searchCatalog } from '../services/tmdb';
import type { MediaItem } from '../types';

const SUGGESTED_QUERIES = [
  'Dune',
  'Breaking Bad',
  'Attack on Titan',
  'Marvel',
  'Netflix',
  'Warner',
  'Spider-Man',
];

export function SearchPage() {
  const {
    account,
    activeProfile,
    setView,
    openActorProfile,
    addRecentSearch,
    removeRecentSearch,
    clearRecentSearches,
    t,
  } = useApp();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'movie' | 'tv' | 'person'>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('All Genres');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [results, setResults] = useState<MediaItem[]>([]);
  const [people, setPeople] = useState<
    Array<{ id: number; name: string; knownFor: string; profilePath: string | null }>
  >([]);
  const [topActorCredits, setTopActorCredits] = useState<MediaItem[]>([]);
  const [loadingActorCredits, setLoadingActorCredits] = useState(false);
  const [popularActors, setPopularActors] = useState<
    Array<{ id: number; name: string; knownFor: string; profilePath: string | null }>
  >([]);
  const [usingLiveTmdb, setUsingLiveTmdb] = useState(false);

  useEffect(() => {
    if (!account) return;
    let cancelled = false;
    fetchPopularActorsSuggestions(account.settings.content).then((list) => {
      if (!cancelled) setPopularActors(list);
    });
    return () => {
      cancelled = true;
    };
  }, [account?.settings.content.tmdbApiKey]);

  useEffect(() => {
    setPage(1);
  }, [query, filter, selectedGenre]);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) return;
    const timer = setTimeout(() => {
      addRecentSearch(clean);
    }, 1400);
    return () => clearTimeout(timer);
  }, [query, addRecentSearch]);

  const recentSearches = activeProfile?.recentSearches || [];

  const recordCurrentQueryIfPresent = () => {
    const clean = query.trim();
    if (clean.length >= 2) {
      addRecentSearch(clean);
    }
  };

  useEffect(() => {
    if (!account) return;
    let cancelled = false;
    const isFirstPage = page === 1;
    const timer = setTimeout(async () => {
      if (isFirstPage) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      try {
        const res = await searchCatalog(
          query,
          filter,
          account.settings.content,
          account.settings.account.kidsRestricted,
          selectedGenre,
          page
        );
        if (!cancelled) {
          if (isFirstPage) {
            setResults(res.items);
            setPeople(res.people);
            if (filter === 'person' && res.people.length > 0 && query.trim()) {
              setLoadingActorCredits(true);
              fetchActorFilmography(
                res.people[0],
                account.settings.content,
                account.settings.account.kidsRestricted
              )
                .then((act) => {
                  if (!cancelled) setTopActorCredits(act.credits);
                })
                .finally(() => {
                  if (!cancelled) setLoadingActorCredits(false);
                });
            } else {
              setTopActorCredits([]);
              setLoadingActorCredits(false);
            }
          } else {
            setResults((prev) => {
              const seen = new Set(prev.map((m) => `${m.mediaType}:${m.id}:${m.title.toLowerCase()}`));
              const next = [...prev];
              for (const item of res.items) {
                const k = `${item.mediaType}:${item.id}:${item.title.toLowerCase()}`;
                if (!seen.has(k)) {
                  seen.add(k);
                  next.push(item);
                }
              }
              return next;
            });
          }
          setHasMore(res.hasMore);
          setUsingLiveTmdb(res.usingLiveTmdb);
        }
      } catch {
        if (!cancelled && isFirstPage) {
          setResults([]);
          setPeople([]);
          setHasMore(false);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    }, isFirstPage ? 260 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    query,
    filter,
    selectedGenre,
    page,
    account?.settings.content.tmdbApiKey,
    account?.settings.content.includeAdultMetadata,
    account?.settings.content.language,
    account?.settings.account.kidsRestricted,
    account,
  ]);

  const matchingPlatforms = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return POPULAR_PLATFORMS.slice(0, 4);
    return POPULAR_PLATFORMS.filter(
      (p) => p.name.toLowerCase().includes(q) || p.tagline.toLowerCase().includes(q)
    );
  }, [query]);

  const matchingCompanies = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return POPULAR_COMPANIES.slice(0, 4);
    return POPULAR_COMPANIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.monogram.toLowerCase().includes(q) ||
        c.tagline.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <div className="space-y-7">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white">{t('search.title')}</h1>
        <p className="mt-1 text-sm text-[#A1A1AA]">{t('search.subtitle')}</p>
      </div>

      {/* Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) {
            addRecentSearch(query);
          }
        }}
        className="relative"
      >
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#A1A1AA]" />
        <input
          type="text"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('search.placeholder')}
          className="tv-focusable glass-card w-full rounded-2xl py-3.5 pl-12 pr-12 text-sm sm:text-base text-white placeholder:text-[#A1A1AA]"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="tv-focusable absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#A1A1AA] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </form>

      {/* Recent Searches */}
      {recentSearches.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
              <History className="h-3.5 w-3.5 text-p9-accent" />
              <span>{t('search.recentSearches')}</span>
            </div>
            <button
              type="button"
              onClick={clearRecentSearches}
              className="tv-focusable rounded-lg px-2 py-1 text-[11px] font-semibold text-[#A1A1AA] transition-colors hover:bg-white/5 hover:text-white"
            >
              {t('search.clearRecent')}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {recentSearches.map((term) => (
              <div
                key={term}
                className="inline-flex items-center overflow-hidden rounded-full border border-white/10 bg-[#171116] transition-colors hover:border-p9-accent/60"
              >
                <button
                  type="button"
                  onClick={() => {
                    setQuery(term);
                    addRecentSearch(term);
                  }}
                  className="tv-focusable inline-flex items-center gap-1.5 py-1.5 pl-3 pr-1.5 text-xs font-medium text-white hover:text-p9-accent"
                >
                  <Clock className="h-3 w-3 text-[#A1A1AA]" />
                  <span className="max-w-[180px] truncate">{term}</span>
                </button>
                <button
                  type="button"
                  onClick={() => removeRecentSearch(term)}
                  aria-label={`Remove ${term}`}
                  className="tv-focusable flex items-center justify-center py-1.5 pl-1 pr-2.5 text-[#A1A1AA] hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Chips + Suggestions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'all', label: t('search.all') },
              { id: 'movie', label: t('search.movies') },
              { id: 'tv', label: t('search.tvShows') },
              { id: 'person', label: t('search.actors') },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`tv-focusable rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                filter === f.id
                  ? 'bg-p9-accent text-white'
                  : 'border border-white/10 bg-[#171116] text-[#A1A1AA] hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-p9-accent" />
          {SUGGESTED_QUERIES.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => {
                setQuery(term);
                addRecentSearch(term);
              }}
              className="tv-focusable rounded-full border border-white/10 bg-[#09090B] px-2.5 py-1 text-[11px] text-[#A1A1AA] hover:border-p9-accent/60 hover:text-white"
            >
              {term}
            </button>
          ))}
        </div>
      </div>

      {/* Genre Selector (Every Genre Available) */}
      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
          {t('search.browseByGenre')}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {ALL_GENRES.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setSelectedGenre(g)}
              className={`tv-focusable rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedGenre === g
                  ? 'bg-p9-accent text-white'
                  : 'border border-white/10 bg-[#171116] text-[#A1A1AA] hover:border-p9-accent/60 hover:text-white'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {usingLiveTmdb && !query.trim() && selectedGenre === 'All Genres' && results.length === 0 && !loading && (
        <div className="rounded-2xl border border-white/10 bg-[#171116] p-6 text-center text-sm text-[#A1A1AA]">
          Live TMDB Search ready — type a movie, series, or actor name above.
        </div>
      )}

      {/* Matching Platforms & Studios */}
      {(matchingPlatforms.length > 0 || matchingCompanies.length > 0) && (
        <div onClickCapture={recordCurrentQueryIfPresent} className="grid gap-4 md:grid-cols-2">
          {matchingPlatforms.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-[#171116] p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                <Tv className="h-4 w-4 text-p9-accent" />
                <span>Platforms</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {matchingPlatforms.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setView({ kind: 'platform', platformId: p.id })}
                    className="tv-focusable rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs font-semibold text-white hover:border-p9-accent"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchingCompanies.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-[#171116] p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                <Building2 className="h-4 w-4 text-p9-accent" />
                <span>Studios &amp; Companies</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {matchingCompanies.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setView({ kind: 'company', companyId: c.id })}
                    className="tv-focusable rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs font-semibold text-white hover:border-p9-accent"
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Actors / People Results */}
      {people.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <UserCheck className="h-4 w-4 text-p9-accent" />
              <span>Actors &amp; Creators</span>
            </h2>
            <span className="text-xs text-[#A1A1AA]">Click any actor to view all their movies, shows &amp; anime</span>
          </div>
          <div onClickCapture={recordCurrentQueryIfPresent} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {people.slice(0, 9).map((person) => {
              const photo = getTmdbPosterUrl(person.profilePath, 'w342');
              return (
                <button
                  key={`${person.id}-${person.name}`}
                  type="button"
                  onClick={() => openActorProfile(person)}
                  className="tv-focusable group flex items-center gap-3 rounded-2xl border border-white/10 bg-[#171116] p-3 text-left transition-colors hover:border-p9-accent"
                >
                  {photo ? (
                    <img
                      src={photo}
                      alt={person.name}
                      className="h-14 w-14 shrink-0 rounded-full object-cover object-top"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-p9-crimson/50 text-sm font-bold text-white">
                      {person.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-white group-hover:text-p9-accent">
                      {person.name}
                    </p>
                    <p className="truncate text-xs text-[#A1A1AA]">{person.knownFor}</p>
                    <p className="mt-0.5 text-[11px] font-semibold text-p9-accent">
                      View all appearances →
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Auto-expanded filmography when typing a name in Actors & Creators */}
      {filter === 'person' && query.trim() && (loadingActorCredits || topActorCredits.length > 0) && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Film className="h-4 w-4 text-p9-accent" />
              <span>
                {people[0]
                  ? `Movies, Shows & Anime featuring ${people[0].name}`
                  : 'Appearances'}
              </span>
            </h2>
            {loadingActorCredits && (
              <span className="text-xs text-[#A1A1AA]">Loading filmography...</span>
            )}
          </div>
          <div onClickCapture={recordCurrentQueryIfPresent} className="flex flex-wrap gap-4">
            {topActorCredits.map((item) => (
              <PosterCard
                key={`act-${item.mediaType}-${item.id}-${item.title}`}
                item={item}
                badgeText={item.tagline ? item.tagline : undefined}
              />
            ))}
          </div>
        </section>
      )}

      {/* Popular Actor Suggestions when Actors tab is active or no query entered yet */}
      {((filter === 'person' && !query.trim()) || (!query.trim() && people.length === 0)) &&
        popularActors.length > 0 && (
          <section>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-white">
                <UserCheck className="h-4 w-4 text-p9-accent" />
                <span>Popular Actors — Tap Any Star to View All Movies, Shows &amp; Anime</span>
              </h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {popularActors.map((person) => {
                const photo = getTmdbPosterUrl(person.profilePath, 'w342');
                return (
                  <button
                    key={`pop-${person.id}-${person.name}`}
                    type="button"
                    onClick={() => openActorProfile(person)}
                    className="tv-focusable glass-card group flex items-center gap-3.5 rounded-2xl p-3.5 text-left transition-colors hover:border-p9-accent"
                  >
                    {photo ? (
                      <img
                        src={photo}
                        alt={person.name}
                        loading="lazy"
                        className="h-14 w-14 shrink-0 rounded-full object-cover object-top ring-2 ring-p9-accent/40 group-hover:ring-p9-accent"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-p9-crimson/60 text-sm font-bold text-white">
                        {person.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white group-hover:text-p9-accent">
                        {person.name}
                      </p>
                      <p className="truncate text-xs text-[#A1A1AA]">{person.knownFor}</p>
                      <p className="mt-0.5 text-[11px] font-semibold text-p9-accent">
                        View all appearances →
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

      {/* Title Results (hidden in Actors-only view) */}
      {filter !== 'person' && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Film className="h-4 w-4 text-p9-accent" />
              <span>Movies &amp; TV Shows</span>
            </h2>
            {loading && <span className="text-xs text-[#A1A1AA]">Searching...</span>}
          </div>

          {results.length > 0 ? (
            <div onClickCapture={recordCurrentQueryIfPresent} className="space-y-6">
              <div className="flex flex-wrap gap-4">
                {results.map((item) => (
                  <PosterCard key={`${item.mediaType}-${item.id}`} item={item} />
                ))}
              </div>
              {hasMore && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => setPage((p) => p + 1)}
                    className="tv-focusable glass-pill rounded-2xl border-p9-accent/50 px-6 py-3 text-sm font-bold text-white hover:bg-p9-accent disabled:opacity-50"
                  >
                    {loadingMore ? 'Loading...' : `${t('search.loadMore')} (${results.length})`}
                  </button>
                </div>
              )}
            </div>
          ) : (
            !loading &&
            (query.trim() || !usingLiveTmdb) && (
              <p className="glass-card rounded-2xl p-6 text-sm text-[#A1A1AA]">
                {t('search.noResults')}
              </p>
            )
          )}
        </section>
      )}
    </div>
  );
}
