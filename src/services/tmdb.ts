import { DEMO_CATALOG } from '../data/platformsAndCompanies';
import type {
  CastMember,
  ContentDiscoverySettings,
  EpisodeItem,
  MediaItem,
  MediaType,
  RegionCode,
  SeasonInfo,
} from '../types';

const TMDB_BASE = 'https://api.themoviedb.org/3';
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

const GENRE_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10765: 'Sci-Fi & Fantasy',
  10768: 'War & Politics',
};

export function getTmdbPosterUrl(path: string | null | undefined, size: 'w342' | 'w500' = 'w500'): string | null {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function getTmdbBackdropUrl(path: string | null | undefined, size: 'w780' | 'w1280' = 'w1280'): string | null {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

function mapRawTmdbItem(raw: Record<string, unknown>, forcedType?: MediaType): MediaItem {
  const inferredType: MediaType =
    forcedType || (raw.media_type === 'tv' || raw.first_air_date ? 'tv' : 'movie');
  const title = String(raw.title || raw.name || 'Untitled');
  const dateStr = String(raw.release_date || raw.first_air_date || '');
  const releaseYear = dateStr ? dateStr.slice(0, 4) : '—';
  const genreIds = Array.isArray(raw.genre_ids) ? (raw.genre_ids as number[]) : [];
  const genresObj = Array.isArray(raw.genres)
    ? (raw.genres as Array<{ id: number; name: string }>).map((g) => g.name)
    : genreIds.map((id) => GENRE_MAP[id]).filter(Boolean);

  return {
    id: Number(raw.id),
    mediaType: inferredType,
    title,
    overview: String(raw.overview || 'No synopsis available yet.'),
    tagline: typeof raw.tagline === 'string' ? raw.tagline : undefined,
    genres: genresObj.length > 0 ? genresObj : [inferredType === 'tv' ? 'Series' : 'Cinema'],
    releaseYear,
    releaseDate: dateStr || undefined,
    rating: Number((Number(raw.vote_average) || 0).toFixed(1)),
    voteCount: typeof raw.vote_count === 'number' ? raw.vote_count : undefined,
    runtimeMinutes:
      typeof raw.runtime === 'number'
        ? raw.runtime
        : Array.isArray(raw.episode_run_time) && typeof raw.episode_run_time[0] === 'number'
        ? raw.episode_run_time[0]
        : undefined,
    posterPath: typeof raw.poster_path === 'string' ? raw.poster_path : null,
    backdropPath: typeof raw.backdrop_path === 'string' ? raw.backdrop_path : null,
    isKidsSafe: raw.adult !== true,
    isDemoFallback: false,
  };
}

async function tmdbFetch<T>(
  endpoint: string,
  apiKey: string,
  params: Record<string, string | number | boolean | undefined> = {}
): Promise<T> {
  const url = new URL(`${TMDB_BASE}${endpoint}`);
  url.searchParams.set('api_key', apiKey.trim());
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      url.searchParams.set(key, String(value));
    }
  }

  const res = await fetch(url.toString());
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Invalid TMDB API key (HTTP 401). Check Content & Discovery settings.');
    }
    throw new Error(`TMDB request failed (HTTP ${res.status}).`);
  }
  return (await res.json()) as T;
}

