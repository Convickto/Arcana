import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PLAYER_DECK_30 } from '../data/cards';
import {
  mergeProgressWithCloud,
  sanitizeDiscoveredIds,
  sanitizeMatchRecordForCloud,
  sanitizeNickname,
  sanitizeProfileForCloud
} from './cloudSyncModel';
import type { PersistentProgress } from './persistence';

function makeProgress(overrides: Partial<PersistentProgress> = {}): PersistentProgress {
  return {
    playerId: 'local_123456',
    nickname: 'Desperto',
    xp: 0,
    discoveredIds: ['ignis_001'],
    matchesPlayed: 0,
    matchesWon: 0,
    totalEvolutions: 0,
    activeDeck: [...DEFAULT_PLAYER_DECK_30],
    deckRuleSize: 30,
    aiDeckType: 'control',
    difficultySetting: 'auto',
    animationSpeed: 'rapido',
    handSize: 4,
    ...overrides
  };
}

test('sanitizeProfileForCloud clamps bounds, fixes matchesWon <= matchesPlayed, and strips invalid values', () => {
  const dirty = makeProgress({
    nickname: '   SuperLongNicknameExceedingEighteenChars   ',
    xp: -50,
    matchesPlayed: 3,
    matchesWon: 9,
    discoveredIds: Array.from({ length: 140 }, (_, i) => `card_${i}`),
    activeDeck: ['ignis_001'] // too short -> falls back to default 30-card deck
  });

  const clean = sanitizeProfileForCloud(dirty, 'uid_abc');
  assert.equal(clean.ownerId, 'uid_abc');
  assert.equal(clean.nickname.length <= 18, true);
  assert.equal(clean.xp, 0);
  assert.equal(clean.matchesPlayed, 3);
  assert.equal(clean.matchesWon, 3);
  assert.equal(clean.discoveredIds.length, 128);
  assert.equal(sanitizeDiscoveredIds(Array.from({ length: 66 }, (_, i) => `cat_${i}`)).length, 66);
  assert.equal(clean.activeDeck.length, 30);
  assert.equal(sanitizeNickname('   '), 'Desperto');
  assert.deepEqual(sanitizeDiscoveredIds(['a', 'a', '', 'b']), ['a', 'b']);
});

test('sanitizeMatchRecordForCloud enforces blueprint bounds cleanly', () => {
  const record = sanitizeMatchRecordForCloud(
    {
      mode: 'local',
      opponentName: '   Bot Mestre com Nome Muito Longo Mesmo   ',
      difficulty: 'mestre',
      result: 'victory',
      turns: 0,
      playerCoreHp: 99,
      opponentCoreHp: -5,
      evolutions: 4,
      cardsPlayed: 12,
      damageDealt: 34,
      creaturesDefeated: 5,
      handSize: 5,
      xpGained: 160
    },
    'uid_xyz'
  );

  assert.equal(record.ownerId, 'uid_xyz');
  assert.equal(record.opponentName.length <= 24, true);
  assert.equal(record.turns, 1);
  assert.equal(record.playerCoreHp, 30);
  assert.equal(record.opponentCoreHp, 0);
  assert.equal(record.xpGained, 160);
});

test('mergeProgressWithCloud monotonically preserves highest stats and union of discovered cards', () => {
  const local = makeProgress({
    nickname: 'LocalName',
    xp: 320,
    matchesPlayed: 4,
    matchesWon: 2,
    totalEvolutions: 6,
    discoveredIds: ['ignis_001', 'spell_001']
  });

  const { merged, shouldUpdateCloudCounters } = mergeProgressWithCloud(local, {
    nickname: 'CloudName',
    xp: 180,
    matchesPlayed: 2,
    matchesWon: 2,
    totalEvolutions: 8,
    discoveredIds: ['ignis_001', 'nympha_001'],
    handSize: 5
  });

  assert.equal(shouldUpdateCloudCounters, true);
  assert.equal(merged.nickname, 'CloudName');
  assert.equal(merged.xp, 320);
  assert.equal(merged.matchesPlayed, 4);
  assert.equal(merged.matchesWon, 2);
  assert.equal(merged.totalEvolutions, 8);
  assert.deepEqual(merged.discoveredIds.sort(), ['ignis_001', 'nympha_001', 'spell_001']);
  assert.equal(merged.handSize, 5);
});
