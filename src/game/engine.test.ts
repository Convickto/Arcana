import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_CATALOG, CARD_MAP, DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30 } from '../data/cards';
import { ELEMENT_ORDER, getElementalModifier, getElementBalanceStats } from '../data/elements';
import {
  castSpell,
  createInitialGameState,
  createOnlineGameState,
  createPlayerView,
  computeNextAiAction,
  discardCardFromHand,
  summonCreature,
  swapCardInHand,
  evolveCreature,
  endTurn,
  mapEventForSeat,
  pickBestDiscardOptionForAi,
  resolveAllPendingAttacks,
  resolveAttack,
  resolveDiscardPick,
  canEvolveCreature,
  equipRelic,
  MAX_RELICS_PER_CREATURE,
  getCreatureCurrentDef,
  getCreatureMaxDef,
  getCreatureAttack
} from './engine';
import {
  HIDDEN_CARD_ID,
  getDifficultyForLevel,
  getLevelFromXp,
  validateDeck
} from '../shared/protocol';
import { runBalanceSimulation } from './simulator';

function deterministicRng() {
  let s = 1234567;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

test('card catalog includes all 6 elemental lineages (54 creatures, 9 spells, 9 relics = 72)', () => {
  const creatures = CARD_CATALOG.filter((c) => c.category === 'creature');
  const stage1 = creatures.filter((c) => c.stage === 1);
  const evolved = creatures.filter((c) => (c.stage ?? 1) >= 2);
  const spells = CARD_CATALOG.filter((c) => c.category === 'spell');
  const relics = CARD_CATALOG.filter((c) => c.category === 'relic');

  assert.equal(CARD_CATALOG.length, 72);
  assert.equal(stage1.length, 18);
  assert.equal(evolved.length, 36);
  assert.equal(creatures.length, 54);
  assert.equal(spells.length, 9);
  assert.equal(relics.length, 9);
});

test('asymmetric elemental matrix is non-circular and balanced across all 6 elements', () => {
  // Check asymmetry: Water beats Fire (+1), Fire is resisted by Water (-1),
  // Earth is NOT +1 vs Fire in offense (0) even though Fire is -1 vs Earth.
  assert.equal(getElementalModifier('water', 'fire'), 1);
  assert.equal(getElementalModifier('fire', 'water'), -1);
  assert.equal(getElementalModifier('fire', 'earth'), -1);
  assert.equal(getElementalModifier('earth', 'fire'), 0);

  for (const el of ELEMENT_ORDER) {
    const stats = getElementBalanceStats(el);
    assert.equal(
      stats.netIndex,
      0,
      `Element ${el} netIndex should be exactly balanced at 0, got ${stats.netIndex}`
    );
  }
});

test('newly summoned creature cannot evolve on same turn, can evolve next turn preserving damage and relic', () => {
  const deck = Array(30).fill('ignis_001');
  deck[0] = 'relic_001'; // Garra de Obsidiana (+1 ATK)
  let state = createInitialGameState(deck, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  // Put ignis_001 in slot 0 and relic_001 in hand
  state.players.player.hand = ['ignis_001', 'relic_001', 'ignis_001'];
  state.players.player.energy = 5;

  const summoned = summonCreature(state, 'player', 0, 0);
  assert.equal(summoned.ok, true);
  state = summoned.state;

  // Cannot evolve immediately on summon turn
  const checkSameTurn = canEvolveCreature(state, 'player', 0);
  assert.equal(checkSameTurn.allowed, false);

  // Equip relic
  const rel = equipRelic(state, 'player', 0, 0);
  assert.equal(rel.ok, true);
  state = rel.state;

  // Simulate 2 damage taken
  state.players.player.board[0]!.damageTaken = 2;

  // Pass player turn -> AI turn -> player turn 2
  state = endTurn(state);
  state = endTurn(state);
  state.players.player.energy = 5;

  const checkNextTurn = canEvolveCreature(state, 'player', 0);
  assert.equal(checkNextTurn.allowed, true);
  assert.equal(checkNextTurn.options.length, 3); // Ignis has 3 branches: Draconar, Bastião, Solarion

  // Evolve into Ignis Bastião (cost 5, 2 ATK / 6 DEF)
  const evo = evolveCreature(state, 'player', 0, 'ignis_003');
  assert.equal(evo.ok, true);
  // Check balanced evolution cost curve across catalog
  for (const c of CARD_CATALOG) {
    if (c.category === 'creature' && c.stage === 2) assert.equal(c.cost, 5, `${c.id} Stage II should cost 5`);
    if (c.category === 'creature' && c.stage === 3) assert.equal(c.cost, 7, `${c.id} Stage III should cost 7`);
  }
  const c = evo.state.players.player.board[0]!;
  assert.equal(c.cardId, 'ignis_003');
  assert.equal(getCreatureAttack(c), 3); // 2 base + 1 relic kept!
  assert.equal(getCreatureMaxDef(c), 6);
  assert.equal(getCreatureCurrentDef(c), 4); // 6 - 2 preserved damage!
  assert.equal(c.relics.includes('relic_001'), true);
});

test('direct attack to open slot damages enemy core and triggers victory at 0 HP', () => {
  let state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  state.players.player.hand = ['ignis_005']; // Brasa-Pálida (3 ATK, +1 vs core = 4 dmg)
  state.players.player.energy = 4;
  state.players.ai.board = [null, null, null];
  state.players.ai.coreHp = 4;

  const s = summonCreature(state, 'player', 0, 1);
  assert.equal(s.ok, true);
  const atk = resolveAttack(s.state, 'player', 1);
  assert.equal(atk.ok, true);
  assert.equal(atk.damageDealt, 4);
  assert.equal(atk.state.players.ai.coreHp, 0);
  assert.equal(atk.state.status, 'victory');
});

test('Monte Carlo balance simulator proves Direct Evolution outperforms Hand Card Evolution', () => {
  const direct = runBalanceSimulation({
    deckSize: 30,
    energyModel: 'auto',
    boardSlots: 3,
    evolutionMode: 'direct',
    iterations: 200,
    seed: 99
  });
  const handCard = runBalanceSimulation({
    deckSize: 30,
    energyModel: 'auto',
    boardSlots: 3,
    evolutionMode: 'hand_card',
    iterations: 200,
    seed: 99
  });
  assert.ok(
    direct.evolutionConsistency > handCard.evolutionConsistency,
    `Expected direct (${direct.evolutionConsistency}%) > handCard (${handCard.evolutionConsistency}%)`
  );
  assert.ok(
    direct.deadHandRate <= handCard.deadHandRate,
    `Expected direct deadHand (${direct.deadHandRate}%) <= handCard (${handCard.deadHandRate}%)`
  );
});

test('starter decks contain only valid catalog IDs and 30 cards', () => {
  assert.equal(DEFAULT_PLAYER_DECK_30.length, 30);
  assert.equal(AI_DECK_NYMPHA_CONTROL_30.length, 30);
  for (const id of [...DEFAULT_PLAYER_DECK_30, ...AI_DECK_NYMPHA_CONTROL_30]) {
    assert.ok(CARD_MAP[id], `Missing card definition for ${id}`);
  }
});

test('validateDeck enforces size, max 3 copies, Stage I creatures, and minimum creature count', () => {
  assert.equal(validateDeck(DEFAULT_PLAYER_DECK_30).valid, true);
  assert.equal(validateDeck(AI_DECK_NYMPHA_CONTROL_30).valid, true);

  // Wrong deck size
  assert.equal(validateDeck(DEFAULT_PLAYER_DECK_30.slice(0, 29)).valid, false);

  // 4 copies of same card rejected
  const tooManyCopies = [...DEFAULT_PLAYER_DECK_30];
  tooManyCopies[0] = 'ignis_001';
  tooManyCopies[1] = 'ignis_001';
  tooManyCopies[2] = 'ignis_001';
  tooManyCopies[3] = 'ignis_001';
  assert.equal(validateDeck(tooManyCopies).valid, false);

  // Evolved creature rejected in starting deck
  const withEvolved = [...DEFAULT_PLAYER_DECK_30];
  withEvolved[0] = 'ignis_002';
  assert.equal(validateDeck(withEvolved).valid, false);

  // Unknown card ID rejected
  const withUnknown = [...DEFAULT_PLAYER_DECK_30];
  withUnknown[0] = 'fake_999';
  assert.equal(validateDeck(withUnknown).valid, false);
});

test('createPlayerView enforces Fog of War and flips perspective cleanly per seat', () => {
  let state = createOnlineGameState(
    'Marina',
    DEFAULT_PLAYER_DECK_30,
    'Lucas',
    AI_DECK_NYMPHA_CONTROL_30,
    deterministicRng()
  );
  state.players.player.hand = ['ignis_001', 'spell_001'];
  state.players.ai.hand = ['nympha_001', 'spell_004', 'relic_002'];
  state.status = 'victory'; // player seat ('Marina') won

  const p1View = createPlayerView(state, 'player', { roomCode: 'ABC123' });
  const p2View = createPlayerView(state, 'ai', { roomCode: 'ABC123' });

  // Perspective names and relative status flip cleanly
  assert.equal(p1View.me.name, 'Marina');
  assert.equal(p1View.opponent.name, 'Lucas');
  assert.equal(p1View.status, 'victory');

  assert.equal(p2View.me.name, 'Lucas');
  assert.equal(p2View.opponent.name, 'Marina');
  assert.equal(p2View.status, 'defeat');

  // Fog of War: opponent object has counts only, never hand IDs or deck array
  assert.equal(p1View.opponent.handCount, 3);
  assert.equal('hand' in p1View.opponent, false);
  assert.equal('deck' in p1View.opponent, false);

  assert.equal(p2View.opponent.handCount, 2);
  assert.equal('hand' in p2View.opponent, false);
  assert.equal('deck' in p2View.opponent, false);
});

test('leveled bot algorithm scales with player level and plays smarter lines at higher tiers', () => {
  assert.equal(getLevelFromXp(0), 1);
  assert.equal(getDifficultyForLevel(1), 'iniciante');
  assert.equal(getDifficultyForLevel(3), 'intermediario');
  assert.equal(getDifficultyForLevel(7), 'avancado');
  assert.equal(getDifficultyForLevel(12), 'mestre');

  // Setup a board where AI has lethal via buff_attack_2 on open lane (player HP = 4, AI creature = 2 ATK)
  let state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  state.activeSide = 'ai';
  state.phase = 'summon';
  state.players.player.coreHp = 4;
  state.players.player.board = [null, null, null];
  state.players.ai.energy = 3;
  state.players.ai.hand = ['spell_003']; // Fúria da Forja (+2 ATK)
  state.players.ai.board = [
    {
      instanceId: 'ai_1',
      cardId: 'nympha_001', // 2 ATK / 3 DEF
      slot: 0,
      currentDef: 3,
      maxDef: 3,
      damageTaken: 0,
      baseAttack: 2,
      tempAttackBonus: 0,
      tempDefBonus: 0,
      permanentAttackBonus: 0,
      permanentDefBonus: 0,
      relics: [],
      turnsOnBoard: 1,
      hasAttackedThisTurn: false,
      evolvedThisTurn: false,
      shellUsedThisTurn: false,
      evolutionHistory: ['nympha_001'],
      revealed: true
    },
    null,
    null
  ];

  // Beginner skips buff spell optimization and swings directly (missing immediate lethal)
  const beginnerAction = computeNextAiAction(state, 'iniciante');
  assert.equal(beginnerAction.type, 'attack');

  // Advanced & Master spot the exact lethal buff_attack_2 + open lane combo
  const advancedAction = computeNextAiAction(state, 'avancado');
  const masterAction = computeNextAiAction(state, 'mestre');
  assert.equal(advancedAction.type, 'spell');
  assert.equal(masterAction.type, 'spell');
});

test('createPlayerView provides sorted unordered deckRemaining and public discard without leaking draw order', () => {
  const state = createOnlineGameState(
    'Marina',
    DEFAULT_PLAYER_DECK_30,
    'Lucas',
    AI_DECK_NYMPHA_CONTROL_30,
    deterministicRng()
  );
  // Intentionally reverse-ordered deck
  state.players.player.deck = ['spell_006', 'ignis_001', 'relic_001', 'ignis_001'];
  state.players.player.discard = ['spell_001'];
  state.players.ai.discard = ['spell_004', 'nympha_001'];

  const p1View = createPlayerView(state, 'player');
  const keys = Object.keys(p1View.me.deckRemaining);
  assert.deepEqual(keys, ['ignis_001', 'relic_001', 'spell_006']);
  assert.equal(p1View.me.deckRemaining.ignis_001, 2);
  assert.equal(p1View.me.deckRemaining.spell_006, 1);
  assert.equal(
    Object.values(p1View.me.deckRemaining).reduce((a, b) => a + b, 0),
    p1View.me.deckCount
  );
  assert.deepEqual(p1View.me.discard, ['spell_001']);
  assert.deepEqual(p1View.opponent.discard, ['spell_004', 'nympha_001']);
  assert.equal('deckRemaining' in p1View.opponent, false);
});

test('Turn 1 defense deploys opening defender without accumulating energy and emits buff event on cinder_fury kill', () => {
  let state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  assert.equal(state.players.player.coreHp, 30);
  assert.equal(state.players.ai.coreHp, 30);
  assert.equal(state.players.player.energy, 2);
  assert.equal(state.players.player.maxEnergy, 2);

  // Opponent starts Turn 1 with a defending creature in slot 1 (using its Turn-1 energy budget)
  const defender = state.players.ai.board[1];
  assert.ok(defender, 'AI must deploy a Turn-1 defender');
  const defenderCost = CARD_MAP[defender!.cardId]!.cost;
  assert.equal(state.players.ai.hand.length, 3);
  assert.equal(state.players.ai.energy, Math.max(0, 2 - defenderCost));

  // Ending Player 1's first turn does NOT grant extra accumulated energy to AI on Turn 1, and refills AI hand to 4
  const aiTurn = endTurn(state);
  assert.equal(aiTurn.turn, 1);
  assert.equal(aiTurn.activeSide, 'ai');
  assert.equal(aiTurn.players.ai.energy, Math.max(0, 2 - defenderCost));
  assert.equal(aiTurn.players.ai.maxEnergy, 2);
  assert.equal(aiTurn.players.ai.hand.length, 4);

  // Ending AI Turn 1 transitions cleanly to Player Turn 2 with 3/3 energy and refilled hand
  const p2Turn = endTurn(aiTurn);
  assert.equal(p2Turn.turn, 2);
  assert.equal(p2Turn.activeSide, 'player');
  assert.equal(p2Turn.players.player.energy, 3);
  assert.equal(p2Turn.players.player.maxEnergy, 3);
  assert.equal(p2Turn.players.player.hand.length, 4);

  // Cinder Fury kill emits clean 'buff' event kind
  state.players.player.board = [
    {
      instanceId: 'p_fox',
      cardId: 'ignis_006', // Raposa de Enxofre (5 ATK, cinder_fury)
      slot: 0,
      currentDef: 3,
      maxDef: 3,
      damageTaken: 0,
      baseAttack: 5,
      tempAttackBonus: 0,
      tempDefBonus: 0,
      permanentAttackBonus: 0,
      permanentDefBonus: 0,
      relics: [],
      turnsOnBoard: 1,
      hasAttackedThisTurn: false,
      evolvedThisTurn: false,
      shellUsedThisTurn: false,
      evolutionHistory: ['ignis_005', 'ignis_006'],
      revealed: true
    },
    null,
    null
  ];
  state.players.ai.board = [
    {
      instanceId: 'a_target',
      cardId: 'ignis_001', // 3 DEF
      slot: 0,
      currentDef: 3,
      maxDef: 3,
      damageTaken: 0,
      baseAttack: 1,
      tempAttackBonus: 0,
      tempDefBonus: 0,
      permanentAttackBonus: 0,
      permanentDefBonus: 0,
      relics: [],
      turnsOnBoard: 1,
      hasAttackedThisTurn: false,
      evolvedThisTurn: false,
      shellUsedThisTurn: false,
      evolutionHistory: ['ignis_001'],
      revealed: true
    },
    null,
    null
  ];

  const atk = resolveAttack(state, 'player', 0);
  assert.equal(atk.ok, true);
  assert.equal(atk.state.players.player.board[0]?.permanentAttackBonus, 1);
  assert.equal(atk.state.log.some((ev) => ev.kind === 'buff'), true);
});

function makeTestCreature(cardId: string, slot: number, overrides: Partial<{
  currentDef: number;
  maxDef: number;
  damageTaken: number;
  baseAttack: number;
  permanentAttackBonus: number;
  tempAttackBonus: number;
  shellUsedThisTurn: boolean;
  revealed: boolean;
}> = {}) {
  const def = CARD_MAP[cardId]!;
  const maxDef = overrides.maxDef ?? (def.defense ?? 1);
  const damageTaken = overrides.damageTaken ?? 0;
  return {
    instanceId: `test_${cardId}_${slot}`,
    cardId,
    slot,
    currentDef: overrides.currentDef ?? Math.max(0, maxDef - damageTaken),
    maxDef,
    damageTaken,
    baseAttack: overrides.baseAttack ?? (def.attack ?? 1),
    tempAttackBonus: overrides.tempAttackBonus ?? 0,
    tempDefBonus: 0,
    permanentAttackBonus: overrides.permanentAttackBonus ?? 0,
    permanentDefBonus: 0,
    relics: [],
    turnsOnBoard: 1,
    hasAttackedThisTurn: false,
    evolvedThisTurn: false,
    shellUsedThisTurn: overrides.shellUsedThisTurn ?? false,
    evolutionHistory: [cardId],
    revealed: overrides.revealed ?? true
  };
}

test('Ataque em sequência deals 100% to primary and 50% (min 1) to flanking enemies for Stage I/II with zero retaliation', () => {
  let state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  // 3 ATK Stage I attacker vs three 4 DEF Fire enemies -> 3 primary, 1 (floor(3/2)) on each flank
  state.players.player.board = [
    makeTestCreature('ignis_005', 0, { maxDef: 3, currentDef: 3 }), // 3 ATK Fire Stage I
    null,
    null
  ];
  state.players.ai.board = [
    makeTestCreature('ignis_001', 0, { maxDef: 4, currentDef: 4 }),
    makeTestCreature('ignis_001', 1, { maxDef: 4, currentDef: 4 }),
    makeTestCreature('ignis_001', 2, { maxDef: 4, currentDef: 4 })
  ];
  state.players.ai.coreHp = 30;

  const res = resolveAttack(state, 'player', 0);
  assert.equal(res.ok, true);
  assert.equal(res.damageDealt, 3);
  assert.equal(res.retaliation, 0);
  // Attacker takes ZERO damage from defending creatures
  assert.equal(res.state.players.player.board[0]?.currentDef, 3);
  assert.equal(res.state.players.player.board[0]?.damageTaken, 0);
  // Primary takes 3 (4 -> 1 DEF), flanks take 1 each (4 -> 3 DEF), Core untouched
  assert.equal(res.state.players.ai.board[0]?.currentDef, 1);
  assert.equal(res.state.players.ai.board[1]?.currentDef, 3);
  assert.equal(res.state.players.ai.board[2]?.currentDef, 3);
  assert.equal(res.state.players.ai.coreHp, 30);
  assert.deepEqual(
    res.chainHits.map((h) => ({ slot: h.targetSlot, amount: h.amount, killed: h.killed, mitigated: h.mitigated })),
    [
      { slot: 1, amount: 1, killed: false, mitigated: 0 },
      { slot: 2, amount: 1, killed: false, mitigated: 0 }
    ]
  );
  assert.equal(res.state.stats.playerDamageDealt, 5);

  // Vice-versa: on AI's turn, AI attacker takes ZERO retaliation from player's defenders
  const aiState = endTurn(res.state);
  const aiRes = resolveAttack(aiState, 'ai', 0);
  assert.equal(aiRes.ok, true);
  assert.equal(aiRes.retaliation, 0);
  assert.equal(aiRes.state.players.ai.board[0]?.damageTaken, 3);
  assert.equal(aiRes.state.players.player.board[0]?.currentDef, 1);
});

test('Stage III deals 100% full sweep in sequence while Stage II respects obsidian_shell and cinder_fury cap', () => {
  // Case 1: Stage III (ignis_009, 6 ATK Fire) deals 100% (6 dmg) to all 3 enemies + 1 solar_surge to Core
  let s3 = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  s3.players.player.board = [makeTestCreature('ignis_009', 0), null, null];
  s3.players.ai.board = [
    makeTestCreature('ignis_001', 0, { maxDef: 7, currentDef: 7 }),
    makeTestCreature('ignis_001', 1, { maxDef: 7, currentDef: 7 }),
    makeTestCreature('ignis_001', 2, { maxDef: 7, currentDef: 7 })
  ];
  s3.players.ai.coreHp = 30;
  const r3 = resolveAttack(s3, 'player', 0);
  assert.equal(r3.damageDealt, 6);
  assert.equal(r3.retaliation, 0);
  assert.equal(r3.state.players.ai.board[0]?.currentDef, 1);
  assert.equal(r3.state.players.ai.board[1]?.currentDef, 1);
  assert.equal(r3.state.players.ai.board[2]?.currentDef, 1);
  assert.equal(r3.state.players.ai.coreHp, 29); // solar_surge +1

  // Case 2: Stage II (ignis_006, 5 ATK Fire, cinder_fury) deals floor(5/2)=2 to flanks, reduced to 1 by Casca
  let s2 = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  s2.players.player.board = [makeTestCreature('ignis_006', 0), null, null];
  s2.players.ai.board = [
    makeTestCreature('ignis_001', 0), // 3 DEF -> 5 -> KO
    makeTestCreature('ignis_007', 1, { shellUsedThisTurn: false }), // 4 DEF + Casca -> 2 - 1 = 1 dmg
    makeTestCreature('ignis_001', 2)  // 3 DEF -> 2 dmg
  ];
  s2.players.ai.coreHp = 30;

  const res = resolveAttack(s2, 'player', 0);
  assert.equal(res.ok, true);
  assert.equal(res.retaliation, 0);
  assert.equal(res.state.players.ai.board[0], null);
  assert.equal(res.state.players.ai.board[1]?.currentDef, 3);
  assert.equal(res.state.players.ai.board[2]?.currentDef, 1);
  assert.equal(res.state.players.ai.coreHp, 30);
  assert.deepEqual(
    res.chainHits.map((h) => ({ slot: h.targetSlot, amount: h.amount, killed: h.killed, mitigated: h.mitigated })),
    [
      { slot: 1, amount: 1, killed: false, mitigated: 1 },
      { slot: 2, amount: 2, killed: false, mitigated: 0 }
    ]
  );
  assert.equal(res.state.players.player.board[0]?.permanentAttackBonus, 1);
  assert.equal(res.state.players.player.board[0]?.damageTaken, 0);
});

test('Ataque em sequência wraps cyclically from slot 2 -> 0 and stacks with solar_surge Core splash', () => {
  let state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  // ignis_004 = Solarion (3 ATK, Stage II, solar_surge) in slot 2
  state.players.player.board = [null, null, makeTestCreature('ignis_004', 2)];
  state.players.ai.board = [
    makeTestCreature('ignis_001', 0, { maxDef: 4, currentDef: 4 }), // slot 0 (wrapped from slot 2!)
    null,
    makeTestCreature('ignis_001', 2, { maxDef: 4, currentDef: 4 })  // slot 2 (primary target)
  ];
  state.players.ai.coreHp = 30;

  const res = resolveAttack(state, 'player', 2);
  assert.equal(res.damageDealt, 3);
  assert.equal(res.retaliation, 0);
  assert.deepEqual(
    res.chainHits.map((h) => ({ slot: h.targetSlot, amount: h.amount, killed: h.killed })),
    [{ slot: 0, amount: 1, killed: false }]
  );
  assert.equal(res.state.players.ai.board[0]?.currentDef, 3);
  assert.equal(res.state.players.ai.board[2]?.currentDef, 1);
  assert.equal(res.state.players.ai.coreHp, 29); // only solar_surge +1 splash
  assert.equal(res.state.players.player.board[2]?.damageTaken, 0);
});

test('Audit regression: tempDefBonus expiration resolves 0-DEF deaths, solar_surge logs event, and direct_damage_2 logs Casca mitigation', () => {
  // 1. Creature surviving only due to Muralha de Maré (+1 tempDefBonus) dies cleanly when temp buff expires at endTurn
  let state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  state.players.player.board = [makeTestCreature('ignis_001', 0, { damageTaken: 3 }), null, null];
  state.players.player.board[0]!.tempDefBonus = 1;
  state.players.player.board[0]!.currentDef = getCreatureCurrentDef(state.players.player.board[0]!);
  assert.equal(state.players.player.board[0]!.currentDef, 1);

  const afterEnd = endTurn(state);
  assert.equal(afterEnd.players.player.board[0], null, '0-DEF zombie must be destroyed when tempDefBonus expires');
  assert.equal(afterEnd.players.player.discard.includes('ignis_001'), true);

  // 2. Pulso Solar emits explicit Core damage event & caps overkill in playerDamageDealt
  let sSolar = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  sSolar.players.player.board = [makeTestCreature('ignis_004', 0), null, null]; // 3 ATK Solarion
  sSolar.players.ai.board = [makeTestCreature('ignis_001', 0, { damageTaken: 2 }), null, null]; // 1 DEF remaining
  sSolar.stats.playerDamageDealt = 0;

  const rSolar = resolveAttack(sSolar, 'player', 0);
  assert.equal(rSolar.ok, true);
  assert.equal(rSolar.state.players.ai.coreHp, 29);
  assert.equal(rSolar.state.stats.playerDamageDealt, 2, '1 DEF absorbed + 1 Pulso Solar = 2');
  assert.equal(
    rSolar.state.log.some((ev) => ev.targetSlot === 'core' && ev.amount === 1 && ev.text.includes('Pulso Solar')),
    true
  );

  // 3. Lança de Brasa logs actual mitigated damage (1) against obsidian_shell
  let sSpell = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  sSpell.players.player.hand = ['spell_001'];
  sSpell.players.player.energy = 3;
  sSpell.players.ai.board = [makeTestCreature('ignis_007', 0, { shellUsedThisTurn: false }), null, null];
  const rSpell = castSpell(sSpell, 'player', 0, 'ai', 0);
  assert.equal(rSpell.ok, true);
  assert.equal(rSpell.state.log[0].amount, 1);
  assert.match(rSpell.state.log[0].text, /Casca -1/);
});

test('Stat sync regression: equipRelic and tide_shield_2 sync currentDef immediately, createPlayerView does not double-count, and endTurn resets temp bonuses cleanly', () => {
  let state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  state.players.player.coreHp = 26;
  state.players.player.board = [makeTestCreature('ignis_001', 0), null, null]; // base 3 DEF
  state.players.player.hand = ['relic_005', 'spell_005']; // Amuleto de Pérola (+1 perm DEF) + Muralha de Maré (+1 temp DEF)
  state.players.player.energy = 10;

  const eq = equipRelic(state, 'player', 0, 0);
  assert.equal(eq.ok, true);
  assert.equal(eq.state.players.player.board[0]!.permanentDefBonus, 1);
  assert.equal(eq.state.players.player.board[0]!.currentDef, 4);

  const sp = castSpell(eq.state, 'player', 0, 'player', 0);
  assert.equal(sp.ok, true);
  const buffed = sp.state.players.player.board[0]!;
  assert.equal(buffed.tempDefBonus, 1);
  assert.equal(buffed.currentDef, 5);
  assert.equal(getCreatureMaxDef(buffed), 5);

  // Filtered view must report exact 5/5 (never double-adding permanentDefBonus + tempDefBonus)
  const view = createPlayerView(sp.state, 'player');
  assert.equal(view.me.board[0]!.currentDef, 5);
  assert.equal(view.me.board[0]!.maxDef, 5);

  // endTurn clears tempDefBonus cleanly AND emits slot for Amuleto de Pérola
  const afterEnd = endTurn(sp.state);
  const afterBoard = afterEnd.players.player.board[0]!;
  assert.equal(afterBoard.tempDefBonus, 0);
  assert.equal(afterBoard.currentDef, 4);
  assert.equal(getCreatureMaxDef(afterBoard), 4);
  assert.equal(afterEnd.players.player.coreHp, 29);
  assert.equal(
    afterEnd.log.some((ev) => ev.kind === 'heal' && ev.targetSlot === 'core' && ev.slot === 0 && ev.text.includes('Amuleto de Pérola')),
    true
  );
});

test('Configurable hand size (3, 4, 5) completes hand each turn and Turn-1 defender shields Core from off-lane attacks', () => {
  for (const handSize of [3, 4, 5] as const) {
    let state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), handSize);
    assert.equal(state.targetHandSize, handSize);
    assert.equal(state.players.player.hand.length, handSize);
    assert.ok(state.players.ai.board[1], `Turn 1 AI defender must be present for handSize=${handSize}`);

    // Summon creature in slot 0 and attack: must redirect to AI's Turn-1 defender in slot 1 (Core untouched!)
    const creatureIdx = state.players.player.hand.findIndex((id) => CARD_MAP[id]?.category === 'creature' && (CARD_MAP[id]?.cost ?? 99) <= 2);
    assert.ok(creatureIdx >= 0);
    const s = summonCreature(state, 'player', creatureIdx, 0);
    assert.equal(s.ok, true);
    assert.equal(s.state.players.player.hand.length, handSize - 1);

    const atk = resolveAttack(s.state, 'player', 0);
    assert.equal(atk.ok, true);
    assert.equal(atk.retaliation, 0);
    assert.equal(atk.state.players.ai.coreHp, 30, 'Enemy Core must stay protected while any defender stands');

    // Cycle back to Player Turn 2 -> hand must refill exactly up to configured handSize
    const aiTurn = endTurn(atk.state);
    assert.equal(aiTurn.players.ai.hand.length, handSize);
    const p2Turn = endTurn(aiTurn);
    assert.equal(p2Turn.players.player.hand.length, handSize);
  }
});