export interface HomeCatalogData {
  usingLiveTmdb: boolean;
  error?: string;
  featured: MediaItem[];
  newReleases: MediaItem[];
  trendingTv: MediaItem[];
  trendingMovies: MediaItem[];
  animeAndCartoons: MediaItem[];
  weeklyMovies: MediaItem[];
  weeklyTv: MediaItem[];
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysToDate(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

function toHttpsWikimedia(url: string, width = 300): string {
  const clean = url.replace(/^http:\/\//i, 'https://');
  if (clean.includes('Special:FilePath') && !clean.includes('width=')) {
    return `${clean}${clean.includes('?') ? '&' : '?'}width=${width}`;
  }
  return clean;
}

function stripHtmlTags(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

async function fetchAppleItunesNewMovies(): Promise<MediaItem[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const res = await fetch('https://itunes.apple.com/us/rss/topmovies/limit=30/json', {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      feed?: { entry?: Array<Record<string, unknown>> };
    };
    const entries = data.feed?.entry || [];
    const items: MediaItem[] = [];
    for (const entry of entries) {
      const nameObj = entry['im:name'] as { label?: string } | undefined;
      const title = String(nameObj?.label || '').trim();
      if (!title) continue;

      const imgs = Array.isArray(entry['im:image'])
        ? (entry['im:image'] as Array<{ label?: string }>)
        : [];
      const rawPoster = imgs[imgs.length - 1]?.label || imgs[0]?.label || null;
      const poster = rawPoster
        ? rawPoster.replace(/\d+x\d+bb\./, '600x900bb.')
        : null;

      const relObj = entry['im:releaseDate'] as
        | { label?: string; attributes?: { label?: string } }
        | undefined;
      const relIso = typeof relObj?.label === 'string' ? relObj.label.slice(0, 10) : '';
      const year = relIso ? relIso.slice(0, 4) : String(new Date().getFullYear());

      const catObj = entry.category as { attributes?: { label?: string } } | undefined;
      const genreLabel = catObj?.attributes?.label || 'Movies';
      const summaryObj = entry.summary as { label?: string } | undefined;
      const idObj = (entry.id as { attributes?: { 'im:id'?: string } } | undefined)?.attributes;
      const numericId = Number(idObj?.['im:id'] || 0) || 7000000 + items.length;

      items.push({
        id: numericId,
        mediaType: 'movie',
        title,
        overview: String(summaryObj?.label || `Popular new movie release: ${title}.`),
        genres: [genreLabel],
        releaseYear: year,
        releaseDate: relIso || undefined,
        rating: 0,
        posterPath: poster,
        backdropPath: poster,
        isKidsSafe: true,
        isDemoFallback: false,
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function fetchCinemetaNewReleases(currentYear: number): Promise<MediaItem[]> {
  const yearUrls = [
    { url: `https://v3-cinemeta.strem.io/catalog/movie/year=${currentYear}.json`, priority: 3 },
    { url: 'https://v3-cinemeta.strem.io/catalog/movie/top.json', priority: 2 },
    { url: `https://v3-cinemeta.strem.io/catalog/movie/year=${currentYear - 1}.json`, priority: 1 },
  ];
  const collected: MediaItem[] = [];

  await Promise.all(
    yearUrls.map(async ({ url, priority }) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) return;
        const data = (await res.json()) as { metas?: Array<Record<string, unknown>> };
        for (const m of (data.metas || []).slice(0, 45)) {
          const imdbRaw =
            typeof m.id === 'string' && m.id.startsWith('tt')
              ? m.id
              : typeof m.imdb_id === 'string' && m.imdb_id.startsWith('tt')
              ? m.imdb_id
              : '';
          const numericId = Number(imdbRaw.replace(/\D/g, '')) || Math.floor(Math.random() * 900000);
          const rawPoster = typeof m.poster === 'string' ? m.poster : null;
          if (!rawPoster) continue;
          const poster = rawPoster.replace('/poster/small/', '/poster/medium/');
          const releasedIso = typeof m.released === 'string' ? m.released.slice(0, 10) : '';
          const releaseYear =
            String(m.releaseInfo || m.year || releasedIso.slice(0, 4) || currentYear).slice(0, 4);
          const yearNum = Number(releaseYear) || currentYear;
          if (yearNum < currentYear - 1 || yearNum > currentYear + 1) continue;

          const popObj = m.popularities as { moviedb?: number; trakt?: number } | undefined;
          const popScore = Number(popObj?.moviedb || popObj?.trakt || 0);

          collected.push({
            id: numericId,
            imdbId: imdbRaw || undefined,
            mediaType: 'movie',
            title: String(m.name || 'New Release'),
            overview: String(m.description || `Popular ${releaseYear} release on P9TV.`),
            genres: Array.isArray(m.genres) && m.genres.length > 0 ? (m.genres as string[]) : ['Movie'],
            releaseYear,
            releaseDate: releasedIso || undefined,
            rating: Number(m.imdbRating) || 0,
            voteCount: Math.round(popScore + priority * 100000),
            posterPath: poster,
            backdropPath: typeof m.background === 'string' ? m.background : poster,
            isKidsSafe: true,
            isDemoFallback: false,
          });
        }
      } catch {
        // Ignore individual endpoint failure
      }
    })
  );
  return collected;
}

async function fetchDailyNewReleasedMovies(
  apiKey: string,
  lang: string,
  includeAdult: boolean,
  kidsRestricted: boolean
): Promise<MediaItem[]> {
  const now = new Date();
  const windowStartKey = getLocalDateKey(addDaysToDate(now, -90));
  const currentYear = now.getFullYear();
  const combined: MediaItem[] = [];

  if (apiKey) {
    try {
      const [nowPlaying, recentDiscover] = await Promise.all([
        tmdbFetch<{ results: Record<string, unknown>[] }>('/movie/now_playing', apiKey, {
          language: lang,
          region: 'US',
          page: 1,
        }),
        tmdbFetch<{ results: Record<string, unknown>[] }>('/discover/movie', apiKey, {
          language: lang,
          'primary_release_date.lte': getLocalDateKey(addDaysToDate(now, 14)),
          'primary_release_date.gte': windowStartKey,
          sort_by: 'popularity.desc',
          include_adult: includeAdult,
          page: 1,
        }),
      ]);
      for (const r of [...(recentDiscover.results || []), ...(nowPlaying.results || [])]) {
        const mapped = mapRawTmdbItem(r, 'movie');
        const yr = Number(mapped.releaseYear) || 0;
        if (yr >= currentYear - 1) {
          combined.push(mapped);
        }
      }
    } catch {
      // Fall through to live free feeds below
    }
  }

  if (combined.length === 0) {
    const [cinemetaNew, itunesNew] = await Promise.all([
      fetchCinemetaNewReleases(currentYear),
      fetchAppleItunesNewMovies(),
    ]);
    const recentItunes = itunesNew.filter(
      (m) => (Number(m.releaseYear) || 0) >= currentYear - 1
    );
    combined.push(...cinemetaNew, ...recentItunes);
  }

  if (combined.length === 0) {
    combined.push(
      ...DEMO_CATALOG.filter((m) => m.mediaType === 'movie')
        .slice()
        .sort((a, b) => Number(b.releaseYear) - Number(a.releaseYear))
    );
  }

  const seen = new Set<string>();
  const deduped: MediaItem[] = [];
  for (const item of combined) {
    if (kidsRestricted && item.isKidsSafe === false) continue;
    const k = item.title.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!seen.has(k)) {
      seen.add(k);
      deduped.push(item);
    }
  }

  return deduped
    .sort((a, b) => {
      const ya = Number(a.releaseYear) || 0;
      const yb = Number(b.releaseYear) || 0;
      const aIsCurrent = ya === currentYear ? 1 : 0;
      const bIsCurrent = yb === currentYear ? 1 : 0;
      if (bIsCurrent !== aIsCurrent) return bIsCurrent - aIsCurrent;
      if (yb !== ya) return yb - ya;
      return (b.voteCount || b.rating || 0) - (a.voteCount || a.rating || 0);
    })
    .slice(0, 40);
}

export async function fetchHomeCatalog(
  content: ContentDiscoverySettings,
  region: RegionCode,
  kidsRestricted: boolean
): Promise<HomeCatalogData> {
  const key = content.tmdbApiKey.trim();
  if (!key) {
    const filtered = kidsRestricted
      ? DEMO_CATALOG.filter((m) => m.isKidsSafe !== false)
      : DEMO_CATALOG;
    const newReleases = await fetchDailyNewReleasedMovies(
      '',
      content.language || 'en-US',
      false,
      kidsRestricted
    );
    return {
      usingLiveTmdb: false,
      featured: filtered.slice(0, 6),
      newReleases,
      trendingTv: filtered.filter((m) => m.mediaType === 'tv'),
      trendingMovies: filtered.filter((m) => m.mediaType === 'movie'),
      animeAndCartoons: filtered.filter(
        (m) =>
          m.genres.includes('Animation') ||
          m.genres.includes('Anime') ||
          m.genres.includes('Cartoon')
      ),
      weeklyMovies: [...filtered]
        .filter((m) => m.mediaType === 'movie')
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 5),
      weeklyTv: [...filtered]
        .filter((m) => m.mediaType === 'tv')
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 5),
    };
  }

  try {
    const includeAdult = content.includeAdultMetadata && !kidsRestricted;
    const lang = content.language || 'en-US';

    const [usNowPlaying, hollywoodMovies, dayTv, animeMovies, animeTv, weekMovies, weekTv, newReleases] =
      await Promise.all([
        tmdbFetch<{ results: Record<string, unknown>[] }>('/movie/now_playing', key, {
          language: lang,
          region: 'US',
        }),
        tmdbFetch<{ results: Record<string, unknown>[] }>('/discover/movie', key, {
          language: lang,
          with_origin_country: 'US',
          with_original_language: 'en',
          sort_by: 'popularity.desc',
          include_adult: includeAdult,
        }),
        tmdbFetch<{ results: Record<string, unknown>[] }>('/trending/tv/day', key, {
          language: lang,
        }),
        tmdbFetch<{ results: Record<string, unknown>[] }>('/discover/movie', key, {
          language: lang,
          with_genres: '16',
          sort_by: 'popularity.desc',
          include_adult: includeAdult,
        }),
        tmdbFetch<{ results: Record<string, unknown>[] }>('/discover/tv', key, {
          language: lang,
          with_genres: '16',
          sort_by: 'popularity.desc',
        }),
        tmdbFetch<{ results: Record<string, unknown>[] }>('/trending/movie/week', key, {
          language: lang,
          region: 'US',
        }),
        tmdbFetch<{ results: Record<string, unknown>[] }>('/trending/tv/week', key, {
          language: lang,
        }),
        fetchDailyNewReleasedMovies(key, lang, includeAdult, kidsRestricted),
      ]);

    const filterAdult = (list: MediaItem[]) =>
      includeAdult ? list : list.filter((item) => item.isKidsSafe !== false);

    // Blend just-dropped US now playing + popular American Hollywood movies (deduped)
    const nowPlayingMapped = filterAdult(
      usNowPlaying.results.map((r) => mapRawTmdbItem(r, 'movie'))
    );
    const hollywoodMapped = filterAdult(
      hollywoodMovies.results.map((r) => mapRawTmdbItem(r, 'movie'))
    );
    const seenMovieIds = new Set<number>();
    const trendingMovies: MediaItem[] = [];
    for (const m of [...nowPlayingMapped.slice(0, 8), ...hollywoodMapped]) {
      if (!seenMovieIds.has(m.id)) {
        seenMovieIds.add(m.id);
        trendingMovies.push(m);
      }
    }

    const trendingTv = filterAdult(dayTv.results.map((r) => mapRawTmdbItem(r, 'tv')));
    const animeAndCartoons = filterAdult([
      ...animeMovies.results.slice(0, 8).map((r) => mapRawTmdbItem(r, 'movie')),
      ...animeTv.results.slice(0, 8).map((r) => mapRawTmdbItem(r, 'tv')),
    ]);
    const weeklyMovies = filterAdult(weekMovies.results.map((r) => mapRawTmdbItem(r, 'movie'))).slice(0, 5);
    const weeklyTv = filterAdult(weekTv.results.map((r) => mapRawTmdbItem(r, 'tv'))).slice(0, 5);

    const featured = [...trendingMovies.slice(0, 4), ...trendingTv.slice(0, 2)]
      .filter((item) => item.backdropPath)
      .slice(0, 6);

    void region;
    return {
      usingLiveTmdb: true,
      featured: featured.length > 0 ? featured : trendingMovies.slice(0, 5),
      newReleases,
      trendingTv,
      trendingMovies,
      animeAndCartoons,
      weeklyMovies,
      weeklyTv,
    };
  } catch (err) {
    const fallback = kidsRestricted ? DEMO_CATALOG.filter((m) => m.isKidsSafe !== false) : DEMO_CATALOG;
    const liveNewReleases = await fetchDailyNewReleasedMovies(
      '',
      content.language || 'en-US',
      false,
      kidsRestricted
    );
    return {
      usingLiveTmdb: false,
      error: err instanceof Error ? err.message : 'Unable to reach TMDB.',
      featured: fallback.slice(0, 5),
      newReleases: liveNewReleases,
      trendingTv: fallback.filter((m) => m.mediaType === 'tv'),
      trendingMovies: fallback.filter((m) => m.mediaType === 'movie'),
      animeAndCartoons: fallback.filter(
        (m) =>
          m.genres.includes('Animation') ||
          m.genres.includes('Anime') ||
          m.genres.includes('Cartoon')
      ),
      weeklyMovies: fallback.filter((m) => m.mediaType === 'movie').slice(0, 5),
      weeklyTv: fallback.filter((m) => m.mediaType === 'tv').slice(0, 5),
    };
  }
}

async function resolveImdbIdQuick(item: MediaItem): Promise<string | undefined> {
  if (item.imdbId && item.imdbId.startsWith('tt')) return item.imdbId;
  const stremioType = item.mediaType === 'tv' ? 'series' : 'movie';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://v3-cinemeta.strem.io/catalog/${stremioType}/top/search=${encodeURIComponent(item.title)}.json`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return undefined;
    const data = (await res.json()) as { metas?: Array<{ id?: string; name?: string }> };
    const exact = data.metas?.find(
      (m) => String(m.name || '').toLowerCase() === item.title.toLowerCase()
    );
    const first = exact || data.metas?.[0];
    return typeof first?.id === 'string' && first.id.startsWith('tt') ? first.id : undefined;
  } catch {
    return undefined;
  }
}

async function enrichCastPhotosViaWikipedia(cast: CastMember[]): Promise<CastMember[]> {
  const missing = cast.filter((c) => !c.profilePath && c.name.trim());
  if (missing.length === 0) return cast;

  const photoMap = new Map<string, string>();
  const batchNames = missing.slice(0, 40).map((c) => c.name.trim());
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
      batchNames.join('|')
    )}&prop=pageimages&pithumbsize=300&redirects=1&format=json&origin=*`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        query?: {
          normalized?: Array<{ from: string; to: string }>;
          redirects?: Array<{ from: string; to: string }>;
          pages?: Record<string, { title?: string; thumbnail?: { source?: string } }>;
        };
      };
      const titleToSource = new Map<string, string>();
      for (const page of Object.values(data.query?.pages || {})) {
        if (page.title && page.thumbnail?.source) {
          titleToSource.set(page.title.toLowerCase(), page.thumbnail.source);
        }
      }
      for (const rawName of batchNames) {
        let resolved = rawName;
        const norm = data.query?.normalized?.find(
          (n) => n.from.toLowerCase() === resolved.toLowerCase()
        );
        if (norm) resolved = norm.to;
        const redir = data.query?.redirects?.find(
          (r) => r.from.toLowerCase() === resolved.toLowerCase()
        );
        if (redir) resolved = redir.to;
        const src =
          titleToSource.get(resolved.toLowerCase()) || titleToSource.get(rawName.toLowerCase());
        if (src) photoMap.set(rawName.toLowerCase(), src);
      }
    }
  } catch {
    // Ignore Wikipedia thumbnail failure gracefully
  }

  return cast.map((c) =>
    c.profilePath
      ? c
      : {
          ...c,
          profilePath: photoMap.get(c.name.toLowerCase()) || null,
        }
  );
}

async function fetchWikidataCastByImdb(imdbId?: string): Promise<CastMember[]> {
  if (!imdbId || !imdbId.startsWith('tt')) return [];
  try {
    const cleanImdb = imdbId.replace(/[^a-zA-Z0-9]/g, '');
    const sparql = `SELECT DISTINCT ?actorLabel ?img WHERE {
      ?work wdt:P345 "${cleanImdb}" .
      ?work (wdt:P161|wdt:P725) ?actor .
      ?actor rdfs:label ?actorLabel .
      FILTER(LANG(?actorLabel) = "en")
      OPTIONAL { ?actor wdt:P18 ?img }
    } LIMIT 50`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const res = await fetch(
      `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: {
        bindings?: Array<{
          actorLabel?: { value?: string };
          img?: { value?: string };
        }>;
      };
    };
    const out: CastMember[] = [];
    const seen = new Set<string>();
    for (const row of data.results?.bindings || []) {
      const name = String(row.actorLabel?.value || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push({
        id: 500000 + out.length,
        name,
        character: 'Cast',
        profilePath: row.img?.value ? toHttpsWikimedia(row.img.value, 300) : null,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchTvMazeCast(item: MediaItem, imdbId?: string): Promise<CastMember[]> {
  if (item.mediaType !== 'tv') return [];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    let showId: number | null = null;
    if (imdbId) {
      const r1 = await fetch(
        `https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(imdbId)}`,
        { signal: controller.signal }
      );
      if (r1.ok) {
        const s = (await r1.json()) as { id?: number };
        if (typeof s.id === 'number') showId = s.id;
      }
    }
    if (!showId) {
      const r2 = await fetch(
        `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(item.title)}`,
        { signal: controller.signal }
      );
      if (r2.ok) {
        const s = (await r2.json()) as { id?: number };
        if (typeof s.id === 'number') showId = s.id;
      }
    }
    if (!showId) {
      clearTimeout(timer);
      return [];
    }
    const rCast = await fetch(`https://api.tvmaze.com/shows/${showId}/cast`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!rCast.ok) return [];
    const castRows = (await rCast.json()) as Array<{
      person?: { id?: number; name?: string; image?: { medium?: string; original?: string } };
      character?: { name?: string };
    }>;
    const out: CastMember[] = [];
    const seen = new Set<string>();
    for (const row of castRows.slice(0, 50)) {
      const name = String(row.person?.name || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push({
        id: Number(row.person?.id || 600000 + out.length),
        name,
        character: String(row.character?.name || 'Cast'),
        profilePath: row.person?.image?.medium || row.person?.image?.original || null,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function mergeCastLists(...lists: Array<CastMember[] | undefined>): CastMember[] {
  const map = new Map<string, CastMember>();
  for (const list of lists) {
    if (!list) continue;
    for (const c of list) {
      const key = c.name.trim().toLowerCase();
      if (!key) continue;
      const prev = map.get(key);
      if (!prev) {
        map.set(key, c);
      } else {
        map.set(key, {
          ...prev,
          id: prev.id || c.id,
          character:
            prev.character && prev.character !== 'Cast'
              ? prev.character
              : c.character || prev.character,
          profilePath: prev.profilePath || c.profilePath || null,
        });
      }
    }
  }
  return Array.from(map.values());
}

async function fetchCinemetaDetails(item: MediaItem): Promise<MediaItem> {
  const resolvedImdb = await resolveImdbIdQuick(item);
  const stremioType = item.mediaType === 'tv' ? 'series' : 'movie';
  let base: MediaItem = { ...item, imdbId: resolvedImdb || item.imdbId };

  let cinemetaCast: CastMember[] = [];
  if (resolvedImdb) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(
        `https://v3-cinemeta.strem.io/meta/${stremioType}/${encodeURIComponent(resolvedImdb)}.json`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as { meta?: Record<string, unknown> };
        const m = data.meta;
        if (m) {
          cinemetaCast = Array.isArray(m.cast)
            ? (m.cast as string[]).map((name, i) => ({
                id: 900000 + i,
                name: String(name),
                character: 'Cast',
              }))
            : [];

          const videos = Array.isArray(m.videos)
            ? (m.videos as Array<Record<string, unknown>>)
            : [];
          const seasonMap = new Map<number, EpisodeItem[]>();
          for (const v of videos) {
            const sNum = Number(v.season || 0);
            const eNum = Number(v.episode || v.number || 0);
            if (sNum <= 0 || eNum <= 0) continue;
            const list = seasonMap.get(sNum) || [];
            list.push({
              id: sNum * 1000 + eNum,
              seasonNumber: sNum,
              episodeNumber: eNum,
              name: String(v.name || v.title || `Episode ${eNum}`),
              overview: String(v.overview || ''),
              runtimeMinutes: 45,
              stillPath: typeof v.thumbnail === 'string' ? v.thumbnail : null,
            });
            seasonMap.set(sNum, list);
          }

          const seasons: SeasonInfo[] | undefined =
            seasonMap.size > 0
              ? Array.from(seasonMap.entries())
                  .sort((a, b) => a[0] - b[0])
                  .slice(0, 8)
                  .map(([num, eps]) => ({
                    seasonNumber: num,
                    name: `Season ${num}`,
                    episodeCount: eps.length,
                    episodes: eps.sort((a, b) => a.episodeNumber - b.episodeNumber),
                  }))
              : base.seasons;

          const extractedTrailers: Array<{ key: string; title: string }> = [];
          const seenYt = new Set<string>();
          const pushTrailer = (ytKey: unknown, label: unknown) => {
            if (typeof ytKey !== 'string' || !ytKey.trim() || seenYt.has(ytKey.trim())) return;
            seenYt.add(ytKey.trim());
            extractedTrailers.push({
              key: ytKey.trim(),
              title: typeof label === 'string' && label.trim() ? label.trim() : `${base.title} Trailer`,
            });
          };

          if (Array.isArray(m.trailerStreams)) {
            for (const ts of m.trailerStreams as Array<Record<string, unknown>>) {
              pushTrailer(ts?.ytId || ts?.source, ts?.title);
            }
          } else if (m.trailerStreams && typeof m.trailerStreams === 'object') {
            const ts = m.trailerStreams as Record<string, unknown>;
            pushTrailer(ts.ytId || ts.source, ts.title);
          }

          if (Array.isArray(m.trailers)) {
            for (const tr of m.trailers as Array<Record<string, unknown>>) {
              pushTrailer(tr?.source, tr?.type ? `${base.title} (${String(tr.type)})` : base.title);
            }
          } else if (m.trailers && typeof m.trailers === 'object') {
            const tr = m.trailers as Record<string, unknown>;
            pushTrailer(tr.source, base.title);
          }

          base = {
            ...base,
            overview:
              typeof m.description === 'string' && m.description ? m.description : base.overview,
            genres:
              Array.isArray(m.genres) && m.genres.length > 0
                ? (m.genres as string[])
                : base.genres,
            posterPath: typeof m.poster === 'string' ? m.poster : base.posterPath,
            backdropPath: typeof m.background === 'string' ? m.background : base.backdropPath,
            rating: Number(m.imdbRating) || base.rating,
            seasons,
            trailerKey: extractedTrailers[0]?.key || base.trailerKey || null,
            trailers: extractedTrailers.length > 0 ? extractedTrailers : base.trailers,
          };
        }
      }
    } catch {
      // Ignore Cinemeta detail error
    }
  }

  const [tvMazeCast, wikidataCast] = await Promise.all([
    fetchTvMazeCast(base, resolvedImdb),
    fetchWikidataCastByImdb(resolvedImdb),
  ]);

  const mergedCast = mergeCastLists(base.cast, tvMazeCast, wikidataCast, cinemetaCast);
  const castWithPhotos = await enrichCastPhotosViaWikipedia(mergedCast);

  return {
    ...base,
    cast: castWithPhotos,
  };
}

export async function fetchMediaDetails(
  item: MediaItem,
  content: ContentDiscoverySettings
): Promise<MediaItem> {
  const key = content.tmdbApiKey.trim();
  if (!key || item.isDemoFallback) {
    return fetchCinemetaDetails(item);
  }

  try {
    const lang = content.language || 'en-US';
    const raw = await tmdbFetch<Record<string, unknown>>(
      `/${item.mediaType}/${item.id}`,
      key,
      {
        language: lang,
        append_to_response: 'credits,videos,external_ids',
      }
    );

    const detailed = mapRawTmdbItem(raw, item.mediaType);
    const extIds = raw.external_ids as { imdb_id?: unknown } | undefined;
    if (extIds && typeof extIds.imdb_id === 'string' && extIds.imdb_id.startsWith('tt')) {
      detailed.imdbId = extIds.imdb_id;
    }

    // Full Cast (all billed & supporting cast members up to 60)
    const credits = raw.credits as { cast?: Array<Record<string, unknown>> } | undefined;
    if (credits?.cast) {
      detailed.cast = credits.cast.slice(0, 60).map(
        (c): CastMember => ({
          id: Number(c.id),
          name: String(c.name || ''),
          character: String(c.character || 'Cast'),
          profilePath: typeof c.profile_path === 'string' ? c.profile_path : null,
        })
      );
    }

    // Official YouTube trailers if available
    const videos = raw.videos as { results?: Array<Record<string, unknown>> } | undefined;
    const ytVideos = (videos?.results || []).filter(
      (v) => v.site === 'YouTube' && typeof v.key === 'string'
    );
    const officialTrailers = ytVideos
      .filter((v) => v.type === 'Trailer' || v.type === 'Teaser')
      .map((v) => ({
        key: String(v.key),
        title: String(v.name || `${detailed.title} Trailer`),
      }));
    detailed.trailers = officialTrailers;
    detailed.trailerKey = officialTrailers[0]?.key || null;

    // Seasons & first season episodes for TV
    if (item.mediaType === 'tv' && Array.isArray(raw.seasons)) {
      const validSeasons = (raw.seasons as Array<Record<string, unknown>>).filter(
        (s) => Number(s.season_number) > 0
      );
      const seasonsList: SeasonInfo[] = validSeasons.slice(0, 6).map((s) => ({
        seasonNumber: Number(s.season_number),
        name: String(s.name || `Season ${s.season_number}`),
        episodeCount: Number(s.episode_count || 0),
        episodes: [],
      }));

      if (seasonsList.length > 0) {
        try {
          const s1 = await tmdbFetch<{ episodes?: Array<Record<string, unknown>> }>(
            `/tv/${item.id}/season/${seasonsList[0].seasonNumber}`,
            key,
            { language: lang }
          );
          if (s1.episodes) {
            seasonsList[0].episodes = s1.episodes.map(
              (ep): EpisodeItem => ({
                id: Number(ep.id),
                episodeNumber: Number(ep.episode_number),
                seasonNumber: Number(ep.season_number),
                name: String(ep.name || `Episode ${ep.episode_number}`),
                overview: String(ep.overview || ''),
                runtimeMinutes: Number(ep.runtime || 45),
                stillPath: typeof ep.still_path === 'string' ? ep.still_path : null,
                airDate: typeof ep.air_date === 'string' ? ep.air_date : undefined,
              })
            );
          }
        } catch {
          // Ignore season fetch failure gracefully
        }
      }
      detailed.seasons = seasonsList;
    }

    return detailed;
  } catch {
    return fetchCinemetaDetails(item);
  }
}

export async function fetchSeasonEpisodes(
  tvId: number,
  seasonNumber: number,
  content: ContentDiscoverySettings
): Promise<EpisodeItem[]> {
  const key = content.tmdbApiKey.trim();
  if (!key) return [];
  const data = await tmdbFetch<{ episodes?: Array<Record<string, unknown>> }>(
    `/tv/${tvId}/season/${seasonNumber}`,
    key,
    { language: content.language || 'en-US' }
  );
  return (data.episodes || []).map((ep) => ({
    id: Number(ep.id),
    episodeNumber: Number(ep.episode_number),
    seasonNumber: Number(ep.season_number),
    name: String(ep.name || `Episode ${ep.episode_number}`),
    overview: String(ep.overview || ''),
    runtimeMinutes: Number(ep.runtime || 45),
    stillPath: typeof ep.still_path === 'string' ? ep.still_path : null,
    airDate: typeof ep.air_date === 'string' ? ep.air_date : undefined,
  }));
}

const POPULAR_ACTOR_SEEDS: Array<{ id: number; name: string; knownFor: string }> = [
  { id: 3894, name: 'Christian Bale', knownFor: 'The Dark Knight • American Psycho' },
  { id: 505710, name: 'Zendaya', knownFor: 'Dune • Euphoria' },
  { id: 2037, name: 'Cillian Murphy', knownFor: 'Oppenheimer • Peaky Blinders' },
  { id: 1373737, name: 'Florence Pugh', knownFor: 'Dune: Part Two • Midsommar' },
  { id: 1019, name: 'Mads Mikkelsen', knownFor: 'Hannibal • Casino Royale' },
  { id: 6193, name: 'Leonardo DiCaprio', knownFor: 'Inception • Interstellar' },
  { id: 17419, name: 'Bryan Cranston', knownFor: 'Breaking Bad • Drive' },
  { id: 234352, name: 'Margot Robbie', knownFor: 'Barbie • The Wolf of Wall Street' },
  { id: 6384, name: 'Keanu Reeves', knownFor: 'John Wick • The Matrix' },
  { id: 1253360, name: 'Pedro Pascal', knownFor: 'The Last of Us • The Mandalorian' },
  { id: 974169, name: 'Jenna Ortega', knownFor: 'Wednesday • Scream' },
  { id: 2524, name: 'Tom Hardy', knownFor: 'Mad Max: Fury Road • Venom' },
];

let cachedPopularActors: Array<{
  id: number;
  name: string;
  knownFor: string;
  profilePath: string | null;
}> | null = null;

export async function fetchPopularActorsSuggestions(
  content: ContentDiscoverySettings
): Promise<Array<{ id: number; name: string; knownFor: string; profilePath: string | null }>> {
  const key = content.tmdbApiKey.trim();
  if (key) {
    try {
      const res = await tmdbFetch<{ results: Array<Record<string, unknown>> }>('/person/popular', key, {
        language: content.language || 'en-US',
        page: 1,
      });
      const list = (res.results || []).slice(0, 12).map((r) => ({
        id: Number(r.id),
        name: String(r.name || 'Actor'),
        knownFor: Array.isArray(r.known_for)
          ? (r.known_for as Array<Record<string, unknown>>)
              .map((k) => String(k.title || k.name || ''))
              .filter(Boolean)
              .slice(0, 2)
              .join(' • ')
          : 'Film & TV',
        profilePath: typeof r.profile_path === 'string' ? r.profile_path : null,
      }));
      if (list.length > 0) return list;
    } catch {
      // fall through to curated + Wikipedia portrait enrichment
    }
  }

  if (cachedPopularActors) return cachedPopularActors;
  const enriched = await enrichCastPhotosViaWikipedia(
    POPULAR_ACTOR_SEEDS.map((a) => ({
      id: a.id,
      name: a.name,
      character: a.knownFor,
      profilePath: null,
    }))
  );
  cachedPopularActors = enriched.map((c, idx) => ({
    id: c.id,
    name: c.name,
    knownFor: POPULAR_ACTOR_SEEDS[idx]?.knownFor || c.character,
    profilePath: c.profilePath ?? null,
  }));
  return cachedPopularActors;
}

export async function fetchActorFilmography(
  actor: { id?: number; name: string; profilePath?: string | null; knownFor?: string },
  content: ContentDiscoverySettings,
  kidsRestricted: boolean
): Promise<{
  profile: {
    id?: number;
    name: string;
    profilePath: string | null;
    knownFor: string;
    biography?: string;
  };
  credits: MediaItem[];
}> {
  const name = actor.name.trim();
  const key = content.tmdbApiKey.trim();
  const includeAdult = content.includeAdultMetadata && !kidsRestricted;

  if (key) {
    try {
      let personId = actor.id && actor.id < 500000 ? actor.id : 0;
      if (!personId) {
        const srch = await tmdbFetch<{ results?: Array<{ id: number; name: string }> }>(
          '/search/person',
          key,
          { query: name, language: content.language || 'en-US' }
        );
        const match =
          srch.results?.find((p) => p.name.toLowerCase() === name.toLowerCase()) ||
          srch.results?.[0];
        personId = match?.id || 0;
      }

      if (personId) {
        const data = await tmdbFetch<{
          id: number;
          name: string;
          profile_path?: string | null;
          biography?: string;
          known_for_department?: string;
          combined_credits?: { cast?: Array<Record<string, unknown>> };
        }>(`/person/${personId}`, key, {
          language: content.language || 'en-US',
          append_to_response: 'combined_credits',
        });

        const seen = new Set<string>();
        const credits: MediaItem[] = [];
        for (const r of data.combined_credits?.cast || []) {
          const mt = r.media_type === 'tv' ? 'tv' : r.media_type === 'movie' ? 'movie' : null;
          if (!mt) continue;
          const mapped = mapRawTmdbItem(r, mt);
          if (!includeAdult && mapped.isKidsSafe === false) continue;
          const k = `${mapped.mediaType}:${mapped.id}`;
          if (seen.has(k)) continue;
          seen.add(k);
          const char = typeof r.character === 'string' && r.character ? `as ${r.character}` : undefined;
          credits.push({ ...mapped, tagline: char });
        }

        credits.sort((a, b) => {
          const ya = Number(a.releaseYear) || 0;
          const yb = Number(b.releaseYear) || 0;
          if (yb !== ya) return yb - ya;
          return (b.voteCount || 0) - (a.voteCount || 0);
        });

        return {
          profile: {
            id: data.id,
            name: data.name || name,
            profilePath: data.profile_path || actor.profilePath || null,
            knownFor: data.known_for_department || actor.knownFor || 'Acting',
            biography: data.biography || undefined,
          },
          credits,
        };
      }
    } catch {
      // Fall through to free Wikidata + TVMaze + Wikipedia filmography
    }
  }

  // Free live mode (no TMDB key needed): combine Wikipedia + Wikidata (P161|P725) + TVMaze + Showcase
  let bio: string | undefined;
  let wikiPhoto: string | null = null;
  const collected: MediaItem[] = [];

  const wikiTask = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name)}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) return;
      const d = (await res.json()) as {
        extract?: string;
        description?: string;
        thumbnail?: { source?: string };
      };
      if (d.extract) bio = d.extract;
      if (d.thumbnail?.source) wikiPhoto = d.thumbnail.source;
    } catch {
      // Ignore error
    }
  })();

  const wikidataTask = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7500);
      const sr = await fetch(
        `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
          name
        )}&language=en&type=item&limit=5&format=json&origin=*`,
        { signal: controller.signal }
      );
      if (!sr.ok) {
        clearTimeout(timer);
        return;
      }
      const sData = (await sr.json()) as {
        search?: Array<{ id: string; label?: string; description?: string }>;
      };
      const candidates = (sData.search || []).filter((x) => {
        const desc = String(x.description || '').toLowerCase();
        return (
          desc.includes('actor') ||
          desc.includes('actress') ||
          desc.includes('voice') ||
          desc.includes('comedian') ||
          desc.includes('singer') ||
          desc.includes('filmmaker') ||
          desc.includes('director') ||
          sData.search?.[0]?.id === x.id
        );
      });
      const qid = candidates[0]?.id;
      if (!qid) {
        clearTimeout(timer);
        return;
      }

      const sparql = `SELECT DISTINCT ?work ?workLabel ?imdb ?year ?typeLabel WHERE {
        ?work (wdt:P161|wdt:P725) wd:${qid} .
        ?work rdfs:label ?workLabel .
        FILTER(LANG(?workLabel) = "en")
        OPTIONAL { ?work wdt:P345 ?imdb }
        OPTIONAL { ?work wdt:P577 ?date . BIND(YEAR(?date) AS ?year) }
        OPTIONAL { ?work wdt:P31 ?type . ?type rdfs:label ?typeLabel . FILTER(LANG(?typeLabel) = "en") }
      } LIMIT 140`;

      const spRes = await fetch(
        `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (!spRes.ok) return;
      const spJson = (await spRes.json()) as {
        results?: {
          bindings?: Array<{
            workLabel?: { value?: string };
            imdb?: { value?: string };
            year?: { value?: string };
            typeLabel?: { value?: string };
          }>;
        };
      };

      const seenWork = new Set<string>();
      for (const b of spJson.results?.bindings || []) {
        const title = String(b.workLabel?.value || '').trim();
        if (!title) continue;
        const imdb = String(b.imdb?.value || '').trim();
        const typeStr = String(b.typeLabel?.value || '').toLowerCase();
        const isAnime = typeStr.includes('anime') || typeStr.includes('animated');
        const isTv =
          typeStr.includes('series') ||
          typeStr.includes('television') ||
          typeStr.includes('season') ||
          typeStr.includes('anime') ||
          typeStr.includes('sitcom');
        const mediaType: MediaType = isTv ? 'tv' : 'movie';
        const dedupeKey = `${mediaType}:${imdb || title.toLowerCase()}`;
        if (seenWork.has(dedupeKey)) continue;
        seenWork.add(dedupeKey);

        const hasValidImdb = imdb.startsWith('tt');
        const genres = isAnime
          ? ['Animation', 'Anime']
          : [isTv ? 'TV Series' : 'Movie'];

        collected.push({
          id:
            Number(imdb.replace(/\D/g, '')) ||
            Math.abs(title.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)),
          imdbId: hasValidImdb ? imdb : undefined,
          mediaType,
          title,
          overview: `${name} appeared in ${title}${b.year?.value ? ` (${b.year.value})` : ''}.`,
          genres,
          releaseYear: b.year?.value ? String(b.year.value).slice(0, 4) : '—',
          rating: 0,
          posterPath: hasValidImdb
            ? `https://images.metahub.space/poster/medium/${imdb}/img`
            : null,
          backdropPath: hasValidImdb
            ? `https://images.metahub.space/background/medium/${imdb}/img`
            : null,
          isKidsSafe: true,
          isDemoFallback: false,
        });
      }
    } catch {
      // Ignore Wikidata error
    }
  })();

  const tvMazeTask = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(
        `https://api.tvmaze.com/search/people?q=${encodeURIComponent(name)}`,
        { signal: controller.signal }
      );
      if (!res.ok) {
        clearTimeout(timer);
        return;
      }
      const rows = (await res.json()) as Array<{
        person?: { id?: number; name?: string; image?: { medium?: string; original?: string } };
      }>;
      const person =
        rows.find((r) => r.person?.name?.toLowerCase() === name.toLowerCase())?.person ||
        rows[0]?.person;
      if (!person?.id) {
        clearTimeout(timer);
        return;
      }
      if (!wikiPhoto && (person.image?.original || person.image?.medium)) {
        wikiPhoto = person.image.original || person.image.medium || null;
      }
      const [castRes, guestRes] = await Promise.all([
        fetch(`https://api.tvmaze.com/people/${person.id}/castcredits?embed=show`, {
          signal: controller.signal,
        }),
        fetch(`https://api.tvmaze.com/people/${person.id}/guestcastcredits?embed=show`, {
          signal: controller.signal,
        }).catch(() => null),
      ]);
      clearTimeout(timer);

      const parseTvCredits = async (resp: Response | null, roleTag: string) => {
        if (!resp || !resp.ok) return;
        const arr = (await resp.json()) as Array<{
          _embedded?: { show?: Record<string, unknown> };
        }>;
        for (const row of arr) {
          const s = row._embedded?.show;
          if (!s || !s.name) continue;
          const img = (s.image as { original?: string; medium?: string } | undefined);
          const imdb = (s.externals as { imdb?: string } | undefined)?.imdb;
          const rating = Number((s.rating as { average?: number } | undefined)?.average || 0);
          const premiered = typeof s.premiered === 'string' ? s.premiered.slice(0, 4) : '—';
          const genres = Array.isArray(s.genres) && s.genres.length > 0 ? (s.genres as string[]) : ['Series'];
          collected.push({
            id: Number(s.id) || 8500000,
            imdbId: typeof imdb === 'string' && imdb.startsWith('tt') ? imdb : undefined,
            mediaType: 'tv',
            title: String(s.name),
            tagline: roleTag,
            overview: stripHtmlTags(s.summary) || `${name} appeared in ${String(s.name)}.`,
            genres,
            releaseYear: premiered,
            rating: Number(rating.toFixed(1)),
            posterPath: img?.original || img?.medium || null,
            backdropPath: img?.original || img?.medium || null,
            isKidsSafe: true,
            isDemoFallback: false,
          });
        }
      };

      await Promise.all([
        parseTvCredits(castRes, 'Series Cast'),
        parseTvCredits(guestRes, 'Guest Appearance'),
      ]);
    } catch {
      // Ignore TVMaze error
    }
  })();

  await Promise.all([wikiTask, wikidataTask, tvMazeTask]);

  for (const m of DEMO_CATALOG) {
    if (kidsRestricted && m.isKidsSafe === false) continue;
    if (m.cast?.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      collected.push(m);
    }
  }

  const dedupedMap = new Map<string, MediaItem>();
  for (const item of collected) {
    const keyStr = `${item.mediaType}:${(item.imdbId || item.title.toLowerCase().replace(/[^a-z0-9]/g, ''))}`;
    const existing = dedupedMap.get(keyStr);
    if (!existing) {
      dedupedMap.set(keyStr, item);
    } else {
      dedupedMap.set(keyStr, {
        ...existing,
        imdbId: existing.imdbId || item.imdbId,
        posterPath: existing.posterPath || item.posterPath,
        backdropPath: existing.backdropPath || item.backdropPath,
        rating: existing.rating || item.rating,
        releaseYear: existing.releaseYear !== '—' ? existing.releaseYear : item.releaseYear,
        genres: existing.genres.length >= item.genres.length ? existing.genres : item.genres,
      });
    }
  }

  const finalCredits = Array.from(dedupedMap.values()).sort((a, b) => {
    const posterDiff = (b.posterPath ? 1 : 0) - (a.posterPath ? 1 : 0);
    if (posterDiff !== 0) return posterDiff;
    return (Number(b.releaseYear) || 0) - (Number(a.releaseYear) || 0);
  });

  return {
    profile: {
      id: actor.id,
      name,
      profilePath: actor.profilePath || wikiPhoto || null,
      knownFor: actor.knownFor || 'Film, TV & Animation Credits',
      biography: bio,
    },
    credits: finalCredits,
  };
}

