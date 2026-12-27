import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_MAP } from '../data/cards';
import {
  getEvolutionPlaybackConfig,
  getLineageEvolutionVideos,
  parseEvolutionEventCards,
  resolveEvolutionVideo
} from './evolutionVideo';

test('resolveEvolutionVideo detects exact transition pairs and branching fallbacks', () => {
  const exact = resolveEvolutionVideo('astris_001', 'astris_002', CARD_MAP);
  assert.ok(exact);
  assert.equal(exact.exactMatch, true);
  assert.equal(exact.fromCard?.id, 'astris_001');
  assert.equal(exact.toCard.id, 'astris_002');
  assert.equal(exact.videoCropTop, true);

  const branch = resolveEvolutionVideo('astris_001', 'astris_003', CARD_MAP);
  assert.ok(branch);
  assert.equal(branch.exactMatch, false);
  assert.equal(branch.fromCard?.id, 'astris_002');
  assert.equal(branch.toCard.id, 'astris_003');

  assert.equal(resolveEvolutionVideo('ignis_001', 'ignis_002', CARD_MAP), null);
});

test('getLineageEvolutionVideos returns all 8 Astris transitions in order', () => {
  const list = getLineageEvolutionVideos('astris', CARD_MAP);
  assert.equal(list.length, 8);
  assert.deepEqual(
    list.map((item) => `${item.fromCard?.id}->${item.toCard.id}`),
    [
      'astris_001->astris_002',
      'astris_002->astris_003',
      'astris_003->astris_004',
      'astris_004->astris_005',
      'astris_005->astris_006',
      'astris_006->astris_007',
      'astris_007->astris_008',
      'astris_008->astris_009'
    ]
  );
});

test('parseEvolutionEventCards accurately parses online evolution log strings', () => {
  const parsed = parseEvolutionEventCards(
    'Astris evoluiu para Astris Astrólogo (dano preservado: 1).',
    CARD_MAP
  );
  assert.ok(parsed);
  assert.equal(parsed.fromCard?.id, 'astris_001');
  assert.equal(parsed.toCard.id, 'astris_002');

  const apex = parseEvolutionEventCards(
    'Astris Cronomante evoluiu para Arquiteto Astris-Infinito (dano preservado: 0).',
    CARD_MAP
  );
  assert.ok(apex);
  assert.equal(apex.fromCard?.id, 'astris_004');
  assert.equal(apex.toCard.id, 'astris_009');

  assert.equal(parseEvolutionEventCards('Ignis atacou Nympha.', CARD_MAP), null);
});

test('getEvolutionPlaybackConfig scales smoothly for normal, rapido, and instantaneo', () => {
  assert.equal(getEvolutionPlaybackConfig('normal').playbackRate, 1.0);
  assert.ok(getEvolutionPlaybackConfig('normal').maxVideoMs >= 4500);
  assert.ok(getEvolutionPlaybackConfig('rapido').playbackRate > getEvolutionPlaybackConfig('normal').playbackRate);
  assert.equal(getEvolutionPlaybackConfig('instantaneo').maxVideoMs, 0);
});
