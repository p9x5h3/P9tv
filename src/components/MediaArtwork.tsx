import { useState } from 'react';
import { getTmdbBackdropUrl, getTmdbPosterUrl } from '../services/tmdb';
import type { MediaItem } from '../types';

interface MediaArtworkProps {
  item: Pick<MediaItem, 'title' | 'posterPath' | 'backdropPath' | 'posterTheme' | 'mediaType'>;
  variant: 'poster' | 'backdrop';
  className?: string;
}

export function MediaArtwork({ item, variant, className = '' }: MediaArtworkProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const imageUrl =
    variant === 'poster'
      ? getTmdbPosterUrl(item.posterPath, 'w500')
      : getTmdbBackdropUrl(item.backdropPath, 'w1280');

  if (imageUrl && !imgFailed) {
    return (
      <img
        src={imageUrl}
        alt={item.title}
        loading="lazy"
        onError={() => setImgFailed(true)}
        className={`h-full w-full object-cover ${variant === 'backdrop' ? 'object-[50%_22%]' : 'object-center'} ${className}`}
      />
    );
  }

  const primary = item.posterTheme?.primary || '#E05268';
  const secondary = item.posterTheme?.secondary || '#2E0D1B';
  const motif = item.posterTheme?.motif || 'orbit';

  return (
    <div
      className={`relative h-full w-full overflow-hidden select-none ${className}`}
      style={{
        background: `radial-gradient(circle at ${variant === 'backdrop' ? '72% 35%' : '50% 30%'}, ${primary}55 0%, ${secondary} 48%, #09090B 100%)`,
      }}
    >
      {/* Atmospheric geometric cinema art */}
      <svg
        viewBox={variant === 'backdrop' ? '0 0 800 450' : '0 0 300 450'}
        className="absolute inset-0 h-full w-full opacity-80"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`grad-${item.title.replace(/\W+/g, '')}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={primary} stopOpacity="0.65" />
            <stop offset="100%" stopColor="#09090B" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        {motif === 'orbit' && (
          <>
            <circle cx={variant === 'backdrop' ? 560 : 150} cy={variant === 'backdrop' ? 200 : 170} r={variant === 'backdrop' ? 110 : 75} fill={primary} fillOpacity="0.28" />
            <ellipse
              cx={variant === 'backdrop' ? 560 : 150}
              cy={variant === 'backdrop' ? 200 : 170}
              rx={variant === 'backdrop' ? 220 : 130}
              ry={variant === 'backdrop' ? 52 : 34}
              transform={`rotate(-18 ${variant === 'backdrop' ? 560 : 150} ${variant === 'backdrop' ? 200 : 170})`}
              fill="none"
              stroke={primary}
              strokeOpacity="0.55"
              strokeWidth="2.5"
            />
          </>
        )}
        {motif === 'neon' && (
          <>
            <rect x="20%" y="25%" width="60%" height="55%" rx="12" fill="none" stroke={primary} strokeOpacity="0.35" strokeWidth="2" />
            <line x1="0" y1="72%" x2="100%" y2="55%" stroke={primary} strokeOpacity="0.4" strokeWidth="2" />
            <circle cx="70%" cy="35%" r="48" fill={primary} fillOpacity="0.25" />
          </>
        )}
        {motif === 'dune' && (
          <>
            <path d="M0 320 Q 180 230 420 310 T 800 280 L 800 450 L 0 450 Z" fill={primary} fillOpacity="0.24" />
            <circle cx="68%" cy="28%" r="54" fill={primary} fillOpacity="0.35" />
          </>
        )}
        {(motif === 'forest' || motif === 'ocean' || motif === 'noir' || motif === 'cyber' || motif === 'crimson') && (
          <>
            <circle cx="65%" cy="35%" r="95" fill={`url(#grad-${item.title.replace(/\W+/g, '')})`} />
            <path d="M0 360 L 220 260 L 440 340 L 800 220 L 800 450 L 0 450 Z" fill="#09090B" fillOpacity="0.45" />
          </>
        )}
      </svg>

      {variant === 'poster' && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/70 to-transparent p-3 pt-12">
          <p className="text-center text-sm font-extrabold tracking-wider uppercase text-white/95 drop-shadow">
            {item.title}
          </p>
        </div>
      )}
    </div>
  );
}
