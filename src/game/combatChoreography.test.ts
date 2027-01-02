import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_DECK_NYMPHA_CONTROL_30, CARD_CATALOG, CARD_MAP, DEFAULT_PLAYER_DECK_30 } from '../data/cards';
import { createInitialGameState, resolveAttack } from './engine';
import {
  CALLOUT_READ_TIMING,
  ENEMY_EFFECT_REVEAL_MIN_MS,
  buildAttackSequence,
  buildContinuousFlightTimeline,
  computeCollisionVector,
  getChoreographyTiming,
  getEnemyEffectRevealMs,
  getSpellEffectSummary,
  matchEnemyEffectCard
} from './combatChoreography';

function makeBoardCreature(cardId: string, slot: number) {
  const def = CARD_MAP[cardId];
  return {
    instanceId: `${cardId}-${slot}`,
    cardId,
    slot,
    baseAttack: def.attack ?? 1,
    permanentAttackBonus: 0,
    tempAttackBonus: 0,
    permanentDefBonus: 0,
    tempDefBonus: 0,
    damageTaken: 0,
    turnsOnBoard: 2,
    evolvedThisTurn: false,
    hasAttackedThisTurn: false,
    shellUsedThisTurn: false,
    currentDef: def.defense ?? 1,
    maxDef: def.defense ?? 1,
    relics: [],
    evolutionHistory: [cardId],
    revealed: true
  };
}

test('computeCollisionVector aims from attacker center toward target center with dynamic windup', () => {
  const from = { left: 100, top: 400, width: 120, height: 160 };
  const to = { left: 260, top: 140, width: 120, height: 160 };
  const v = computeCollisionVector(from, to, 0.8);

  assert.ok(v.dx > 0, 'should move right toward target');
  assert.ok(v.dy < 0, 'should move upward toward enemy slot');
  assert.ok(v.windupX < 0, 'should pull back left during windup');
  assert.ok(v.windupY > 0, 'should pull back down during windup');
  assert.ok(v.angleDeg > 0 && v.angleDeg <= 14, 'tilt angle clamped right');
  assert.ok(v.distance > 250);
});

test('buildAttackSequence creates single direct Core step when enemy lane is empty using Vida metric', () => {
  const state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30);
  state.players.player.board = [makeBoardCreature('ignis_001', 0), null, null];
  state.players.ai.board = [null, null, null];

  const res = resolveAttack(state, 'player', 0);
  assert.equal(res.ok, true);

  const steps = buildAttackSequence({
    attackerSide: 'player',
    attackerSlot: 0,
    attackerCard: CARD_MAP.ignis_001,
    prevGame: state,
    result: res
  });

  assert.equal(steps.length, 1);
  assert.equal(steps[0].targetSlot, 'core');
  assert.equal(steps[0].isDirectCore, true);
  assert.equal(steps[0].stepNumber, 1);
  assert.equal(steps[0].totalSteps, 1);
  assert.equal(steps[0].cardRole, 'Atacante');
  assert.equal(steps[0].bannerDelta, `-${res.damageDealt} Vida`);
});