async function searchCinemeta(
  query: string,
  filter: 'all' | 'movie' | 'tv' | 'person'
): Promise<{
  items: MediaItem[];
  people: Array<{ id: number; name: string; knownFor: string; profilePath: string | null }>;
}> {
  const q = query.trim();
  if (!q) return { items: [], people: [] };

  const items: MediaItem[] = [];
  const people: Array<{ id: number; name: string; knownFor: string; profilePath: string | null }> = [];

  const fetchType = async (stremioType: 'movie' | 'series', mediaType: MediaType) => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(
        `https://v3-cinemeta.strem.io/catalog/${stremioType}/top/search=${encodeURIComponent(q)}.json`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) return;
      const data = (await res.json()) as { metas?: Array<Record<string, unknown>> };
      for (const m of (data.metas || []).slice(0, 18)) {
        const imdbId = typeof m.id === 'string' ? m.id : '';
        const numericId = Number(imdbId.replace(/\D/g, '')) || Math.floor(Math.random() * 900000);
        const poster = typeof m.poster === 'string' ? m.poster : null;
        const bg = typeof m.background === 'string' ? m.background : poster;
        items.push({
          id: numericId,
          imdbId: imdbId.startsWith('tt') ? imdbId : undefined,
          mediaType,
          title: String(m.name || 'Untitled'),
          overview: String(m.description || `Stream & discover ${String(m.name || 'title')} on P9TV.`),
          genres: Array.isArray(m.genres) && m.genres.length > 0 ? (m.genres as string[]) : [mediaType === 'tv' ? 'Series' : 'Movie'],
          releaseYear: String(m.releaseInfo || '').slice(0, 4) || '—',
          rating: Number(m.imdbRating) || 0,
          posterPath: poster,
          backdropPath: bg,
          isKidsSafe: true,
          isDemoFallback: false,
        });
      }
    } catch {
      // Ignore network/CORS error
    }
  };

  const tasks: Promise<void>[] = [];
  if (filter === 'all' || filter === 'movie') tasks.push(fetchType('movie', 'movie'));
  if (filter === 'all' || filter === 'tv') tasks.push(fetchType('series', 'tv'));
  if (filter === 'all' || filter === 'person') {
    tasks.push(
      (async () => {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5500);
          const [tvRes, wdRes] = await Promise.all([
            fetch(`https://api.tvmaze.com/search/people?q=${encodeURIComponent(q)}`, {
              signal: controller.signal,
            }).catch(() => null),
            fetch(
              `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
                q
              )}&language=en&type=item&limit=8&format=json&origin=*`,
              { signal: controller.signal }
            ).catch(() => null),
          ]);
          clearTimeout(timer);

          const seenNames = new Set<string>();
          if (wdRes && wdRes.ok) {
            const wdJson = (await wdRes.json()) as {
              search?: Array<{ id: string; label?: string; description?: string }>;
            };
            for (const row of wdJson.search || []) {
              const desc = String(row.description || '').toLowerCase();
              const isEntertainmentPerson =
                desc.includes('actor') ||
                desc.includes('actress') ||
                desc.includes('voice') ||
                desc.includes('comedian') ||
                desc.includes('director') ||
                desc.includes('producer') ||
                desc.includes('filmmaker');
              if (!isEntertainmentPerson || !row.label) continue;
              const low = row.label.toLowerCase();
              if (seenNames.has(low)) continue;
              seenNames.add(low);
              people.push({
                id: 7000000 + people.length,
                name: row.label,
                knownFor: row.description || 'Actor / Creator',
                profilePath: null,
              });
            }
          }

          if (tvRes && tvRes.ok) {
            const arr = (await tvRes.json()) as Array<{ person?: Record<string, unknown> }>;
            for (const row of arr.slice(0, 9)) {
              const p = row.person;
              if (!p) continue;
              const pName = String(p.name || 'Unknown');
              const low = pName.toLowerCase();
              const img = (p.image as { medium?: string } | undefined)?.medium || null;
              const existingIdx = people.findIndex((x) => x.name.toLowerCase() === low);
              if (existingIdx >= 0) {
                if (!people[existingIdx].profilePath && img) {
                  people[existingIdx].profilePath = img;
                }
              } else {
                seenNames.add(low);
                people.push({
                  id: 8000000 + Number(p.id || 0),
                  name: pName,
                  knownFor: String(
                    (p.country as { name?: string } | undefined)?.name || 'Actor / Creator'
                  ),
                  profilePath: img,
                });
              }
            }
          }

          const enriched = await enrichCastPhotosViaWikipedia(
            people.map((p) => ({
              id: p.id,
              name: p.name,
              character: p.knownFor,
              profilePath: p.profilePath,
            }))
          );
          for (let i = 0; i < people.length; i++) {
            people[i].profilePath = enriched[i]?.profilePath || people[i].profilePath;
          }
        } catch {
          // Ignore network error
        }
      })()
    );
  }

  await Promise.all(tasks);
  return { items, people };
}

