import { memo, useEffect, useRef } from 'react';
import { ArrowRight, Flame, Heart, Shield, Sparkles, Swords, Zap } from 'lucide-react';
import { HERO_ART } from '../data/cards';
import { resolveAssetUrl } from '../utils/assets';
import type { ActionCallout, CalloutTone } from '../game/combatPreview';
import { CardArt } from './CardArt';

interface ActionCalloutFeedProps {
  callout: ActionCallout | null;
  suppressed?: boolean;
}

const TONE_STYLE: Record<
  CalloutTone,
  {
    border: string;
    bg: string;
    accent: string;
    barBg: string;
    badgeBg: string;
    badgeText: string;
    glow: string;
  }
> = {
  damage: {
    border: 'border-[#F2746B]/80',
    bg: 'bg-[#170C10]/95',
    accent: '#FF8A80',
    barBg: 'bg-[#F2746B]',
    badgeBg: 'bg-[#3D1418] border-[#FF8A80]/65',
    badgeText: 'text-[#FFD4D0]',
    glow: 'shadow-[0_0_36px_rgba(242,116,107,0.3),0_18px_48px_rgba(0,0,0,0.78)]'
  },
  destroy: {
    border: 'border-[#FF8A80]/90',
    bg: 'bg-[#1E0B10]/96',
    accent: '#FF9E96',
    barBg: 'bg-[#FF6E64]',
    badgeBg: 'bg-[#52141B] border-[#FFA49C]/75',
    badgeText: 'text-[#FFE8E5]',
    glow: 'shadow-[0_0_44px_rgba(255,110,100,0.42),0_20px_54px_rgba(0,0,0,0.82)]'
  },
  buff: {
    border: 'border-[#7FE0A1]/75',
    bg: 'bg-[#0C1915]/95',
    accent: '#86E8A8',
    barBg: 'bg-[#7FE0A1]',
    badgeBg: 'bg-[#123326] border-[#7FE0A1]/60',
    badgeText: 'text-[#CEFBDF]',
    glow: 'shadow-[0_0_34px_rgba(127,224,161,0.28),0_18px_46px_rgba(0,0,0,0.76)]'
  },
  heal: {
    border: 'border-[#7FE0A1]/80',
    bg: 'bg-[#0B1918]/95',
    accent: '#82E6B5',
    barBg: 'bg-[#7FE0A1]',
    badgeBg: 'bg-[#12352C] border-[#7FE0A1]/65',
    badgeText: 'text-[#D0FCE4]',
    glow: 'shadow-[0_0_34px_rgba(127,224,161,0.3),0_18px_46px_rgba(0,0,0,0.76)]'
  },
  evolve: {
    border: 'border-[#F4D38B]/90',
    bg: 'bg-[#1A140B]/96',
    accent: '#F7D78E',
    barBg: 'bg-[#F4D38B]',
    badgeBg: 'bg-[#3D2E10] border-[#F7D78E]/70',
    badgeText: 'text-[#FFF0C4]',
    glow: 'shadow-[0_0_44px_rgba(244,211,139,0.38),0_20px_52px_rgba(0,0,0,0.8)]'
  },
  relic: {
    border: 'border-[#E7B75F]/80',
    bg: 'bg-[#18130C]/95',
    accent: '#F2C772',
    barBg: 'bg-[#E7B75F]',
    badgeBg: 'bg-[#362810] border-[#E7B75F]/65',
    badgeText: 'text-[#FCE5B2]',
    glow: 'shadow-[0_0_36px_rgba(231,183,95,0.3),0_18px_48px_rgba(0,0,0,0.76)]'
  },
  spell: {
    border: 'border-[#89CDE2]/80',
    bg: 'bg-[#0C1621]/95',
    accent: '#8FE0F7',
    barBg: 'bg-[#89CDE2]',
    badgeBg: 'bg-[#133045] border-[#89CDE2]/65',
    badgeText: 'text-[#D2F2FF]',
    glow: 'shadow-[0_0_38px_rgba(137,205,226,0.32),0_18px_48px_rgba(0,0,0,0.78)]'
  },
  shield: {
    border: 'border-[#89CDE2]/80',
    bg: 'bg-[#0D1620]/95',
    accent: '#8ED7F0',
    barBg: 'bg-[#89CDE2]',
    badgeBg: 'bg-[#152D40] border-[#89CDE2]/60',
    badgeText: 'text-[#CEEFFF]',
    glow: 'shadow-[0_0_32px_rgba(137,205,226,0.26),0_18px_46px_rgba(0,0,0,0.76)]'
  },
  summon: {
    border: 'border-[#D4A359]/75',
    bg: 'bg-[#10151F]/95',
    accent: '#F0C778',
    barBg: 'bg-[#D4A359]',
    badgeBg: 'bg-[#292013] border-[#D4A359]/60',
    badgeText: 'text-[#F8E0A8]',
    glow: 'shadow-[0_0_34px_rgba(212,163,89,0.28),0_18px_46px_rgba(0,0,0,0.76)]'
  }
};