test('buildAttackSequence builds ordered 1 -> 2 -> 3 sequential hits with linked targetCard and passives', () => {
  const state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30);
  state.players.player.board = [makeBoardCreature('ignis_009', 0), null, null]; // Stage III full sweep + solar_surge
  state.players.ai.board = [
    makeBoardCreature('nympha_001', 0),
    makeBoardCreature('nympha_001', 1),
    makeBoardCreature('nympha_001', 2)
  ];

  const res = resolveAttack(state, 'player', 0);
  assert.equal(res.ok, true);

  const steps = buildAttackSequence({
    attackerSide: 'player',
    attackerSlot: 0,
    attackerCard: CARD_MAP.ignis_009,
    prevGame: state,
    result: res
  });

  // 3 enemy creatures + 1 Pulso Solar core splash = 4 sequential steps
  assert.equal(steps.length, 4);
  assert.deepEqual(
    steps.map((s) => s.targetSlot),
    [0, 1, 2, 'core']
  );
  assert.deepEqual(
    steps.map((s) => s.stepNumber),
    [1, 2, 3, 4]
  );
  assert.ok(steps.every((s) => s.totalSteps === 4));
  assert.equal(steps[0].isChain, false);
  assert.equal(steps[0].targetCard?.id, 'nympha_001');
  assert.equal(steps[1].isChain, true);
  assert.equal(steps[1].targetCard?.id, 'nympha_001');
  assert.equal(steps[2].isChain, true);
  assert.equal(steps[3].isCoreSplash, true);
  assert.equal(steps[3].bannerDelta, '-1 Vida');
  assert.ok(steps[3].effects.some((e) => e.includes('Pulso Solar')));
  assert.match(steps[1].bannerDetail, /100%/);
});

test('buildAttackSequence links Casca Ancestral defense reaction, Instinto Predador, and 50% rule', () => {
  const state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30);
  state.players.player.board = [makeBoardCreature('ignis_001', 0), null, null];
  const woundedTarget = makeBoardCreature('ignis_007', 0); // obsidian_shell (Carapaça de Magma)
  woundedTarget.damageTaken = 1;
  woundedTarget.currentDef = (CARD_MAP.ignis_007.defense ?? 4) - 1;
  state.players.ai.board = [
    woundedTarget,
    makeBoardCreature('ignis_001', 1),
    null
  ];

  const res = resolveAttack(state, 'player', 0);
  assert.equal(res.ok, true);

  const steps = buildAttackSequence({
    attackerSide: 'player',
    attackerSlot: 0,
    attackerCard: CARD_MAP.ignis_001,
    prevGame: state,
    result: res
  });

  assert.equal(steps.length, 2);
  assert.equal(steps[0].mitigated, 1);
  assert.equal(steps[0].targetCard?.id, 'ignis_007');
  assert.equal(steps[0].targetRole, 'Reação: Casca');
  assert.ok(steps[0].effects.some((e) => e.includes('Casca Ancestral')));
  assert.ok(steps[0].effects.some((e) => e.includes('Instinto Predador')));
  assert.match(steps[0].bannerDetail, /Casca Ancestral/);
  assert.match(steps[1].bannerDetail, /50%/);
});

test('getChoreographyTiming scales animation durations while keeping legend read times fixed across all speeds', () => {
  const normal = getChoreographyTiming('normal');
  const fast = getChoreographyTiming('rapido');
  const instant = getChoreographyTiming('instantaneo');

  assert.ok(normal.lungeMs > fast.lungeMs);
  assert.ok(normal.reboundMs > fast.reboundMs);
  assert.equal(instant.lungeMs, 0);
  assert.equal(instant.windupMs, 0);

  // Speed must NEVER shorten legend reading durations
  assert.equal(normal.bannerActionMs, CALLOUT_READ_TIMING.bannerActionMs);
  assert.equal(fast.bannerActionMs, CALLOUT_READ_TIMING.bannerActionMs);
  assert.equal(instant.bannerActionMs, CALLOUT_READ_TIMING.bannerActionMs);

  assert.equal(normal.bannerImportantMs, CALLOUT_READ_TIMING.bannerImportantMs);
  assert.equal(fast.bannerImportantMs, CALLOUT_READ_TIMING.bannerImportantMs);
  assert.equal(instant.bannerImportantMs, CALLOUT_READ_TIMING.bannerImportantMs);

  assert.equal(normal.bannerHitMs, CALLOUT_READ_TIMING.bannerHitMs);
  assert.equal(fast.bannerHitMs, CALLOUT_READ_TIMING.bannerHitMs);
  assert.equal(instant.bannerHitMs, CALLOUT_READ_TIMING.bannerHitMs);
});

