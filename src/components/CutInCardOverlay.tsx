import type { CSSProperties } from 'react';
import { ArrowRight, Shield, Sparkles, Swords, Zap } from 'lucide-react';
import type { CardDef } from '../data/cards';
import { getCardEffectIconMeta } from '../data/effectIcons';
import { ELEMENTS } from '../data/elements';
import { CardArt } from './CardArt';
import { CardView } from './CardView';
import { EffectGlyph } from './EffectGlyph';

export interface CutInPreviewMeta {
  effectiveAttack?: number;
  currentDef?: number;
  maxDef?: number;
  relicCount?: number;
  isAttackBuffed?: boolean;
  isDefBuffed?: boolean;
  isEvolved?: boolean;
  hasShieldReady?: boolean;
  summaryText?: string;
  summaryTone?: 'attack_out' | 'attack_in' | 'heal_in' | 'heal_out' | 'neutral';
  extraBadge?: string;
}

export interface CutInOverlayData {
  id: number;
  card: CardDef;
  label: string;
  color: string;
  meta?: CutInPreviewMeta;
  videoPathOverride?: string;
  videoCropTopOverride?: boolean;
  fromCard?: CardDef;
  isEvolution?: boolean;
  progressDurationMs?: number;
  playbackRateOverride?: number;
  maxDurationMsOverride?: number;
}

interface CutInCardOverlayProps {
  cutIn: CutInOverlayData;
  ready: boolean;
  playbackRate: number;
  onVideoReady: () => void;
  onSkip: () => void;
}

const SUMMARY_TONE_CLASS: Record<NonNullable<CutInPreviewMeta['summaryTone']>, string> = {
  attack_out: 'border-[#B8EEFF]/60 bg-[#0D2130]/92 text-[#E8F8FF]',
  attack_in: 'border-[#FF8A80]/70 bg-[#2E1115]/92 text-[#FFD6D2]',
  heal_in: 'border-[#62E8A2]/65 bg-[#0F2B1F]/92 text-[#C8FBE0]',
  heal_out: 'border-[#F6D06B]/65 bg-[#2B220E]/92 text-[#FFF0C2]',
  neutral: 'border-[#D4A359]/50 bg-[#141A26]/92 text-[#F3EFE6]'
};