function ToneIcon({ tone, color, className = 'h-4 w-4 shrink-0' }: { tone: CalloutTone; color: string; className?: string }) {
  switch (tone) {
    case 'damage':
    case 'destroy':
      return <Swords className={className} style={{ color }} />;
    case 'heal':
      return <Heart className={className} style={{ color }} />;
    case 'shield':
      return <Shield className={className} style={{ color }} />;
    case 'evolve':
      return <Zap className={className} style={{ color }} />;
    case 'spell':
      return <Sparkles className={className} style={{ color }} />;
    default:
      return <Flame className={className} style={{ color }} />;
  }
}

export const ActionCalloutFeed = memo(function ActionCalloutFeed({ callout, suppressed = false }: ActionCalloutFeedProps) {
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!callout || suppressed) return;
    const ms = `${callout.durationMs ?? 2600}ms`;
    bannerRef.current?.style.setProperty('--banner-duration', ms);
    barRef.current?.style.setProperty('--banner-duration', ms);
  }, [callout, suppressed]);

  if (!callout || suppressed) return null;

  const st = TONE_STYLE[callout.tone];
  const hasSteps = Boolean(callout.totalSteps && callout.totalSteps > 1 && callout.stepNumber);
  const hasEffects = Boolean(callout.effects && callout.effects.length > 0);
  const isDefenseReaction = Boolean(callout.targetRole && callout.targetRole.toLowerCase().includes('reação'));

  return (
    <div
      aria-live="assertive"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 top-[35%] sm:top-[38%] -translate-y-1/2 z-[41] flex justify-center px-3 sm:px-6"
    >
      <div
        ref={bannerRef}
        key={callout.id}
        data-testid="action-callout"
        className={`animate-center-banner relative flex w-full max-w-[430px] sm:max-w-[640px] items-center gap-2.5 sm:gap-4 overflow-hidden rounded-2xl border-2 backdrop-blur-md ${st.border} ${st.bg} px-3.5 py-2.5 sm:px-5 sm:py-3.5 ${st.glow}`}
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-80 ${st.barBg}`}
        />

        {/* Linked acting card + optional defending/reacting card */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {callout.showCardBack ? (
            <div className="flex flex-col items-center gap-0.5">
              <div className={`h-12 w-12 sm:h-15 sm:w-15 overflow-hidden rounded-xl border ${st.border} bg-[#090C12] shadow-lg`}>
                <img
                  src={resolveAssetUrl(HERO_ART.cardBack)}
                  alt="Carta oculta"
                  className="h-full w-full object-cover object-center"
                />
              </div>
              {callout.cardRole && (
                <span className="max-w-[64px] truncate rounded bg-[#090C12]/90 px-1 py-0.5 text-[8.5px] font-semibold uppercase tracking-wider text-[#E6DFD2] border border-white/10">
                  {callout.cardRole}
                </span>
              )}
            </div>
          ) : callout.card ? (
            <div className="flex flex-col items-center gap-0.5">
              <div className={`h-12 w-12 sm:h-15 sm:w-15 overflow-hidden rounded-xl border ${st.border} bg-[#090C12] shadow-lg`}>
                <CardArt card={callout.card} className="h-full w-full" />
              </div>
              {callout.cardRole && (
                <span className="max-w-[64px] truncate rounded bg-[#090C12]/90 px-1 py-0.5 text-[8.5px] font-semibold uppercase tracking-wider text-[#E6DFD2] border border-white/10">
                  {callout.cardRole}
                </span>
              )}
            </div>
          ) : (
            <div className={`flex h-12 w-12 sm:h-15 sm:w-15 items-center justify-center rounded-xl border ${st.border} bg-[#090C12]`}>
              <ToneIcon tone={callout.tone} color={st.accent} className="h-6 w-6 sm:h-7 sm:w-7" />
            </div>
          )}

          {(callout.targetCard || callout.showTargetCardBack) && (
            <>
              <div className="flex flex-col items-center justify-center px-0.5">
                {isDefenseReaction ? (
                  <Shield className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#89CDE2]" />
                ) : (
                  <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" style={{ color: st.accent }} />
                )}
              </div>
              <div className="flex flex-col items-center gap-0.5">
                <div
                  className={`h-12 w-12 sm:h-15 sm:w-15 overflow-hidden rounded-xl border ${
                    isDefenseReaction ? 'border-[#89CDE2]/80' : 'border-white/25'
                  } bg-[#090C12] shadow-lg`}
                >
                  {callout.showTargetCardBack || !callout.targetCard ? (
                    <img
                      src={resolveAssetUrl(HERO_ART.cardBack)}
                      alt="Carta oculta"
                      className="h-full w-full object-cover object-center"
                    />
                  ) : (
                    <CardArt card={callout.targetCard} className="h-full w-full" />
                  )}
                </div>
                {callout.targetRole && (
                  <span
                    className={`max-w-[74px] truncate rounded px-1 py-0.5 text-[8.5px] font-semibold uppercase tracking-wider border ${
                      isDefenseReaction
                        ? 'bg-[#102636] text-[#9EE3F8] border-[#89CDE2]/45'
                        : 'bg-[#090C12]/90 text-[#CFC8BB] border-white/10'
                    }`}
                  >
                    {callout.targetRole}
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* High-visibility readable action copy & passive logic */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <ToneIcon tone={callout.tone} color={st.accent} className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
            <span
              className="text-[10.5px] sm:text-xs font-bold uppercase tracking-[0.14em]"
              style={{ color: st.accent }}
            >
              {callout.tag}
            </span>
            {hasSteps && (
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] sm:text-[11px] font-bold leading-none tabular-nums ${st.badgeBg} ${st.badgeText}`}
              >
                {callout.stepNumber}/{callout.totalSteps}
              </span>
            )}
          </div>

          <div className="mt-0.5 truncate font-display text-sm sm:text-lg font-bold leading-tight text-[#FAF4E8] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
            {callout.title}
          </div>

          <div className="mt-0.5 line-clamp-3 text-[11.5px] sm:text-[13px] font-medium leading-snug text-[#E6DFD2]">
            {callout.detail}
          </div>

          {hasEffects && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {callout.effects!.map((eff, idx) => (
                <span
                  key={`${eff}-${idx}`}
                  className="rounded border border-white/15 bg-[#0A0E17]/90 px-1.5 py-0.5 text-[9.5px] sm:text-[10.5px] font-semibold text-[#F4D38B]"
                >
                  {eff}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Oversized tabular impact delta badge */}
        {callout.delta && (
          <div
            className={`shrink-0 rounded-xl border px-2.5 py-1.5 sm:px-3 sm:py-2 font-mono text-xs sm:text-lg font-extrabold leading-none tabular-nums whitespace-nowrap shadow-md ${st.badgeBg} ${st.badgeText}`}
          >
            {callout.delta}
          </div>
        )}

        {/* Bottom reading-window countdown bar */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/8">
          <div ref={barRef} className={`animate-banner-progress h-full w-full ${st.barBg} opacity-90`} />
        </div>
      </div>
    </div>
  );
});