test('buildContinuousFlightTimeline builds a single monotonic curved keyframe track across multi-target sweeps', () => {
  const source = { left: 200, top: 500, width: 140, height: 180 };
  const targets = [
    { rect: { left: 200, top: 150, width: 140, height: 180 }, stopRatio: 0.78, heavy: false },
    { rect: { left: 370, top: 150, width: 140, height: 180 }, stopRatio: 0.78, heavy: true },
    { rect: { left: 540, top: 150, width: 140, height: 180 }, stopRatio: 0.78, heavy: false },
    { rect: { left: 40, top: 20, width: 90, height: 40 }, stopRatio: 0.72, heavy: true }
  ];

  const fast = buildContinuousFlightTimeline(source, targets, 'rapido');
  assert.ok(fast.keyframes.length >= 10, 'includes windup, curved arc midpoints, impacts, rebounds, and return');
  assert.equal(fast.keyframes[0].offset, 0);
  assert.equal(fast.keyframes[fast.keyframes.length - 1].offset, 1);
  assert.equal(fast.impactTimesMs.length, 4);

  for (let i = 1; i < fast.keyframes.length; i++) {
    assert.ok((fast.keyframes[i].offset ?? 0) >= (fast.keyframes[i - 1].offset ?? 0), 'offsets must be monotonic');
  }
  for (let i = 1; i < fast.impactTimesMs.length; i++) {
    assert.ok(fast.impactTimesMs[i] > fast.impactTimesMs[i - 1], 'impact timestamps strictly increase');
  }
  assert.ok(fast.impactTimesMs[3] < fast.totalDurationMs);

  const instant = buildContinuousFlightTimeline(source, targets, 'instantaneo');
  assert.equal(instant.totalDurationMs, 0);
  assert.equal(instant.keyframes.length, 0);
});

test('buildAttackSequence tags hidden attacker and hidden defender reveal effects', () => {
  const state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30);
  const hiddenAtk = { ...makeBoardCreature('ignis_001', 0), revealed: false };
  const hiddenDef = { ...makeBoardCreature('nympha_001', 0), revealed: false };
  state.players.player.board = [hiddenAtk, null, null];
  state.players.ai.board = [hiddenDef, null, null];

  const res = resolveAttack(state, 'player', 0);
  assert.equal(res.ok, true);

  const steps = buildAttackSequence({
    attackerSide: 'player',
    attackerSlot: 0,
    attackerCard: CARD_MAP.ignis_001,
    prevGame: state,
    result: res
  });

  assert.equal(steps.length, 1);
  assert.ok(steps[0].effects.includes('Atacante revelada!'));
  assert.ok(steps[0].effects.some((e) => e.includes('revelada!')));
});

test('buildContinuousFlightTimeline holds on each impact before dashing to the next target', () => {
  const source = { left: 200, top: 500, width: 140, height: 180 };
  const targets = [
    { rect: { left: 200, top: 150, width: 140, height: 180 }, stopRatio: 0.78, heavy: false },
    { rect: { left: 420, top: 150, width: 140, height: 180 }, stopRatio: 0.78, heavy: true }
  ];

  for (const speed of ['normal', 'rapido'] as const) {
    const timing = getChoreographyTiming(speed);
    const tl = buildContinuousFlightTimeline(source, targets, speed);
    assert.equal(tl.impactTimesMs.length, 2);
    const gapMs = tl.impactTimesMs[1] - tl.impactTimesMs[0];
    const minExpectedGap = timing.chainPauseMs + timing.reboundMs + timing.dashMs - 5;
    assert.ok(
      gapMs >= minExpectedGap,
      `Expected ${speed} gap ${gapMs}ms >= ${minExpectedGap}ms so player can read each hit`
    );
  }
});

