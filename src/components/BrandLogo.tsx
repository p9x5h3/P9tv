export function PlatformLogo({ id, className = 'h-11 w-14' }: { id: string; className?: string }) {
  switch (id) {
    case 'netflix':
      return (
        <svg viewBox="0 0 64 44" className={className} aria-hidden="true">
          <rect width="64" height="44" rx="10" fill="#14070A" />
          <path d="M21 35V9h5.5l11 16.5V9H43v26h-5.3L26.5 18.3V35H21z" fill="#E50914" />
        </svg>
      );
    case 'osn':
      return (
        <svg viewBox="0 0 64 44" className={className} aria-hidden="true">
          <rect width="64" height="44" rx="10" fill="#230711" />
          <text
            x="32"
            y="27"
            textAnchor="middle"
            fill="#FF1E56"
            fontFamily="system-ui, sans-serif"
            fontWeight="900"
            fontSize="16"
            letterSpacing="-0.5"
          >
            osn+
          </text>
        </svg>
      );
    case 'prime':
      return (
        <svg viewBox="0 0 64 44" className={className} aria-hidden="true">
          <rect width="64" height="44" rx="10" fill="#071926" />
          <text
            x="32"
            y="23"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="system-ui, sans-serif"
            fontWeight="800"
            fontSize="13"
          >
            prime
          </text>
          <path
            d="M16 28c10 6 22 6 31 0"
            fill="none"
            stroke="#00A8E1"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path d="M44 25.5l4 2.5-2.5 3.5" fill="none" stroke="#00A8E1" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'apple':
      return (
        <svg viewBox="0 0 64 44" className={className} aria-hidden="true">
          <rect width="64" height="44" rx="10" fill="#18181B" />
          <path
            d="M21 15c1.2-1.4 2-3.2 1.8-5-1.7.1-3.6 1.1-4.7 2.5-1 1.2-1.9 3.1-1.6 4.9 1.9.1 3.4-.9 4.5-2.4zm2.2 2.8c-2.5-.1-4.6 1.4-5.8 1.4-1.2 0-3-1.3-5-1.3-2.6 0-5 1.5-6.3 3.8-2.7 4.6-.7 11.4 1.9 15.1 1.3 1.8 2.8 3.9 4.8 3.8 1.9-.1 2.7-1.2 5-1.2 2.3 0 3 1.2 5 1.2 2.1 0 3.4-1.9 4.6-3.7 1.5-2.1 2.1-4.2 2.1-4.3-.1-.1-4-1.5-4.1-6.1-.1-3.8 3.1-5.6 3.3-5.7-1.8-2.6-4.5-2.9-5.5-3z"
            transform="translate(8 2) scale(0.75)"
            fill="#FFFFFF"
          />
          <text
            x="43"
            y="27"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="system-ui, sans-serif"
            fontWeight="800"
            fontSize="14"
          >
            tv+
          </text>
        </svg>
      );
    case 'hulu':
      return (
        <svg viewBox="0 0 64 44" className={className} aria-hidden="true">
          <rect width="64" height="44" rx="10" fill="#062216" />
          <text
            x="32"
            y="27"
            textAnchor="middle"
            fill="#1CE783"
            fontFamily="system-ui, sans-serif"
            fontWeight="900"
            fontSize="16"
          >
            hulu
          </text>
        </svg>
      );
    case 'disney':
      return (
        <svg viewBox="0 0 64 44" className={className} aria-hidden="true">
          <rect width="64" height="44" rx="10" fill="#08143B" />
          <path d="M12 18c12-10 30-10 40 0" fill="none" stroke="#38BDF8" strokeWidth="2.2" strokeLinecap="round" />
          <text
            x="32"
            y="30"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="Georgia, serif"
            fontWeight="700"
            fontSize="15"
          >
            Disney+
          </text>
        </svg>
      );
    case 'paramount':
      return (
        <svg viewBox="0 0 64 44" className={className} aria-hidden="true">
          <rect width="64" height="44" rx="10" fill="#07193B" />
          <path d="M16 32L32 10L48 32H16Z" fill="#0064FF" fillOpacity="0.9" />
          <path d="M25 32L32 20L39 32H25Z" fill="#FFFFFF" />
          <circle cx="32" cy="7" r="1.5" fill="#FFFFFF" />
          <circle cx="23" cy="11" r="1.2" fill="#FFFFFF" />
          <circle cx="41" cy="11" r="1.2" fill="#FFFFFF" />
        </svg>
      );
    case 'shahid':
    default:
      return (
        <svg viewBox="0 0 64 44" className={className} aria-hidden="true">
          <rect width="64" height="44" rx="10" fill="#06231C" />
          <circle cx="17" cy="22" r="5" fill="#00C896" />
          <text
            x="40"
            y="26"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="system-ui, sans-serif"
            fontWeight="800"
            fontSize="11"
          >
            SHAHID
          </text>
        </svg>
      );
  }
}

export function CompanyLogo({ id, className = 'h-10 w-24' }: { id: string; className?: string }) {
  switch (id) {
    case 'warner-bros':
      return (
        <svg viewBox="0 0 110 40" className={className} aria-hidden="true">
          <path d="M18 4h22v17c0 9-11 15-11 15s-11-6-11-15V4z" fill="#1D4ED8" stroke="#93C5FD" strokeWidth="1.5" />
          <text x="29" y="23" textAnchor="middle" fill="#FFFFFF" fontFamily="Georgia, serif" fontWeight="900" fontSize="11">WB</text>
          <text x="48" y="24" fill="#FFFFFF" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="10.5">WARNER</text>
        </svg>
      );
    case 'universal':
      return (
        <svg viewBox="0 0 110 40" className={className} aria-hidden="true">
          <circle cx="20" cy="20" r="13" fill="#0E7490" stroke="#67E8F9" strokeWidth="1.5" />
          <ellipse cx="20" cy="20" rx="16" ry="5" transform="rotate(-15 20 20)" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
          <text x="40" y="24" fill="#FFFFFF" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="10">UNIVERSAL</text>
        </svg>
      );
    case 'sony':
      return (
        <svg viewBox="0 0 110 40" className={className} aria-hidden="true">
          <text x="55" y="26" textAnchor="middle" fill="#FFFFFF" fontFamily="Georgia, serif" fontWeight="900" fontSize="18" letterSpacing="2">
            SONY
          </text>
        </svg>
      );
    case '20th-century':
      return (
        <svg viewBox="0 0 110 40" className={className} aria-hidden="true">
          <polygon points="10,34 24,8 28,8 18,34" fill="#F59E0B" fillOpacity="0.4" />
          <polygon points="88,34 74,8 70,8 80,34" fill="#F59E0B" fillOpacity="0.4" />
          <text x="55" y="25" textAnchor="middle" fill="#FBBF24" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="13">
            20TH CENTURY
          </text>
        </svg>
      );
    case 'marvel':
      return (
        <svg viewBox="0 0 110 40" className={className} aria-hidden="true">
          <rect x="8" y="6" width="94" height="28" rx="4" fill="#DC2626" />
          <text x="55" y="26" textAnchor="middle" fill="#FFFFFF" fontFamily="Impact, system-ui, sans-serif" fontWeight="900" fontSize="18" letterSpacing="1.5">
            MARVEL
          </text>
        </svg>
      );
    case 'pixar':
      return (
        <svg viewBox="0 0 110 40" className={className} aria-hidden="true">
          <circle cx="18" cy="14" r="5" fill="#38BDF8" />
          <path d="M18 19v13M13 32h10" stroke="#E4E4E7" strokeWidth="2.5" strokeLinecap="round" />
          <text x="64" y="26" textAnchor="middle" fill="#FFFFFF" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="15" letterSpacing="4">
            PIXAR
          </text>
        </svg>
      );
    case 'disney-studios':
      return (
        <svg viewBox="0 0 110 40" className={className} aria-hidden="true">
          <path d="M14 14c18-10 64-10 82 0" fill="none" stroke="#818CF8" strokeWidth="2" strokeLinecap="round" />
          <text x="55" y="28" textAnchor="middle" fill="#FFFFFF" fontFamily="Georgia, serif" fontWeight="700" fontSize="18">
            Disney
          </text>
        </svg>
      );
    case 'lionsgate':
      return (
        <svg viewBox="0 0 110 40" className={className} aria-hidden="true">
          <circle cx="18" cy="20" r="10" fill="none" stroke="#F97316" strokeWidth="2.5" strokeDasharray="4 2" />
          <text x="66" y="24" textAnchor="middle" fill="#F97316" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="12" letterSpacing="1">
            LIONSGATE
          </text>
        </svg>
      );
    case 'dreamworks':
    default:
      return (
        <svg viewBox="0 0 110 40" className={className} aria-hidden="true">
          <path d="M22 9a11 11 0 1 0 11 16 9 9 0 1 1-11-16z" fill="#10B981" />
          <text x="68" y="24" textAnchor="middle" fill="#FFFFFF" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="10.5" letterSpacing="0.5">
            DREAMWORKS
          </text>
        </svg>
      );
  }
}
