import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_MAP } from '../data/cards';
import {
  __resetVideoPreloadCacheForTest,
  collectMatchVideoPaths,
  getPreloadedVideoSrc,
  isVideoPreloaded
} from './videoPreload';

test('collectMatchVideoPaths deduplicates and prioritizes board cards before hand cards', () => {
  const paths = collectMatchVideoPaths(
    ['ignis_002', 'ignis_009', 'ignis_002'],
    ['ignis_001', 'nympha_001', 'ignis_009'],
    CARD_MAP
  );

  assert.deepEqual(paths, [
    CARD_MAP.ignis_002.videoPath,
    CARD_MAP.ignis_009.videoPath,
    CARD_MAP.ignis_001.videoPath,
    CARD_MAP.nympha_001.videoPath
  ]);
});

test('collectMatchVideoPaths includes unique evolution transition MP4s for revealed board creatures', () => {
  const paths = collectMatchVideoPaths(['astris_001', 'astris_005'], ['ignis_001'], CARD_MAP);
  assert.deepEqual(paths, [
    CARD_MAP.astris_001.videoPath,
    CARD_MAP.astris_005.videoPath,
    CARD_MAP.ignis_001.videoPath,
    CARD_MAP.astris_002.evolutionVideoPath,
    CARD_MAP.astris_003.evolutionVideoPath,
    CARD_MAP.astris_004.evolutionVideoPath,
    CARD_MAP.astris_006.evolutionVideoPath
  ]);
});

test('getPreloadedVideoSrc falls back cleanly to original path when not yet cached', () => {
  __resetVideoPreloadCacheForTest();
  const vp = CARD_MAP.ignis_002.videoPath!;
  assert.equal(isVideoPreloaded(vp), false);
  assert.equal(getPreloadedVideoSrc(vp), vp);
});