export function CutInCardOverlay({
  cutIn,
  ready,
  playbackRate,
  onVideoReady,
  onSkip
}: CutInCardOverlayProps) {
  const { card, label, color, meta, fromCard, isEvolution } = cutIn;
  const el = ELEMENTS[card.element];
  const effectMeta = getCardEffectIconMeta(card);
  const atk = meta?.effectiveAttack ?? card.attack;
  const def = meta?.currentDef ?? card.defense;
  const maxDef = meta?.maxDef ?? card.defense;
  const isWounded = def !== undefined && maxDef !== undefined && def < maxDef;
  const summaryTone = meta?.summaryTone ?? 'neutral';
  const activeVideoPath = cutIn.videoPathOverride ?? card.videoPath;
  const hasVideo = Boolean(activeVideoPath);
  const stageBadge =
    isEvolution && fromCard?.stage && card.stage && fromCard.stage !== card.stage
      ? `Est. ${'I'.repeat(fromCard.stage)} → ${'I'.repeat(card.stage)}`
      : card.stage
        ? `Est. ${'I'.repeat(card.stage)}`
        : card.category === 'spell'
          ? 'Magia'
          : 'Relíquia';
  const frameBorderColor = isEvolution ? '#F4C86A' : `${color}C8`;
  const frameShadow = isEvolution
    ? `0 0 48px ${color}66, 0 0 26px rgba(244,200,106,0.45), 0 24px 52px rgba(0,0,0,0.88)`
    : `0 0 44px ${color}55, 0 22px 48px rgba(0,0,0,0.82)`;
  const progressStyle: CSSProperties | undefined =
    isEvolution && cutIn.progressDurationMs && cutIn.progressDurationMs > 0
      ? ({ '--banner-duration': `${Math.round(cutIn.progressDurationMs)}ms` } as CSSProperties)
      : undefined;

  return (
    <button
      key={cutIn.id}
      type="button"
      onClick={onSkip}
      aria-label={`Pular animação de ${card.name}`}
      data-testid="cutin-overlay"
      className={`fixed inset-0 z-45 flex items-center justify-center bg-black/62 px-3 sm:px-5 cursor-pointer transition-opacity duration-120 ${
        hasVideo && !ready ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {hasVideo ? (
        <div className="flex w-full max-w-[392px] sm:max-w-[580px] flex-col items-center gap-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-md border bg-[#0C1018]/92 px-3 py-0.5 font-display text-xs sm:text-sm font-bold tracking-[0.24em] uppercase shadow-lg backdrop-blur-sm"
              style={{
                color: isEvolution ? '#F7D788' : color,
                borderColor: isEvolution ? 'rgba(244,200,106,0.75)' : `${color}75`
              }}
            >
              {isEvolution && <Sparkles className="h-3.5 w-3.5 text-[#F4C86A]" />}
              {label}
            </span>
            {meta?.extraBadge && (
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] sm:text-[11px] font-bold tabular-nums ${SUMMARY_TONE_CLASS[summaryTone]}`}
              >
                {meta.extraBadge}
              </span>
            )}
          </div>

          <div
            className="relative w-full aspect-[4/3] overflow-hidden rounded-2xl border-2 bg-[#0B0E14] text-left"
            style={{
              borderColor: frameBorderColor,
              boxShadow: frameShadow
            }}
          >
            {/* Full-bleed action or evolution video */}
            <CardArt
              key={`${cutIn.id}-${activeVideoPath}`}
              card={card}
              className="h-full w-full"
              playVideo
              videoOnly
              videoPathOverride={cutIn.videoPathOverride}
              videoCropTopOverride={cutIn.videoCropTopOverride}
              playbackRate={playbackRate}
              onVideoReady={onVideoReady}
              onVideoEnd={onSkip}
            />

            {/* Top edge contrast scrim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/82 via-black/38 to-transparent"
            />

            {/* Bottom edge contrast scrim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/94 via-black/68 to-transparent"
            />

            {/* TOP-LEFT CORNER: Cost & Stage */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5">
              <span
                className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-md border border-[#FFF2CC]/50 bg-[#E7B75F] font-mono text-sm sm:text-base font-extrabold tabular-nums text-[#0B0E14] shadow-lg"
                title={`Custo ${card.cost}`}
              >
                {card.cost}
              </span>
              <div
                className={`rounded-md border px-2 py-1 text-[10px] sm:text-[11px] font-semibold tracking-wide backdrop-blur-sm ${
                  isEvolution
                    ? 'border-[#F4C86A]/60 bg-[#261D0D]/90 text-[#FFE8A8]'
                    : 'border-white/15 bg-[#0C1018]/85 text-[#E6DFD2]'
                }`}
              >
                {stageBadge}
                {meta?.isEvolved && !isEvolution ? ' ▲' : ''}
              </div>
              {meta?.hasShieldReady && (
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-[#7AD7F0]/60 bg-[#0D2130]/90 text-[#7AD7F0] shadow-md"
                  title="Casca Ancestral pronta (-1 dano)"
                >
                  <Shield className="h-3.5 w-3.5" />
                </span>
              )}
            </div>

            {/* TOP-RIGHT CORNER: Element & Relic Count */}
            <div className="pointer-events-none absolute top-2.5 right-2.5 flex items-center gap-1.5">
              {meta?.relicCount !== undefined && meta.relicCount > 0 && (
                <span className="flex items-center gap-0.5 rounded-md border border-[#E7B75F]/55 bg-[#241B0D]/90 px-1.5 py-1 font-mono text-[10px] font-bold text-[#F4D38B] tabular-nums">
                  <Zap className="h-3 w-3" />+{meta.relicCount}
                </span>
              )}
              <div
                className="flex items-center gap-1.5 rounded-md border bg-[#0C1018]/88 px-2 py-1 text-[10.5px] sm:text-[11px] font-semibold backdrop-blur-sm"
                style={{ borderColor: `${el.color}85`, color: el.color }}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: el.color }}
                />
                <span>{el.name}</span>
              </div>
            </div>

            {/* BOTTOM BAR: Name, Evolution Ribbon / Effect Icon Strip, Live ATK (left) & Live DEF (right) */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 px-3 pb-3 sm:px-4 sm:pb-3.5">
              {/* Bottom-Left: Live ATQ */}
              {card.category === 'creature' && atk !== undefined ? (
                <div
                  className={`flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 font-mono text-sm sm:text-base font-extrabold leading-none tabular-nums shadow-xl backdrop-blur-sm ${
                    meta?.isAttackBuffed || isEvolution
                      ? 'border-[#F4D38B]/80 bg-[#2C200D]/92 text-[#FFE8A3]'
                      : 'border-[#F08D69]/70 bg-[#28130F]/92 text-[#FFAD8E]'
                  }`}
                >
                  <Swords className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                  <span>{atk}</span>
                </div>
              ) : (
                <div className="w-2 shrink-0" />
              )}

              {/* Center: Evolution Transition Ribbon + Name + Effect Icon Badge + Combat Summary */}
              <div className="min-w-0 flex-1 flex flex-col items-center text-center gap-1">
                {isEvolution && fromCard && (
                  <div className="inline-flex max-w-full items-center gap-1 rounded-md border border-[#F4C86A]/45 bg-[#1B1426]/88 px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-[#F4E4BC] backdrop-blur-sm shadow-md">
                    <span className="truncate opacity-80">{fromCard.name}</span>
                    <ArrowRight className="h-3 w-3 shrink-0 text-[#F4C86A]" />
                    <span className="truncate text-[#FFE59B]">{card.name}</span>
                  </div>
                )}

                <div className="truncate max-w-full font-display text-lg sm:text-2xl font-bold leading-tight text-[#FAF4E8] drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
                  {card.name}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-1 max-w-full">
                  {effectMeta && (
                    <span
                      className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold backdrop-blur-sm shadow-md"
                      style={{
                        color: effectMeta.color,
                        backgroundColor: effectMeta.bg,
                        borderColor: effectMeta.border
                      }}
                    >
                      <EffectGlyph icon={effectMeta.icon} className="h-3 w-3 sm:h-3.5 sm:w-3.5" color={effectMeta.color} />
                      <span className="truncate max-w-[175px] sm:max-w-[230px]">
                        {card.talentName ? `${card.talentName} · ${effectMeta.shortLabel}` : effectMeta.shortLabel}
                      </span>
                    </span>
                  )}

                  {meta?.summaryText && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] sm:text-[11px] font-bold tabular-nums shadow-md backdrop-blur-sm ${SUMMARY_TONE_CLASS[summaryTone]}`}
                    >
                      {meta.summaryText}
                    </span>
                  )}
                </div>
              </div>

              {/* Bottom-Right: Live DEF */}
              {card.category === 'creature' && def !== undefined ? (
                <div
                  className={`flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 font-mono text-sm sm:text-base font-extrabold leading-none tabular-nums shadow-xl backdrop-blur-sm ${
                    isWounded
                      ? 'border-[#FF7D75]/80 bg-[#2C1114]/92 text-[#FFC7C2]'
                      : meta?.isDefBuffed || isEvolution
                        ? 'border-[#62E8A2]/75 bg-[#0F2A1F]/92 text-[#B8FAD6]'
                        : 'border-[#7AD7F0]/70 bg-[#0D2130]/92 text-[#BCEEFF]'
                  }`}
                >
                  <Shield className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                  <span>{def}</span>
                  {maxDef !== undefined && maxDef !== def && (
                    <span className="text-[10px] sm:text-xs opacity-75">/{maxDef}</span>
                  )}
                </div>
              ) : (
                <div className="w-2 shrink-0" />
              )}
            </div>

            {/* Subtle gold-to-arcane evolution progress bar */}
            {isEvolution && ready && progressStyle && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/45">
                <div
                  key={`evo-prog-${cutIn.id}`}
                  style={{
                    ...progressStyle,
                    background: `linear-gradient(90deg, #F4C86A 0%, ${color} 100%)`
                  }}
                  className="h-full w-full animate-banner-progress"
                />
              </div>
            )}
          </div>

          <span className="pointer-events-none fixed top-3 right-3 rounded-md border border-white/15 bg-black/75 px-2.5 py-1 text-[11px] font-medium text-[#E6DFD2]/90 tracking-wide">
            Toque para pular
          </span>
        </div>
      ) : (
        <div className="animate-cutin-zoom flex flex-col items-center gap-2.5 max-w-[92vw]">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span
              className="rounded-md border bg-[#0C1018]/92 px-3 py-0.5 font-display text-xs sm:text-sm font-bold tracking-[0.22em] uppercase shadow-lg backdrop-blur-sm"
              style={{ color, borderColor: `${color}80` }}
            >
              {label}
            </span>
            {meta?.extraBadge && (
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] sm:text-[11px] font-bold tabular-nums shadow-md ${SUMMARY_TONE_CLASS[summaryTone]}`}
              >
                {meta.extraBadge}
              </span>
            )}
          </div>
          <div
            className="relative rounded-2xl p-1.5 bg-[#090C12]/80 border"
            style={{
              borderColor: `${color}85`,
              boxShadow: `0 0 46px ${color}60, 0 22px 48px rgba(0,0,0,0.82)`
            }}
          >
            <CardView
              card={card}
              size="detail"
              foil
              asElement="div"
              effectiveAttack={atk}
              currentDef={def}
              maxDef={maxDef}
              isAttackBuffed={meta?.isAttackBuffed}
              isDefBuffed={meta?.isDefBuffed}
              isEvolved={meta?.isEvolved}
              relicCount={meta?.relicCount}
            />
            {cutIn.progressDurationMs && cutIn.progressDurationMs > 0 && (
              <div className="pointer-events-none absolute inset-x-1.5 bottom-1.5 h-1 overflow-hidden rounded-full bg-black/55">
                <div
                  key={`static-prog-${cutIn.id}`}
                  style={{
                    ['--banner-duration' as string]: `${Math.round(cutIn.progressDurationMs)}ms`,
                    background: `linear-gradient(90deg, #F4C86A 0%, ${color} 100%)`
                  }}
                  className="h-full w-full animate-banner-progress"
                />
              </div>
            )}
          </div>
          {meta?.summaryText && (
            <span
              className={`rounded-md border px-3 py-1 font-mono text-xs sm:text-sm font-bold tabular-nums shadow-lg ${SUMMARY_TONE_CLASS[summaryTone]}`}
            >
              {meta.summaryText}
            </span>
          )}
          <span className="pointer-events-none fixed top-3 right-3 rounded-md border border-white/15 bg-black/75 px-2.5 py-1 text-[11px] font-medium text-[#E6DFD2]/90 tracking-wide">
            Toque para pular
          </span>
        </div>
      )}
    </button>
  );
}