test('discardCardFromHand refunds full cost with 3-card discover pick and swapCardInHand is free 1x/turn with discard lock', () => {
  const rng = deterministicRng();
  let state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, rng, 4);
  state.players.player.hand = ['relic_001', 'spell_001', 'spell_003', 'ignis_001'];
  state.players.player.deck = ['nympha_001', 'ignis_005', 'terra_001', 'aeris_001', 'ignis_001'];
  state.players.player.energy = 2;

  // 1. Free swap (0 energy cost/refund), 1x/turn, marks newly drawn card as locked against discard
  const swapped = swapCardInHand(state, 'player', 0);
  assert.equal(swapped.ok, true);
  assert.equal(swapped.discardedCardId, 'relic_001');
  assert.equal(swapped.drawnCardId, 'nympha_001');
  assert.equal(swapped.state.players.player.energy, 2, 'Swap must neither cost nor refund energy');
  assert.equal(swapped.state.players.player.usedSwapThisTurn, true);
  assert.equal(swapped.state.players.player.swappedHandIndex, 3);
  assert.equal(swapped.state.players.player.discard.includes('relic_001'), true);
  assert.equal(swapped.state.players.player.hand[3], 'nympha_001');

  // Cannot swap twice in the same turn
  assert.equal(swapCardInHand(swapped.state, 'player', 0).ok, false);

  // Cannot discard the card received via swap in the same turn (even after playing another card before it!)
  assert.equal(discardCardFromHand(swapped.state, 'player', 3).ok, false);
  const afterSummon = summonCreature(swapped.state, 'player', 2, 0); // summon ignis_001 from before swapped card
  assert.equal(afterSummon.ok, true);
  assert.equal(afterSummon.state.players.player.swappedHandIndex, 2, 'swappedHandIndex must shift down when an earlier card is removed');
  assert.equal(discardCardFromHand(afterSummon.state, 'player', 2).ok, false, 'Swapped card stays locked after index shift');

  // 2. Discard a different card (spell_001, cost 2) -> refunds full cost + reveals 3 deck options
  const energyBefore = afterSummon.state.players.player.energy;
  const spellCost = CARD_MAP['spell_001'].cost;
  const deckCountBefore = afterSummon.state.players.player.deck.length;
  const discarded = discardCardFromHand(afterSummon.state, 'player', 0, rng);
  assert.equal(discarded.ok, true);
  assert.equal(discarded.energyGained, spellCost);
  assert.equal(discarded.state.players.player.energy, energyBefore + spellCost);
  assert.equal(discarded.state.players.player.usedDiscardThisTurn, true);
  assert.equal(discarded.state.players.player.discard.includes('spell_001'), true);
  assert.equal(discarded.state.players.player.pendingDiscardOptions?.length, 3);
  assert.equal(discarded.state.players.player.deck.length, deckCountBefore - 3);

  // Cannot discard a second time or swap while pick modal is pending
  assert.equal(discardCardFromHand(discarded.state, 'player', 0, rng).ok, false);

  // Fog-of-War: opponent view never sees the 3 options or reserved card
  const oppViewPending = createPlayerView(discarded.state, 'ai');
  assert.equal(oppViewPending.opponent.hasPendingDiscardPick, true);
  assert.equal(oppViewPending.opponent.hasReservedNextDraw, false);
  assert.equal('pendingDiscardOptions' in oppViewPending.opponent, false);

  // 3. Pick 1 of the 3 revealed cards -> other 2 return to deck, chosen card is reserved
  const chosenExpected = discarded.state.players.player.pendingDiscardOptions![1];
  const picked = resolveDiscardPick(discarded.state, 'player', 1, rng);
  assert.equal(picked.ok, true);
  assert.equal(picked.chosenCardId, chosenExpected);
  assert.equal(picked.state.players.player.pendingDiscardOptions, null);
  assert.equal(picked.state.players.player.reservedNextDrawCardId, chosenExpected);
  assert.equal(picked.state.players.player.deck.length, deckCountBefore - 1, 'Unchosen 2 cards must return to deck');

  const oppViewReserved = createPlayerView(picked.state, 'ai');
  assert.equal(oppViewReserved.opponent.hasReservedNextDraw, true);
  assert.equal(oppViewReserved.opponent.hasPendingDiscardPick, false);
  assert.ok(!oppViewReserved.log[0].text.includes(CARD_MAP[chosenExpected].name), 'Reserved card name must stay hidden from opponent');

  // 4. Advance through AI turn back to Player Turn 2 -> reserved card delivered & per-turn flags reset
  const aiTurn = endTurn(picked.state);
  const p2Turn = endTurn(aiTurn);
  assert.equal(p2Turn.players.player.reservedNextDrawCardId, null);
  assert.equal(p2Turn.players.player.usedDiscardThisTurn, false);
  assert.equal(p2Turn.players.player.usedSwapThisTurn, false);
  assert.equal(p2Turn.players.player.swappedHandIndex, null);
  assert.equal(p2Turn.players.player.hand.includes(chosenExpected), true, 'Reserved card must be delivered on next turn');

  // 5. Energy refund respects MAX_ENERGY_CAP (10)
  const capState = { ...state, players: { ...state.players, player: { ...state.players.player, energy: 9, maxEnergy: 9 } } };
  const capDiscard = discardCardFromHand(capState, 'player', 1, rng); // spell_001 costs 2
  assert.equal(capDiscard.ok, true);
  assert.equal(capDiscard.state.players.player.energy, 10);
  assert.equal(capDiscard.energyGained, 1);

  // 6. Combat phase rejects discard & swap
  const combatState = { ...state, phase: 'combat' as const };
  assert.equal(discardCardFromHand(combatState, 'player', 0).ok, false);
  assert.equal(swapCardInHand(combatState, 'player', 0).ok, false);

  // 7. Auto-resolve dangling pendingDiscardOptions cleanly on endTurn so cards are never lost
  const danglingDeckTotal = discarded.state.players.player.deck.length + (discarded.state.players.player.pendingDiscardOptions?.length ?? 0);
  const afterDanglingEnd = endTurn(discarded.state);
  assert.equal(afterDanglingEnd.players.player.pendingDiscardOptions, null);
  assert.ok(afterDanglingEnd.players.player.reservedNextDrawCardId);
  assert.equal(afterDanglingEnd.players.player.deck.length, danglingDeckTotal - 1);

  // 8. Bot stuck with only dead relics/buffs prefers free swap first, then discard (and picks a valid option)
  const stuckAi = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  stuckAi.activeSide = 'ai';
  stuckAi.phase = 'summon';
  stuckAi.players.ai.board = [null, null, null];
  stuckAi.players.ai.hand = ['relic_001', 'spell_003'];
  stuckAi.players.ai.deck = ['nympha_001', 'ignis_001', 'terra_001'];
  stuckAi.players.ai.energy = 0;
  assert.equal(computeNextAiAction(stuckAi, 'intermediario').type, 'swap');

  stuckAi.players.ai.usedSwapThisTurn = true;
  stuckAi.players.ai.swappedHandIndex = 1;
  const aiDiscardStep = computeNextAiAction(stuckAi, 'intermediario');
  assert.equal(aiDiscardStep.type, 'discard');
  if (aiDiscardStep.type === 'discard') {
    const aiDisc = discardCardFromHand(stuckAi, 'ai', aiDiscardStep.handIndex, rng);
    assert.equal(aiDisc.ok, true);
    const bestOpt = pickBestDiscardOptionForAi(aiDisc.state, 'ai');
    assert.equal(resolveDiscardPick(aiDisc.state, 'ai', bestOpt, rng).ok, true);
  }
});

