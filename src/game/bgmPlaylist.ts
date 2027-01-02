export type BgmMode = 'portal' | 'arena';

export interface BgmTrack {
  id: string;
  title: string;
  src: string;
  /** Optional relative loudness multiplier (default 1.0) */
  gain?: number;
}

export const BGM_PLAYLISTS: Record<BgmMode, readonly BgmTrack[]> = {
  portal: [
    {
      id: 'subterranean_pulse',
      title: 'Subterranean Pulse',
      src: '/assets/aistudio/Subterranean_Pulse_cd32419a.mp3',
      gain: 1.0
    }
  ],
  arena: [
    {
      id: 'subterranean_pulse',
      title: 'Subterranean Pulse',
      src: '/assets/aistudio/Subterranean_Pulse_cd32419a.mp3',
      gain: 1.0
    }
  ]
};

export const BASE_BGM_VOLUME: Record<BgmMode, number> = {
  portal: 0.45,
  arena: 0.50
};

export const DEFAULT_BGM_VOLUME = 0.75;
export const AUDIO_PREFS_STORAGE_KEY = 'arcana_audio_prefs_v1';

export interface AudioPreferences {
  muted: boolean;
  bgmMuted: boolean;
  bgmVolume: number;
}

export function clampBgmVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_BGM_VOLUME;
  return Math.max(0, Math.min(1, Number(value.toFixed(3))));
}

export function parseStoredAudioPrefs(raw: string | null): AudioPreferences {
  const fallback: AudioPreferences = {
    muted: false,
    bgmMuted: false,
    bgmVolume: DEFAULT_BGM_VOLUME
  };
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<AudioPreferences>;
    return {
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
      bgmMuted: typeof parsed.bgmMuted === 'boolean' ? parsed.bgmMuted : false,
      bgmVolume: typeof parsed.bgmVolume === 'number' ? clampBgmVolume(parsed.bgmVolume) : DEFAULT_BGM_VOLUME
    };
  } catch {
    return fallback;
  }
}

export function serializeAudioPrefs(prefs: AudioPreferences): string {
  return JSON.stringify({
    muted: Boolean(prefs.muted),
    bgmMuted: Boolean(prefs.bgmMuted),
    bgmVolume: clampBgmVolume(prefs.bgmVolume)
  });
}

export function isTrackInMode(
  mode: BgmMode,
  trackId: string | null | undefined,
  playlists: Record<BgmMode, readonly BgmTrack[]> = BGM_PLAYLISTS
): boolean {
  if (!trackId) return false;
  return playlists[mode].some((track) => track.id === trackId);
}

export function pickNextBgmTrack(
  mode: BgmMode,
  currentTrackId: string | null = null,
  rng: () => number = Math.random,
  playlists: Record<BgmMode, readonly BgmTrack[]> = BGM_PLAYLISTS,
  excludedIds?: ReadonlySet<string>
): BgmTrack | null {
  const allTracks = playlists[mode];
  if (!allTracks || allTracks.length === 0) return null;

  const available = excludedIds
    ? allTracks.filter((track) => !excludedIds.has(track.id))
    : [...allTracks];

  if (available.length === 0) return null;

  const candidates =
    available.length > 1 && currentTrackId
      ? available.filter((track) => track.id !== currentTrackId)
      : available;

  const idx = Math.min(candidates.length - 1, Math.max(0, Math.floor(rng() * candidates.length)));
  return candidates[idx] ?? null;
}

export function computeTargetBgmVolume(params: {
  mode: BgmMode | null;
  muted: boolean;
  bgmMuted: boolean;
  paused: boolean;
  hidden?: boolean;
  userVolume?: number;
  trackGain?: number;
}): number {
  const {
    mode,
    muted,
    bgmMuted,
    paused,
    hidden = false,
    userVolume = DEFAULT_BGM_VOLUME,
    trackGain = 1.0
  } = params;
  const clampedUserVol = clampBgmVolume(userVolume);
  if (!mode || muted || bgmMuted || hidden || clampedUserVol <= 0) return 0;
  const base = BASE_BGM_VOLUME[mode];
  const duckMultiplier = paused ? 0.28 : 1.0;
  const raw = base * duckMultiplier * clampedUserVol * trackGain;
  return Math.max(0, Math.min(1, Number(raw.toFixed(4))));
}
