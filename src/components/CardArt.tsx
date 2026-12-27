import { memo, useEffect, useRef, useState } from 'react';
import type { CardDef } from '../data/cards';
import { ELEMENTS } from '../data/elements';
import { getPreloadedVideoSrc } from '../game/videoPreload';
import { resolveAssetUrl } from '../utils/assets';

interface CardArtProps {
  card: CardDef;
  className?: string;
  playVideo?: boolean;
  videoLoop?: boolean;
  videoOnly?: boolean;
  videoPathOverride?: string;
  videoCropTopOverride?: boolean;
  playbackRate?: number;
  onVideoReady?: () => void;
  onVideoEnd?: () => void;
}

/**
 * Renderiza a pintura gerada (quando disponível) com suporte opcional a vídeo
 * de animação de ação ou evolução em MP4, ou uma ilustração SVG autoral em camadas.
 */
export const CardArt = memo(function CardArt({
  card,
  className = '',
  playVideo = false,
  videoLoop = false,
  videoOnly = false,
  videoPathOverride,
  videoCropTopOverride,
  playbackRate = 1,
  onVideoReady,
  onVideoEnd
}: CardArtProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const readyNotifiedRef = useRef(false);
  const el = ELEMENTS[card.element];

  const activeVideoPath = videoPathOverride ?? card.videoPath;
  const activeCropTop = videoPathOverride !== undefined ? Boolean(videoCropTopOverride) : Boolean(card.videoCropTop);
  const showVideo = Boolean(playVideo && activeVideoPath && !videoFailed);
  const resolvedImgSrc = card.imagePath ? resolveAssetUrl(card.imagePath) : undefined;
  const resolvedVideoSrc = activeVideoPath ? resolveAssetUrl(getPreloadedVideoSrc(activeVideoPath)) : undefined;
  const cropCls = activeCropTop ? 'origin-bottom scale-[1.16]' : '';
  const showStaticImg = Boolean(resolvedImgSrc && !imgFailed && (!videoOnly || !showVideo));

  const notifyReady = () => {
    setVideoReady(true);
    if (!readyNotifiedRef.current) {
      readyNotifiedRef.current = true;
      onVideoReady?.();
    }
  };

  useEffect(() => {
    readyNotifiedRef.current = false;
    setVideoReady(false);
    setVideoFailed(false);
  }, [card.id, activeVideoPath, showVideo]);

  useEffect(() => {
    const v = videoRef.current;
    if (!showVideo || !v) return;
    v.playbackRate = playbackRate;
    const playPromise = v.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Ignore autoplay promise rejections on constrained browsers
      });
    }
  }, [showVideo, playbackRate, resolvedVideoSrc]);

  if (showStaticImg || showVideo) {
    return (
      <div className={`relative overflow-hidden bg-[#0E131D] ${className}`}>
        {showStaticImg && (
          <img
            src={resolvedImgSrc}
            alt={`Ilustração de ${card.name}`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
          />
        )}
        {showVideo && (
          <video
            ref={videoRef}
            src={resolvedVideoSrc}
            poster={videoOnly ? undefined : resolvedImgSrc}
            autoPlay
            muted
            playsInline
            loop={videoLoop}
            preload="auto"
            aria-label={`Animação de ação de ${card.name}`}
            onLoadedMetadata={(e) => {
              e.currentTarget.playbackRate = playbackRate;
            }}
            onLoadedData={(e) => {
              e.currentTarget.playbackRate = playbackRate;
              notifyReady();
            }}
            onCanPlay={(e) => {
              e.currentTarget.playbackRate = playbackRate;
              notifyReady();
            }}
            onPlaying={(e) => {
              e.currentTarget.playbackRate = playbackRate;
              notifyReady();
            }}
            onEnded={() => onVideoEnd?.()}
            onError={() => {
              setVideoFailed(true);
              if (!readyNotifiedRef.current) {
                readyNotifiedRef.current = true;
                onVideoReady?.();
              }
            }}
            className={`pointer-events-none absolute inset-0 h-full w-full object-cover ${cropCls} ${
              videoOnly
                ? 'opacity-100'
                : `transition-opacity duration-75 ${videoReady ? 'opacity-100' : 'opacity-0'}`
            }`}
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/15" />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      style={{
        background: `radial-gradient(circle at 50% 34%, ${el.color}38 0%, ${el.surface} 58%, #0C1018 100%)`
      }}
      aria-label={`Ilustração de ${card.name}`}
    >
      <svg viewBox="0 0 160 120" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id={`glow-${card.id}`} cx="50%" cy="44%" r="48%">
            <stop offset="0%" stopColor={el.color} stopOpacity="0.48" />
            <stop offset="100%" stopColor="#0C1018" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`metal-${card.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F3E2BA" />
            <stop offset="50%" stopColor={el.color} />
            <stop offset="100%" stopColor="#1A202D" />
          </linearGradient>
        </defs>

        <rect width="160" height="120" fill={`url(#glow-${card.id})`} />
        {/* Arcane geometric frame rings */}
        <circle cx="80" cy="60" r="46" fill="none" stroke="#D4A359" strokeOpacity="0.16" strokeWidth="0.7" />
        <circle cx="80" cy="60" r="36" fill="none" stroke={el.color} strokeOpacity="0.28" strokeWidth="0.9" strokeDasharray="3 3" />

        {renderMotif(card, el.color, `url(#metal-${card.id})`)}
      </svg>
    </div>
  );
});

function renderMotif(card: CardDef, color: string, metal: string) {
  switch (card.artVariant) {
    case 'ignis_fox':
    case 'ignis_sulffox':
      return (
        <g>
          <path d="M52 92 C40 62, 62 32, 82 28 C102 32, 124 62, 108 92 C95 80, 65 80, 52 92 Z" fill={color} fillOpacity="0.28" />
          <path d="M58 44 L70 58 L80 34 L90 58 L102 44 L98 78 L80 90 L62 78 Z" fill="#181214" stroke={metal} strokeWidth="2" />
          <path d="M80 42 C92 50, 94 68, 80 82 C66 68, 68 50, 80 42 Z" fill={color} />
          <circle cx="72" cy="62" r="2.2" fill="#FBE6B4" />
          <circle cx="88" cy="62" r="2.2" fill="#FBE6B4" />
          {card.stage === 2 && (
            <path d="M36 52 Q54 20 80 18 Q106 20 124 52" fill="none" stroke="#F4BC68" strokeWidth="1.5" strokeOpacity="0.75" />
          )}
        </g>
      );
    case 'ignis_tortoise':
    case 'ignis_colossus':
      return (
        <g>
          <polygon points="80,22 118,46 112,86 80,102 48,86 42,46" fill="#1B1615" stroke={metal} strokeWidth="2" />
          <polygon points="80,34 104,50 100,78 80,90 60,78 56,50" fill={color} fillOpacity="0.45" stroke="#F0BE73" strokeWidth="1.2" />
          <path d="M80 34 L80 90 M56 50 L104 78 M104 50 L56 78" stroke="#FBE6B4" strokeOpacity="0.55" strokeWidth="1.1" />
          <circle cx="80" cy="62" r={card.stage === 2 ? 12 : 8} fill={color} />
        </g>
      );
    case 'ignis_predator':
      return (
        <g>
          <path d="M34 86 L62 28 L80 48 L98 28 L126 86 L92 78 L80 98 L68 78 Z" fill="#1D1210" stroke={metal} strokeWidth="2" />
          <path d="M62 28 L76 66 L50 74 Z M98 28 L84 66 L110 74 Z" fill={color} fillOpacity="0.75" />
          <path d="M80 36 L88 60 L80 86 L72 60 Z" fill="#F6C873" />
          <circle cx="71" cy="54" r="2.2" fill="#FFF3D2" />
          <circle cx="89" cy="54" r="2.2" fill="#FFF3D2" />
        </g>
      );
    case 'ignis_guardian':
      return (
        <g>
          <path d="M80 18 L114 32 L110 72 L80 102 L50 72 L46 32 Z" fill="#1B1516" stroke={metal} strokeWidth="2.4" />
          <path d="M80 28 L104 39 L101 67 L80 90 L59 67 L56 39 Z" fill={color} fillOpacity="0.55" />
          <path d="M80 34 L90 58 L80 82 L70 58 Z" fill="#FBE09B" />
          <line x1="60" y1="54" x2="100" y2="54" stroke="#1B1516" strokeWidth="2" />
        </g>
      );
    case 'ignis_solar':
      return (
        <g>
          {Array.from({ length: 12 }).map((_, i) => {
            const angle = (i * Math.PI) / 6;
            const x1 = 80 + Math.cos(angle) * 24;
            const y1 = 58 + Math.sin(angle) * 24;
            const x2 = 80 + Math.cos(angle) * 44;
            const y2 = 58 + Math.sin(angle) * 44;
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#F6C873" strokeWidth="1.6" strokeOpacity="0.8" />;
          })}
          <circle cx="80" cy="58" r="20" fill={color} stroke="#FFF0C4" strokeWidth="1.8" />
          <path d="M80 34 L91 58 L80 82 L69 58 Z" fill="#FFF3D2" fillOpacity="0.85" />
        </g>
      );
    case 'nympha_dart':
    case 'nympha_spear':
      return (
        <g>
          <path d="M36 92 C58 70, 96 42, 124 24 C108 58, 86 84, 52 98 Z" fill="#102530" stroke={metal} strokeWidth="2" />
          <path d="M52 84 C74 64, 98 44, 122 26 C100 54, 78 74, 52 84 Z" fill={color} />
          <path d="M40 44 Q74 52 104 92" fill="none" stroke="#B7E4F4" strokeOpacity="0.55" strokeWidth="1.3" />
          <circle cx="96" cy="48" r="3" fill="#E8F8FF" />
        </g>
      );
    case 'nympha_sentinel':
    case 'nympha_oracle':
      return (
        <g>
          <circle cx="80" cy="58" r="28" fill="#112430" stroke={metal} strokeWidth="1.8" />
          <path d="M80 26 C98 44, 98 72, 80 90 C62 72, 62 44, 80 26 Z" fill={color} fillOpacity="0.6" stroke="#C6ECFA" strokeWidth="1.2" />
          <circle cx="80" cy="58" r="9" fill="#E8F8FF" />
          <path d="M42 78 Q80 62 118 78" fill="none" stroke="#8BD0E8" strokeWidth="1.4" strokeOpacity="0.65" />
        </g>
      );
    case 'nympha_abyssal':
      return (
        <g>
          <path d="M36 62 C52 24, 108 24, 124 62 C104 46, 56 46, 36 62 Z" fill="#0F2633" stroke={metal} strokeWidth="2" />
          <path d="M50 58 C66 86, 94 86, 110 58 C92 70, 68 70, 50 58 Z" fill={color} />
          <path d="M80 28 L88 60 L80 96 L72 60 Z" fill="#BFE9F7" fillOpacity="0.85" />
          <circle cx="67" cy="46" r="2.2" fill="#E8F8FF" />
          <circle cx="93" cy="46" r="2.2" fill="#E8F8FF" />
        </g>
      );
    case 'nympha_tide':
      return (
        <g>
          <path d="M30 82 Q55 34 80 60 T130 42 L130 100 L30 100 Z" fill={color} fillOpacity="0.38" />
          <path d="M38 72 Q62 28 86 58 T122 36" fill="none" stroke="#C8F0FF" strokeWidth="2.2" />
          <circle cx="80" cy="48" r="18" fill="#102530" stroke={metal} strokeWidth="2" />
          <circle cx="80" cy="48" r="8" fill="#9CE0F6" />
        </g>
      );
    case 'nympha_elder':
      return (
        <g>
          <path d="M80 18 C110 30, 122 64, 80 102 C38 64, 50 30, 80 18 Z" fill="#122836" stroke={metal} strokeWidth="2" />
          <circle cx="80" cy="48" r="16" fill="none" stroke="#C8F0FF" strokeWidth="1.5" />
          <path d="M80 30 L92 52 L80 76 L68 52 Z" fill={color} />
          <circle cx="80" cy="48" r="4" fill="#FFFFFF" />
          <path d="M48 92 Q80 76 112 92" fill="none" stroke="#D4A359" strokeWidth="1.2" strokeOpacity="0.7" />
        </g>
      );
    case 'spell_ember':
    case 'spell_forge':
      return (
        <g>
          <path d="M80 18 L94 58 L116 62 L88 74 L80 102 L72 74 L44 62 L66 58 Z" fill={color} stroke="#FCE2A8" strokeWidth="1.6" />
          <circle cx="80" cy="60" r="8" fill="#FFF3D2" />
        </g>
      );
    case 'spell_ash':
      return (
        <g>
          <circle cx="54" cy="42" r="5" fill={color} />
          <circle cx="84" cy="30" r="6" fill="#F4BC68" />
          <circle cx="108" cy="54" r="5" fill={color} />
          <circle cx="68" cy="76" r="4.5" fill="#F4BC68" />
          <circle cx="96" cy="84" r="5.5" fill={color} />
          <path d="M42 26 L62 60 M76 18 L92 54 M96 36 L114 72 M56 54 L76 92" stroke="#F6C873" strokeOpacity="0.55" strokeWidth="1.2" />
        </g>
      );
    case 'spell_dew':
    case 'spell_wall':
      return (
        <g>
          <path d="M80 22 C104 52, 108 78, 80 94 C52 78, 56 52, 80 22 Z" fill={color} fillOpacity="0.78" stroke="#D9F5FF" strokeWidth="1.8" />
          <path d="M72 48 C68 62, 70 72, 78 78" fill="none" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'spell_wisdom':
      return (
        <g>
          <polygon points="80,20 116,60 80,100 44,60" fill="none" stroke={metal} strokeWidth="2.2" />
          <polygon points="80,34 102,60 80,86 58,60" fill={color} fillOpacity="0.45" stroke="#DFD0F7" strokeWidth="1.2" />
          <circle cx="80" cy="60" r="8" fill="#F2ECFA" />
        </g>
      );
    default:
      // Relics (claw, blade, shield, coral, pearl, lens)
      return (
        <g>
          <rect x="52" y="32" width="56" height="56" rx="10" transform="rotate(45 80 60)" fill="#161C27" stroke={metal} strokeWidth="2.2" />
          <circle cx="80" cy="60" r="18" fill={color} fillOpacity="0.55" stroke="#F5E4BF" strokeWidth="1.4" />
          <path d="M80 34 L86 54 L106 60 L86 66 L80 86 L74 66 L54 60 L74 54 Z" fill="#F8EED8" fillOpacity="0.88" />
        </g>
      );
  }
}