export const ALL_GENRES = [
  'All Genres',
  'Action',
  'Adventure',
  'Animation',
  'Anime',
  'Cartoon',
  'Comedy',
  'Crime',
  'Documentary',
  'Drama',
  'Family',
  'Fantasy',
  'History',
  'Horror',
  'Music',
  'Mystery',
  'Romance',
  'Sci-Fi',
  'Thriller',
  'War',
  'Western',
] as const;

const GENRE_NAME_TO_TMDB_ID: Record<string, number> = {
  Action: 28,
  Adventure: 12,
  Animation: 16,
  Anime: 16,
  Cartoon: 16,
  Comedy: 35,
  Crime: 80,
  Documentary: 99,
  Drama: 18,
  Family: 10751,
  Fantasy: 14,
  History: 36,
  Horror: 27,
  Music: 10402,
  Mystery: 9648,
  Romance: 10749,
  'Sci-Fi': 878,
  Thriller: 53,
  War: 10752,
  Western: 37,
};

async function discoverCinemetaCatalog(
  genre: string,
  filter: 'all' | 'movie' | 'tv' | 'person',
  page = 1
): Promise<{ items: MediaItem[]; hasMore: boolean }> {
  if (filter === 'person') return { items: [], hasMore: false };
  const hasGenre = Boolean(genre && genre !== 'All Genres');
  const cinemetaGenre =
    genre === 'Anime' || genre === 'Cartoon'
      ? 'Animation'
      : genre === 'Sci-Fi'
      ? 'Sci-Fi'
      : genre;

  const skip = Math.max(0, (page - 1) * 50);
  const items: MediaItem[] = [];
  let maxBatch = 0;

  const fetchOne = async (stremioType: 'movie' | 'series', mediaType: MediaType) => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7500);
      const extraParts: string[] = [];
      if (hasGenre) {
        extraParts.push(`genre=${encodeURIComponent(cinemetaGenre)}`);
      }
      if (skip > 0) {
        extraParts.push(`skip=${skip}`);
      }
      const url =
        extraParts.length > 0
          ? `https://v3-cinemeta.strem.io/catalog/${stremioType}/top/${extraParts.join('&')}.json`
          : `https://v3-cinemeta.strem.io/catalog/${stremioType}/top.json`;

      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return;
      const data = (await res.json()) as { metas?: Array<Record<string, unknown>> };
      const metas = data.metas || [];
      maxBatch = Math.max(maxBatch, metas.length);

      for (const m of metas.slice(0, 50)) {
        const imdbId = typeof m.id === 'string' ? m.id : '';
        const numericId = Number(imdbId.replace(/\D/g, '')) || Math.floor(Math.random() * 900000);
        const poster = typeof m.poster === 'string' ? m.poster : null;
        const bg = typeof m.background === 'string' ? m.background : poster;
        items.push({
          id: numericId,
          imdbId: imdbId.startsWith('tt') ? imdbId : undefined,
          mediaType,
          title: String(m.name || 'Untitled'),
          overview: String(m.description || `Discover ${String(m.name || 'title')} on P9TV.`),
          genres:
            Array.isArray(m.genres) && m.genres.length > 0
              ? (m.genres as string[])
              : hasGenre
              ? [genre]
              : [mediaType === 'tv' ? 'Series' : 'Movie'],
          releaseYear: String(m.releaseInfo || '').slice(0, 4) || '—',
          rating: Number(m.imdbRating) || 0,
          posterPath: poster,
          backdropPath: bg,
          isKidsSafe: true,
          isDemoFallback: false,
        });
      }
    } catch {
      // Ignore error
    }
  };

  const tasks: Promise<void>[] = [];
  if (filter === 'all' || filter === 'movie') tasks.push(fetchOne('movie', 'movie'));
  if (filter === 'all' || filter === 'tv') tasks.push(fetchOne('series', 'tv'));
  await Promise.all(tasks);
  return { items, hasMore: maxBatch >= 20 };
}

