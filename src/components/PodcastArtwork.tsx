import type { ArtworkTheme } from '../utils/jukeboxLogic';

interface PodcastArtworkProps {
  theme: ArtworkTheme;
  code: string;
  className?: string;
}

const THEME_PALETTES: Record<
  ArtworkTheme,
  { bg1: string; bg2: string; accent: string; secondary: string }
> = {
  medianoche: {
    bg1: '#1d0d1a',
    bg2: '#351026',
    accent: '#FF2E7E',
    secondary: '#FF9E2C',
  },
  vinilo: {
    bg1: '#1e1510',
    bg2: '#3b2416',
    accent: '#FF9E2C',
    secondary: '#F5EFE6',
  },
  orbital: {
    bg1: '#091c1e',
    bg2: '#103538',
    accent: '#2CE6C8',
    secondary: '#FF9E2C',
  },
  cafeteria: {
    bg1: '#1c101b',
    bg2: '#2d1b2e',
    accent: '#FF6B4A',
    secondary: '#2CE6C8',
  },
  drive: {
    bg1: '#0f1b24',
    bg2: '#172e3b',
    accent: '#2CE6C8',
    secondary: '#FF9E2C',
  },
};

export function PodcastArtwork({ theme, code, className = '' }: PodcastArtworkProps) {
  const p = THEME_PALETTES[theme] || THEME_PALETTES.medianoche;

  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{
        background: `linear-gradient(135deg, ${p.bg1} 0%, ${p.bg2} 100%)`,
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 120 120" className="h-full w-full block">
        <defs>
          <radialGradient id={`glow-${theme}-${code}`} cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor={p.accent} stopOpacity="0.35" />
            <stop offset="100%" stopColor={p.bg1} stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="120" height="120" fill={`url(#glow-${theme}-${code})`} />

        {/* Concentric retro broadcast rings */}
        <circle cx="60" cy="60" r="46" fill="none" stroke={p.secondary} strokeOpacity="0.18" strokeWidth="1" />
        <circle cx="60" cy="60" r="34" fill="none" stroke={p.accent} strokeOpacity="0.38" strokeWidth="1.5" />

        {theme === 'medianoche' && (
          <path
            d="M12 68 Q 30 34, 48 68 T 84 68 T 112 52"
            fill="none"
            stroke={p.accent}
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}
        {theme === 'vinilo' && (
          <>
            <circle cx="60" cy="60" r="22" fill="none" stroke={p.accent} strokeWidth="2.5" />
            <circle cx="60" cy="60" r="7" fill={p.secondary} />
          </>
        )}
        {theme === 'orbital' && (
          <>
            <ellipse
              cx="60"
              cy="60"
              rx="42"
              ry="16"
              transform="rotate(-24 60 60)"
              fill="none"
              stroke={p.accent}
              strokeWidth="2"
            />
            <circle cx="88" cy="46" r="4" fill={p.secondary} />
          </>
        )}
        {theme === 'cafeteria' && (
          <>
            <rect x="24" y="34" width="72" height="52" rx="6" fill="none" stroke={p.accent} strokeWidth="2.5" />
            <line x1="24" y1="50" x2="96" y2="50" stroke={p.secondary} strokeOpacity="0.5" strokeWidth="1.5" />
          </>
        )}
        {theme === 'drive' && (
          <path
            d="M60 28 L88 76 L72 76 L44 28 Z M32 76 L58 76 L50 90 L24 90 Z M44 28 L60 28 L34 74 L26 60 Z"
            fill={p.accent}
            fillOpacity="0.75"
          />
        )}

        <text
          x="60"
          y="108"
          textAnchor="middle"
          fill={p.secondary}
          fillOpacity="0.8"
          fontSize="11"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="600"
        >
          {code}
        </text>
      </svg>
    </div>
  );
}
