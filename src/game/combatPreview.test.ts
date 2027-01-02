import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_CATALOG, CARD_MAP } from '../data/cards';
import { HIDDEN_CARD_ID, type FilteredBoardCreature } from '../shared/protocol';
import {
  describeCreatureStatuses,
  getAttackPreview,
  getCardPreviewOnCreature,
  matchAttackVideoCard
} from './combatPreview';

function makeCreature(overrides: Partial<FilteredBoardCreature> & { cardId: string }): FilteredBoardCreature {
  const def = CARD_MAP[overrides.cardId];
  assert.ok(def, `Unknown cardId: ${overrides.cardId}`);
  const maxDef = overrides.maxDef ?? (def.defense ?? 1);
  const damageTaken = overrides.damageTaken ?? 0;
  return {
    instanceId: overrides.instanceId ?? `t_${overrides.cardId}`,
    cardId: overrides.cardId,
    slot: overrides.slot ?? 0,
    currentDef: overrides.currentDef ?? Math.max(0, maxDef - damageTaken),
    maxDef,
    damageTaken,
    baseAttack: overrides.baseAttack ?? (def.attack ?? 1),
    tempAttackBonus: overrides.tempAttackBonus ?? 0,
    tempDefBonus: overrides.tempDefBonus ?? 0,
    permanentAttackBonus: overrides.permanentAttackBonus ?? 0,
    permanentDefBonus: overrides.permanentDefBonus ?? 0,
    relics: overrides.relics ?? [],
    turnsOnBoard: overrides.turnsOnBoard ?? 1,
    hasAttackedThisTurn: overrides.hasAttackedThisTurn ?? false,
    evolvedThisTurn: overrides.evolvedThisTurn ?? false,
    shellUsedThisTurn: overrides.shellUsedThisTurn ?? false,
    evolutionHistory: overrides.evolutionHistory ?? [overrides.cardId],
    revealed: overrides.revealed ?? true,
    isHidden: overrides.isHidden ?? false
  };
}

test('getAttackPreview calculates direct Core bonuses (blazing_tempo & solar_surge)', () => {
  const brasa = makeCreature({ cardId: 'ignis_005' }); // 3 ATK + blazing_tempo (+1 vs Core)
  const p1 = getAttackPreview(brasa, null);
  assert.equal(p1.isDirectCore, true);
  assert.equal(p1.outgoing, 4);
  assert.equal(p1.triggers.some((t) => t.label === 'Ímpeto de Cinza'), true);

  const solar = makeCreature({ cardId: 'ignis_004' }); // 3 ATK + solar_surge (+1 vs Core)
  const p2 = getAttackPreview(solar, null);
  assert.equal(p2.outgoing, 4);
  assert.equal(p2.coreSplash, 1);
  assert.equal(p2.triggers.some((t) => t.label === 'Pulso Solar'), true);
});

test('getAttackPreview computes elemental modifier, ember_instinct, obsidian_shell, and KO flags', () => {
  // Ignis (Fire, 2 ATK, ember_instinct) vs wounded Nympha (Water, 1 ATK, 4 DEF, 2 dmg taken -> 2 curDef)
  const ignis = makeCreature({ cardId: 'ignis_001' });
  const woundedNympha = makeCreature({ cardId: 'nympha_001', damageTaken: 2 });
  const p = getAttackPreview(ignis, woundedNympha);
  // 2 base - 1 resist (fire vs water) + 1 ember_instinct = 2 dmg -> KO!
  assert.equal(p.elementalMod, -1);
  assert.equal(p.outgoing, 2);
  assert.equal(p.defenderKilled, true);
  // Zero retaliation on attacker's turn
  assert.equal(p.retaliation, 0);
  assert.equal(p.attackerKilled, false);
  assert.equal(p.triggers.some((t) => t.label === 'Instinto Predador'), true);

  // Abyssal Strike (Seta de Coral, 2 ATK, water) vs undamaged Ignis Bastião (Fire, 2 ATK, 6 DEF, obsidian_shell)
  const seta = makeCreature({ cardId: 'nympha_005' });
  const bastion = makeCreature({ cardId: 'ignis_003', shellUsedThisTurn: false });
  const p2 = getAttackPreview(seta, bastion);
  // 2 base + 1 vant (water vs fire) + 1 abyssal_strike = 4 raw - 1 obsidian_shell = 3 dmg
  assert.equal(p2.outgoing, 3);
  assert.equal(p2.defenderMitigated, 1);
  assert.equal(p2.triggers.some((t) => t.label === 'Farpas Abissais'), true);
  assert.equal(p2.triggers.some((t) => t.label.includes('Casca Ancestral')), true);
});

