import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CARD_CATALOG } from './cards';

test('all 9 Ignis lineage cards have MP4 animation videoPath and videoCropTop matching ignis_001', () => {
  const ignisCards = CARD_CATALOG.filter((c) => c.lineage === 'ignis');
  assert.equal(ignisCards.length, 9, 'Expected 9 Ignis lineage cards');

  for (const id of [
    'ignis_001',
    'ignis_002',
    'ignis_003',
    'ignis_004',
    'ignis_005',
    'ignis_006',
    'ignis_007',
    'ignis_008',
    'ignis_009'
  ]) {
    const card = ignisCards.find((c) => c.id === id);
    assert.ok(card, `Missing card ${id}`);
    assert.ok(card.videoPath?.endsWith('.mp4'), `${id} should have an .mp4 videoPath`);
    assert.equal(card.videoCropTop, true, `${id} should have videoCropTop: true matching ignis_001`);
  }
});

test('all 9 Nympha lineage cards have MP4 animation videoPath with videoCropTop on nympha_002..009', () => {
  const nymphaCards = CARD_CATALOG.filter((c) => c.lineage === 'nympha');
  assert.equal(nymphaCards.length, 9, 'Expected 9 Nympha lineage cards');

  for (const id of [
    'nympha_001',
    'nympha_002',
    'nympha_003',
    'nympha_004',
    'nympha_005',
    'nympha_006',
    'nympha_007',
    'nympha_008',
    'nympha_009'
  ]) {
    const card = nymphaCards.find((c) => c.id === id);
    assert.ok(card, `Missing card ${id}`);
    assert.ok(card.videoPath?.endsWith('.mp4'), `${id} should have an .mp4 videoPath`);
    if (id !== 'nympha_001') {
      assert.equal(card.videoCropTop, true, `${id} should have videoCropTop: true to crop watermark`);
    }
  }
});

test('every card videoPath, evolutionVideoPath and imagePath pointing to /assets/aistudio or /assets/cards exists in public/', () => {
  for (const card of CARD_CATALOG) {
    if (card.videoPath?.startsWith('/assets/aistudio/')) {
      const diskPath = path.join(process.cwd(), 'public', card.videoPath);
      assert.ok(fs.existsSync(diskPath), `Missing video file for ${card.id}: ${diskPath}`);
    }
    if (card.evolutionVideoPath?.startsWith('/assets/aistudio/')) {
      const diskPath = path.join(process.cwd(), 'public', card.evolutionVideoPath);
      assert.ok(fs.existsSync(diskPath), `Missing evolution video file for ${card.id}: ${diskPath}`);
    }
    if (card.imagePath?.startsWith('/assets/aistudio/') || card.imagePath?.startsWith('/assets/cards/')) {
      const diskPath = path.join(process.cwd(), 'public', card.imagePath);
      assert.ok(fs.existsSync(diskPath), `Missing image file for ${card.id}: ${diskPath}`);
    }
  }
});

test('all 8 Astris evolution transitions (astris_001 -> astris_009) have MP4 evolutionVideoPath and crop enabled', () => {
  const expectedPairs = [
    ['astris_001', 'astris_002'],
    ['astris_002', 'astris_003'],
    ['astris_003', 'astris_004'],
    ['astris_004', 'astris_005'],
    ['astris_005', 'astris_006'],
    ['astris_006', 'astris_007'],
    ['astris_007', 'astris_008'],
    ['astris_008', 'astris_009']
  ] as const;
  for (const [fromId, toId] of expectedPairs) {
    const card = CARD_CATALOG.find((c) => c.id === toId);
    assert.ok(card, `Missing card ${toId}`);
    assert.ok(card.evolutionVideoPath?.endsWith('.mp4'), `${toId} should have an .mp4 evolutionVideoPath`);
    assert.equal(card.evolutionVideoFrom, fromId, `${toId} evolutionVideoFrom should be ${fromId}`);
    assert.equal(card.evolutionVideoCropTop, true, `${toId} should crop top watermark`);
  }
});

test('all 9 Astris lineage cards have unique attack animation videoPath with videoCropTop only on astris_001', () => {
  const astrisCards = CARD_CATALOG.filter((c) => c.lineage === 'astris');
  assert.equal(astrisCards.length, 9, 'Expected 9 Astris lineage cards');
  const videoPaths = new Set<string>();
  for (const id of [
    'astris_001',
    'astris_002',
    'astris_003',
    'astris_004',
    'astris_005',
    'astris_006',
    'astris_007',
    'astris_008',
    'astris_009'
  ]) {
    const card = astrisCards.find((c) => c.id === id);
    assert.ok(card, `Missing card ${id}`);
    assert.ok(card.videoPath?.endsWith('.mp4'), `${id} should have an .mp4 videoPath`);
    videoPaths.add(card.videoPath!);
    if (id === 'astris_001') {
      assert.equal(card.videoCropTop, true, 'astris_001 should crop top-left watermark');
    } else {
      assert.equal(Boolean(card.videoCropTop), false, `${id} should remain uncropped (no watermark)`);
    }
  }
  assert.equal(videoPaths.size, 9, 'Expected 9 unique Astris attack videos');
});

test('all 4 new elemental lineages (terra, zephyr, sylva, astris) have 9 complete cards each with valid evolution links', () => {
  const byId = new Map(CARD_CATALOG.map((c) => [c.id, c]));
  for (const [lineage, element] of [
    ['terra', 'earth'],
    ['zephyr', 'air'],
    ['sylva', 'nature'],
    ['astris', 'arcane']
  ] as const) {
    const cards = CARD_CATALOG.filter((c) => c.lineage === lineage);
    assert.equal(cards.length, 9, `Expected 9 cards for lineage ${lineage}`);
    assert.equal(cards.filter((c) => c.stage === 1).length, 3);
    assert.equal(cards.filter((c) => c.stage === 2).length, 5);
    assert.equal(cards.filter((c) => c.stage === 3).length, 1);
    for (const card of cards) {
      assert.equal(card.element, element, `${card.id} should belong to element ${element}`);
      for (const evoId of card.evolutions ?? []) {
        assert.ok(byId.has(evoId), `${card.id} references missing evolution ${evoId}`);
      }
      if (card.evolvesFrom) {
        assert.ok(byId.has(card.evolvesFrom), `${card.id} references missing evolvesFrom ${card.evolvesFrom}`);
      }
    }
  }
});

test('all 4 new lineages (astris, sylva, terra, zephyr) each have 9 unique imagePath artwork files', () => {
  for (const lineage of ['astris', 'sylva', 'terra', 'zephyr'] as const) {
    const cards = CARD_CATALOG.filter((c) => c.lineage === lineage);
    assert.equal(cards.length, 9, `Expected 9 ${lineage} cards`);
    const paths = new Set(cards.map((c) => c.imagePath));
    assert.equal(paths.size, 9, `Expected 9 unique ${lineage} image paths, got ${paths.size}`);
  }
});
