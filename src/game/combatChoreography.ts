import { CARD_MAP, type CardDef } from '../data/cards';
import { ELEMENTS, getElementalModifier } from '../data/elements';
import type { AnimationSpeed } from './persistence';
import type { ChainHit, GameState, Side } from './engine';
import { resolvePrimaryTargetSlot, type CalloutTone } from './combatPreview';

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CollisionVector {
  dx: number;
  dy: number;
  windupX: number;
  windupY: number;
  angleDeg: number;
  distance: number;
}

export interface ChoreographyTiming {
  windupMs: number;
  lungeMs: number;
  dashMs: number;
  reboundMs: number;
  returnMs: number;
  chainPauseMs: number;
  bannerActionMs: number;
  bannerImportantMs: number;
  bannerHitMs: number;
}

export interface AttackImpactStep {
  index: number;
  stepNumber: number;
  totalSteps: number;
  targetSide: Side;
  targetSlot: number | 'core';
  targetName: string;
  targetCard?: CardDef;
  cardRole?: string;
  targetRole?: string;
  effects: string[];
  damage: number;
  mitigated: number;
  killed: boolean;
  isChain: boolean;
  isCoreSplash: boolean;
  isDirectCore: boolean;
  tone: CalloutTone;
  bannerTag: string;
  bannerTitle: string;
  bannerDetail: string;
  bannerDelta: string;
  popupBadge: string;
  popupDetail?: string;
}

export interface AttackResultSummary {
  damageDealt: number;
  retaliation: number;
  mod: number;
  chainHits: ChainHit[];
  state: GameState;
}

export interface FlightTargetSpec {
  rect: RectLike;
  stopRatio: number;
  heavy?: boolean;
}

export interface ContinuousFlightTimeline {
  keyframes: Keyframe[];
  totalDurationMs: number;
  impactTimesMs: number[];
}

/**
 * Tempos fixos de leitura das legendas: independentes da velocidade das animações
 * para que o jogador sempre consiga ler cada ação, passiva e reação com calma.
 */
export const CALLOUT_READ_TIMING = {
  bannerActionMs: 1400,
  bannerImportantMs: 1750,
  bannerHitMs: 1200,
  actionCadenceMs: 360
} as const;

export const ENEMY_EFFECT_REVEAL_MIN_MS = 1400;

/**
 * Guaranteed minimum display duration before an enemy spell or relic resolves,
 * ensuring the player always sees which effect card the opponent used.
 */
export function getEnemyEffectRevealMs(speed: AnimationSpeed): number {
  switch (speed) {
    case 'normal':
      return 1750;
    case 'instantaneo':
      return 1100;
    case 'rapido':
    default:
      return ENEMY_EFFECT_REVEAL_MIN_MS;
  }
}

export function getSpellEffectSummary(card: CardDef | undefined): {
  summaryText: string;
  summaryTone: 'attack_in' | 'heal_out' | 'neutral';
} {
  switch (card?.spellEffect) {
    case 'direct_damage_2':
      return { summaryText: '-2 DEF / Vida', summaryTone: 'attack_in' };
    case 'aoe_ember_1':
      return { summaryText: '-1 DEF (Todas)', summaryTone: 'attack_in' };
    case 'buff_attack_2':
      return { summaryText: '+2 ATQ (Turno)', summaryTone: 'heal_out' };
    case 'heal_creature_3':
      return { summaryText: '+3 DEF (Cura)', summaryTone: 'heal_out' };
    case 'tide_shield_2':
      return { summaryText: '+2 Vida · +1 DEF', summaryTone: 'heal_out' };
    case 'cleanse_and_draw':
      return { summaryText: '+2 Cartas', summaryTone: 'neutral' };
    default:
      return { summaryText: 'Efeito de Magia', summaryTone: 'neutral' };
  }
}

const effectCatalogCache = new WeakMap<CardDef[], { spells: CardDef[]; relics: CardDef[] }>();

