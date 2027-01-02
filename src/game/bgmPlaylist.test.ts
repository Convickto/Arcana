import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BGM_PLAYLISTS,
  DEFAULT_BGM_VOLUME,
  clampBgmVolume,
  computeTargetBgmVolume,
  isTrackInMode,
  parseStoredAudioPrefs,
  pickNextBgmTrack,
  serializeAudioPrefs,
  type BgmMode,
  type BgmTrack
} from './bgmPlaylist';

const MULTI_PLAYLISTS: Record<BgmMode, readonly BgmTrack[]> = {
  portal: [
    { id: 'track_a', title: 'Track A', src: '/assets/a.mp3', gain: 1.0 },
    { id: 'track_b', title: 'Track B', src: '/assets/b.mp3', gain: 0.9 }
  ],
  arena: [
    { id: 'track_c', title: 'Track C', src: '/assets/c.mp3', gain: 1.0 }
  ]
};

test('BGM_PLAYLISTS exposes Subterranean Pulse for portal and arena', () => {
  assert.ok(BGM_PLAYLISTS.portal.length >= 1);
  assert.ok(BGM_PLAYLISTS.arena.length >= 1);
  assert.equal(BGM_PLAYLISTS.portal[0].src, '/assets/aistudio/Subterranean_Pulse_cd32419a.mp3');
  assert.equal(isTrackInMode('portal', 'subterranean_pulse'), true);
  assert.equal(isTrackInMode('arena', 'subterranean_pulse'), true);
});

test('isTrackInMode detects whether switching modes needs a crossfade or seamless continuation', () => {
  assert.equal(isTrackInMode('portal', 'track_a', MULTI_PLAYLISTS), true);
  assert.equal(isTrackInMode('arena', 'track_a', MULTI_PLAYLISTS), false);
  assert.equal(isTrackInMode('arena', null, MULTI_PLAYLISTS), false);
});

test('pickNextBgmTrack avoids repeating current track when alternatives exist', () => {
  const picked = pickNextBgmTrack('portal', 'track_a', () => 0, MULTI_PLAYLISTS);
  assert.equal(picked?.id, 'track_b');

  const single = pickNextBgmTrack('arena', 'track_c', () => 0, MULTI_PLAYLISTS);
  assert.equal(single?.id, 'track_c');
});

test('pickNextBgmTrack skips failed/excluded track ids and returns null if all fail', () => {
  const picked = pickNextBgmTrack('portal', null, () => 0, MULTI_PLAYLISTS, new Set(['track_a']));
  assert.equal(picked?.id, 'track_b');

  const none = pickNextBgmTrack('portal', null, () => 0, MULTI_PLAYLISTS, new Set(['track_a', 'track_b']));
  assert.equal(none, null);
});

test('computeTargetBgmVolume respects mute, pause ducking, hidden tab, userVolume, and clamping', () => {
  assert.equal(computeTargetBgmVolume({ mode: null, muted: false, bgmMuted: false, paused: false }), 0);
  assert.equal(computeTargetBgmVolume({ mode: 'arena', muted: true, bgmMuted: false, paused: false }), 0);
  assert.equal(computeTargetBgmVolume({ mode: 'arena', muted: false, bgmMuted: true, paused: false }), 0);
  assert.equal(computeTargetBgmVolume({ mode: 'arena', muted: false, bgmMuted: false, paused: false, hidden: true }), 0);
  assert.equal(computeTargetBgmVolume({ mode: 'arena', muted: false, bgmMuted: false, paused: false, userVolume: 0 }), 0);

  const half = computeTargetBgmVolume({ mode: 'arena', muted: false, bgmMuted: false, paused: false, userVolume: 0.5 });
  const full = computeTargetBgmVolume({ mode: 'arena', muted: false, bgmMuted: false, paused: false, userVolume: 1.0 });
  const paused = computeTargetBgmVolume({ mode: 'arena', muted: false, bgmMuted: false, paused: true, userVolume: 1.0 });
  assert.ok(full > half && half > 0);
  assert.ok(full > paused && paused > 0);
  assert.equal(computeTargetBgmVolume({ mode: 'arena', muted: false, bgmMuted: false, paused: false, userVolume: 1, trackGain: 5 }), 1);
});

test('clampBgmVolume and audio prefs serialization guard invalid values safely', () => {
  assert.equal(clampBgmVolume(-0.4), 0);
  assert.equal(clampBgmVolume(2.5), 1);
  assert.equal(clampBgmVolume(Number.NaN), DEFAULT_BGM_VOLUME);

  assert.deepEqual(parseStoredAudioPrefs(null), {
    muted: false,
    bgmMuted: false,
    bgmVolume: DEFAULT_BGM_VOLUME
  });
  assert.deepEqual(parseStoredAudioPrefs('{bad-json'), {
    muted: false,
    bgmMuted: false,
    bgmVolume: DEFAULT_BGM_VOLUME
  });

  const encoded = serializeAudioPrefs({ muted: false, bgmMuted: true, bgmVolume: 0.42 });
  assert.deepEqual(parseStoredAudioPrefs(encoded), {
    muted: false,
    bgmMuted: true,
    bgmVolume: 0.42
  });
});
