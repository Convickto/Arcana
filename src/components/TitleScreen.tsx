import { useEffect } from 'react';
import { Cloud, History } from 'lucide-react';
import { CARD_CATALOG, HERO_ART } from '../data/cards';
import { VALID_HAND_SIZES, type HandSizeOption } from '../shared/protocol';
import { APP_VERSION } from '../shared/version';
import { resolveAssetUrl } from '../utils/assets';
import { BgmVolumeControl } from './BgmVolumeControl';
import { PWAInstallButton } from './PWAInstallButton';

export type AppScreen = 'title' | 'arena' | 'analysis' | 'simulator' | 'encyclopedia' | 'deckbuilder';

interface TitleScreenProps {
  discoveredCount: number;
  matchesWon: number;
  playerLevel: number;
  handSize: HandSizeOption;
  isCloudSignedIn: boolean;
  onOpenHistory: () => void;
  onHandSizeChange: (size: HandSizeOption) => void;
  onOpenLobby: () => void;
  onStartLocal: () => void;
  onNavigate: (screen: AppScreen) => void;
}

export function TitleScreen({
  discoveredCount,
  matchesWon,
  playerLevel,
  handSize,
  isCloudSignedIn,
  onOpenHistory,
  onHandSizeChange,
  onOpenLobby,
  onStartLocal,
  onNavigate
}: TitleScreenProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.closest('button, input, select, textarea, a, [role="dialog"]') || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onStartLocal();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onStartLocal]);

  return (
    <div className="relative min-h-[100dvh] w-full overflow-hidden bg-[#090B10] text-[#F5EFE3]">
      {/* Full-bleed responsive key art: 9:16 vertical on mobile, 16:9 widescreen on sm+/desktop */}
      <picture className="pointer-events-none absolute inset-0 h-full w-full">
        <source media="(min-width: 640px)" srcSet={resolveAssetUrl(HERO_ART.titleBgWebp)} type="image/webp" />
        <source media="(min-width: 640px)" srcSet={resolveAssetUrl(HERO_ART.titleBg)} />
        <img
          src={resolveAssetUrl(HERO_ART.titleBgMobile)}
          alt="Soberano Ignis-Sol e Leviatã Nympha-Real se enfrentando sob o eclipse de ARCANA"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-top sm:object-right"
        />
      </picture>
      {/* Balanced scrim: keeps Ignis-Sol & Nympha-Real luminous while ensuring crisp contrast for title and CTAs */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090C12] via-[#090C12]/68 via-[42%] to-[#090C12]/10 sm:bg-gradient-to-r sm:from-[#090C12]/92 sm:via-[#090C12]/58 sm:via-[46%] sm:to-transparent" />

      {/* Main Content — anchored toward bottom thumb zone on mobile, left calm third on desktop */}
      <div className="relative z-10 flex min-h-[100dvh] flex-col justify-between px-6 pt-safe pb-safe py-8 sm:px-14 lg:px-20">
        <div className="flex items-center justify-between gap-2 sm:gap-3 text-xs text-[#BEB7AA] sm:justify-end tabular-nums">
          <div className="flex items-center gap-2.5 sm:gap-3 whitespace-nowrap">
            <span className="font-mono text-[#F4D38B] font-semibold">Nv. {playerLevel}</span>
            <span>Vitórias: {matchesWon}</span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton />
            <BgmVolumeControl variant="popover" size="title" testIdPrefix="title-bgm" />
            <button
              type="button"
              data-testid="btn-open-history"
              onClick={onOpenHistory}
              aria-label={isCloudSignedIn ? 'Conta sincronizada e histórico de partidas' : 'Entrar com Google e ver histórico'}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0C1018]/80 px-2.5 text-[11px] font-medium text-[#E6DFD2] transition-colors hover:border-[#D4A359]/70 hover:text-[#F4D38B] whitespace-nowrap"
            >
              {isCloudSignedIn ? (
                <Cloud className="h-3.5 w-3.5 text-[#7FE0A1]" />
              ) : (
                <History className="h-3.5 w-3.5 text-[#D4A359]" />
              )}
              <span className="sm:hidden">{isCloudSignedIn ? 'Nuvem' : 'Conta'}</span>
              <span className="hidden sm:inline">{isCloudSignedIn ? 'Nuvem' : 'Conta / Histórico'}</span>
            </button>
          </div>
        </div>

        <div className="max-w-xl mt-auto sm:my-auto pb-4 sm:pb-0">
          {/* Bespoke inline SVG crest & title emblem */}
          <svg
            viewBox="0 0 480 102"
            className="w-full max-w-[330px] sm:max-w-[460px] h-auto overflow-visible drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]"
            role="img"
            aria-label="ARCANA"
          >
            <defs>
              <linearGradient id="arcana-brass" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#F4E2B8" />
                <stop offset="55%" stopColor="#D4A359" />
                <stop offset="100%" stopColor="#8C6429" />
              </linearGradient>
            </defs>
            <polygon points="28,12 46,38 28,64 10,38" fill="none" stroke="url(#arcana-brass)" strokeWidth="2.2" />
            <polygon points="28,22 38,38 28,54 18,38" fill="#D4A359" fillOpacity="0.22" stroke="#F4E2B8" strokeWidth="1" />
            <circle cx="28" cy="38" r="3.5" fill="#F4E2B8" />
            <line x1="58" y1="38" x2="82" y2="38" stroke="#D4A359" strokeWidth="1" strokeOpacity="0.65" />
            <text
              x="92"
              y="54"
              fill="#F8F0DC"
              fontFamily="Cinzel, Georgia, serif"
              fontSize="48"
              fontWeight="800"
              letterSpacing="7"
            >
              ARCANA
            </text>
            <text
              x="94"
              y="82"
              fill="#DAC9A6"
              fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
              fontSize="13.5"
              fontWeight="600"
              letterSpacing="3.4"
            >
              DESPERTE · EVOLUA · DOMINE
            </text>
          </svg>

          <p className="mt-4 max-w-md text-[14px] sm:text-[15px] leading-relaxed text-[#D4CEC2]">
            Sintonia de 6 Acordes Elementais em duelos 1v1 sob o eclipse. Evolua seus Ecos, proteja seu Núcleo e vença o Silêncio.
          </p>

          {/* Thumb-zone forged brass primary CTAs (>= 48px height on mobile) */}
          <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
            <button
              type="button"
              data-testid="btn-open-lobby"
              onClick={onOpenLobby}
              className="arcana-brass-cta relative overflow-hidden min-h-[48px] rounded-xl sm:rounded-lg border border-[#FFE4A0]/75 px-7 py-3 font-display text-sm font-bold tracking-[0.04em] transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5DCA8] whitespace-nowrap"
            >
              <span
                aria-hidden="true"
                className="arcana-btn-sheen pointer-events-none absolute inset-y-0 -left-1/3 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent"
              />
              <span className="relative z-10">
                Duelo Online <span className="font-sans font-bold tracking-normal">(1v1)</span>
              </span>
            </button>
            <button
              type="button"
              data-start="true"
              onClick={onStartLocal}
              className="arcana-iron-btn min-h-[48px] rounded-xl sm:rounded-lg border border-[#D8A756]/55 px-5 py-3 font-display text-sm font-bold tracking-[0.04em] text-[#F7DDA0] transition-colors hover:border-[#FFE19A] hover:text-[#FFF0C4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A359] whitespace-nowrap"
            >
              Vs Computador
            </button>
            <button
              type="button"
              onClick={() => onNavigate('analysis')}
              className="min-h-[48px] rounded-xl sm:rounded-lg border border-white/18 bg-[#101219]/75 px-5 py-3 text-sm font-medium text-[#E0D6C4] transition-colors hover:border-[#D8A756]/50 hover:text-[#F8F0DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A359] whitespace-nowrap"
            >
              Análise GDD 0.1
            </button>
          </div>

          {/* Hand size config strip (3, 4, or 5 cards refilled every turn) */}
          <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs text-[#C7BCAA]">
            <span className="font-medium text-[#D4CEC2]">Cartas na mão por turno:</span>
            <div
              role="group"
              aria-label="Tamanho da mão por turno"
              data-testid="title-hand-size-group"
              className="inline-flex rounded-lg border border-white/15 bg-[#0C1018]/85 p-0.5"
            >
              {VALID_HAND_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  data-testid={`title-hand-size-${sz}`}
                  onClick={() => onHandSizeChange(sz)}
                  className={`min-h-[30px] rounded-md px-2.5 font-mono text-xs font-semibold transition-colors ${
                    handSize === sz
                      ? 'bg-[#D4A359] text-[#0B0E14]'
                      : 'text-[#B8B0A0] hover:text-[#F6F0E4]'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          {/* Secondary mobile-friendly links (>= 44px touch height) */}
          <div className="mt-6 grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 sm:gap-x-6 sm:gap-y-2 border-t border-white/12 pt-4 text-xs sm:text-sm text-[#CFC8BB]">
            <button
              type="button"
              onClick={() => onNavigate('simulator')}
              className="min-h-[44px] flex items-center justify-center sm:justify-start rounded-lg sm:rounded-none border border-white/10 sm:border-0 bg-white/[0.03] sm:bg-transparent px-2 sm:px-0 hover:text-[#F4D9A0] transition-colors whitespace-nowrap"
            >
              Simulador
            </button>
            <button
              type="button"
              onClick={() => onNavigate('encyclopedia')}
              className="min-h-[44px] flex items-center justify-center sm:justify-start rounded-lg sm:rounded-none border border-white/10 sm:border-0 bg-white/[0.03] sm:bg-transparent px-2 sm:px-0 hover:text-[#F4D9A0] transition-colors whitespace-nowrap"
            >
              Cartas ({discoveredCount}/{CARD_CATALOG.length})
            </button>
            <button
              type="button"
              onClick={() => onNavigate('deckbuilder')}
              className="min-h-[44px] flex items-center justify-center sm:justify-start rounded-lg sm:rounded-none border border-white/10 sm:border-0 bg-white/[0.03] sm:bg-transparent px-2 sm:px-0 hover:text-[#F4D9A0] transition-colors whitespace-nowrap"
            >
              Deck Builder
            </button>
          </div>
        </div>

        {/* Bottom hint + version */}
        <footer className="flex flex-col sm:flex-row items-center justify-between gap-1 text-center sm:text-left text-xs text-[#9C968A]">
          <div>
            <span className="sm:hidden">Toque para invocar, evoluir e atacar</span>
            <span className="hidden sm:inline">Enter Iniciar · Esc Pausar · Clique para invocar, evoluir e atacar</span>
          </div>
          <span className="font-mono text-[11px] text-[#8E96A6] tabular-nums shrink-0" aria-label={`Versão ${APP_VERSION}`}>
            v{APP_VERSION}
          </span>
        </footer>
      </div>
    </div>
  );
}