function getSortedEffectCandidates(catalog: CardDef[], isRelic: boolean): CardDef[] {
  let cached = effectCatalogCache.get(catalog);
  if (!cached) {
    cached = {
      spells: catalog.filter((c) => c.category === 'spell').sort((a, b) => b.name.length - a.name.length),
      relics: catalog.filter((c) => c.category === 'relic').sort((a, b) => b.name.length - a.name.length)
    };
    effectCatalogCache.set(catalog, cached);
  }
  return isRelic ? cached.relics : cached.spells;
}

/**
 * Matches an opponent log event (`spell`, `relic`, spell-triggered `heal`, or spell-triggered `draw`)
 * back to its exact spell/relic CardDef without leaking hidden board creatures.
 */
export function matchEnemyEffectCard(
  event: { kind: string; text: string; cardId?: string; relicId?: string },
  catalog: CardDef[]
): CardDef | null {
  const isRelicEvent = event.kind === 'relic';
  const isSpellEvent = event.kind === 'spell' || event.kind === 'heal' || event.kind === 'draw';
  if (!isRelicEvent && !isSpellEvent) return null;

  if (isRelicEvent && event.relicId) {
    return catalog.find((c) => c.id === event.relicId && c.category === 'relic') ?? null;
  }
  if (isSpellEvent) {
    if (event.relicId) return null;
    if (event.cardId) {
      return catalog.find((c) => c.id === event.cardId && c.category === 'spell') ?? null;
    }
  }

  const lower = event.text.toLowerCase();
  const candidates = getSortedEffectCandidates(catalog, isRelicEvent);
  return candidates.find((c) => lower.includes(c.name.toLowerCase())) ?? null;
}

export function getChoreographyTiming(speed: AnimationSpeed): ChoreographyTiming {
  switch (speed) {
    case 'instantaneo':
      return {
        windupMs: 0,
        lungeMs: 0,
        dashMs: 0,
        reboundMs: 0,
        returnMs: 0,
        chainPauseMs: 0,
        bannerActionMs: CALLOUT_READ_TIMING.bannerActionMs,
        bannerImportantMs: CALLOUT_READ_TIMING.bannerImportantMs,
        bannerHitMs: CALLOUT_READ_TIMING.bannerHitMs
      };
    case 'normal':
      return {
        windupMs: 190,
        lungeMs: 340,
        dashMs: 380,
        reboundMs: 190,
        returnMs: 380,
        chainPauseMs: 440,
        bannerActionMs: CALLOUT_READ_TIMING.bannerActionMs,
        bannerImportantMs: CALLOUT_READ_TIMING.bannerImportantMs,
        bannerHitMs: CALLOUT_READ_TIMING.bannerHitMs
      };
    case 'rapido':
    default:
      return {
        windupMs: 130,
        lungeMs: 240,
        dashMs: 270,
        reboundMs: 130,
        returnMs: 260,
        chainPauseMs: 280,
        bannerActionMs: CALLOUT_READ_TIMING.bannerActionMs,
        bannerImportantMs: CALLOUT_READ_TIMING.bannerImportantMs,
        bannerHitMs: CALLOUT_READ_TIMING.bannerHitMs
      };
  }
}

/**
 * Computes GPU translation vector from attacker card center to target card/core center.
 * Uses `impactStopRatio` (< 1.0) so the colliding card overlaps dramatically on impact
 * while keeping the struck target readable underneath/behind the sparks.
 */
export function computeCollisionVector(
  fromRect: RectLike,
  toRect: RectLike,
  impactStopRatio = 0.78
): CollisionVector {
  const fromCx = fromRect.left + fromRect.width / 2;
  const fromCy = fromRect.top + fromRect.height / 2;
  const toCx = toRect.left + toRect.width / 2;
  const toCy = toRect.top + toRect.height / 2;

  const rawDx = toCx - fromCx;
  const rawDy = toCy - fromCy;
  const distance = Math.hypot(rawDx, rawDy);

  if (distance < 1) {
    return { dx: 0, dy: 0, windupX: 0, windupY: 18, angleDeg: 0, distance: 0 };
  }

  const nx = rawDx / distance;
  const ny = rawDy / distance;

  // Dynamic tilt clamped for crisp card-physics readability
  const angleDeg = Math.max(-14, Math.min(14, (rawDx / Math.max(160, distance)) * 16));

  return {
    dx: Math.round(rawDx * impactStopRatio),
    dy: Math.round(rawDy * impactStopRatio),
    windupX: Math.round(-nx * 16),
    windupY: Math.round(-ny * 20),
    angleDeg: Number(angleDeg.toFixed(1)),
    distance: Math.round(distance)
  };
}

