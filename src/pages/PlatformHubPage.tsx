import { useEffect, useState } from 'react';
import { ArrowLeft, Film, Globe, Tv } from 'lucide-react';
import { PlatformLogo } from '../components/BrandLogo';
import { PosterCard } from '../components/MediaCard';
import { useApp } from '../context/AppContext';
import { POPULAR_PLATFORMS } from '../data/platformsAndCompanies';
import { discoverByPlatform } from '../services/tmdb';
import type { MediaItem } from '../types';

export function PlatformHubPage({ platformId }: { platformId: string }) {
  const { account, goToTab, setView } = useApp();
  const platform = POPULAR_PLATFORMS.find((p) => p.id === platformId) || POPULAR_PLATFORMS[0];
  const [movies, setMovies] = useState<MediaItem[]>([]);
  const [tv, setTv] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!account) return;
    let cancelled = false;
    setLoading(true);
    discoverByPlatform(
      platform.id,
      platform.tmdbProviderId,
      account.settings.content,
      account.settings.account.regionCode,
      account.settings.account.kidsRestricted
    )
      .then((res) => {
        if (!cancelled) {
          setMovies(res.movies);
          setTv(res.tv);
          setLive(res.usingLiveTmdb);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [platform.id, platform.tmdbProviderId, account]);

  if (!account) return null;

  return (
    <div className="space-y-7">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => goToTab('home')}
          className="tv-focusable flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-[#171116] text-white hover:border-p9-accent"
          aria-label="Back to Home"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <div className="flex items-center gap-3">
            <PlatformLogo id={platform.id} className="h-10 w-14 rounded-xl" />
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">{platform.name} Hub</h1>
          </div>
          <p className="mt-1 flex items-center gap-2 text-xs sm:text-sm text-[#A1A1AA]">
            <Globe className="h-3.5 w-3.5 text-p9-accent" />
            {platform.tagline} • Region: {account.settings.account.regionCode} •{' '}
            {live ? 'Live TMDB Provider Catalog' : 'Hollywood Showcase'}
          </p>
        </div>
      </div>

      {/* Quick Platform Switcher */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {POPULAR_PLATFORMS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setView({ kind: 'platform', platformId: p.id })}
            className={`tv-focusable shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
              p.id === platform.id
                ? 'bg-p9-accent text-white'
                : 'border border-white/10 bg-[#171116] text-[#A1A1AA] hover:text-white'
            }`}
          >
            {p.name}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-[#A1A1AA]">Loading {platform.name} catalog...</p>
      ) : (
        <>
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-white">
              <Tv className="h-5 w-5 text-p9-accent" />
              <span>Series on {platform.name}</span>
            </h2>
            {tv.length > 0 ? (
              <div className="flex flex-wrap gap-4">
                {tv.map((item) => (
                  <PosterCard key={`plat-tv-${item.id}`} item={item} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#A1A1AA]">No series listed for this region.</p>
            )}
          </section>

          <section>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-white">
              <Film className="h-5 w-5 text-p9-accent" />
              <span>Movies on {platform.name}</span>
            </h2>
            {movies.length > 0 ? (
              <div className="flex flex-wrap gap-4">
                {movies.map((item) => (
                  <PosterCard key={`plat-m-${item.id}`} item={item} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#A1A1AA]">No movies listed for this region.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
