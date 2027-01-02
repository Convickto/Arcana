import { useEffect, useState, type PointerEvent } from 'react';
import { Shield, Swords, X, Zap } from 'lucide-react';
import type { CardDef } from '../data/cards';
import { ELEMENTS } from '../data/elements';
import { arcanaAudio } from '../game/audio';
import { describeCreatureStatuses, getAttackPreview } from '../game/combatPreview';
import { triggerHaptic } from '../game/haptics';
import type { FilteredBoardCreature } from '../shared/protocol';
import { CardView } from './CardView';

interface CardSpotlightProps {
  card: CardDef;
  label?: string;
  onClose: () => void;
  effectiveAttack?: number;
  currentDef?: number;
  maxDef?: number;
  creature?: FilteredBoardCreature;
  opposingCreature?: FilteredBoardCreature | null;
  opposingBoard?: (FilteredBoardCreature | null)[];
  attackerHandCount?: number;
}

const BADGE_CLASS = {
  buff: 'border-[#7FE0A1]/40 bg-[#12261E] text-[#9EF0BB]',
  temp: 'border-[#F4D38B]/45 bg-[#2A2211] text-[#FBE0A4]',
  debuff: 'border-[#F2746B]/45 bg-[#2C1416] text-[#FFB0A9]',
  shield: 'border-[#89CDE2]/45 bg-[#122532] text-[#AEE4F5]',
  evolve: 'border-[#E7B75F]/50 bg-[#261D0F] text-[#F4D38B]',
  neutral: 'border-white/15 bg-[#182030] text-[#C8C2B6]'
} as const;

/**
 * Close-up interativo de carta com animação Flip 3D + Zoom In,
 * inclinação tátil (3D tilt), reflexo holográfico (foil sheen) e
 * painel detalhado de status ativos quando a criatura está em campo.
 */
