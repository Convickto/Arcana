import { memo } from 'react';
import { EyeOff, Play, Shield, Swords, Zap } from 'lucide-react';
import type { CardDef } from '../data/cards';
import { getCardEffectIconMeta } from '../data/effectIcons';
import { ELEMENTS } from '../data/elements';
import { CardArt } from './CardArt';
import { EffectGlyph } from './EffectGlyph';

interface CardViewProps {
  card: CardDef;
  size?: 'hand' | 'board' | 'detail' | 'grid';
  currentDef?: number;
  maxDef?: number;
  effectiveAttack?: number;
  selected?: boolean;
  playable?: boolean;
  canEvolve?: boolean;
  canAttack?: boolean;
  hasAttacked?: boolean;
  relicCount?: number;
  isAttackBuffed?: boolean;
  isDefBuffed?: boolean;
  isEvolved?: boolean;
  hasShieldReady?: boolean;
  hiddenFromOpponent?: boolean;
  foil?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  asElement?: 'button' | 'div';
  fillHeight?: boolean;
  playVideo?: boolean;
  videoLoop?: boolean;
  playbackRate?: number;
  onVideoEnd?: () => void;
}

const CATEGORY_LABEL: Record<CardDef['category'], string> = {
  creature: 'Criatura',
  spell: 'Magia',
  relic: 'Relíquia'
};