export async function searchCatalog(
  query: string,
  filter: 'all' | 'movie' | 'tv' | 'person',
  content: ContentDiscoverySettings,
  kidsRestricted: boolean,
  genre = 'All Genres',
  page = 1
): Promise<{
  items: MediaItem[];
  people: Array<{ id: number; name: string; knownFor: string; profilePath: string | null }>;
  usingLiveTmdb: boolean;
  hasMore: boolean;
}> {
  const q = query.trim();
  const key = content.tmdbApiKey.trim();
  const hasGenre = Boolean(genre && genre !== 'All Genres');

  const matchesGenre = (item: MediaItem) => {
    if (!hasGenre) return true;
    const gLower = genre.toLowerCase();
    return item.genres.some((g) => {
      const low = g.toLowerCase();
      if (low === gLower || low.includes(gLower)) return true;
      if ((gLower === 'anime' || gLower === 'cartoon') && low === 'animation') return true;
      if (gLower === 'sci-fi' && (low.includes('science') || low.includes('sci-fi'))) return true;
      return false;
    });
  };

  const searchLocal = () => {
    const lower = q.toLowerCase();
    const pool = kidsRestricted ? DEMO_CATALOG.filter((m) => m.isKidsSafe !== false) : DEMO_CATALOG;
    const matched = pool.filter((m) => {
      const textOk =
        !lower ||
        m.title.toLowerCase().includes(lower) ||
        m.genres.some((g) => g.toLowerCase().includes(lower)) ||
        m.cast?.some((c) => c.name.toLowerCase().includes(lower));
      return textOk && matchesGenre(m);
    });
    const items =
      filter === 'movie'
        ? matched.filter((m) => m.mediaType === 'movie')
        : filter === 'tv'
        ? matched.filter((m) => m.mediaType === 'tv')
        : filter === 'person'
        ? []
        : matched;
    return items;
  };

  if (!key) {
    const localItems = page === 1 ? searchLocal() : [];
    const remote = q
      ? page === 1
        ? { ...(await searchCinemeta(q, filter)), hasMore: false }
        : { items: [], people: [], hasMore: false }
      : { ...(await discoverCinemetaCatalog(genre, filter, page)), people: [] };

    const filteredRemote = remote.items.filter(matchesGenre);
    const seen = new Set<string>();
    const combined: MediaItem[] = [];
    for (const item of [...localItems, ...filteredRemote]) {
      const k = `${item.mediaType}:${item.title.toLowerCase()}`;
      if (!seen.has(k)) {
        seen.add(k);
        combined.push(item);
      }
    }
    return {
      items: combined,
      people: remote.people || [],
      usingLiveTmdb: false,
      hasMore: !q && remote.hasMore,
    };
  }

  if (!q) {
    try {
      const gid = hasGenre ? GENRE_NAME_TO_TMDB_ID[genre] : undefined;
      const lang = content.language || 'en-US';
      const [mRes, tvRes] = await Promise.all([
        filter === 'all' || filter === 'movie'
          ? tmdbFetch<{ results: Record<string, unknown>[]; total_pages?: number }>(
              '/discover/movie',
              key,
              {
                with_genres: gid,
                sort_by: 'popularity.desc',
                include_adult: content.includeAdultMetadata && !kidsRestricted,
                language: lang,
                page,
              }
            )
          : Promise.resolve({ results: [], total_pages: 1 }),
        filter === 'all' || filter === 'tv'
          ? tmdbFetch<{ results: Record<string, unknown>[]; total_pages?: number }>(
              '/discover/tv',
              key,
              {
                with_genres: gid,
                sort_by: 'popularity.desc',
                language: lang,
                page,
              }
            )
          : Promise.resolve({ results: [], total_pages: 1 }),
      ]);
      const items = [
        ...mRes.results.map((r) => mapRawTmdbItem(r, 'movie')),
        ...tvRes.results.map((r) => mapRawTmdbItem(r, 'tv')),
      ];
      const maxPages = Math.max(mRes.total_pages || 1, tvRes.total_pages || 1);
      return {
        items,
        people: [],
        usingLiveTmdb: true,
        hasMore: page < Math.min(maxPages, 500),
      };
    } catch {
      return {
        items: page === 1 ? searchLocal() : [],
        people: [],
        usingLiveTmdb: true,
        hasMore: false,
      };
    }
  }

  try {
    const endpoint =
      filter === 'movie'
        ? '/search/movie'
        : filter === 'tv'
        ? '/search/tv'
        : filter === 'person'
        ? '/search/person'
        : '/search/multi';

    const data = await tmdbFetch<{ results: Array<Record<string, unknown>>; total_pages?: number }>(
      endpoint,
      key,
      {
        query: q,
        include_adult: content.includeAdultMetadata && !kidsRestricted,
        language: content.language || 'en-US',
        page,
      }
    );

    const items: MediaItem[] = [];
    const people: Array<{ id: number; name: string; knownFor: string; profilePath: string | null }> = [];

    for (const r of data.results || []) {
      const mediaType = filter === 'movie' || filter === 'tv' ? filter : String(r.media_type || '');
      if (mediaType === 'person' || filter === 'person') {
        const kf = Array.isArray(r.known_for)
          ? (r.known_for as Array<Record<string, unknown>>)
              .map((k) => String(k.title || k.name || ''))
              .filter(Boolean)
              .slice(0, 2)
              .join(', ')
          : 'Actor / Creator';
        people.push({
          id: Number(r.id),
          name: String(r.name || 'Unknown'),
          knownFor: kf || String(r.known_for_department || 'Film & TV'),
          profilePath: typeof r.profile_path === 'string' ? r.profile_path : null,
        });
      } else if (mediaType === 'movie' || mediaType === 'tv') {
        const mapped = mapRawTmdbItem(r, mediaType as MediaType);
        if (matchesGenre(mapped)) {
          items.push(mapped);
        }
      }
    }

    return {
      items,
      people,
      usingLiveTmdb: true,
      hasMore: page < Math.min(data.total_pages || 1, 500),
    };
  } catch {
    const remote = page === 1 ? await searchCinemeta(q, filter) : { items: [], people: [] };
    return {
      items: [...(page === 1 ? searchLocal() : []), ...remote.items.filter(matchesGenre)],
      people: remote.people,
      usingLiveTmdb: false,
      hasMore: false,
    };
  }
}

