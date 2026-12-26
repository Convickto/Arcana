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

test('every card videoPath and imagePath pointing to /assets/aistudio exists in public/', () => {
  for (const card of CARD_CATALOG) {
    if (card.videoPath?.startsWith('/assets/aistudio/')) {
      const diskPath = path.join(process.cwd(), 'public', card.videoPath);
      assert.ok(fs.existsSync(diskPath), `Missing video file for ${card.id}: ${diskPath}`);
    }
    if (card.imagePath?.startsWith('/assets/aistudio/')) {
      const diskPath = path.join(process.cwd(), 'public', card.imagePath);
      assert.ok(fs.existsSync(diskPath), `Missing image file for ${card.id}: ${diskPath}`);
    }
  }
});