test('getEnemyEffectRevealMs enforces a minimum readable reveal time across all speeds', () => {
  assert.ok(getEnemyEffectRevealMs('normal') >= getEnemyEffectRevealMs('rapido'));
  assert.equal(getEnemyEffectRevealMs('rapido'), ENEMY_EFFECT_REVEAL_MIN_MS);
  assert.ok(getEnemyEffectRevealMs('rapido') >= 1200);
  assert.ok(getEnemyEffectRevealMs('instantaneo') >= 1000);
});

test('getSpellEffectSummary returns clear Portuguese summaries for every spell effect', () => {
  assert.equal(getSpellEffectSummary(CARD_MAP.spell_001).summaryTone, 'attack_in');
  assert.match(getSpellEffectSummary(CARD_MAP.spell_001).summaryText, /-2/);
  assert.match(getSpellEffectSummary(CARD_MAP.spell_002).summaryText, /Todas/);
  assert.match(getSpellEffectSummary(CARD_MAP.spell_003).summaryText, /\+2 ATQ/);
  assert.match(getSpellEffectSummary(CARD_MAP.spell_004).summaryText, /\+3 DEF/);
  assert.match(getSpellEffectSummary(CARD_MAP.spell_005).summaryText, /\+2 Vida/);
  assert.match(getSpellEffectSummary(CARD_MAP.spell_006).summaryText, /\+2 Cartas/);
});

test('matchEnemyEffectCard matches enemy spells and relics without false positives on end-of-turn heals or discards', () => {
  const spellHit = matchEnemyEffectCard(
    { kind: 'spell', text: 'Lança de Brasa causou 2 de dano em Astris.' },
    CARD_CATALOG
  );
  assert.equal(spellHit?.id, 'spell_001');

  const healSpell = matchEnemyEffectCard(
    { kind: 'heal', text: 'Guardião da Maré usou Orvalho Restaurador em uma carta oculta (Pos. 2).' },
    CARD_CATALOG
  );
  assert.equal(healSpell?.id, 'spell_004');

  const drawSpell = matchEnemyEffectCard(
    { kind: 'draw', text: 'Correntes de Sabedoria: Guardião da Maré comprou 2 cartas.' },
    CARD_CATALOG
  );
  assert.equal(drawSpell?.id, 'spell_006');

  const relicHidden = matchEnemyEffectCard(
    { kind: 'relic', text: 'Guardião da Maré equipou Amuleto de Pérola em carta oculta (Pos. 2).' },
    CARD_CATALOG
  );
  assert.equal(relicHidden?.id, 'relic_005');

  // End-of-turn passive relic heal must NOT trigger a relic reveal cut-in
  const passiveHeal = matchEnemyEffectCard(
    { kind: 'heal', text: 'Amuleto de Pérola (carta oculta Pos. 2): +1 Vida no Núcleo.' },
    CARD_CATALOG
  );
  assert.equal(passiveHeal, null);

  // Discarding a spell card must NOT trigger a spell reveal cut-in
  const discardedSpell = matchEnemyEffectCard(
    { kind: 'discard', text: 'Guardião da Maré descartou Lança de Brasa (+2 Energia).' },
    CARD_CATALOG
  );
  assert.equal(discardedSpell, null);

  // Structured IDs take precedence without needing PT-BR text substrings
  const structuredSpell = matchEnemyEffectCard(
    { kind: 'spell', text: 'Generic spell cast text', cardId: 'spell_001' },
    CARD_CATALOG
  );
  assert.equal(structuredSpell?.id, 'spell_001');

  const structuredRelic = matchEnemyEffectCard(
    { kind: 'relic', text: 'Generic relic equip text', relicId: 'relic_005', cardId: 'ignis_001' },
    CARD_CATALOG
  );
  assert.equal(structuredRelic?.id, 'relic_005');

  // Passive pearl_amulet heal with relicId must still return null
  const structuredPassiveHeal = matchEnemyEffectCard(
    { kind: 'heal', text: 'End turn heal', relicId: 'relic_005', cardId: 'ignis_001' },
    CARD_CATALOG
  );
  assert.equal(structuredPassiveHeal, null);
});
