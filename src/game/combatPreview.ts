import { CARD_MAP, type CardDef, type RelicEffectId } from '../data/cards';
import { getElementalModifier } from '../data/elements';
import { HIDDEN_CARD_ID, type FilteredBoardCreature, type FilteredLogEvent } from '../shared/protocol';
import type { ChainHit } from './engine';

export type { ChainHit };

export type CalloutTone =
  | 'damage'
  | 'buff'
  | 'heal'
  | 'evolve'
  | 'relic'
  | 'spell'
  | 'shield'
  | 'summon'
  | 'destroy';

export interface PreviewTrigger {
  label: string;
  delta: string;
  tone: 'buff' | 'damage' | 'element' | 'shield' | 'splash';
}

export interface AttackPreview {
  outgoing: number;
  retaliation: number;
  elementalMod: number;
  defenderKilled: boolean;
  attackerKilled: boolean;
  coreSplash: number;
  defenderMitigated: number;
  attackerMitigated: number;
  cinderFuryWillTrigger: boolean;
  isDirectCore: boolean;
  chainHits: ChainHit[];
  chainTotal: number;
  triggers: PreviewTrigger[];
  shortLabel: string;
  tooltip: string;
}

export interface SpellTargetPreview {
  badge: string;
  detail: string;
  tone: CalloutTone;
  lethal?: boolean;
  mitigated?: boolean;
}

export interface StatusBadge {
  label: string;
  tone: 'buff' | 'temp' | 'debuff' | 'shield' | 'evolve' | 'neutral';
}

export interface CreatureStatusSummary {
  attackBase: number;
  attackPerm: number;
  attackTemp: number;
  attackTotal: number;
  defBase: number;
  defPerm: number;
  defTemp: number;
  defMax: number;
  defCurrent: number;
  damageTaken: number;
  isAttackBuffed: boolean;
  isDefBuffed: boolean;
  isWounded: boolean;
  hasEvolved: boolean;
  shieldReady: boolean;
  evolutionChain: Array<{ id: string; name: string; stage?: number }>;
  relicDetails: Array<{ id: string; name: string; summary: string }>;
  badges: StatusBadge[];
  talentNote?: string;
}

export interface ActionCallout {
  id: number;
  tone: CalloutTone;
  card?: CardDef;
  showCardBack?: boolean;
  cardRole?: string;
  targetCard?: CardDef;
  showTargetCardBack?: boolean;
  targetRole?: string;
  tag: string;
  title: string;
  detail: string;
  effects?: string[];
  delta?: string;
  stepNumber?: number;
  totalSteps?: number;
  durationMs?: number;
}

export interface FloatingPopup {
  id: number;
  side: 'player' | 'ai';
  slot: number | 'core';
  badge: string;
  detail?: string;
  tone: CalloutTone;
  stackIndex: number;
}

export const RELIC_EFFECT_SHORT: Record<RelicEffectId, string> = {
  atk_plus_1: '+1 ATQ perm.',
  ember_blade: '+2 ATQ perm.',
  def_plus_2: '+2 DEF, cura 1',
  basalt_aegis: '+2 DEF, cura 2',
  pearl_amulet: '+1 DEF, +1 HP/turno',
  tidal_lens: '+1 ATQ / +1 DEF'
};

export function getRelicEffectSummary(card: CardDef | undefined): string {
  if (!card?.relicEffect) return 'Relíquia equipada';
  return RELIC_EFFECT_SHORT[card.relicEffect];
}

export function getEffectiveAtk(c: Pick<FilteredBoardCreature, 'baseAttack' | 'permanentAttackBonus' | 'tempAttackBonus'>): number {
  return Math.max(0, c.baseAttack + c.permanentAttackBonus + c.tempAttackBonus);
}

export function getEffectiveMaxDef(c: Pick<FilteredBoardCreature, 'maxDef'>): number {
  return Math.max(1, c.maxDef);
}

/**
 * Shared sequential-hit damage rule:
 * - Stage I & II: 50% (rounded down, min 1) on secondary enemy creatures
 * - Stage III (apex transcendence): 100% full sweep on every enemy creature
 */
