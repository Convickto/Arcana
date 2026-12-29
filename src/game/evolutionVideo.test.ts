import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_MAP, type CardDef } from '../data/cards';
import {
  CREATURE_LINEAGES,
  getAllAnimationSequences,
  getEvolutionPlaybackConfig,
  getLineageAnimationSequence,
  getLineageEvolutionVideos,
  hasCardEvolutionVideo,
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

  const ignisExact = resolveEvolutionVideo('ignis_001', 'ignis_002', CARD_MAP);
  assert.ok(ignisExact);
  assert.equal(ignisExact.exactMatch, true);
  assert.equal(ignisExact.fromCard?.id, 'ignis_001');
  assert.equal(ignisExact.toCard.id, 'ignis_002');
  assert.equal(ignisExact.videoCropTop, false);

  assert.equal(resolveEvolutionVideo('terra_001', 'terra_002', CARD_MAP), null);
});

test('resolveEvolutionVideo prioritizes exact evolutionVideoVariants over sequential fallback', () => {
  const customMap: Record<string, CardDef> = {
    ...CARD_MAP,
    terra_003: {
      ...CARD_MAP.terra_003,
      evolutionVideoPath: '/assets/aistudio/terra_002_para_terra_003_seq.mp4',
      evolutionVideoFrom: 'terra_002',
      evolutionVideoCropTop: true,
      evolutionVideoVariants: {
        terra_001: { videoPath: '/assets/aistudio/terra_001_para_terra_003_direct.mp4', cropTop: false }
      }
    }
  };

  assert.equal(hasCardEvolutionVideo(customMap.terra_003), true);
  const direct = resolveEvolutionVideo('terra_001', 'terra_003', customMap);
  assert.ok(direct);
  assert.equal(direct.exactMatch, true);
  assert.equal(direct.fromCard?.id, 'terra_001');
  assert.equal(direct.videoPath, '/assets/aistudio/terra_001_para_terra_003_direct.mp4');
  assert.equal(direct.videoCropTop, false);

  const seq = resolveEvolutionVideo('terra_002', 'terra_003', customMap);
  assert.ok(seq);
  assert.equal(seq.exactMatch, true);
  assert.equal(seq.videoPath, '/assets/aistudio/terra_002_para_terra_003_seq.mp4');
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

  const ignisList = getLineageEvolutionVideos('ignis', CARD_MAP);
  assert.equal(ignisList.length, 8);
  assert.deepEqual(
    ignisList.map((item) => `${item.fromCard?.id}->${item.toCard.id}`),
    [
      'ignis_001->ignis_002',
      'ignis_002->ignis_003',
      'ignis_003->ignis_004',
      'ignis_004->ignis_005',
      'ignis_005->ignis_006',
      'ignis_006->ignis_007',
      'ignis_007->ignis_008',
      'ignis_008->ignis_009'
    ]
  );
});

test('getAllAnimationSequences prepares ordered 9-attack + 8-evolution slots for all 6 lineages plus spells and relics', () => {
  const all = getAllAnimationSequences(CARD_MAP);
  assert.equal(CREATURE_LINEAGES.length, 6);

  for (const lineage of CREATURE_LINEAGES) {
    const seq = getLineageAnimationSequence(lineage, CARD_MAP);
    assert.equal(seq.attacks.length, 9, `${lineage} should expose 9 ordered attack slots`);
    assert.equal(seq.evolutions.length, 8, `${lineage} should expose 8 ordered evolution slots`);
    assert.deepEqual(
      seq.attacks.map((s) => s.cardId),
      Array.from({ length: 9 }, (_, i) => `${lineage}_00${i + 1}`)
    );
    assert.deepEqual(
      seq.evolutions.map((s) => s.sequenceKey),
      Array.from({ length: 8 }, (_, i) => `${lineage}_00${i + 1}_para_${lineage}_00${i + 2}`)
    );
  }

  assert.equal(all.lineages.astris.attacks.filter((s) => s.ready).length, 9);
  assert.equal(all.lineages.astris.evolutions.filter((s) => s.ready).length, 8);
  assert.equal(all.lineages.ignis.attacks.filter((s) => s.ready).length, 9);
  assert.equal(all.lineages.ignis.evolutions.filter((s) => s.ready).length, 8);
  assert.equal(all.lineages.nympha.attacks.filter((s) => s.ready).length, 9);
  assert.equal(all.spells.length, 6);
  assert.equal(all.spells.filter((s) => s.ready).length, 1);
  assert.equal(all.relics.length, 6);
  assert.equal(all.relics.filter((s) => s.ready).length, 1);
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