function fmtTransform(x: number, y: number, scale: number, rotDeg: number): string {
  return `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${rotDeg.toFixed(1)}deg)`;
}

/**
 * Builds a single unbroken compositor-thread WAAPI keyframe timeline across all
 * sequential collision targets (wind-up -> curved strike -> elastic ricochet sweep ->
 * next target -> sweeping return home). Zero JS pauses or dead freezes mid-flight.
 */
export function buildContinuousFlightTimeline(
  sourceRect: RectLike,
  targets: FlightTargetSpec[],
  speed: AnimationSpeed
): ContinuousFlightTimeline {
  const timing = getChoreographyTiming(speed);
  if (targets.length === 0 || timing.lungeMs <= 0) {
    return { keyframes: [], totalDurationMs: 0, impactTimesMs: [] };
  }

  interface Pose {
    t: number;
    x: number;
    y: number;
    s: number;
    r: number;
    easing?: string;
    isImpactFor?: number;
  }

  const vectors = targets.map((t) => computeCollisionVector(sourceRect, t.rect, t.stopRatio));
  const poses: Pose[] = [];
  let cursorMs = 0;

  // Start pose
  poses.push({ t: 0, x: 0, y: 0, s: 1, r: 0, easing: 'cubic-bezier(0.36, 0, 0.66, 1)' });

  // Smooth coiled wind-up opposite first target
  const v0 = vectors[0];
  cursorMs += timing.windupMs;
  poses.push({
    t: cursorMs,
    x: v0.windupX,
    y: v0.windupY,
    s: 1.07,
    r: -v0.angleDeg * 0.45,
    easing: 'cubic-bezier(0.16, 0.9, 0.3, 1)'
  });

  let prevX = v0.windupX;
  let prevY = v0.windupY;
  let prevR = -v0.angleDeg * 0.45;

  for (let i = 0; i < targets.length; i++) {
    const vec = vectors[i];
    const target = targets[i];
    const travelMs = i === 0 ? timing.lungeMs : timing.dashMs;

    // Add curved mid-air arc control point so dashes sweep smoothly rather than snapping linearly
    const segDx = vec.dx - prevX;
    const segDy = vec.dy - prevY;
    const segDist = Math.hypot(segDx, segDy);
    if (segDist > 24) {
      const nx = segDx / segDist;
      const ny = segDy / segDist;
      // Gentle lateral arc sway perpendicular to travel vector
      const arcSign = i === 0 ? (segDx >= 0 ? -1 : 1) : (i % 2 === 0 ? -1 : 1);
      const arcAmp = Math.min(28, segDist * 0.14) * arcSign;
      const midX = (prevX + vec.dx) * 0.48 - ny * arcAmp;
      const midY = (prevY + vec.dy) * 0.48 + nx * arcAmp;
      poses.push({
        t: cursorMs + Math.round(travelMs * 0.52),
        x: midX,
        y: midY,
        s: 1.11,
        r: prevR * 0.35 + vec.angleDeg * 0.65,
        easing: 'cubic-bezier(0.18, 0.88, 0.32, 1)'
      });
    }

    // Exact collision frame
    cursorMs += travelMs;
    const hitScale = target.heavy ? 1.18 : 1.14;
    poses.push({
      t: cursorMs,
      x: vec.dx,
      y: vec.dy,
      s: hitScale,
      r: vec.angleDeg,
      easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
      isImpactFor: i
    });

    // Clear visual beat on the struck target so the player reads damage, particles, and effects before the next jump
    const holdMs = targets.length > 1 ? timing.chainPauseMs : Math.round(timing.chainPauseMs * 0.6);
    if (holdMs > 0) {
      cursorMs += holdMs;
      poses.push({
        t: cursorMs,
        x: vec.dx,
        y: vec.dy,
        s: hitScale - 0.03,
        r: vec.angleDeg * 0.85,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)'
      });
    }

    // Brief elastic rebound along direction toward next target (or back toward home)
    const nextVec = vectors[i + 1];
    const reboundDx = nextVec ? nextVec.dx - vec.dx : -vec.dx;
    const reboundDy = nextVec ? nextVec.dy - vec.dy : -vec.dy;
    const reboundDist = Math.hypot(reboundDx, reboundDy) || 1;
    const pushBackX = vec.dx + (nextVec ? (reboundDx / reboundDist) * 18 - (vec.dx * 0.06) : -vec.dx * 0.11);
    const pushBackY = vec.dy + (nextVec ? (reboundDy / reboundDist) * 18 - (vec.dy * 0.06) : -vec.dy * 0.11);

    cursorMs += timing.reboundMs;
    poses.push({
      t: cursorMs,
      x: pushBackX,
      y: pushBackY,
      s: 1.07,
      r: vec.angleDeg * 0.4,
      easing: 'cubic-bezier(0.32, 0.08, 0.24, 1)'
    });

    prevX = pushBackX;
    prevY = pushBackY;
    prevR = vec.angleDeg * 0.4;
  }

  // Smooth curved return home with soft landing settle
  const retDx = -prevX;
  const retDy = -prevY;
  const retDist = Math.hypot(retDx, retDy);
  if (retDist > 24) {
    const nx = retDx / retDist;
    const ny = retDy / retDist;
    const arcAmp = Math.min(20, retDist * 0.1);
    poses.push({
      t: cursorMs + Math.round(timing.returnMs * 0.5),
      x: prevX * 0.45 - ny * arcAmp,
      y: prevY * 0.45 + nx * arcAmp,
      s: 1.03,
      r: prevR * 0.3,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)'
    });
  }

  cursorMs += timing.returnMs;
  poses.push({
    t: cursorMs,
    x: 0,
    y: 0,
    s: 1,
    r: 0
  });

  const totalDurationMs = Math.max(1, cursorMs);
  const impactTimesMs: number[] = [];
  const keyframes: Keyframe[] = poses.map((p, idx) => {
    if (p.isImpactFor !== undefined) {
      impactTimesMs[p.isImpactFor] = p.t;
    }
    const kf: Keyframe = {
      offset: idx === poses.length - 1 ? 1 : Number((p.t / totalDurationMs).toFixed(4)),
      transform: fmtTransform(p.x, p.y, p.s, p.r)
    };
    if (p.easing && idx < poses.length - 1) {
      kf.easing = p.easing;
    }
    return kf;
  });

  return { keyframes, totalDurationMs, impactTimesMs };
}

