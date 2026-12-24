import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Info, Plus, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { MediaItem } from '../types';
import { MediaArtwork } from './MediaArtwork';

interface HeroCarouselProps {
  items: MediaItem[];
}

export function HeroCarousel({ items }: HeroCarouselProps) {
  const { openMediaDetails, isInMyList, toggleMyList, account, t } = useApp();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeItems = items.slice(0, 6);

  useEffect(() => {
    if (safeItems.length <= 1 || paused) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % safeItems.length);
    }, 7000);
    return () => clearInterval(timer);
  }, [safeItems.length, paused]);

  useEffect(() => {
    if (index >= safeItems.length) {
      setIndex(0);
    }
  }, [index, safeItems.length]);

  if (safeItems.length === 0) return null;

  const current = safeItems[index];
  const inList = isInMyList(current.id, current.mediaType);
  const showRatings = account?.settings.appearance.showRatingsOnCards ?? true;

  return (
    <section
      aria-label="Featured Recommendations"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="glass-panel relative overflow-hidden rounded-3xl"
    >
      <div className="relative h-[400px] sm:h-[430px] md:h-[470px] w-full">
        <MediaArtwork item={current} variant="backdrop" />

        {/* Cinematic gradient keeping widescreen backdrop bright & crisp */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#09090B]/95 via-[#09090B]/55 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-transparent to-transparent" />

        {/* Prev / Next arrows on desktop */}
        {safeItems.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev - 1 + safeItems.length) % safeItems.length)}
              aria-label="Previous featured title"
              className="tv-focusable hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#09090B]/70 text-white/80 hover:text-white hover:border-p9-accent"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev + 1) % safeItems.length)}
              aria-label="Next featured title"
              className="tv-focusable hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#09090B]/70 text-white/80 hover:text-white hover:border-p9-accent"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}

        {/* Content Overlay with Crisp Framed Poster */}
        <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-8 md:px-14 md:pb-10">
          <div className="flex items-end gap-5 sm:gap-7">
            {/* Crisp Visible Movie/Show Poster Card */}
            <button
              type="button"
              onClick={() => openMediaDetails(current)}
              className="tv-focusable hidden sm:block aspect-[2/3] w-32 md:w-40 shrink-0 overflow-hidden rounded-2xl border border-white/20 bg-[#09090B] shadow-2xl ring-1 ring-p9-accent/30 hover:border-p9-accent"
            >
              <MediaArtwork item={current} variant="poster" />
            </button>

            <div className="max-w-2xl min-w-0">
              <div className="mb-2.5 flex flex-wrap items-center gap-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-200">
                <span className="glass-pill rounded-md bg-p9-crimson/70 px-2 py-0.5 text-white border border-p9-accent/40">
                  {current.mediaType === 'tv' ? t('hero.series') : t('hero.movie')}
                </span>
                <span>{current.releaseYear}</span>
                <span>•</span>
                <span>{current.genres.slice(0, 2).join(' / ')}</span>
                {showRatings && current.rating > 0 && (
                  <>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 text-amber-300 font-bold">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      IMDb {current.rating.toFixed(1)}
                    </span>
                  </>
                )}
              </div>

              <h1 className="text-2xl sm:text-4xl md:text-5xl font-black uppercase tracking-tight text-white drop-shadow-md">
                {current.title}
              </h1>

              <p className="mt-2.5 line-clamp-2 sm:line-clamp-3 max-w-xl text-sm sm:text-base text-zinc-200/90 leading-relaxed drop-shadow">
                {current.overview}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => openMediaDetails(current)}
                  className="tv-focusable inline-flex items-center gap-2 rounded-xl bg-p9-accent px-5 py-2.5 text-sm font-bold text-white shadow-crimson-glow hover:brightness-110"
                >
                  <Info className="h-4 w-4" />
                  <span>{t('hero.viewDetails')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleMyList(current)}
                  className={`tv-focusable inline-flex items-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold backdrop-blur-md transition-colors ${
                    inList
                      ? 'border-p9-accent bg-p9-crimson/60 text-white'
                      : 'border-white/20 bg-white/10 text-white hover:border-p9-accent/60 hover:bg-white/15'
                  }`}
                >
                  {inList ? <Check className="h-4 w-4 text-p9-accent" /> : <Plus className="h-4 w-4" />}
                  <span>{inList ? t('hero.inMyList') : t('hero.myList')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Navigation Dots */}
          {safeItems.length > 1 && (
            <div className="mt-6 flex items-center justify-center gap-2">
              {safeItems.map((item, i) => (
                <button
                  key={`${item.mediaType}-${item.id}`}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Show featured slide ${i + 1}: ${item.title}`}
                  className={`tv-focusable h-2 rounded-full transition-all ${
                    i === index ? 'w-7 bg-p9-accent' : 'w-2 bg-white/30 hover:bg-white/60'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