export function computeSequentialHitRawDamage(
  attackerStage: number | undefined,
  baseTargetedAtk: number
): number {
  if ((attackerStage ?? 1) >= 3) return Math.max(1, baseTargetedAtk);
  return Math.max(1, Math.floor(baseTargetedAtk / 2));
}

/**
 * Resolves the primary target slot on the defending board:
 * - If the opposing slot has a defender, targets it directly.
 * - Otherwise redirects cyclically to the next living defender so defenders
 *   ALWAYS guard the Core before direct Core hits are allowed.
 * - Returns null only when the entire defending board is empty.
 */
export function resolvePrimaryTargetSlot<T>(
  enemyBoard: (T | null)[],
  requestedSlot: number
): number | null {
  if (enemyBoard.length === 0) return null;
  const safeSlot = ((requestedSlot % enemyBoard.length) + enemyBoard.length) % enemyBoard.length;
  if (enemyBoard[safeSlot] !== null) return safeSlot;
  for (let offset = 1; offset < enemyBoard.length; offset++) {
    const candidate = (safeSlot + offset) % enemyBoard.length;
    if (enemyBoard[candidate] !== null) return candidate;
  }
  return null;
}

/**
 * Pure forecast of combat damage, retaliation, elemental modifiers,
 * mitigation (Casca Ancestral), bonus talent triggers, and Ataque em cadeia spillover.
 */