export async function discoverByPlatform(
  platformId: string,
  tmdbProviderId: number,
  content: ContentDiscoverySettings,
  region: RegionCode,
  kidsRestricted: boolean
): Promise<{ movies: MediaItem[]; tv: MediaItem[]; usingLiveTmdb: boolean }> {
  const localPool = DEMO_CATALOG.filter(
    (m) => m.platformIds?.includes(platformId) && (!kidsRestricted || m.isKidsSafe !== false)
  );
  const localFallback = {
    movies: localPool.filter((m) => m.mediaType === 'movie'),
    tv: localPool.filter((m) => m.mediaType === 'tv'),
    usingLiveTmdb: false,
  };

  const key = content.tmdbApiKey.trim();
  if (!key) {
    return localFallback;
  }

  const lang = content.language || 'en-US';
  try {
    const fetchForRegion = async (watchRegion: string) =>
      Promise.all([
        tmdbFetch<{ results: Record<string, unknown>[] }>('/discover/movie', key, {
          with_watch_providers: tmdbProviderId,
          watch_region: watchRegion,
          sort_by: 'popularity.desc',
          include_adult: content.includeAdultMetadata && !kidsRestricted,
          language: lang,
        }),
        tmdbFetch<{ results: Record<string, unknown>[] }>('/discover/tv', key, {
          with_watch_providers: tmdbProviderId,
          watch_region: watchRegion,
          sort_by: 'popularity.desc',
          language: lang,
        }),
      ]);

    let [movRes, tvRes] = await fetchForRegion(region);
    if (movRes.results.length === 0 && tvRes.results.length === 0 && region !== 'US') {
      [movRes, tvRes] = await fetchForRegion('US');
    }

    const movies = movRes.results.map((r) => mapRawTmdbItem(r, 'movie'));
    const tv = tvRes.results.map((r) => mapRawTmdbItem(r, 'tv'));

    if (movies.length === 0 && tv.length === 0) {
      return localFallback;
    }

    return {
      movies: movies.length > 0 ? movies : localFallback.movies,
      tv: tv.length > 0 ? tv : localFallback.tv,
      usingLiveTmdb: true,
    };
  } catch {
    return localFallback;
  }
}