test('Hidden board placement: summonCreature & opening defender start face-down until acting, taking spell impact, or evolving', () => {
  let state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);

  // AI Turn-1 opening defender starts hidden from player
  const aiDefender = state.players.ai.board[1];
  assert.ok(aiDefender);
  assert.equal(aiDefender.revealed, false);

  // Player view masks AI opening defender completely while keeping AI view full
  const pViewInit = createPlayerView(state, 'player');
  const maskedAiDef = pViewInit.opponent.board[1];
  assert.ok(maskedAiDef);
  assert.equal(maskedAiDef.cardId, HIDDEN_CARD_ID);
  assert.equal(maskedAiDef.isHidden, true);
  assert.equal(maskedAiDef.revealed, false);
  assert.equal(maskedAiDef.baseAttack, 0);
  assert.equal(maskedAiDef.currentDef, 0);
  assert.equal(maskedAiDef.maxDef, 0);
  assert.deepEqual(maskedAiDef.relics, []);
  assert.deepEqual(maskedAiDef.evolutionHistory, []);

  // Player summons ignis_001 -> starts hidden (`revealed: false`)
  state.players.player.hand = ['ignis_001', 'relic_001', 'spell_001', 'spell_002'];
  state.players.player.energy = 10;
  const s = summonCreature(state, 'player', 0, 0);
  assert.equal(s.ok, true);
  state = s.state;
  assert.equal(state.players.player.board[0]?.revealed, false);
  assert.equal(state.log[0].text.includes('Ignis'), true);
  assert.equal(state.log[0].hiddenText?.includes('carta oculta'), true);

  // Owner still sees real stats; Opponent (ai) sees card back & sanitized log
  const ownerView = createPlayerView(state, 'player');
  assert.equal(ownerView.me.board[0]?.cardId, 'ignis_001');
  assert.equal(ownerView.me.board[0]?.revealed, false);
  assert.equal(ownerView.me.board[0]?.isHidden, false);

  const oppView = createPlayerView(state, 'ai');
  assert.equal(oppView.opponent.board[0]?.cardId, HIDDEN_CARD_ID);
  assert.equal(oppView.opponent.board[0]?.isHidden, true);
  assert.equal(oppView.log[0].text.includes('Ignis'), false);
  assert.equal(oppView.log[0].text.includes('oculta'), true);

  // Equipping a relic keeps player creature hidden until action
  const rel = equipRelic(state, 'player', 0, 0);
  assert.equal(rel.ok, true);
  state = rel.state;
  assert.equal(state.players.player.board[0]?.revealed, false);
  const oppAfterRelic = createPlayerView(state, 'ai');
  assert.equal(oppAfterRelic.opponent.board[0]?.cardId, HIDDEN_CARD_ID);
  assert.deepEqual(oppAfterRelic.opponent.board[0]?.relics, []);

  // Attacking reveals BOTH hidden attacker AND hidden defending blocker
  const atk = resolveAttack(state, 'player', 0);
  assert.equal(atk.ok, true);
  state = atk.state;
  assert.equal(state.players.player.board[0]?.revealed, true);
  assert.equal(state.log.some((ev) => ev.kind === 'reveal' && ev.side === 'player'), true);
  // Note: AI defender might survive or die; if it survived, it is revealed, and either way a reveal event was logged if AI slot had a hidden card
  assert.equal(state.log.some((ev) => ev.kind === 'reveal' && ev.side === 'ai'), true);

  // Direct damage spell reveals surviving hidden enemy creature
  let spellState = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  spellState.players.player.hand = ['spell_001', 'spell_002'];
  spellState.players.player.energy = 8;
  spellState.players.ai.board = [
    makeTestCreature('ignis_007', 0, { revealed: false }), // 4 DEF
    makeTestCreature('nympha_001', 1, { revealed: false }), // 4 DEF
    null
  ];
  const spSingle = castSpell(spellState, 'player', 0, 'ai', 0);
  assert.equal(spSingle.ok, true);
  assert.equal(spSingle.state.players.ai.board[0]?.revealed, true);
  assert.equal(spSingle.state.players.ai.board[1]?.revealed, false); // untouched stays hidden

  const spAoe = castSpell(spSingle.state, 'player', 0, 'ai');
  assert.equal(spAoe.ok, true);
  assert.equal(spAoe.state.players.ai.board[1]?.revealed, true);

  // Evolving reveals hidden card
  let evoState = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  evoState.players.player.board = [makeTestCreature('ignis_001', 0, { revealed: false }), null, null];
  evoState.players.player.energy = 8;
  const evo = evolveCreature(evoState, 'player', 0, 'ignis_002');
  assert.equal(evo.ok, true);
  assert.equal(evo.state.players.player.board[0]?.revealed, true);
});