export function getAttackPreview(
  attacker: FilteredBoardCreature,
  defender: FilteredBoardCreature | null,
  allEnemyBoard?: (FilteredBoardCreature | null)[],
  attackerHandCount = 0
): AttackPreview {
  const atkDef = CARD_MAP[attacker.cardId];
  const atkTotal = getEffectiveAtk(attacker);
  const triggers: PreviewTrigger[] = [];
  const hasArcaneResonance = atkDef?.talent === 'arcane_resonance' && attackerHandCount >= 4;
  const ignoreShield = atkDef?.talent === 'wind_pierce';

  let resolvedDefender = defender;
  if (!resolvedDefender && allEnemyBoard) {
    const redirectedSlot = resolvePrimaryTargetSlot(allEnemyBoard, attacker.slot);
    if (redirectedSlot !== null) {
      resolvedDefender = allEnemyBoard[redirectedSlot];
    }
  }

  if (!resolvedDefender || !atkDef) {
    let dmg = atkTotal;
    if (atkDef?.talent === 'blazing_tempo') {
      dmg += 1;
      triggers.push({ label: 'Ímpeto de Cinza', delta: '+1 Núcleo', tone: 'buff' });
    }
    if (atkDef?.talent === 'solar_surge') {
      dmg += 1;
      triggers.push({ label: 'Pulso Solar', delta: '+1 Núcleo', tone: 'splash' });
    }
    if (hasArcaneResonance) {
      dmg += 1;
      triggers.push({ label: 'Ressonância Arcana', delta: '+1 ATQ', tone: 'buff' });
    }
    dmg = Math.max(1, dmg);
    const shortLabel = `⚔ ${dmg} Núcleo`;
    const tooltip = [
      `Ataque direto ao Núcleo: ${dmg} dano`,
      ...triggers.map((t) => `${t.label} (${t.delta})`)
    ].join(' · ');
    return {
      outgoing: dmg,
      retaliation: 0,
      elementalMod: 0,
      defenderKilled: false,
      attackerKilled: false,
      coreSplash: atkDef?.talent === 'solar_surge' ? 1 : 0,
      defenderMitigated: 0,
      attackerMitigated: 0,
      cinderFuryWillTrigger: false,
      isDirectCore: true,
      chainHits: [],
      chainTotal: 0,
      triggers,
      shortLabel,
      tooltip
    };
  }

  if (resolvedDefender.isHidden || resolvedDefender.cardId === HIDDEN_CARD_ID) {
    const outgoing = Math.max(1, atkTotal);
    triggers.push({ label: 'Carta oculta', delta: 'Revela na ação', tone: 'element' });
    const coreSplash = atkDef.talent === 'solar_surge' ? 1 : 0;
    if (coreSplash > 0) {
      triggers.push({ label: 'Pulso Solar', delta: '+1 Núcleo', tone: 'splash' });
    }
    const chainHits: ChainHit[] = [];
    if (allEnemyBoard) {
      const boardLen = allEnemyBoard.length;
      const startSlot = resolvedDefender.slot;
      for (let offset = 1; offset < boardLen; offset++) {
        const nextSlot = (startSlot + offset) % boardLen;
        const nextEnemy = allEnemyBoard[nextSlot];
        if (!nextEnemy) continue;
        if (nextEnemy.isHidden || nextEnemy.cardId === HIDDEN_CARD_ID) {
          chainHits.push({
            targetSlot: nextSlot,
            targetName: 'Carta Oculta',
            amount: computeSequentialHitRawDamage(atkDef.stage, Math.max(1, atkTotal)),
            killed: false,
            mitigated: 0
          });
        } else {
          const nextDef = CARD_MAP[nextEnemy.cardId];
          const nextName = nextDef?.name ?? 'Alvo';
          const nextMod = nextDef ? getElementalModifier(atkDef.element, nextDef.element) : 0;
          let nextRawAtk = atkTotal + nextMod + (hasArcaneResonance ? 1 : 0);
          if (atkDef.talent === 'ember_instinct' && nextEnemy.damageTaken > 0) nextRawAtk += 1;
          if (atkDef.talent === 'abyssal_strike' && nextEnemy.damageTaken === 0) nextRawAtk += 1;
          nextRawAtk = computeSequentialHitRawDamage(atkDef.stage, Math.max(1, nextRawAtk));
          const nextShellReady = !ignoreShield && nextDef?.talent === 'obsidian_shell' && !nextEnemy.shellUsedThisTurn;
          const mitigated = nextShellReady ? Math.min(1, nextRawAtk) : 0;
          const dealt = Math.max(0, nextRawAtk - mitigated);
          chainHits.push({
            targetSlot: nextSlot,
            targetName: nextName,
            amount: Math.min(dealt, nextEnemy.currentDef),
            killed: dealt >= nextEnemy.currentDef,
            mitigated
          });
        }
      }
    }
    if (chainHits.length > 0) {
      triggers.push({ label: 'Ataque em sequência', delta: 'Atinge flancos', tone: 'splash' });
    }
    return {
      outgoing,
      retaliation: 0,
      elementalMod: 0,
      defenderKilled: false,
      attackerKilled: false,
      coreSplash,
      defenderMitigated: 0,
      attackerMitigated: 0,
      cinderFuryWillTrigger: false,
      isDirectCore: false,
      chainHits,
      chainTotal: 0,
      triggers,
      shortLabel: `⚔ ? (Oculta)${chainHits.length > 0 ? ' →+?' : ''}`,
      tooltip: 'Carta inimiga oculta — elemento, defesa e passivas serão revelados no momento do impacto!'
    };
  }

  const defDef = CARD_MAP[resolvedDefender.cardId];
  if (!defDef) {
    const outgoing = Math.max(1, atkTotal);
    return {
      outgoing,
      retaliation: 0,
      elementalMod: 0,
      defenderKilled: outgoing >= resolvedDefender.currentDef,
      attackerKilled: false,
      coreSplash: 0,
      defenderMitigated: 0,
      attackerMitigated: 0,
      cinderFuryWillTrigger: false,
      isDirectCore: false,
      chainHits: [],
      chainTotal: 0,
      triggers,
      shortLabel: `⚔ ${outgoing}`,
      tooltip: `Dano previsto: ${outgoing}`
    };
  }

  const elementalMod = getElementalModifier(atkDef.element, defDef.element);
  let rawAtk = atkTotal + elementalMod;

  if (elementalMod > 0) {
    triggers.push({ label: 'Vantagem elemental', delta: '+1 ATQ', tone: 'element' });
  } else if (elementalMod < 0) {
    triggers.push({ label: 'Resistência elemental', delta: '-1 ATQ', tone: 'damage' });
  }

  if (atkDef.talent === 'ember_instinct' && resolvedDefender.damageTaken > 0) {
    rawAtk += 1;
    triggers.push({ label: 'Instinto Predador', delta: '+1 vs ferido', tone: 'buff' });
  }
  if (atkDef.talent === 'abyssal_strike' && resolvedDefender.damageTaken === 0) {
    rawAtk += 1;
    triggers.push({ label: 'Farpas Abissais', delta: '+1 vs intacto', tone: 'buff' });
  }

  if (hasArcaneResonance) {
    rawAtk += 1;
    triggers.push({ label: 'Ressonância Arcana', delta: '+1 ATQ (4+ mão)', tone: 'buff' });
  }

  rawAtk = Math.max(1, rawAtk);
  let defenderMitigated = 0;
  let outgoing = rawAtk;
  if (defDef.talent === 'obsidian_shell' && !resolvedDefender.shellUsedThisTurn) {
    if (ignoreShield) {
      triggers.push({ label: 'Lâmina Eólica', delta: 'Ignora Casca', tone: 'buff' });
    } else {
      defenderMitigated = Math.min(1, outgoing);
      outgoing = Math.max(0, outgoing - 1);
      triggers.push({ label: 'Casca Ancestral (alvo)', delta: '-1 dano', tone: 'shield' });
    }
  }

  let attackerMitigated = 0;
  let retaliation = 0;
  if (defDef.talent === 'stone_thorns') {
    if (ignoreShield) {
      triggers.push({ label: 'Lâmina Eólica', delta: 'Ignora Espinhos', tone: 'buff' });
    } else if (atkDef.talent === 'obsidian_shell' && !attacker.shellUsedThisTurn) {
      attackerMitigated = 1;
      triggers.push({ label: 'Espinhos de Rocha', delta: 'Absorvido', tone: 'shield' });
    } else {
      retaliation = 1;
      triggers.push({ label: 'Espinhos de Rocha', delta: '-1 retal.', tone: 'damage' });
    }
  }

  const coreSplash = atkDef.talent === 'solar_surge' ? 1 : 0;
  if (coreSplash > 0) {
    triggers.push({ label: 'Pulso Solar', delta: '+1 Núcleo', tone: 'splash' });
  }

  const defenderKilled = outgoing >= resolvedDefender.currentDef;
  const attackerKilled = retaliation >= attacker.currentDef;

  // Cyclic Ataque em sequência (mirrors engine.ts resolveAttack identically)
  const chainHits: ChainHit[] = [];
  let hasHiddenChain = false;
  if (allEnemyBoard) {
    const boardLen = allEnemyBoard.length;
    const startSlot = resolvedDefender.slot;
    for (let offset = 1; offset < boardLen; offset++) {
      const nextSlot = (startSlot + offset) % boardLen;
      const nextEnemy = allEnemyBoard[nextSlot];
      if (!nextEnemy) continue;
      if (nextEnemy.isHidden || nextEnemy.cardId === HIDDEN_CARD_ID) {
        hasHiddenChain = true;
        chainHits.push({
          targetSlot: nextSlot,
          targetName: 'Carta Oculta',
          amount: computeSequentialHitRawDamage(atkDef.stage, Math.max(1, atkTotal)),
          killed: false,
          mitigated: 0
        });
        continue;
      }
      const nextDef = CARD_MAP[nextEnemy.cardId];
      const nextName = nextDef?.name ?? 'Alvo';
      const nextMod = nextDef ? getElementalModifier(atkDef.element, nextDef.element) : 0;
      let nextRawAtk = atkTotal + nextMod + (hasArcaneResonance ? 1 : 0);
      if (atkDef.talent === 'ember_instinct' && nextEnemy.damageTaken > 0) nextRawAtk += 1;
      if (atkDef.talent === 'abyssal_strike' && nextEnemy.damageTaken === 0) nextRawAtk += 1;
      nextRawAtk = computeSequentialHitRawDamage(atkDef.stage, Math.max(1, nextRawAtk));

      const nextShellReady = !ignoreShield && nextDef?.talent === 'obsidian_shell' && !nextEnemy.shellUsedThisTurn;
      const mitigated = nextShellReady ? Math.min(1, nextRawAtk) : 0;
      const dealt = Math.max(0, nextRawAtk - mitigated);
      const killedNext = dealt >= nextEnemy.currentDef;
      const absorbed = Math.min(dealt, nextEnemy.currentDef);
      chainHits.push({
        targetSlot: nextSlot,
        targetName: nextName,
        amount: absorbed,
        killed: killedNext,
        mitigated
      });
    }
  }
  const chainTotal = chainHits.reduce((sum, h) => sum + (h.targetName === 'Carta Oculta' ? 0 : h.amount), 0);
  if (chainHits.length > 0) {
    const chainDesc = chainHits
      .map((h) =>
        h.targetName === 'Carta Oculta'
          ? `? em Oculta (${typeof h.targetSlot === 'number' ? `Pos. ${h.targetSlot + 1}` : 'Núcleo'})`
          : `${h.amount} em ${h.targetName ?? (typeof h.targetSlot === 'number' ? `Pos. ${h.targetSlot + 1}` : 'Núcleo')}${h.killed ? ' (KO)' : ''}${h.mitigated > 0 ? ' (Casca -1)' : ''}`
      )
      .join(', ');
    triggers.push({
      label: 'Ataque em sequência',
      delta: hasHiddenChain ? `(${chainDesc})` : chainTotal > 0 ? `+${chainTotal} (${chainDesc})` : `0 (${chainDesc})`,
      tone: 'splash'
    });
  }

  const anyKilled = defenderKilled || chainHits.some((h) => h.killed);
  const cinderFuryWillTrigger = anyKilled && atkDef.talent === 'cinder_fury';
  if (cinderFuryWillTrigger) {
    triggers.push({ label: 'Fúria Crescente', delta: '+1 ATQ perm.', tone: 'buff' });
  }

  const shortParts = [`⚔ ${outgoing}${defenderKilled ? ' KO' : ''}`];
  if (chainTotal > 0 && hasHiddenChain) {
    shortParts.push(`→+${chainTotal}+?`);
  } else if (hasHiddenChain) {
    shortParts.push('→+?');
  } else if (chainTotal > 0) {
    shortParts.push(`→+${chainTotal}`);
  }
  const shortLabel = shortParts.join(' ');

  const isFullSweep = (atkDef.stage ?? 1) >= 3;
  const tooltip = [
    `Causa ${outgoing} dano${defenderKilled ? ' (DERROTA alvo)' : ''}`,
    isFullSweep
      ? 'Estágio III: varredura total (100%) em sequência'
      : 'Alvos em sequência sofrem 50% (mín. 1)',
    'Sem contra-ataque no seu turno',
    ...triggers.map((t) => `${t.label}: ${t.delta}`)
  ].join(' · ');

  return {
    outgoing,
    retaliation,
    elementalMod,
    defenderKilled,
    attackerKilled,
    coreSplash,
    defenderMitigated,
    attackerMitigated,
    cinderFuryWillTrigger,
    isDirectCore: false,
    chainHits,
    chainTotal,
    triggers,
    shortLabel,
    tooltip
  };
}

