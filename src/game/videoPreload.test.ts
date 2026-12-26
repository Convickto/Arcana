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

test('getPreloadedVideoSrc falls back cleanly to original path when not yet cached', () => {
  __resetVideoPreloadCacheForTest();
  const vp = CARD_MAP.ignis_002.videoPath!;
  assert.equal(isVideoPreloaded(vp), false);
  assert.equal(getPreloadedVideoSrc(vp), vp);
});