test('Bot AI does not snoop stats/elements of unrevealed player cards when picking actions', () => {
  const state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  state.activeSide = 'ai';
  state.phase = 'summon';
  state.players.ai.energy = 4;
  state.players.ai.hand = ['spell_001']; // direct_damage_2 (cost 2)
  state.players.ai.board = [makeTestCreature('nympha_001', 0, { revealed: true }), null, null];

  // Player has a hidden 2-DEF creature in slot 0 and a revealed 2-DEF creature in slot 2
  const hiddenTarget = makeTestCreature('ignis_001', 0, { maxDef: 2, currentDef: 2, revealed: false });
  const revealedTarget = makeTestCreature('ignis_001', 2, { maxDef: 2, currentDef: 2, revealed: true });
  state.players.player.board = [hiddenTarget, null, revealedTarget];

  // Even Mestre AI should pick the confirmed 2-DEF kill on revealed slot 2 rather than cheating on hidden slot 0
  const action = computeNextAiAction(state, 'mestre');
  assert.equal(action.type, 'spell');
  assert.equal(action.targetSlot, 2);
});

test('AI regression: Beginner attacks without stalling, equips relics, cycles dead hands; lethal & buff targeting fixed', () => {
  // 1. Beginner attacks even a face-down defender with 1 ATK (zero retaliation on own turn)
  let s1 = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  s1.activeSide = 'ai';
  s1.phase = 'summon';
  s1.players.ai.energy = 0;
  s1.players.ai.hand = [];
  s1.players.ai.board = [makeTestCreature('nympha_001', 0, { revealed: false, baseAttack: 1 }), null, null];
  s1.players.player.board = [makeTestCreature('ignis_001', 0, { revealed: false }), null, null];
  const atkAction = computeNextAiAction(s1, 'iniciante');
  assert.equal(atkAction.type, 'attack');
  assert.equal(atkAction.slot, 0);

  // 2. Beginner equips playable relic instead of wasting it
  let s2 = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  s2.activeSide = 'ai';
  s2.phase = 'summon';
  s2.players.ai.energy = 2;
  s2.players.ai.hand = ['relic_001'];
  s2.players.ai.board = [makeTestCreature('nympha_001', 0, { revealed: true }), null, null];
  assert.equal(computeNextAiAction(s2, 'iniciante').type, 'relic');

  // 3. Beginner cycles stuck hand on empty board
  let s3 = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  s3.activeSide = 'ai';
  s3.phase = 'summon';
  s3.players.ai.energy = 3;
  s3.players.ai.hand = ['relic_001', 'spell_003'];
  s3.players.ai.board = [null, null, null];
  const cycle = computeNextAiAction(s3, 'iniciante');
  assert.ok(cycle.type === 'swap' || cycle.type === 'discard');

  // 4. Intermediate never wastes buff_attack_2 on a creature that already attacked
  let s4 = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  s4.activeSide = 'ai';
  s4.phase = 'summon';
  s4.players.ai.energy = 2;
  s4.players.ai.hand = ['spell_003'];
  const c0 = makeTestCreature('nympha_001', 0);
  c0.hasAttackedThisTurn = true;
  const c1 = makeTestCreature('ignis_001', 1);
  c1.hasAttackedThisTurn = false;
  s4.players.ai.board = [c0, c1, null];
  const interAction = computeNextAiAction(s4, 'intermediario');
  assert.equal(interAction.type, 'spell');
  assert.equal(interAction.targetSlot, 1);

  // 5. Master/Advanced spot multi-ally lethal by clearing a single revealed <=2 HP blocker
  let s5 = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  s5.activeSide = 'ai';
  s5.phase = 'summon';
  s5.players.player.coreHp = 6;
  s5.players.player.board = [makeTestCreature('ignis_001', 0, { maxDef: 2, currentDef: 2, revealed: true }), null, null];
  s5.players.ai.energy = 2;
  s5.players.ai.hand = ['spell_001']; // direct_damage_2
  s5.players.ai.board = [
    makeTestCreature('ignis_001', 0, { baseAttack: 3, revealed: true }),
    makeTestCreature('nympha_001', 1, { baseAttack: 3, revealed: true }),
    null
  ];
  const lethalMestre = computeNextAiAction(s5, 'mestre');
  assert.equal(lethalMestre.type, 'spell');
  assert.equal(lethalMestre.targetSlot, 0);
});