export async function discoverByCompany(
  companyId: string,
  tmdbCompanyId: number,
  content: ContentDiscoverySettings,
  kidsRestricted: boolean
): Promise<{ movies: MediaItem[]; tv: MediaItem[]; usingLiveTmdb: boolean }> {
  const localPool = DEMO_CATALOG.filter(
    (m) => m.companyIds?.includes(companyId) && (!kidsRestricted || m.isKidsSafe !== false)
  );
  const localFallback = {
    movies: localPool.filter((m) => m.mediaType === 'movie'),
    tv: localPool.filter((m) => m.mediaType === 'tv'),
    usingLiveTmdb: false,
  };

  const key = content.tmdbApiKey.trim();
  if (!key) {
    return localFallback;
  }

  const lang = content.language || 'en-US';
  try {
    const [movRes, tvRes] = await Promise.all([
      tmdbFetch<{ results: Record<string, unknown>[] }>('/discover/movie', key, {
        with_companies: tmdbCompanyId,
        sort_by: 'popularity.desc',
        include_adult: content.includeAdultMetadata && !kidsRestricted,
        language: lang,
      }),
      tmdbFetch<{ results: Record<string, unknown>[] }>('/discover/tv', key, {
        with_companies: tmdbCompanyId,
        sort_by: 'popularity.desc',
        language: lang,
      }),
    ]);

    const movies = movRes.results.map((r) => mapRawTmdbItem(r, 'movie'));
    const tv = tvRes.results.map((r) => mapRawTmdbItem(r, 'tv'));

    if (movies.length === 0 && tv.length === 0) {
      return localFallback;
    }

    return {
      movies: movies.length > 0 ? movies : localFallback.movies,
      tv: tv.length > 0 ? tv : localFallback.tv,
      usingLiveTmdb: true,
    };
  } catch {
    return localFallback;
  }
}