export function CardSpotlight({
  card,
  label,
  onClose,
  effectiveAttack,
  currentDef,
  maxDef,
  creature,
  opposingCreature,
  opposingBoard,
  attackerHandCount = 0
}: CardSpotlightProps) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sheenX: 50, sheenY: 50 });
  const el = ELEMENTS[card.element];

  const status = creature ? describeCreatureStatuses(creature, opposingCreature) : null;
  const preview = creature
    ? getAttackPreview(creature, opposingCreature ?? null, opposingBoard, attackerHandCount)
    : null;

  useEffect(() => {
    arcanaAudio.playZoomOpen();
    triggerHaptic('tap');
    return () => {
      arcanaAudio.playZoomClose();
    };
  }, []);

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 18,
      ry: (px - 0.5) * 20,
      sheenX: px * 100,
      sheenY: py * 100
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0, sheenX: 50, sheenY: 50 });

  return (
    <div
      className="fixed inset-0 z-[55] flex flex-col items-center justify-center overflow-y-auto bg-black/84 p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-label={`Close-up de ${card.name}`}
    >
      <div
        className="relative my-auto flex flex-col items-center gap-3.5 max-w-sm w-full"
        onClick={(e) => e.stopPropagation()}
      >
        {label && (
          <div
            className="text-xs font-display font-bold tracking-[0.2em] uppercase"
            style={{ color: el.color }}
          >
            {label}
          </div>
        )}

        {/* 3D Tilt + Flip Entrance + Specular Foil Sheen */}
        <div
          className="relative perspective-1000 w-full flex justify-center animate-spotlight-flip"
          onPointerMove={handlePointerMove}
          onPointerLeave={resetTilt}
        >
          <div
            className="relative rounded-xl transition-transform duration-150 ease-out"
            style={{
              transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`
            }}
          >
            <CardView
              card={card}
              size="detail"
              asElement="div"
              playVideo
              videoLoop
              effectiveAttack={effectiveAttack ?? status?.attackTotal}
              currentDef={currentDef ?? status?.defCurrent}
              maxDef={maxDef ?? status?.defMax}
              isAttackBuffed={status?.isAttackBuffed}
              isDefBuffed={status?.isDefBuffed}
              isEvolved={status?.hasEvolved}
              relicCount={creature?.relics.length}
            />
            {/* Dynamic foil sheen */}
            <div
              className="pointer-events-none absolute inset-0 rounded-lg mix-blend-screen opacity-45"
              style={{
                background: `radial-gradient(circle at ${tilt.sheenX}% ${tilt.sheenY}%, rgba(255,244,212,0.55) 0%, ${el.color}33 28%, transparent 62%)`
              }}
            />
          </div>
        </div>

        <div className="w-full rounded-xl border border-white/12 bg-[#111622]/96 px-4 py-3 space-y-2.5 text-left">
          <div className="text-center space-y-1">
            <div className="text-[11px] text-[#E7B75F] font-medium">
              {el.name} · {card.rarity.toUpperCase()}
              {card.archetypeRole ? ` · ${card.archetypeRole}` : ''}
            </div>
            <p className="text-xs leading-relaxed text-[#D4CEC2]">{card.description}</p>
          </div>

          {status && (
            <div
              data-testid="spotlight-status-panel"
              className="border-t border-white/10 pt-2.5 space-y-2 text-[11px]"
            >
              <div className="font-display text-[10.5px] font-semibold uppercase tracking-wider text-[#F4D38B]">
                Efeitos Ativos na Mesa
              </div>

              {/* Exact ATK / DEF Math */}
              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                <div className="rounded-lg border border-white/8 bg-[#0B0F18]/90 px-2.5 py-1.5">
                  <div className="flex items-center gap-1 text-[#F08D69] font-semibold">
                    <Swords className="h-3 w-3" />
                    ATQ {status.attackTotal}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#9BA3B4] font-sans">
                    Base {status.attackBase}
                    {status.attackPerm > 0 ? ` + ${status.attackPerm} perm.` : ''}
                    {status.attackTemp > 0 ? ` + ${status.attackTemp} turno` : ''}
                  </div>
                </div>
                <div className="rounded-lg border border-white/8 bg-[#0B0F18]/90 px-2.5 py-1.5">
                  <div className="flex items-center gap-1 text-[#89CDE2] font-semibold">
                    <Shield className="h-3 w-3" />
                    DEF {status.defCurrent}/{status.defMax}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#9BA3B4] font-sans">
                    Base {status.defBase}
                    {status.defPerm > 0 ? ` + ${status.defPerm} perm.` : ''}
                    {status.defTemp > 0 ? ` + ${status.defTemp} turno` : ''}
                    {status.damageTaken > 0 ? ` · -${status.damageTaken} dano` : ''}
                  </div>
                </div>
              </div>

              {/* Status Badges */}
              {status.badges.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {status.badges.map((b) => (
                    <span
                      key={b.label}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${BADGE_CLASS[b.tone]}`}
                    >
                      {b.label}
                    </span>
                  ))}
                </div>
              )}

              {/* Evolution lineage */}
              {status.evolutionChain.length > 1 && (
                <div className="flex items-center gap-1.5 text-[10.5px] text-[#E7D8B6]">
                  <Zap className="h-3 w-3 text-[#F4D38B] shrink-0" />
                  <span className="truncate">
                    Linha: {status.evolutionChain.map((e) => e.name).join(' → ')}
                  </span>
                </div>
              )}

              {/* Equipped relics */}
              {status.relicDetails.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-[#9BA3B4]">Relíquias equipadas</div>
                  {status.relicDetails.map((r, i) => (
                    <div
                      key={`${r.id}-${i}`}
                      className="flex items-center justify-between gap-2 rounded bg-[#181D2B] px-2 py-1 text-[10.5px]"
                    >
                      <span className="text-[#F3EFE6] truncate">{r.name}</span>
                      <span className="font-mono text-[#E7B75F] shrink-0">{r.summary}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Talent live status */}
              {status.talentNote && (
                <div className="rounded bg-[#141C2B] border border-white/8 px-2.5 py-1.5 text-[10.5px] text-[#C9D2E0]">
                  <span className="font-semibold text-[#F4D38B]">{card.talentName}: </span>
                  {status.talentNote}
                </div>
              )}

              {/* Live attack forecast */}
              {preview && (
                <div className="rounded-lg border border-[#D4A359]/35 bg-[#1B1711] px-2.5 py-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="font-semibold text-[#F4D38B]">Previsão de ataque</span>
                    <span className="font-mono font-bold text-[#F6F0E4]">{preview.shortLabel}</span>
                  </div>
                  {preview.triggers.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {preview.triggers.map((t) => (
                        <span
                          key={`${t.label}-${t.delta}`}
                          className="rounded bg-[#0B0E14]/80 px-1.5 py-0.5 text-[9.5px] text-[#D8CFC0]"
                        >
                          {t.label} ({t.delta})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border border-white/20 bg-[#182030] px-6 text-xs font-semibold text-[#F6F0E4] active:scale-[0.97]"
        >
          <X className="h-4 w-4" />
          Fechar
        </button>
      </div>
    </div>
  );
}