export const CardView = memo(function CardView({
  card,
  size = 'hand',
  currentDef,
  maxDef,
  effectiveAttack,
  selected = false,
  playable = true,
  canEvolve = false,
  canAttack = false,
  hasAttacked = false,
  relicCount = 0,
  isAttackBuffed = false,
  isDefBuffed = false,
  isEvolved = false,
  hasShieldReady = false,
  hiddenFromOpponent = false,
  foil,
  onClick,
  ariaLabel,
  asElement = 'button',
  fillHeight = false,
  playVideo = false,
  videoLoop = false,
  playbackRate = 1,
  onVideoEnd
}: CardViewProps) {
  const el = ELEMENTS[card.element];
  const atk = effectiveAttack ?? card.attack;
  const def = currentDef ?? card.defense;
  const isWounded = currentDef !== undefined && maxDef !== undefined && currentDef < maxDef;
  const isDefeatedPreview = size === 'board' && card.category === 'creature' && currentDef !== undefined && currentDef <= 0;
  const effectMeta = getCardEffectIconMeta(card);
  const showFoil = foil ?? (card.rarity === 'rara' || card.rarity === 'mitica' || canEvolve);

  // Mobile-first dimensions:
  // - board fits 3 side-by-side effortlessly inside 360px-430px viewports AND scales comfortably on PC
  // - hand fits comfortably inside bottom thumb dock with smooth horizontal snap scroll
  // - grid fills 2-col mobile encyclopedia cleanly
  const sizeClass =
    size === 'board'
      ? fillHeight
        ? 'arcana-board-card w-full h-full max-h-[164px] sm:w-[168px] sm:h-full sm:max-h-[clamp(180px,26vh,240px)] lg:w-[202px] lg:max-h-[clamp(210px,29.5vh,290px)] xl:w-[216px] xl:max-h-[clamp(220px,30vh,300px)]'
        : 'arcana-board-card w-full h-[164px] sm:w-[168px] sm:h-[234px] lg:w-[202px] lg:h-[272px]'
      : size === 'detail'
        ? 'w-full max-w-[260px] h-[346px]'
        : size === 'grid'
          ? 'w-full h-[206px] sm:h-[218px]'
          : 'arcana-hand-card w-[126px] h-[176px] sm:w-[152px] sm:h-[214px] lg:w-[162px] lg:h-[222px]';

  const artHeight =
    fillHeight
      ? 'flex-1 min-h-[28px]'
      : size === 'detail'
        ? 'h-[168px] shrink-0'
        : size === 'board'
          ? 'h-[74px] sm:h-[96px] shrink-0'
          : size === 'grid'
            ? 'h-[86px] sm:h-[94px] shrink-0'
            : 'flex-1 min-h-[40px] max-h-[74px] sm:max-h-[90px]';

  const glowClass =
    canEvolve
      ? 'shadow-[0_0_20px_rgba(244,200,106,0.52),0_8px_20px_rgba(0,0,0,0.48)]'
      : canAttack && !hasAttacked
        ? 'shadow-[0_0_16px_rgba(240,141,105,0.42),0_8px_20px_rgba(0,0,0,0.48)]'
        : size === 'hand' && playable && !selected
          ? 'shadow-[0_0_10px_rgba(231,183,95,0.22),0_8px_18px_rgba(0,0,0,0.45)]'
          : 'shadow-[0_8px_20px_rgba(0,0,0,0.45)]';

  const borderStyle = selected
    ? 'border-[#F0C87A] ring-2 ring-[#F0C87A]/60 -translate-y-2 shadow-[0_12px_28px_rgba(240,200,122,0.28)]'
    : canEvolve
      ? 'border-[#E7B75F] active:scale-[0.97]'
      : canAttack && !hasAttacked
        ? 'border-[#F08D69]/90 active:scale-[0.97]'
        : playable
          ? 'border-[#3A4357] hover:border-[#D4A359]/80 active:scale-[0.97]'
          : 'border-[#252C3B] opacity-65';

  const className = `group relative flex flex-col overflow-hidden rounded-lg border bg-[#121722] text-left transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A359] ${sizeClass} ${borderStyle} ${glowClass} ${hasAttacked ? 'opacity-70 saturate-75' : ''}`;
  const Root = asElement;

  return (
    <Root
      {...(asElement === 'button'
        ? {
            type: 'button' as const,
            onClick,
            'aria-label': ariaLabel ?? `${card.name}, custo ${card.cost}`
          }
        : {})}
      className={className}
    >
      {/* Subtle diagonal specular foil sweep on rare/mythic/evolving cards */}
      {showFoil && !hasAttacked && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 -left-1/3 z-20 w-1/2 bg-gradient-to-r from-transparent via-[#FFF4D4]/30 to-transparent animate-foil-sheen"
        />
      )}

      {/* Top cost & stage strip */}
      <div className="relative z-10 flex items-center justify-between px-1.5 sm:px-2 py-1 sm:py-1.5 bg-[#0E131D]/95 border-b border-white/8 shrink-0">
        <span
          className="flex h-4.5 w-4.5 sm:h-5 sm:w-5 items-center justify-center rounded-sm text-[10px] sm:text-[11px] font-mono font-semibold tabular-nums text-[#0B0E14]"
          style={{ backgroundColor: '#E7B75F' }}
          title={`Custo de Energia: ${card.cost}`}
        >
          {card.cost}
        </span>
        <span className="truncate text-[9px] sm:text-[10px] font-medium tracking-wide text-[#C9C2B4] px-0.5">
          {card.stage ? (size === 'board' ? 'I'.repeat(card.stage) : `Est. ${'I'.repeat(card.stage)}`) : CATEGORY_LABEL[card.category]}
        </span>
        <span
          className="h-2.5 w-2.5 rounded-full shrink-0"
          style={{ backgroundColor: el.color }}
          title={el.name}
        />
      </div>

      {/* Art window */}
      <div className={`relative w-full overflow-hidden ${artHeight}`}>
        <CardArt
          card={card}
          className="h-full w-full"
          playVideo={playVideo}
          videoLoop={videoLoop}
          playbackRate={playbackRate}
          onVideoEnd={onVideoEnd}
        />
        {(card.videoPath || card.evolutionVideoPath) && !playVideo && size !== 'board' && (
          <span
            aria-label={card.videoPath ? 'Carta com animação de ação' : 'Carta com animação de evolução'}
            title={card.videoPath ? 'Possui animação de ação' : 'Possui animação de evolução'}
            className={`pointer-events-none absolute top-1 left-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#0B0E14]/82 border ${
              card.videoPath
                ? 'text-[#F4D38B] border-[#D4A359]/45'
                : 'text-[#C8B2FF] border-[#9B78E8]/60'
            }`}
          >
            <Play className="h-2.5 w-2.5 fill-current ml-0.5" />
          </span>
        )}
        {hasShieldReady && size === 'board' && (
          <span
            aria-label="Casca Ancestral pronta (-1 dano)"
            title="Casca Ancestral pronta: reduz 1 do próximo dano neste turno"
            className="pointer-events-none absolute top-1 left-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#0D1E2C]/90 text-[#89CDE2] border border-[#89CDE2]/55"
          >
            <Shield className="h-2.5 w-2.5" />
          </span>
        )}
        {isEvolved && size === 'board' && (
          <span
            aria-label="Criatura evoluída"
            title="Criatura evoluída"
            className={`pointer-events-none absolute ${hasShieldReady ? 'top-6' : 'top-1'} left-1 flex h-4 w-4 items-center justify-center rounded-sm bg-[#241B0D]/90 text-[#F4D38B] border border-[#E7B75F]/55 text-[8.5px] font-bold`}
          >
            ▲
          </span>
        )}
        {canEvolve && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-0.5 bg-[#14110A]/90 py-0.5 text-[9px] sm:text-[10px] font-semibold tracking-wide text-[#F4C86A] border-t border-[#E7B75F]/45">
            <Zap className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
            Evoluir
          </div>
        )}
        {relicCount > 0 && (
          <div className="absolute top-1 right-1 rounded bg-[#0E131D]/88 px-1 py-0.5 text-[9px] font-mono tabular-nums text-[#E7B75F] border border-[#E7B75F]/40">
            +{relicCount}
          </div>
        )}
        {hiddenFromOpponent && size === 'board' && (
          <span
            aria-label="Oculta para o oponente"
            title="Oculta para o oponente — revela quando agir ou sofrer dano"
            className={`pointer-events-none absolute ${relicCount > 0 ? 'top-6' : 'top-1'} right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#0B0E14]/88 text-[#D4A359] border border-[#D4A359]/45`}
          >
            <EyeOff className="h-2.5 w-2.5" />
          </span>
        )}
        {isDefeatedPreview && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#1A0608]/78 backdrop-blur-[1px]">
            <span className="rounded-md border border-[#FF8A80]/80 bg-[#3B0F14]/95 px-2.5 py-0.5 font-mono text-xs font-extrabold tracking-widest text-[#FFE4E1] shadow-lg">
              KO
            </span>
            <span className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-[#FFB8B1]">
              Abatida
            </span>
          </div>
        )}
      </div>

      {/* Card Title & Effect */}
      <div className={`flex flex-col justify-between px-1.5 sm:px-2.5 lg:px-3 bg-[#141A26] ${fillHeight ? 'shrink-0 py-1 sm:pt-2 sm:pb-2.5' : 'flex-1 min-h-0 pt-1.5 sm:pt-2 pb-1.5 sm:pb-2.5'}`}>
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-1">
            <div className={`font-display truncate font-semibold leading-tight text-[#F3EFE6] ${size === 'board' ? 'text-[10px] sm:text-[12px] lg:text-[13px]' : 'text-[10.5px] sm:text-[12px]'}`}>
              {card.name}
            </div>
            {effectMeta && size === 'board' && (
              <span
                title={card.talentName ? `${card.talentName}: ${effectMeta.shortLabel}` : effectMeta.shortLabel}
                className="hidden sm:inline-flex shrink-0 items-center justify-center rounded p-0.5 border"
                style={{
                  color: effectMeta.color,
                  backgroundColor: effectMeta.bg,
                  borderColor: effectMeta.border
                }}
              >
                <EffectGlyph icon={effectMeta.icon} className="h-3 w-3" color={effectMeta.color} />
              </span>
            )}
          </div>
          {/* Hide long prose inside compact mobile board cards to preserve crisp readability */}
          <div className={`arcana-card-desc mt-0.5 text-[9.5px] sm:text-[10px] lg:text-[10.5px] leading-snug text-[#B4AEA2] ${size === 'board' ? 'hidden sm:line-clamp-2' : 'line-clamp-2'}`}>
            {card.talentName ? `${card.talentName}: ${card.talentText}` : card.description}
          </div>
          {size === 'board' && card.talentName && (
            <div className="arcana-card-talent mt-0.5 flex items-center gap-0.5 truncate text-[9px] text-[#B4AEA2] sm:hidden">
              {effectMeta && <EffectGlyph icon={effectMeta.icon} className="h-2.5 w-2.5 shrink-0" color={effectMeta.color} />}
              <span className="truncate">{card.talentName}</span>
            </div>
          )}
        </div>

        {/* Bottom Stats Row (Creatures) */}
        {card.category === 'creature' ? (
          <div className={`mt-1 shrink-0 flex items-center justify-between border-t border-white/8 pt-1 sm:pt-1.5 font-mono font-semibold leading-none tabular-nums ${size === 'board' ? 'text-[11px] sm:text-[12px]' : 'text-[11px] sm:text-[12px]'}`}>
            <span
              className={`flex items-center gap-0.5 sm:gap-1 ${isAttackBuffed ? 'text-[#F4D38B]' : 'text-[#F08D69]'}`}
              title={isAttackBuffed ? `Ataque fortalecido: ${atk} (base ${card.attack})` : 'Ataque'}
            >
              <Swords className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              {atk}
              {isAttackBuffed && <span className="text-[8px] leading-none text-[#7FE0A1]">▲</span>}
            </span>
            <span className="hidden sm:inline text-[10px] font-sans font-normal text-[#8E96A6]">{el.name}</span>
            <span
              className={`flex items-center gap-0.5 sm:gap-1 ${
                isWounded ? 'text-[#F2746B]' : isDefBuffed ? 'text-[#7FE0A1]' : 'text-[#89CDE2]'
              }`}
              aria-label={maxDef !== undefined ? `Defesa ${def} de ${maxDef}` : `Defesa ${def}`}
              title={maxDef !== undefined ? `Defesa (DEF): ${def}/${maxDef}${isDefBuffed ? ` (base ${card.defense})` : ''}` : 'Defesa (DEF)'}
            >
              <Shield className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              {def}
              {maxDef !== undefined && maxDef !== def && (
                <span className="text-[8.5px] sm:text-[9px] text-[#8E96A6]">/{maxDef}</span>
              )}
              {isDefBuffed && !isWounded && <span className="text-[8px] leading-none text-[#7FE0A1]">▲</span>}
            </span>
          </div>
        ) : (
          <div className="mt-1 shrink-0 flex items-center justify-between border-t border-white/8 pt-1 sm:pt-1.5 text-[9.5px] sm:text-[10px] leading-none text-[#A8B0BE]">
            <span>{el.name}</span>
            <span>{CATEGORY_LABEL[card.category]}</span>
          </div>
        )}
      </div>
    </Root>
  );
});