/**
 * Builds the ordered step-by-step collision choreography for any local attack.
 * Order mirrors combat resolution exactly:
 *   1. Direct Core strike (when lane is empty)
 *   OR
 *   1. Primary opposing defender
 *   2..N. Sequential flank hits (`chainHits` in cyclic order)
 *   N+1. Optional trailing `Pulso Solar` Core splash
 */
export function buildAttackSequence(params: {
  attackerSide: Side;
  attackerSlot: number;
  attackerCard?: CardDef;
  targetSlot?: number;
  prevGame: GameState;
  result: AttackResultSummary;
}): AttackImpactStep[] {
  const { attackerSide, attackerSlot, attackerCard, prevGame, result } = params;
  const defenderSide: Side = attackerSide === 'player' ? 'ai' : 'player';
  const requestedSlot = params.targetSlot ?? attackerSlot;
  const resolvedPrimarySlot = resolvePrimaryTargetSlot(prevGame.players[defenderSide].board, requestedSlot);
  const primarySlot = resolvedPrimarySlot ?? requestedSlot;
  const rawAttacker = prevGame.players[attackerSide].board[attackerSlot];
  const rawDefender = resolvedPrimarySlot !== null ? prevGame.players[defenderSide].board[resolvedPrimarySlot] : null;
  const defCard = rawDefender ? CARD_MAP[rawDefender.cardId] : undefined;
  const attackerName = attackerCard?.name ?? 'Criatura';

  const coreSplash = attackerCard?.talent === 'solar_surge' && rawDefender ? 1 : 0;
  const steps: Omit<AttackImpactStep, 'index' | 'stepNumber' | 'totalSteps'>[] = [];

  const wasAttackerHidden = Boolean(rawAttacker && !rawAttacker.revealed);

  if (!rawDefender) {
    const effects: string[] = [];
    if (wasAttackerHidden) effects.push('Revelada ao atacar!');
    const explainParts: string[] = ['Rota livre! Atingiu a Vida do Núcleo diretamente'];
    if (attackerCard?.talent === 'blazing_tempo') {
      effects.push('Ímpeto de Cinza (+1 Vida Núcleo)');
      explainParts.push('passiva Ímpeto de Cinza deu +1 de dano');
    }
    if (attackerCard?.talent === 'solar_surge') {
      effects.push('Pulso Solar (+1 Vida Núcleo)');
      explainParts.push('passiva Pulso Solar deu +1 de dano');
    }
    steps.push({
      targetSide: defenderSide,
      targetSlot: 'core',
      targetName: defenderSide === 'ai' ? 'Núcleo Inimigo' : 'Seu Núcleo',
      cardRole: 'Atacante',
      effects,
      damage: result.damageDealt,
      mitigated: 0,
      killed: false,
      isChain: false,
      isCoreSplash: false,
      isDirectCore: true,
      tone: 'damage',
      bannerTag: attackerSide === 'player' ? 'Ataque Direto ao Núcleo' : 'Ataque ao Seu Núcleo',
      bannerTitle: `${attackerName} → ${defenderSide === 'ai' ? 'Núcleo Inimigo' : 'Seu Núcleo'}`,
      bannerDetail: `${explainParts.join('; ')}.`,
      bannerDelta: `-${result.damageDealt} Vida`,
      popupBadge: `-${result.damageDealt} Vida`,
      popupDetail: effects.length > 0 ? effects[0] : 'Ataque direto'
    });
  } else {
    const defName = defCard?.name ?? `Pos. ${primarySlot + 1}`;
    const wasDefenderHidden = !rawDefender.revealed;
    const ignoreShield = attackerCard?.talent === 'wind_pierce';
    const defShellReady = !ignoreShield && defCard?.talent === 'obsidian_shell' && !rawDefender.shellUsedThisTurn;
    const rawPrimaryMitigated = defShellReady ? 1 : 0;
    const defenderKilled = result.state.players[defenderSide].board[primarySlot] === null;
    const effects: string[] = [];
    const explainParts: string[] = [];
    const atkElName = attackerCard ? ELEMENTS[attackerCard.element].name : '';
    const defElName = defCard ? ELEMENTS[defCard.element].name : '';

    if (wasAttackerHidden) {
      effects.push('Atacante revelada!');
    }
    if (wasDefenderHidden) {
      effects.push(`${defName} revelada!`);
      explainParts.push(`${defName} foi revelada na Pos. ${primarySlot + 1} no impacto`);
    }
    if (result.mod > 0) {
      effects.push(`Vantagem ${atkElName} > ${defElName} (+1 ATQ)`);
      explainParts.push(`Vantagem elemental (${atkElName} supera ${defElName}) somou +1 ATQ`);
    } else if (result.mod < 0) {
      effects.push(`Resistência ${defElName} (-1 ATQ)`);
      explainParts.push(`Reação elemental (${defElName} resiste a ${atkElName}) reduziu 1 ATQ`);
    }
    if (attackerCard?.talent === 'ember_instinct' && rawDefender.damageTaken > 0) {
      effects.push('Instinto Predador (+1 vs ferido)');
      explainParts.push(`Instinto Predador de ${attackerName} deu +1 ATQ porque ${defName} já estava ferida`);
    }
    if (attackerCard?.talent === 'abyssal_strike' && rawDefender.damageTaken === 0) {
      effects.push('Farpas Abissais (+1 vs intacto)');
      explainParts.push(`Farpas Abissais de ${attackerName} deu +1 ATQ porque ${defName} tinha DEF cheia`);
    }
    if (ignoreShield && (defCard?.talent === 'obsidian_shell' || defCard?.talent === 'stone_thorns')) {
      effects.push('Lâmina Eólica (ignora escudo)');
      explainParts.push(`Lâmina Eólica de ${attackerName} ignorou a proteção de ${defName}`);
    }
    if (rawPrimaryMitigated > 0) {
      effects.push(`Reação: Casca Ancestral (-1 dano)`);
      explainParts.push(
        result.damageDealt === 0
          ? `Casca Ancestral de ${defName} absorveu todo o dano deste golpe (-1)`
          : `Casca Ancestral de ${defName} bloqueou 1 de dano`
      );
    }
    if (result.retaliation > 0) {
      effects.push(`Espinhos de Rocha (-${result.retaliation} retal.)`);
      explainParts.push(`${defName} retaliou ${result.retaliation} de dano em ${attackerName}`);
    }

    const baseSummary = defenderKilled
      ? `${defName} teve a DEF zerada na Pos. ${primarySlot + 1} e foi derrotada`
      : `${defName} perdeu ${result.damageDealt} de DEF na Pos. ${primarySlot + 1}`;
    const bannerDetail =
      explainParts.length > 0 ? `${baseSummary}. ${explainParts.join('. ')}.` : `${baseSummary} (sem contra-ataque no turno atacante).`;

    const totalSeqHits = 1 + result.chainHits.length + (coreSplash > 0 ? 1 : 0);
    steps.push({
      targetSide: defenderSide,
      targetSlot: primarySlot,
      targetName: defName,
      targetCard: defCard,
      cardRole: 'Atacante',
      targetRole: rawPrimaryMitigated > 0 ? 'Reação: Casca' : defenderKilled ? 'Abatida' : 'Defensora',
      effects,
      damage: result.damageDealt,
      mitigated: rawPrimaryMitigated,
      killed: defenderKilled,
      isChain: false,
      isCoreSplash: false,
      isDirectCore: false,
      tone: defenderKilled ? 'destroy' : rawPrimaryMitigated > 0 && result.damageDealt === 0 ? 'shield' : 'damage',
      bannerTag:
        totalSeqHits > 1
          ? attackerSide === 'player'
            ? '1º Impacto · Combate'
            : '1º Impacto · Inimigo'
          : attackerSide === 'player'
            ? 'Seu Ataque'
            : 'Ataque Inimigo',
      bannerTitle: `${attackerName} → ${defName}`,
      bannerDetail,
      bannerDelta: defenderKilled ? `-${result.damageDealt} DEF · KO` : `-${result.damageDealt} DEF`,
      popupBadge: defenderKilled ? `-${result.damageDealt} KO!` : `-${result.damageDealt} DEF`,
      popupDetail: rawPrimaryMitigated > 0 ? 'Casca -1' : effects[0]
    });

    for (const hit of result.chainHits) {
      const nextBoardCreature = typeof hit.targetSlot === 'number' ? prevGame.players[defenderSide].board[hit.targetSlot] : null;
      const nextDefCard = nextBoardCreature ? CARD_MAP[nextBoardCreature.cardId] : undefined;
      const hitTargetName =
        hit.targetSlot === 'core'
          ? defenderSide === 'ai'
            ? 'Núcleo Inimigo'
            : 'Seu Núcleo'
          : hit.targetName ?? nextDefCard?.name ?? `Pos. ${hit.targetSlot + 1}`;

      const seqEffects: string[] = [];
      const seqExplain: string[] = [];
      if (nextBoardCreature && !nextBoardCreature.revealed) {
        seqEffects.push(`${hitTargetName} revelada!`);
      }
      const isFullSweep = (attackerCard?.stage ?? 1) >= 3;
      seqEffects.push(isFullSweep ? 'Est. III: Varredura 100%' : 'Sequência: 50% do ATQ (mín. 1)');

      if (attackerCard && nextDefCard) {
        const nextMod = getElementalModifier(attackerCard.element, nextDefCard.element);
        if (nextMod > 0) seqEffects.push(`Vantagem ${ELEMENTS[attackerCard.element].name} (+1)`);
        else if (nextMod < 0) seqEffects.push(`Resistência ${ELEMENTS[nextDefCard.element].name} (-1)`);
      }

      if (hit.mitigated > 0) {
        seqEffects.push('Reação: Casca Ancestral (-1 dano)');
        seqExplain.push(`Casca Ancestral de ${hitTargetName} bloqueou 1 de dano na sequência`);
      }

      const seqLead =
        hit.targetSlot === 'core'
          ? `Ataque em sequência atingiu a Vida do Núcleo (-${hit.amount} Vida)`
          : hit.killed
            ? `${attackerName} avançou na sequência e abateu ${hitTargetName} (Pos. ${hit.targetSlot + 1})`
            : `${attackerName} atingiu ${hitTargetName} na Pos. ${hit.targetSlot + 1} (-${hit.amount} DEF)`;
      const ruleNote = isFullSweep
        ? 'Criatura Estágio III causa 100% do ataque nos alvos em sequência'
        : 'Alvos em sequência sofrem 50% do ataque (mín. 1)';

      steps.push({
        targetSide: defenderSide,
        targetSlot: hit.targetSlot,
        targetName: hitTargetName,
        targetCard: nextDefCard,
        cardRole: 'Atacante',
        targetRole: hit.mitigated > 0 ? 'Reação: Casca' : hit.killed ? 'Abatida' : 'Em sequência',
        effects: seqEffects,
        damage: hit.amount,
        mitigated: hit.mitigated,
        killed: hit.killed,
        isChain: true,
        isCoreSplash: false,
        isDirectCore: false,
        tone: hit.killed ? 'destroy' : hit.mitigated > 0 && hit.amount === 0 ? 'shield' : 'spell',
        bannerTag: 'Ataque em Sequência',
        bannerTitle: `${attackerName} → ${hitTargetName}`,
        bannerDetail: `${seqLead}. ${seqExplain.length > 0 ? `${seqExplain.join('. ')}. ` : ''}${ruleNote}.`,
        bannerDelta: hit.killed ? `-${hit.amount} DEF · KO` : hit.targetSlot === 'core' ? `-${hit.amount} Vida` : `-${hit.amount} DEF`,
        popupBadge: hit.killed ? `-${hit.amount} KO!` : hit.targetSlot === 'core' ? `-${hit.amount} Vida` : `-${hit.amount} DEF`,
        popupDetail: hit.mitigated > 0 ? 'Sequência · Casca -1' : 'Sequência!'
      });
    }

    if (coreSplash > 0) {
      steps.push({
        targetSide: defenderSide,
        targetSlot: 'core',
        targetName: defenderSide === 'ai' ? 'Núcleo Inimigo' : 'Seu Núcleo',
        cardRole: 'Passiva Ativada',
        effects: ['Pulso Solar (+1 Vida direta)'],
        damage: coreSplash,
        mitigated: 0,
        killed: false,
        isChain: false,
        isCoreSplash: true,
        isDirectCore: false,
        tone: 'spell',
        bannerTag: 'Passiva · Pulso Solar',
        bannerTitle: `${attackerName} → ${defenderSide === 'ai' ? 'Núcleo Inimigo' : 'Seu Núcleo'}`,
        bannerDetail: `Passiva de ${attackerName}: Pulso Solar atravessou a defesa e causou +1 de dano na Vida do Núcleo.`,
        bannerDelta: `-${coreSplash} Vida`,
        popupBadge: `-${coreSplash} Vida`,
        popupDetail: 'Pulso Solar'
      });
    }
  }

  const afterAttacker = result.state.players[attackerSide].board[attackerSlot];
  const gainedCinderFury =
    Boolean(rawAttacker && afterAttacker) &&
    afterAttacker!.permanentAttackBonus > rawAttacker!.permanentAttackBonus;

  const totalSteps = steps.length;
  return steps.map((s, index) => ({
    ...s,
    index,
    stepNumber: index + 1,
    totalSteps,
    effects:
      gainedCinderFury && index === totalSteps - 1
        ? [...s.effects, 'Fúria Crescente (+1 ATQ perm.)']
        : s.effects,
    bannerDetail:
      gainedCinderFury && index === totalSteps - 1
        ? `${s.bannerDetail} Passiva Fúria Crescente: ${attackerName} ganhou +1 ATQ permanente pelo abate.`
        : s.bannerDetail
  }));
}