test('getAttackPreview detects cinder_fury permanent buff trigger on winning kill', () => {
  const fox = makeCreature({ cardId: 'ignis_006' }); // 5 ATK, 3 DEF, cinder_fury
  const ignis = makeCreature({ cardId: 'ignis_001' }); // 2 ATK, 3 DEF
  const p = getAttackPreview(fox, ignis);
  assert.equal(p.defenderKilled, true);
  assert.equal(p.attackerKilled, false);
  assert.equal(p.cinderFuryWillTrigger, true);
  assert.equal(p.triggers.some((t) => t.label === 'Fúria Crescente'), true);
});

test('getCardPreviewOnCreature handles shell mitigation on spells and relic bonuses', () => {
  const lance = CARD_MAP['spell_001']; // direct_damage_2
  const ash = CARD_MAP['spell_002']; // aoe_ember_1
  const relic = CARD_MAP['relic_001']; // atk_plus_1
  const shellTarget = makeCreature({ cardId: 'ignis_007', shellUsedThisTurn: false }); // 4 DEF + shell

  const lancePrev = getCardPreviewOnCreature(lance, shellTarget, 'ai');
  assert.equal(lancePrev?.badge, '-1 DEF');
  assert.equal(lancePrev?.mitigated, true);

  const ashPrev = getCardPreviewOnCreature(ash, shellTarget, 'ai');
  assert.equal(ashPrev?.badge, '0 (Casca)');
  assert.equal(ashPrev?.mitigated, true);

  const relicPrev = getCardPreviewOnCreature(relic, shellTarget, 'player');
  assert.equal(relicPrev?.badge, '+1 ATQ perm.');
});

test('describeCreatureStatuses builds accurate stat breakdown, lineage, relics, and live talent state', () => {
  const evolved = makeCreature({
    cardId: 'ignis_003', // Bastião base 2/6, obsidian_shell
    permanentAttackBonus: 1,
    tempAttackBonus: 2,
    permanentDefBonus: 2,
    maxDef: 8,
    damageTaken: 3,
    relics: ['relic_001', 'relic_004'],
    evolutionHistory: ['ignis_001', 'ignis_003'],
    shellUsedThisTurn: false
  });
  const s = describeCreatureStatuses(evolved, null);
  assert.equal(s.attackBase, 2);
  assert.equal(s.attackTotal, 5);
  assert.equal(s.isAttackBuffed, true);
  assert.equal(s.defBase, 6);
  assert.equal(s.defMax, 8);
  assert.equal(s.defCurrent, 5);
  assert.equal(s.isDefBuffed, true);
  assert.equal(s.isWounded, true);
  assert.equal(s.hasEvolved, true);
  assert.equal(s.shieldReady, true);
  assert.equal(s.evolutionChain.map((e) => e.name).join(' → '), 'Ignis → Ignis Bastião');
  assert.equal(s.relicDetails.length, 2);
  assert.equal(s.badges.some((b) => b.label.includes('Casca pronta')), true);
});

test('getAttackPreview predicts 50% sequential hits for Stage I/II and 100% sweep for Stage III with zero retaliation', () => {
  // 3 ATK Fire Stage I in slot 0 vs three 4 DEF Fire enemies -> 3 primary, 1 each flank
  const attacker = makeCreature({ cardId: 'ignis_005', slot: 0 }); // 3 ATK Stage I
  const d0 = makeCreature({ cardId: 'ignis_001', slot: 0, maxDef: 4, currentDef: 4 });
  const d1 = makeCreature({ cardId: 'ignis_001', slot: 1, maxDef: 4, currentDef: 4 });
  const d2 = makeCreature({ cardId: 'ignis_001', slot: 2, maxDef: 4, currentDef: 4 });
  const preview = getAttackPreview(attacker, d0, [d0, d1, d2]);

  assert.equal(preview.outgoing, 3);
  assert.equal(preview.retaliation, 0);
  assert.equal(preview.defenderKilled, false);
  assert.equal(preview.attackerKilled, false);
  assert.deepEqual(
    preview.chainHits.map((h) => ({ slot: h.targetSlot, amount: h.amount, killed: h.killed, mitigated: h.mitigated })),
    [
      { slot: 1, amount: 1, killed: false, mitigated: 0 },
      { slot: 2, amount: 1, killed: false, mitigated: 0 }
    ]
  );
  assert.equal(preview.chainTotal, 2);
  assert.equal(preview.shortLabel, '⚔ 3 →+2');
  assert.equal(preview.triggers.some((t) => t.label === 'Ataque em sequência'), true);
  assert.equal(preview.tooltip.includes('Sem contra-ataque'), true);
  assert.equal(preview.tooltip.includes('50%'), true);

  // Stage III (ignis_009, 6 ATK Fire) gets 100% full sweep across flanking enemies
  const apex = makeCreature({ cardId: 'ignis_009', slot: 0 });
  const apexPrev = getAttackPreview(apex, d0, [d0, d1, d2]);
  assert.equal(apexPrev.chainTotal, 8); // 4 + 4 absorbed on flanks (capped by 4 DEF)
  assert.equal(apexPrev.tooltip.includes('100%'), true);

  // Casca Ancestral reduces sequential hit on secondary target (floor(3/2)=1 -> 0)
  const s1 = makeCreature({ cardId: 'ignis_007', slot: 1, shellUsedThisTurn: false }); // 4 DEF + Casca
  const shellPreview = getAttackPreview(attacker, d0, [d0, s1, null]);
  assert.deepEqual(
    shellPreview.chainHits.map((h) => ({ slot: h.targetSlot, amount: h.amount, mitigated: h.mitigated })),
    [{ slot: 1, amount: 0, mitigated: 1 }]
  );

  // Without allEnemyBoard passed, preview stays single-target
  const noBoard = getAttackPreview(attacker, d0);
  assert.equal(noBoard.chainHits.length, 0);
  assert.equal(noBoard.chainTotal, 0);
});