/**
 * Preview badge for targeting spells or relics over valid board creatures.
 */
export function getCardPreviewOnCreature(
  handCard: CardDef,
  target: FilteredBoardCreature,
  targetSide: 'player' | 'ai'
): SpellTargetPreview | null {
  const isTargetHidden = targetSide === 'ai' && (target.isHidden || target.cardId === HIDDEN_CARD_ID);
  const targetDef = isTargetHidden ? undefined : CARD_MAP[target.cardId];
  const shellReady = targetDef?.talent === 'obsidian_shell' && !target.shellUsedThisTurn;

  if (handCard.category === 'relic' && targetSide === 'player') {
    return {
      badge: getRelicEffectSummary(handCard),
      detail: `${handCard.name} equipa nesta criatura`,
      tone: 'relic'
    };
  }

  if (handCard.category !== 'spell') return null;

  if (targetSide === 'ai' && handCard.spellEffect === 'direct_damage_2') {
    if (isTargetHidden) {
      return {
        badge: '-2 ?',
        detail: `${handCard.name}: revela carta oculta ao causar dano`,
        tone: 'damage'
      };
    }
    const dmg = shellReady ? 1 : 2;
    const lethal = dmg >= target.currentDef;
    return {
      badge: lethal ? `-${dmg} KO!` : `-${dmg} DEF`,
      detail: shellReady ? 'Casca Ancestral reduz 1 dano' : `${handCard.name}: 2 dano direto`,
      tone: 'damage',
      lethal,
      mitigated: shellReady
    };
  }

  if (targetSide === 'ai' && handCard.spellEffect === 'aoe_ember_1') {
    if (isTargetHidden) {
      return {
        badge: '-1 ?',
        detail: 'Chuva de Cinzas revela cartas ocultas atingidas',
        tone: 'damage'
      };
    }
    const dmg = shellReady ? 0 : 1;
    const lethal = dmg >= target.currentDef;
    return {
      badge: shellReady ? '0 (Casca)' : lethal ? '-1 KO!' : '-1 DEF',
      detail: shellReady ? 'Casca Ancestral bloqueia 1 dano' : 'Chuva de Cinzas em área',
      tone: shellReady ? 'shield' : 'damage',
      lethal,
      mitigated: shellReady
    };
  }

  if (targetSide === 'player' && handCard.spellEffect === 'buff_attack_2') {
    return {
      badge: '+2 ATQ',
      detail: 'Temporário neste turno',
      tone: 'buff'
    };
  }

  if (targetSide === 'player' && handCard.spellEffect === 'heal_creature_3') {
    const willHeal = Math.min(3, target.damageTaken);
    return {
      badge: willHeal > 0 ? `+${willHeal} DEF` : 'DEF cheia',
      detail: willHeal > 0 ? `Restaura ${willHeal} de dano` : 'Nenhum dano a curar',
      tone: willHeal > 0 ? 'heal' : 'shield'
    };
  }

  return null;
}

