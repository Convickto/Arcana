import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_MAP } from '../data/cards';
import {
  MAX_BLOB_CACHE,
  __getVideoPreloadStatsForTest,
  __resetVideoPreloadCacheForTest,
  __seedVideoBlobForTest,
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
    CARD_MAP.nympha_001.videoPath,
    CARD_MAP.ignis_009.evolutionVideoPath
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

test('collectMatchVideoPaths includes optional evolutionVideoVariants for board creatures', () => {
  const customMap = {
    ...CARD_MAP,
    terra_003: {
      ...CARD_MAP.terra_003,
      evolutionVideoVariants: {
        terra_001: { videoPath: '/assets/aistudio/terra_001_para_terra_003_test.mp4', cropTop: true }
      }
    }
  };
  const paths = collectMatchVideoPaths(['terra_001'], [], customMap);
  assert.ok(paths.includes('/assets/aistudio/terra_001_para_terra_003_test.mp4'));
});

test('videoPreload evicts oldest cached entries beyond MAX_BLOB_CACHE and refreshes LRU on read', () => {
  __resetVideoPreloadCacheForTest();
  for (let i = 0; i < MAX_BLOB_CACHE; i++) {
    __seedVideoBlobForTest(`/v/${i}.mp4`, `blob:test-${i}`);
  }
  // Touch entry 0 so entry 1 becomes the least recently used
  assert.equal(getPreloadedVideoSrc('/v/0.mp4'), 'blob:test-0');

  __seedVideoBlobForTest(`/v/${MAX_BLOB_CACHE}.mp4`, `blob:test-${MAX_BLOB_CACHE}`);

  assert.equal(__getVideoPreloadStatsForTest().blobCount, MAX_BLOB_CACHE);
  assert.equal(isVideoPreloaded('/v/0.mp4'), true);
  assert.equal(isVideoPreloaded('/v/1.mp4'), false);
  assert.equal(isVideoPreloaded(`/v/${MAX_BLOB_CACHE}.mp4`), true);

  __resetVideoPreloadCacheForTest();
  assert.equal(__getVideoPreloadStatsForTest().blobCount, 0);
});