test('matchAttackVideoCard only matches attack events and prefers exact/longest card names', () => {
  assert.equal(
    matchAttackVideoCard(
      { id: 1, kind: 'attack', side: 'me', text: 'Ignis Draconar atacou Ignis (4 dano).' },
      CARD_CATALOG
    )?.id,
    'ignis_002'
  );
  assert.equal(
    matchAttackVideoCard(
      { id: 2, kind: 'attack', side: 'me', text: 'Soberano Ignis-Sol atacou o Núcleo diretamente (6 dano).' },
      CARD_CATALOG
    )?.id,
    'ignis_009'
  );
  assert.equal(
    matchAttackVideoCard(
      { id: 3, kind: 'summon', side: 'me', text: 'Você invocou Ignis na posição 1.' },
      CARD_CATALOG
    ),
    undefined
  );
  assert.equal(
    matchAttackVideoCard(
      { id: 4, kind: 'evolve', side: 'me', text: 'Ignis evoluiu para Ignis Draconar!' },
      CARD_CATALOG
    ),
    undefined
  );
  assert.equal(
    matchAttackVideoCard(
      { id: 5, kind: 'spell', side: 'me', text: 'Lança de Brasa causou 2 dano em Ignis.' },
      CARD_CATALOG
    ),
    undefined
  );
  assert.equal(
    matchAttackVideoCard(
      { id: 6, kind: 'relic', side: 'me', text: 'Garra de Obsidiana equipada em Ignis.' },
      CARD_CATALOG
    ),
    undefined
  );
  assert.equal(
    matchAttackVideoCard(
      { id: 7, kind: 'attack', side: 'me', cardId: 'ignis_009', text: 'Localized text without card name.' },
      CARD_CATALOG
    )?.id,
    'ignis_009'
  );
});

test('getAttackPreview redirects off-lane attack onto surviving defender when allEnemyBoard is non-empty', () => {
  const attacker = makeCreature({ cardId: 'ignis_001', slot: 0 });
  const centerDefender = makeCreature({ cardId: 'nympha_001', slot: 1 });
  const preview = getAttackPreview(attacker, null, [null, centerDefender, null]);
  assert.equal(preview.isDirectCore, false);
  assert.equal(preview.outgoing, 1); // 2 base - 1 Fire vs Water resistance
});

test('getAttackPreview and getCardPreviewOnCreature mask hidden enemy stats/elements/passives', () => {
  const attacker = makeCreature({ cardId: 'ignis_005', slot: 0 }); // 3 ATK Fire
  const hiddenDefender: FilteredBoardCreature = {
    instanceId: 'c_hidden_0',
    cardId: HIDDEN_CARD_ID,
    slot: 0,
    currentDef: 0,
    maxDef: 0,
    damageTaken: 0,
    baseAttack: 0,
    tempAttackBonus: 0,
    tempDefBonus: 0,
    permanentAttackBonus: 0,
    permanentDefBonus: 0,
    relics: [],
    turnsOnBoard: 0,
    hasAttackedThisTurn: false,
    evolvedThisTurn: false,
    shellUsedThisTurn: false,
    evolutionHistory: [],
    revealed: false,
    isHidden: true
  };

  const atkPrev = getAttackPreview(attacker, hiddenDefender, [hiddenDefender, null, null]);
  assert.equal(atkPrev.isDirectCore, false);
  assert.equal(atkPrev.defenderKilled, false);
  assert.equal(atkPrev.shortLabel, '⚔ ? (Oculta)');
  assert.equal(atkPrev.triggers.some((t) => t.label === 'Carta oculta'), true);

  const lancePrev = getCardPreviewOnCreature(CARD_MAP['spell_001'], hiddenDefender, 'ai');
  assert.equal(lancePrev?.badge, '-2 ?');
  assert.equal(lancePrev?.tone, 'damage');

  const ashPrev = getCardPreviewOnCreature(CARD_MAP['spell_002'], hiddenDefender, 'ai');
  assert.equal(ashPrev?.badge, '-1 ?');
  assert.equal(ashPrev?.tone, 'damage');
});


