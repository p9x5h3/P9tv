import { useEffect, useState } from 'react';
import { ArrowLeft, Building2, Film, Tv } from 'lucide-react';
import { CompanyLogo } from '../components/BrandLogo';
import { PosterCard } from '../components/MediaCard';
import { useApp } from '../context/AppContext';
import { POPULAR_COMPANIES } from '../data/platformsAndCompanies';
import { discoverByCompany } from '../services/tmdb';
import type { MediaItem } from '../types';

export function CompanyCatalogPage({ companyId }: { companyId: string }) {
  const { account, goToTab, setView } = useApp();
  const company = POPULAR_COMPANIES.find((c) => c.id === companyId) || POPULAR_COMPANIES[0];
  const [movies, setMovies] = useState<MediaItem[]>([]);
  const [tv, setTv] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!account) return;
    let cancelled = false;
    setLoading(true);
    discoverByCompany(
      company.id,
      company.tmdbCompanyId,
      account.settings.content,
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
  }, [company.id, company.tmdbCompanyId, account]);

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
            <CompanyLogo id={company.id} className="h-9 w-28" />
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">{company.name}</h1>
          </div>
          <p className="mt-1 flex items-center gap-2 text-xs sm:text-sm text-[#A1A1AA]">
            <Building2 className="h-3.5 w-3.5 text-p9-accent" />
            {company.tagline} • Est. {company.founded} •{' '}
            {live ? 'Live TMDB Studio Catalog' : 'Hollywood Showcase'}
          </p>
        </div>
      </div>

      {/* Quick Studio Switcher */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {POPULAR_COMPANIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setView({ kind: 'company', companyId: c.id })}
            className={`tv-focusable shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
              c.id === company.id
                ? 'bg-p9-accent text-white'
                : 'border border-white/10 bg-[#171116] text-[#A1A1AA] hover:text-white'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-[#A1A1AA]">Loading {company.name} catalog...</p>
      ) : (
        <>
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-white">
              <Film className="h-5 w-5 text-p9-accent" />
              <span>Feature Films</span>
            </h2>
            {movies.length > 0 ? (
              <div className="flex flex-wrap gap-4">
                {movies.map((item) => (
                  <PosterCard key={`comp-m-${item.id}`} item={item} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#A1A1AA]">No films found in current catalog.</p>
            )}
          </section>

          <section>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-white">
              <Tv className="h-5 w-5 text-p9-accent" />
              <span>Television Productions</span>
            </h2>
            {tv.length > 0 ? (
              <div className="flex flex-wrap gap-4">
                {tv.map((item) => (
                  <PosterCard key={`comp-tv-${item.id}`} item={item} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#A1A1AA]">No TV productions found in current catalog.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