test('resolveAllPendingAttacks executes ready attacks left-to-right and swapCardInHand hides drawn card from opponent', () => {
  // 1. resolveAllPendingAttacks runs slot 0 -> 1 -> 2 and stops cleanly when Core reaches 0
  let s = createOnlineGameState('Ana', DEFAULT_PLAYER_DECK_30, 'Bia', AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  s.players.player.board = [
    makeTestCreature('ignis_001', 0, { baseAttack: 3, revealed: false }),
    makeTestCreature('nympha_001', 1, { baseAttack: 3, revealed: false }),
    makeTestCreature('ignis_001', 2, { baseAttack: 3, revealed: false })
  ];
  s.players.ai.board = [null, null, null];
  s.players.ai.coreHp = 5;

  const volley = resolveAllPendingAttacks(s, 'player');
  assert.equal(volley.attacksResolved, 2); // Slot 0 (3 dmg -> 2 HP) and Slot 1 (3 dmg -> 0 HP); Slot 2 does not fire
  assert.equal(volley.state.status, 'victory');
  assert.equal(volley.state.players.ai.coreHp, 0);
  assert.equal(volley.state.players.player.board[0]?.revealed, true);
  assert.equal(volley.state.players.player.board[1]?.revealed, true);
  assert.equal(volley.state.players.player.board[2]?.revealed, false);

  // 2. swapCardInHand never leaks the newly drawn card to the opponent via event text
  let sw = createOnlineGameState('Ana', DEFAULT_PLAYER_DECK_30, 'Bia', AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  sw.players.player.energy = 3;
  sw.players.player.hand = ['relic_001'];
  sw.players.player.deck = ['ignis_001'];
  const swRes = swapCardInHand(sw, 'player', 0);
  assert.equal(swRes.ok, true);
  const topEv = swRes.state.log[0];
  const ownViewEv = mapEventForSeat(topEv, 'player');
  const oppViewEv = mapEventForSeat(topEv, 'ai');
  assert.ok(ownViewEv.text.includes('Ignis'));
  assert.ok(!oppViewEv.text.includes('Ignis'));
  assert.ok(oppViewEv.text.includes('carta oculta'));
});

test('zero-DEF creatures are purged before next-turn recovery, evolution, relic equip, or attacks', () => {
  // 1. Force a creature with tide_recovery (nympha_001) to 0 effective DEF and advance turn
  let s = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  const dyingNympha = { ...makeTestCreature('nympha_001', 0, { revealed: true }), relics: ['relic_001'] };
  dyingNympha.damageTaken = dyingNympha.maxDef; // 0 effective DEF
  dyingNympha.currentDef = 0;
  s.players.ai.board = [dyingNympha, null, null];
  s.activeSide = 'player';

  const afterPass = endTurn(s);
  assert.equal(afterPass.players.ai.board[0], null, '0-DEF creature must be removed instead of triggering Maré Serena');
  assert.ok(afterPass.players.ai.discard.includes('nympha_001'), 'Purged 0-DEF creature must move to discard');
  assert.ok(afterPass.players.ai.discard.includes('relic_001'), 'Relics on purged 0-DEF creature must move to discard');
  assert.equal(
    afterPass.log.some((ev) => ev.kind === 'heal' && ev.text.includes('Maré Serena')),
    false,
    'Dead creature must never emit tide_recovery heal'
  );

  // 2. Defeated (abatida / DEF 0) creature can NEVER evolve back onto the board (even with stale currentDef = 1)
  let evState = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  const defeatedBase = makeTestCreature('nympha_001', 0, { revealed: true });
  defeatedBase.turnsOnBoard = 2;
  defeatedBase.damageTaken = 12; // effective DEF is 0 (abatida)
  defeatedBase.currentDef = 1; // stale/desynced cache must NOT bypass death
  evState.players.player.board = [defeatedBase, null, null];
  evState.players.player.energy = 6;
  const evoTargetId = CARD_MAP.nympha_001.evolutions![0];
  const evoRes = evolveCreature(evState, 'player', 0, evoTargetId);
  assert.equal(evoRes.ok, false, 'Defeated creature must never evolve back to the board');
  assert.equal(evoRes.state.players.player.board[0], null, 'Defeated creature must leave the board');
  assert.ok(evoRes.state.players.player.discard.includes('nympha_001'));

  // 3. Defeated creature cannot attack or be equipped with a relic to revive
  const atkRes = resolveAttack(evState, 'player', 0, 0);
  assert.equal(atkRes.ok, false, 'Defeated creature must never attack');
  assert.equal(atkRes.state.players.player.board[0], null, 'Attack check must purge 0-DEF creature');

  evState.players.player.hand = ['relic_004']; // Couraça de Coral (+2 DEF)
  const relRes = equipRelic(evState, 'player', 0, 0);
  assert.equal(relRes.ok, false, 'Defeated creature must never be revived with a relic');
  assert.equal(relRes.state.players.player.board[0], null);

  // 4. Legitimately wounded-but-alive creature (currentDef >= 1) CAN still evolve and preserves damageTaken
  let aliveState = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  const woundedAlive = makeTestCreature('nympha_001', 0, { revealed: true });
  woundedAlive.turnsOnBoard = 2;
  woundedAlive.damageTaken = woundedAlive.maxDef - 1; // 1 DEF remaining
  woundedAlive.currentDef = 1;
  aliveState.players.player.board = [woundedAlive, null, null];
  aliveState.players.player.energy = 6;
  const aliveEvo = evolveCreature(aliveState, 'player', 0, evoTargetId);
  assert.equal(aliveEvo.ok, true);
  const evolved = aliveEvo.state.players.player.board[0]!;
  assert.equal(evolved.damageTaken, woundedAlive.damageTaken);
  assert.equal(evolved.currentDef, getCreatureCurrentDef(evolved));
  assert.ok(evolved.currentDef >= 1);
});

test('stone_thorns retaliates 1 damage unless attacker has wind_pierce; wind_pierce ignores obsidian_shell too', () => {
  // 1. Standard attacker (ignis_001) hitting terra_005 (stone_thorns) takes 1 retaliation damage
  let s = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  const ignis = makeTestCreature('ignis_001', 0, { revealed: true });
  const golem = makeTestCreature('terra_005', 0, { revealed: true }); // stone_thorns
  s.players.player.board = [ignis, null, null];
  s.players.ai.board = [golem, null, null];
  s.activeSide = 'player';
  s.phase = 'combat';

  const resThorns = resolveAttack(s, 'player', 0, 0);
  assert.equal(resThorns.ok, true);
  assert.equal(resThorns.retaliation, 1);
  assert.equal(resThorns.state.players.player.board[0]?.damageTaken, 1);

  // 2. wind_pierce attacker (zephyr_001) ignores stone_thorns retaliation
  let sWind = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  const zephyr = makeTestCreature('zephyr_001', 0, { revealed: true }); // 2 ATK, wind_pierce, air
  const golem2 = makeTestCreature('terra_005', 0, { revealed: true }); // stone_thorns, earth
  sWind.players.player.board = [zephyr, null, null];
  sWind.players.ai.board = [golem2, null, null];
  sWind.activeSide = 'player';
  sWind.phase = 'combat';

  const resWindThorns = resolveAttack(sWind, 'player', 0, 0);
  assert.equal(resWindThorns.ok, true);
  assert.equal(resWindThorns.retaliation, 0);
  assert.equal(resWindThorns.state.players.player.board[0]?.damageTaken, 0);

  // 3. wind_pierce ignores obsidian_shell damage reduction
  let sShell = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  const zephyr2 = makeTestCreature('zephyr_001', 0, { revealed: true }); // 2 ATK, wind_pierce, air
  const shellTarget = makeTestCreature('terra_001', 0, { revealed: true }); // obsidian_shell, earth
  sShell.players.player.board = [zephyr2, null, null];
  sShell.players.ai.board = [shellTarget, null, null];
  sShell.activeSide = 'player';
  sShell.phase = 'combat';

  const resShell = resolveAttack(sShell, 'player', 0, 0);
  assert.equal(resShell.ok, true);
  // Raw air->earth mod is 0 or +1; either way, obsidian_shell must NOT subtract 1
  const expectedRaw = Math.max(1, getCreatureAttack(zephyr2) + getElementalModifier('air', 'earth'));
  assert.equal(resShell.damageDealt, expectedRaw);
});

test('grove_mend heals 1 DEF to the most wounded ally at start of owner turn', () => {
  let s = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  const sylva = makeTestCreature('sylva_001', 0, { revealed: true }); // grove_mend
  const woundedAlly = makeTestCreature('terra_001', 1, { revealed: true }); // 4 DEF
  woundedAlly.damageTaken = 2;
  woundedAlly.currentDef = 2;
  const lightAlly = makeTestCreature('ignis_001', 2, { revealed: true }); // 3 DEF
  lightAlly.damageTaken = 1;
  lightAlly.currentDef = 2;

  s.players.ai.board = [sylva, woundedAlly, lightAlly];
  s.activeSide = 'player';

  const afterPass = endTurn(s);
  assert.equal(afterPass.players.ai.board[1]?.damageTaken, 1, 'Most wounded ally should heal 1 DEF');
  assert.equal(afterPass.players.ai.board[2]?.damageTaken, 1, 'Less wounded ally should stay untouched');
  assert.ok(afterPass.log.some((ev) => ev.kind === 'heal' && ev.text.includes('Seiva Viva')));
});

test('arcane_resonance grants +1 ATK only while attacking with 4 or more cards in hand', () => {
  // With 4 cards in hand -> +1 ATK
  let sHigh = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  const astris = makeTestCreature('astris_001', 0, { revealed: true }); // 2 ATK, arcane_resonance
  sHigh.players.player.hand = ['ignis_001', 'terra_001', 'sylva_001', 'zephyr_001'];
  sHigh.players.player.board = [astris, null, null];
  sHigh.players.ai.board = [null, null, null];
  sHigh.activeSide = 'player';
  sHigh.phase = 'combat';

  const resHigh = resolveAttack(sHigh, 'player', 0, 0);
  assert.equal(resHigh.ok, true);
  assert.equal(resHigh.damageDealt, 3); // 2 base + 1 resonance

  // With 3 cards in hand -> no bonus
  let sLow = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  const astris2 = makeTestCreature('astris_001', 0, { revealed: true });
  sLow.players.player.hand = ['ignis_001', 'terra_001', 'sylva_001'];
  sLow.players.player.board = [astris2, null, null];
  sLow.players.ai.board = [null, null, null];
  sLow.activeSide = 'player';
  sLow.phase = 'combat';

  const resLow = resolveAttack(sLow, 'player', 0, 0);
  assert.equal(resLow.ok, true);
  assert.equal(resLow.damageDealt, 2); // 2 base only
});

test('running out of cards immediately ends the match with deck_empty even when Core HP is full', () => {
  // 1. Empty deck + empty hand + empty board on turn refill -> immediate loss even at 30/30 Core HP
  let s = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  s.players.ai.deck = [];
  s.players.ai.hand = [];
  s.players.ai.board = [null, null, null];
  s.players.ai.coreHp = 30;
  s.players.player.coreHp = 30;
  s.activeSide = 'player';

  const afterTurn = endTurn(s);
  assert.equal(afterTurn.status, 'victory');
  assert.equal(afterTurn.endReason, 'deck_empty');
  assert.equal(afterTurn.players.ai.coreHp, 30, 'Core HP should remain untouched on deck-out loss');
  const p1View = createPlayerView(afterTurn, 'player');
  const p2View = createPlayerView(afterTurn, 'ai');
  assert.equal(p1View.status, 'victory');
  assert.equal(p1View.endReason, 'deck_empty');
  assert.equal(p2View.status, 'defeat');
  assert.equal(p2View.endReason, 'deck_empty');

  // 2. Player discarding their last card with empty deck & empty board loses immediately
  let sEmpty = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  sEmpty.players.player.deck = [];
  sEmpty.players.player.hand = ['relic_001'];
  sEmpty.players.player.board = [null, null, null];
  sEmpty.players.player.energy = 3;
  sEmpty.players.player.coreHp = 30;
  sEmpty.activeSide = 'player';

  const discRes = discardCardFromHand(sEmpty, 'player', 0);
  assert.equal(discRes.ok, true);
  assert.equal(discRes.state.status, 'defeat');
  assert.equal(discRes.state.endReason, 'deck_empty');
  assert.equal(discRes.state.players.player.coreHp, 30);

  // 3. Losing last creature on board with empty deck & empty hand ends the match immediately
  let sKill = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  const attacker = makeTestCreature('ignis_001', 0, { revealed: true });
  const lastDef = makeTestCreature('nympha_001', 0, { revealed: true });
  lastDef.damageTaken = lastDef.maxDef - 1; // 1 DEF left
  lastDef.currentDef = 1;
  sKill.players.player.board = [attacker, null, null];
  sKill.players.ai.board = [lastDef, null, null];
  sKill.players.ai.deck = [];
  sKill.players.ai.hand = [];
  sKill.players.ai.coreHp = 30;
  sKill.activeSide = 'player';
  sKill.phase = 'combat';

  const killRes = resolveAttack(sKill, 'player', 0, 0);
  assert.equal(killRes.ok, true);
  assert.equal(killRes.state.players.ai.board[0], null);
  assert.equal(killRes.state.status, 'victory');
  assert.equal(killRes.state.endReason, 'deck_empty');
  assert.equal(killRes.state.players.ai.coreHp, 30);

  // 4. Cast spell (Correntes de Sabedoria) drawing past empty deck while 2 creatures are on the board MUST keep playing
  let sDraw = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  sDraw.players.player.deck = ['ignis_001']; // only 1 card left, spell draws 2
  sDraw.players.player.hand = ['spell_006']; // Correntes de Sabedoria (cost 2)
  sDraw.players.player.board = [makeTestCreature('ignis_001', 0, { revealed: true }), makeTestCreature('nympha_001', 1, { revealed: true }), null];
  sDraw.players.player.energy = 5;
  sDraw.players.player.coreHp = 30;
  sDraw.activeSide = 'player';
  sDraw.phase = 'summon';

  const drawRes = castSpell(sDraw, 'player', 0);
  assert.equal(drawRes.ok, true);
  assert.equal(drawRes.state.status, 'playing', 'Player with creatures on board must NOT lose when deck runs empty mid-draw');
  assert.equal(drawRes.state.players.player.hand.includes('ignis_001'), true);
  assert.equal(drawRes.state.players.player.deck.length, 0);
  assert.ok(drawRes.state.log[0].text.includes('comprou 1 carta'));

  // 5. Casting Correntes de Sabedoria with 0 cards left in deck AND empty board ends the match with deck_empty
  let sEmptySpell = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  sEmptySpell.players.player.deck = [];
  sEmptySpell.players.player.hand = ['spell_006'];
  sEmptySpell.players.player.board = [null, null, null];
  sEmptySpell.players.player.energy = 5;
  sEmptySpell.activeSide = 'player';
  sEmptySpell.phase = 'summon';

  const emptySpellRes = castSpell(sEmptySpell, 'player', 0);
  assert.equal(emptySpellRes.ok, true);
  assert.equal(emptySpellRes.state.status, 'defeat');
  assert.equal(emptySpellRes.state.endReason, 'deck_empty');

  // 6. Empty deck + empty hand on turn refill still continues as long as a creature remains alive on the board
  let sBoardAlive = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  sBoardAlive.players.ai.deck = [];
  sBoardAlive.players.ai.hand = [];
  sBoardAlive.players.ai.board = [makeTestCreature('nympha_001', 0, { revealed: true }), null, null];
  sBoardAlive.activeSide = 'player';

  const afterBoardTurn = endTurn(sBoardAlive);
  assert.equal(afterBoardTurn.status, 'playing', 'AI with a living creature on board must NOT lose on empty draw pile refill');
});

test('defeated creatures cannot receive buff/heal spells and equipRelic reveals relic name without leaking hidden creature', () => {
  const state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  state.players.player.energy = 10;
  state.players.player.board = [
    makeTestCreature('astris_001', 0, { revealed: true, currentDef: 0, maxDef: 2, damageTaken: 2 }),
    null,
    null
  ];
  state.players.player.hand = ['spell_004', 'spell_003'];

  const healRes = castSpell(state, 'player', 0, 'player', 0);
  assert.equal(healRes.ok, false);
  assert.equal(healRes.state.players.player.board[0], null);

  const buffRes = castSpell(state, 'player', 1, 'player', 0);
  assert.equal(buffRes.ok, false);
  assert.equal(buffRes.state.players.player.board[0], null);

  // Equip relic on an unrevealed creature -> relic name visible to opponent, creature identity stays hidden
  const sRelic = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  sRelic.players.player.energy = 10;
  sRelic.players.player.hand = ['ignis_001', 'relic_004'];
  const summoned = summonCreature(sRelic, 'player', 0, 0);
  assert.equal(summoned.ok, true);
  const equipped = equipRelic(summoned.state, 'player', 0, 0);
  assert.equal(equipped.ok, true);
  assert.match(equipped.state.log[0].hiddenText ?? '', /Couraça de Coral/);
  assert.match(equipped.state.log[0].hiddenText ?? '', /carta oculta/);
  assert.doesNotMatch(equipped.state.log[0].hiddenText ?? '', /Ignis/);
});

test('direct_damage_2 refuses empty slot when enemy creatures exist and mapEventForSeat preserves Fog-of-War on structured IDs', () => {
  // 1. direct_damage_2 cannot bypass enemy creatures via an empty targetSlot
  const s = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  s.players.player.energy = 4;
  s.players.player.hand = ['spell_001']; // direct_damage_2
  s.players.ai.board = [null, makeTestCreature('nympha_001', 1, { revealed: true }), null];
  const prevHp = s.players.ai.coreHp;

  const invalidCast = castSpell(s, 'player', 0, 'ai', 0);
  assert.equal(invalidCast.ok, false);
  assert.equal(invalidCast.state.players.player.energy, 4);
  assert.equal(invalidCast.state.players.player.hand.length, 1);
  assert.equal(invalidCast.state.players.ai.coreHp, prevHp);

  // Hitting the occupied creature succeeds
  const validCast = castSpell(s, 'player', 0, 'ai', 1);
  assert.equal(validCast.ok, true);
  assert.equal(validCast.state.log[0].cardId, 'spell_001');

  // 2. mapEventForSeat hides unrevealed cardId on opponent summon/relic, but exposes relicId and evolve IDs
  const fogState = createOnlineGameState('Ana', DEFAULT_PLAYER_DECK_30, 'Bia', AI_DECK_NYMPHA_CONTROL_30, deterministicRng(), 4);
  fogState.players.player.energy = 10;
  fogState.players.player.hand = ['ignis_001', 'relic_004'];
  const sum = summonCreature(fogState, 'player', 0, 0);
  assert.equal(sum.ok, true);
  const sumEv = sum.state.log[0];
  assert.equal(mapEventForSeat(sumEv, 'player').cardId, 'ignis_001');
  assert.equal(mapEventForSeat(sumEv, 'ai').cardId, undefined);

  const rel = equipRelic(sum.state, 'player', 0, 0);
  assert.equal(rel.ok, true);
  const relEv = rel.state.log[0];
  assert.equal(mapEventForSeat(relEv, 'ai').relicId, 'relic_004');
  assert.equal(mapEventForSeat(relEv, 'ai').cardId, undefined);

  rel.state.players.player.board[0]!.turnsOnBoard = 1;
  const evo = evolveCreature(rel.state, 'player', 0, 'ignis_003');
  assert.equal(evo.ok, true);
  const evoEv = evo.state.log[0];
  assert.equal(mapEventForSeat(evoEv, 'ai').cardId, 'ignis_003');
  assert.equal(mapEventForSeat(evoEv, 'ai').fromCardId, 'ignis_001');
});

test('MAX_RELICS_PER_CREATURE enforces cap of 2 relics per creature and supports Wave-1 relics', () => {
  assert.equal(MAX_RELICS_PER_CREATURE, 2);
  let state = createInitialGameState(DEFAULT_PLAYER_DECK_30, AI_DECK_NYMPHA_CONTROL_30, deterministicRng());
  state.players.player.energy = 10;
  state.players.player.board = [makeTestCreature('terra_001', 0, { revealed: true }), null, null];
  state.players.player.hand = ['relic_007', 'relic_008', 'relic_009'];

  const r1 = equipRelic(state, 'player', 0, 0);
  assert.equal(r1.ok, true);
  const r2 = equipRelic(r1.state, 'player', 0, 0);
  assert.equal(r2.ok, true);
  assert.equal(r2.state.players.player.board[0]?.relics.length, 2);

  const r3 = equipRelic(r2.state, 'player', 0, 0);
  assert.equal(r3.ok, false);
  assert.match(r3.error ?? '', /Limite de 2 relíquias/);
});
