import { memo } from 'react';
import { EyeOff, Play, Shield, Swords, Zap } from 'lucide-react';
import type { CardDef } from '../data/cards';
import { getCardEffectIconMeta } from '../data/effectIcons';
import { ELEMENTS } from '../data/elements';
import { hasCardEvolutionVideo } from '../game/evolutionVideo';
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

  const sizeClass =
    size === 'board'
      ? fillHeight
        ? 'arcana-board-card w-full h-full max-h-[164px] sm:w-[168px] sm:h-full sm:max-h-[clamp(180px,26vh,240px)] lg:w-[206px] lg:max-h-[clamp(210px,29.5vh,290px)] xl:w-[220px] xl:max-h-[clamp(220px,30vh,300px)]'
        : 'arcana-board-card w-full h-[164px] sm:w-[168px] sm:h-[234px] lg:w-[206px] lg:h-[272px]'
      : size === 'detail'
        ? 'w-full max-w-[260px] h-[346px]'
        : size === 'grid'
          ? 'w-full h-[206px] sm:h-[218px]'
          : 'arcana-hand-card w-[126px] h-[176px] sm:w-[154px] sm:h-[214px] lg:w-[166px] lg:h-[224px]';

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

  // Elemental frame & shadow glow
  const frameShadow = selected
    ? `0 16px 34px rgba(0,0,0,0.72), 0 0 24px ${el.color}70, inset 0 0 0 1px rgba(255,240,200,0.55)`
    : canEvolve
      ? `0 0 26px rgba(244,200,106,0.58), 0 12px 26px rgba(0,0,0,0.65), inset 0 0 0 1px rgba(255,232,168,0.45)`
      : canAttack && !hasAttacked
        ? `0 0 20px ${el.color}55, 0 10px 24px rgba(0,0,0,0.62), inset 0 0 0 1px ${el.color}66`
        : size === 'hand' && playable
          ? `0 10px 22px rgba(0,0,0,0.62), 0 0 14px ${el.color}2e, inset 0 1px 0 rgba(255,232,184,0.28)`
          : '0 10px 24px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,232,184,0.16)';

  const frameBorderColor = selected
    ? '#F7D78C'
    : canEvolve
      ? '#F1C563'
      : canAttack && !hasAttacked
        ? el.color
        : playable
          ? `${el.color}96`
          : '#33312E';

  const liftClass = selected
    ? '-translate-y-3 scale-[1.03]'
    : size === 'hand' && playable
      ? 'hover:-translate-y-2 hover:scale-[1.02] active:scale-[0.98]'
      : playable
        ? 'hover:-translate-y-0.5 active:scale-[0.98]'
        : 'opacity-68 saturate-[0.72]';

  const className = `group relative flex flex-col overflow-hidden rounded-[10px] border-[1.5px] text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C87A] ${sizeClass} ${liftClass} ${hasAttacked ? 'opacity-72 saturate-70' : ''}`;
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
      style={{
        borderColor: frameBorderColor,
        boxShadow: frameShadow,
        background: `linear-gradient(180deg, ${el.surface} 0%, #101218 48%, #0C0E13 100%)`
      }}
    >
      {/* Inner beveled antique-brass card hairline */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[2px] z-20 rounded-[8px] border border-[#E7C682]/22"
      />

      {/* Forged brass corner filigree ticks */}
      <span aria-hidden="true" className="pointer-events-none absolute top-[3px] left-[3px] z-20 h-2 w-2 border-t border-l border-[#F4D38B]/60 rounded-tl-[5px]" />
      <span aria-hidden="true" className="pointer-events-none absolute top-[3px] right-[3px] z-20 h-2 w-2 border-t border-r border-[#F4D38B]/60 rounded-tr-[5px]" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-[3px] left-[3px] z-20 h-2 w-2 border-b border-l border-[#F4D38B]/45 rounded-bl-[5px]" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-[3px] right-[3px] z-20 h-2 w-2 border-b border-r border-[#F4D38B]/45 rounded-br-[5px]" />

      {/* Subtle diagonal specular foil sweep on rare/mythic/evolving cards */}
      {showFoil && !hasAttacked && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 -left-1/3 z-20 w-1/2 bg-gradient-to-r from-transparent via-[#FFF4D4]/26 to-transparent animate-foil-sheen"
        />
      )}

      {/* Top carved brass header: beveled cost medallion, stage & faceted element gem */}
      <div
        className="relative z-10 flex items-center justify-between px-1.5 sm:px-2 py-1 sm:py-1.5 shrink-0 border-b border-[#D8B474]/26"
        style={{
          background: `linear-gradient(180deg, rgba(28, 26, 23, 0.96) 0%, rgba(14, 15, 20, 0.96) 100%)`
        }}
      >
        <span
          className="flex h-5 w-5 sm:h-[22px] sm:w-[22px] items-center justify-center rounded-[5px] text-[10.5px] sm:text-[11.5px] font-mono font-bold tabular-nums text-[#1A1104] border border-[#FFE8A6]/80"
          style={{
            background: 'linear-gradient(160deg, #F8D989 0%, #D9A143 58%, #9E6E24 100%)',
            boxShadow: 'inset 0 1px 0 rgba(255,250,230,0.85), 0 1px 4px rgba(0,0,0,0.65)'
          }}
          title={`Custo de Energia: ${card.cost}`}
        >
          {card.cost}
        </span>

        <span className="font-display truncate text-[8.5px] sm:text-[10px] font-semibold tracking-[0.09em] text-[#DDD1B8] px-1">
          {card.stage ? (size === 'board' ? 'I'.repeat(card.stage) : `Est. ${'I'.repeat(card.stage)}`) : CATEGORY_LABEL[card.category]}
        </span>

        <span
          className="relative flex h-3 w-3 sm:h-3.5 sm:w-3.5 items-center justify-center rounded-full shrink-0 border border-[#FFF2CF]/45"
          style={{
            background: `radial-gradient(circle at 32% 30%, #FFFFFFCC 0%, ${el.color} 42%, #0B0D12 100%)`,
            boxShadow: `0 0 8px ${el.color}99`
          }}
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

        {/* Delicate inner frame shadow so artwork sits recessed inside brass border */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ boxShadow: 'inset 0 0 14px rgba(0,0,0,0.58)' }}
        />

        {(card.videoPath || hasCardEvolutionVideo(card)) && !playVideo && size !== 'board' && (
          <span
            aria-label={card.videoPath ? 'Carta com animação de ação' : 'Carta com animação de evolução'}
            title={card.videoPath ? 'Possui animação de ação' : 'Possui animação de evolução'}
            className={`pointer-events-none absolute top-1.5 left-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#090B10]/85 border ${
              card.videoPath
                ? 'text-[#F5D58E] border-[#E0B35E]/60'
                : 'text-[#CDB6FF] border-[#9E7DEB]/65'
            }`}
          >
            <Play className="h-2.5 w-2.5 fill-current ml-0.5" />
          </span>
        )}
        {hasShieldReady && size === 'board' && (
          <span
            aria-label="Casca Ancestral pronta (-1 dano)"
            title="Casca Ancestral pronta: reduz 1 do próximo dano neste turno"
            className="pointer-events-none absolute top-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#0B1E2C]/92 text-[#8ED6EE] border border-[#8ED6EE]/70 shadow-md"
          >
            <Shield className="h-2.5 w-2.5" />
          </span>
        )}
        {isEvolved && size === 'board' && (
          <span
            aria-label="Criatura evoluída"
            title="Criatura evoluída"
            className={`pointer-events-none absolute ${hasShieldReady ? 'top-7' : 'top-1.5'} left-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-[4px] bg-[#261B0A]/94 text-[#F8DB92] border border-[#E7B75F]/75 text-[9px] font-bold shadow-md`}
          >
            ▲
          </span>
        )}
        {canEvolve && (
          <div
            className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 py-0.5 text-[9px] sm:text-[10px] font-display font-bold tracking-[0.12em] uppercase text-[#FFF0C2] border-t border-[#F4C86A]/70"
            style={{ background: 'linear-gradient(90deg, rgba(24,16,6,0.9) 0%, rgba(56,38,10,0.96) 50%, rgba(24,16,6,0.9) 100%)' }}
          >
            <Zap className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-[#F6CC6B]" />
            Evoluir
          </div>
        )}
        {relicCount > 0 && (
          <div className="absolute top-1.5 right-1.5 rounded-[4px] bg-[#16120B]/92 px-1.5 py-0.5 text-[9px] font-mono font-bold tabular-nums text-[#F4D38B] border border-[#E7B75F]/55 shadow-md">
            +{relicCount}
          </div>
        )}
        {hiddenFromOpponent && size === 'board' && (
          <span
            aria-label="Oculta para o oponente"
            title="Oculta para o oponente — revela quando agir ou sofrer dano"
            className={`pointer-events-none absolute ${relicCount > 0 ? 'top-7' : 'top-1.5'} right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#0A0D14]/90 text-[#E5BD72] border border-[#D4A359]/60`}
          >
            <EyeOff className="h-2.5 w-2.5" />
          </span>
        )}
        {isDefeatedPreview && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#1A0507]/82 backdrop-blur-[1px]">
            <span className="rounded-md border border-[#FF948A]/85 bg-[#3D0D13]/96 px-3 py-0.5 font-display text-xs font-extrabold tracking-[0.2em] text-[#FFE8E5] shadow-[0_0_20px_rgba(242,80,72,0.55)]">
              KO
            </span>
            <span className="mt-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-[#FFC0B9]">
              Abatida
            </span>
          </div>
        )}
      </div>

      {/* Engraved Obsidian-Parchment Title & Effect Plate */}
      <div
        className={`relative flex flex-col justify-between px-1.5 sm:px-2.5 lg:px-3 border-t border-[#D8B474]/26 ${
          fillHeight ? 'shrink-0 py-1 sm:pt-2 sm:pb-2.5' : 'flex-1 min-h-0 pt-1.5 sm:pt-2 pb-1.5 sm:pb-2.5'
        }`}
        style={{
          background: `linear-gradient(180deg, ${el.surface}D9 0%, rgba(16, 17, 23, 0.98) 42%, rgba(11, 12, 16, 1) 100%)`
        }}
      >
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-1">
            <div className={`font-display truncate font-bold tracking-[0.04em] leading-tight text-[#F8F1E1] ${size === 'board' ? 'text-[10px] sm:text-[12px] lg:text-[13px]' : 'text-[10.5px] sm:text-[12px]'}`}>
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
          <div className={`arcana-card-desc mt-0.5 text-[9.5px] sm:text-[10px] lg:text-[10.5px] leading-snug text-[#C4BCB0] ${size === 'board' ? 'hidden sm:line-clamp-2' : 'line-clamp-2'}`}>
            {card.talentName ? `${card.talentName}: ${card.talentText}` : card.description}
          </div>
          {size === 'board' && card.talentName && (
            <div className="arcana-card-talent mt-0.5 flex items-center gap-0.5 truncate text-[9px] text-[#C4BCB0] sm:hidden">
              {effectMeta && <EffectGlyph icon={effectMeta.icon} className="h-2.5 w-2.5 shrink-0" color={effectMeta.color} />}
              <span className="truncate">{card.talentName}</span>
            </div>
          )}
        </div>

        {/* Bottom Forged Metal Stats Row */}
        {card.category === 'creature' ? (
          <div className="mt-1 shrink-0 flex items-center justify-between border-t border-[#D8B474]/22 pt-1 sm:pt-1.5 font-mono font-bold leading-none tabular-nums text-[11px] sm:text-[12.5px]">
            <span
              className={`flex items-center gap-0.5 sm:gap-1 ${isAttackBuffed ? 'text-[#F8DC8E]' : 'text-[#F4956E]'}`}
              title={isAttackBuffed ? `Ataque fortalecido: ${atk} (base ${card.attack})` : 'Ataque'}
            >
              <Swords className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              {atk}
              {isAttackBuffed && <span className="text-[8px] leading-none text-[#7FE0A1]">▲</span>}
            </span>
            <span className="hidden sm:inline text-[9.5px] font-sans font-medium tracking-wide text-[#A59C8C]">{el.name}</span>
            <span
              className={`flex items-center gap-0.5 sm:gap-1 ${
                isWounded ? 'text-[#F67A72]' : isDefBuffed ? 'text-[#7FE0A1]' : 'text-[#89D2EA]'
              }`}
              aria-label={maxDef !== undefined ? `Defesa ${def} de ${maxDef}` : `Defesa ${def}`}
              title={maxDef !== undefined ? `Defesa (DEF): ${def}/${maxDef}${isDefBuffed ? ` (base ${card.defense})` : ''}` : 'Defesa (DEF)'}
            >
              <Shield className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              {def}
              {maxDef !== undefined && maxDef !== def && (
                <span className="text-[8.5px] sm:text-[9px] text-[#9A9386]">/{maxDef}</span>
              )}
              {isDefBuffed && !isWounded && <span className="text-[8px] leading-none text-[#7FE0A1]">▲</span>}
            </span>
          </div>
        ) : (
          <div className="mt-1 shrink-0 flex items-center justify-between border-t border-[#D8B474]/22 pt-1 sm:pt-1.5 text-[9.5px] sm:text-[10px] leading-none text-[#B7AEA0]">
            <span>{el.name}</span>
            <span className="font-medium text-[#DCC9A3]">{CATEGORY_LABEL[card.category]}</span>
          </div>
        )}
      </div>
    </Root>
  );
});