/**
 * Full breakdown of active buffs, relics, evolution lineage, damage taken,
 * and live talent state for the CardSpotlight inspector.
 */
export function describeCreatureStatuses(
  creature: FilteredBoardCreature,
  opposingCreature?: FilteredBoardCreature | null
): CreatureStatusSummary {
  const def = CARD_MAP[creature.cardId];
  const attackBase = def?.attack ?? creature.baseAttack;
  const defBase = def?.defense ?? creature.maxDef;
  const attackPerm = creature.permanentAttackBonus;
  const attackTemp = creature.tempAttackBonus;
  const attackTotal = getEffectiveAtk(creature);
  const defPerm = creature.permanentDefBonus;
  const defTemp = creature.tempDefBonus;
  const defMax = creature.maxDef;
  const defCurrent = creature.currentDef;
  const damageTaken = creature.damageTaken;
  const isAttackBuffed = attackTotal > attackBase;
  const isDefBuffed = defMax > defBase;
  const isWounded = damageTaken > 0;
  const hasEvolved = creature.evolutionHistory.length > 1;
  const shieldReady = def?.talent === 'obsidian_shell' && !creature.shellUsedThisTurn;

  const evolutionChain = creature.evolutionHistory.map((id) => {
    const cd = CARD_MAP[id];
    return { id, name: cd?.name ?? id, stage: cd?.stage };
  });

  const relicDetails = creature.relics.map((id) => {
    const cd = CARD_MAP[id];
    return {
      id,
      name: cd?.name ?? id,
      summary: getRelicEffectSummary(cd)
    };
  });

  const badges: StatusBadge[] = [];
  if (hasEvolved) {
    badges.push({ label: `Evoluído (Est. ${'I'.repeat(def?.stage ?? 2)})`, tone: 'evolve' });
  }
  if (attackPerm > 0) {
    badges.push({ label: `+${attackPerm} ATQ perm.`, tone: 'buff' });
  }
  if (attackTemp > 0) {
    badges.push({ label: `+${attackTemp} ATQ turno`, tone: 'temp' });
  }
  if (defPerm > 0) {
    badges.push({ label: `+${defPerm} DEF perm.`, tone: 'buff' });
  }
  if (defTemp > 0) {
    badges.push({ label: `+${defTemp} DEF turno`, tone: 'temp' });
  }
  if (isWounded) {
    badges.push({ label: `Ferido (-${damageTaken})`, tone: 'debuff' });
  }
  if (def?.talent === 'obsidian_shell') {
    badges.push({
      label: shieldReady ? 'Casca pronta (-1 dmg)' : 'Casca já usada neste turno',
      tone: shieldReady ? 'shield' : 'neutral'
    });
  }
  if (creature.evolvedThisTurn) {
    badges.push({ label: 'Evoluiu neste turno', tone: 'evolve' });
  } else if ((def?.evolutions?.length ?? 0) > 0 && creature.turnsOnBoard === 0) {
    badges.push({ label: 'Evolui no próximo turno', tone: 'neutral' });
  } else if ((def?.evolutions?.length ?? 0) > 0 && creature.turnsOnBoard >= 1) {
    badges.push({ label: 'Pronta p/ evoluir', tone: 'evolve' });
  }
  if (creature.hasAttackedThisTurn) {
    badges.push({ label: 'Já atacou neste turno', tone: 'neutral' });
  }

  let talentNote: string | undefined;
  if (def?.talent === 'ember_instinct') {
    talentNote =
      opposingCreature && opposingCreature.damageTaken > 0
        ? 'Ativo agora! +1 ATQ contra alvo ferido.'
        : 'Inativo: alvo precisa já ter recebido dano.';
  } else if (def?.talent === 'abyssal_strike') {
    talentNote =
      opposingCreature && opposingCreature.damageTaken === 0
        ? 'Ativo agora! +1 ATQ contra alvo intacto.'
        : opposingCreature
          ? 'Inativo: o alvo já está ferido.'
          : 'Ativo contra criaturas com DEF cheia.';
  } else if (def?.talent === 'blazing_tempo') {
    talentNote = !opposingCreature
      ? 'Ativo agora! +1 ATQ direto no Núcleo.'
      : 'Ativa quando a rota inimiga estiver livre.';
  } else if (def?.talent === 'solar_surge') {
    talentNote = 'Sempre ativo: +1 dano extra ao Núcleo ao atacar.';
  } else if (def?.talent === 'tide_recovery') {
    talentNote = isWounded
      ? 'Vai curar 1 DEF no início do próximo turno do dono.'
      : 'DEF cheia — cura 1 automaticamente ao se ferir.';
  } else if (def?.talent === 'cinder_fury') {
    talentNote = 'Ao abater uma criatura, ganha +1 ATQ permanente.';
  } else if (def?.talent === 'stone_thorns') {
    talentNote = 'Causa 1 de retaliação ao ser atingida frontalmente (ignorado por Lâmina Eólica).';
  } else if (def?.talent === 'wind_pierce') {
    talentNote = 'Sempre ativo: ignora Casca Ancestral e Espinhos de Rocha ao atacar.';
  } else if (def?.talent === 'grove_mend') {
    talentNote = 'Cura 1 DEF da criatura aliada mais ferida no início do seu turno.';
  } else if (def?.talent === 'arcane_resonance') {
    talentNote = 'Ganha +1 ATQ ao atacar enquanto houver 4 ou mais cartas na mão.';
  }

  return {
    attackBase,
    attackPerm,
    attackTemp,
    attackTotal,
    defBase,
    defPerm,
    defTemp,
    defMax,
    defCurrent,
    damageTaken,
    isAttackBuffed,
    isDefBuffed,
    isWounded,
    hasEvolved,
    shieldReady,
    evolutionChain,
    relicDetails,
    badges,
    talentNote
  };
}

/**
 * Returns the attacking card when an event is an attack and the card has an MP4 animation.
 * Matches attacker name prefix first and longest name first so evolved forms like
 * "Ignis Draconar" never fall back to "Ignis".
 */
export function matchAttackVideoCard(
  ev: FilteredLogEvent,
  catalog: CardDef[]
): CardDef | undefined {
  if (ev.kind !== 'attack') return undefined;
  if (ev.cardId) {
    const byId = catalog.find((c) => c.id === ev.cardId && Boolean(c.videoPath));
    if (byId) return byId;
  }
  const text = ev.text.toLowerCase();
  const candidates = catalog
    .filter((c) => Boolean(c.videoPath))
    .sort((a, b) => b.name.length - a.name.length);
  return (
    candidates.find((c) => text.startsWith(`${c.name.toLowerCase()} `)) ??
    candidates.find((c) => text.includes(c.name.toLowerCase()))
  );
}

/**
 * Converts a FilteredLogEvent (from online server snapshots) into a stylized callout banner.
 */
export function calloutFromLogEvent(
  ev: FilteredLogEvent,
  extra?: {
    card?: CardDef;
    targetCard?: CardDef;
    showCardBack?: boolean;
    showTargetCardBack?: boolean;
    cardRole?: string;
    targetRole?: string;
    effects?: string[];
  }
): Omit<ActionCallout, 'id'> | null {
  if (ev.kind === 'phase') return null;
  const text = ev.text.toLowerCase();
  const mentionsHiddenCard = text.includes('carta oculta');
  const structuredPrimary =
    (ev.relicId ? CARD_MAP[ev.relicId] : undefined) ??
    (ev.cardId ? CARD_MAP[ev.cardId] : undefined);
  const structuredSecondary =
    ev.relicId && ev.cardId
      ? CARD_MAP[ev.cardId]
      : ev.fromCardId
        ? CARD_MAP[ev.fromCardId]
        : undefined;
  const sortedCatalog =
    structuredPrimary || (ev.kind === 'summon' && ev.side === 'opponent' && !ev.cardId)
      ? null
      : Object.values(CARD_MAP).sort((a, b) => b.name.length - a.name.length);
  const matchedCard =
    extra?.card ??
    structuredPrimary ??
    sortedCatalog?.find((c) => text.includes(c.name.toLowerCase()));
  const matchedTarget =
    extra?.targetCard ??
    structuredSecondary ??
    (matchedCard && sortedCatalog
      ? sortedCatalog.find((c) => c.id !== matchedCard.id && text.includes(c.name.toLowerCase()))
      : undefined);

  const tagMap: Record<FilteredLogEvent['kind'], string> = {
    summon: 'Invocação',
    reveal: 'Revelação',
    evolve: 'Evolução',
    attack: 'Combate',
    damage: 'Dano',
    heal: 'Recuperação',
    spell: 'Magia',
    relic: 'Relíquia',
    destroy: 'Abate',
    draw: 'Compra',
    discard: 'Descarte',
    buff: 'Fortalecimento',
    phase: 'Turno',
    win: 'Fim'
  };
  const toneMap: Record<FilteredLogEvent['kind'], CalloutTone> = {
    summon: 'summon',
    reveal: 'evolve',
    evolve: 'evolve',
    attack: 'damage',
    damage: 'damage',
    heal: 'heal',
    spell: 'spell',
    relic: 'relic',
    destroy: 'destroy',
    draw: 'buff',
    discard: 'relic',
    buff: 'buff',
    phase: 'summon',
    win: 'evolve'
  };
  const unitSuffix = ev.targetSlot === 'core' ? ' Vida' : ev.kind === 'heal' ? ' DEF' : '';
  const showCardBack = extra?.showCardBack ?? (ev.kind === 'summon' && mentionsHiddenCard);
  const showTargetCardBack =
    extra?.showTargetCardBack ?? (ev.kind !== 'summon' && mentionsHiddenCard && !matchedTarget);
  return {
    tone: toneMap[ev.kind],
    card: showCardBack ? undefined : matchedCard,
    showCardBack,
    cardRole: extra?.cardRole,
    targetCard: showTargetCardBack ? undefined : matchedTarget,
    showTargetCardBack,
    targetRole: extra?.targetRole,
    tag: showCardBack ? 'Carta Oculta' : tagMap[ev.kind],
    title: showCardBack
      ? 'Carta posicionada virada para baixo'
      : matchedTarget && matchedCard
        ? `${matchedCard.name} → ${matchedTarget.name}`
        : matchedCard?.name ?? tagMap[ev.kind],
    detail: ev.text,
    effects: extra?.effects,
    delta:
      ev.amount !== undefined
        ? ev.kind === 'heal'
          ? `+${ev.amount}${unitSuffix}`
          : ev.kind === 'buff'
            ? `+${ev.amount} ATQ`
            : `-${ev.amount}${unitSuffix}`
        : undefined
  };
}
