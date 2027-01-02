import { resolveAssetUrl } from '../utils/assets';
import {
  AUDIO_PREFS_STORAGE_KEY,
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

export type { BgmMode, BgmTrack };

interface AudioDeck {
  el: HTMLAudioElement;
  track: BgmTrack;
  cleanup: () => void;
}

class ArcanaAudio {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private _muted = false;
  private _bgmMuted = false;
  private _bgmVolume = DEFAULT_BGM_VOLUME;
  private _bgmPaused = false;
  private bgmMode: BgmMode | null = null;
  private listeners = new Set<() => void>();

  // Real audio BGM dual-deck state
  private activeDeck: AudioDeck | null = null;
  private activeVolume = 0;
  private fadeTimer: number | null = null;
  private outgoingDecks = new Set<{ el: HTMLAudioElement; timer: number | null }>();
  private failedTrackIds = new Set<string>();
  private pendingUnlockPlay = false;
  private visibilityListenerBound = false;

  // Fallback procedural BGM timer (used only if no MP3 track can load)
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private useProceduralFallback = false;

  private lastDragMs = 0;
  private unlocked = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const stored = window.localStorage.getItem(AUDIO_PREFS_STORAGE_KEY);
        const prefs = parseStoredAudioPrefs(stored);
        this._muted = prefs.muted;
        this._bgmMuted = prefs.bgmMuted;
        this._bgmVolume = prefs.bgmVolume;
      } catch {
        // Ignore blocked storage
      }
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Ignore listener errors
      }
    }
  }

  private persistPrefs(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        AUDIO_PREFS_STORAGE_KEY,
        serializeAudioPrefs({
          muted: this._muted,
          bgmMuted: this._bgmMuted,
          bgmVolume: this._bgmVolume
        })
      );
    } catch {
      // Ignore storage quota or private mode failures
    }
  }

  get muted(): boolean {
    return this._muted;
  }

  set muted(val: boolean) {
    this._muted = val;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(val ? 0.0001 : 0.9, this.ctx.currentTime, 0.04);
    }
    this.persistPrefs();
    this.syncBgmPlayback();
    this.notify();
  }

  get bgmMuted(): boolean {
    return this._bgmMuted;
  }

  set bgmMuted(val: boolean) {
    this._bgmMuted = val;
    this.persistPrefs();
    this.syncBgmPlayback();
    this.notify();
  }

  get bgmVolume(): number {
    return this._bgmVolume;
  }

  set bgmVolume(val: number) {
    const next = clampBgmVolume(val);
    this._bgmVolume = next;
    if (next > 0 && this._bgmMuted) {
      this._bgmMuted = false;
    }
    this.persistPrefs();
    this.syncBgmPlayback(70);
    this.notify();
  }

  get currentBgmTrack(): BgmTrack | null {
    return this.activeDeck?.track ?? null;
  }

  private bindVisibilityListener(): void {
    if (this.visibilityListenerBound || typeof document === 'undefined') return;
    this.visibilityListenerBound = true;
    document.addEventListener('visibilitychange', () => {
      this.syncBgmPlayback();
    });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this._muted ? 0.0001 : 0.9;
        this.sfxGain.connect(this.ctx.destination);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this._muted || this._bgmMuted ? 0.0001 : 0.14;
        this.bgmGain.connect(this.ctx.destination);

        // Pre-allocate 1.0s white noise buffer once (zero GC during play)
        const sampleRate = this.ctx.sampleRate;
        const length = sampleRate;
        const buffer = this.ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buffer;
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
      return this.ctx;
    } catch {
      return null;
    }
  }

  public unlock(): void {
    this.unlocked = true;
    this.ensureContext();
    if (this.bgmMode && !this._muted && !this._bgmMuted) {
      if (this.useProceduralFallback) {
        if (!this.bgmTimer) this.startLoopTimer();
      } else if (!this.activeDeck) {
        this.loadAndPlayTrackForMode(this.bgmMode);
      } else if (this.pendingUnlockPlay || this.activeDeck.el.paused) {
        this.tryPlayActiveDeck();
      }
    }
  }

  private getTargetVolume(): number {
    const isHidden = typeof document !== 'undefined' && document.hidden;
    return computeTargetBgmVolume({
      mode: this.bgmMode,
      muted: this._muted,
      bgmMuted: this._bgmMuted,
      paused: this._bgmPaused,
      hidden: isHidden,
      userVolume: this._bgmVolume,
      trackGain: this.activeDeck?.track.gain ?? 1.0
    });
  }

  private syncBgmPlayback(fadeDurationMs = 420): void {
    if (this.useProceduralFallback) {
      this.syncProceduralBgmVolume();
      if (!this._muted && !this._bgmMuted && this._bgmVolume > 0 && this.bgmMode && !this.bgmTimer && this.unlocked) {
        this.startLoopTimer();
      }
      return;
    }

    const target = this.getTargetVolume();

    if (!this.bgmMode || this._muted || this._bgmMuted || this._bgmVolume <= 0) {
      this.fadeActiveDeckTo(0, Math.min(fadeDurationMs, 260), true);
      return;
    }

    if (typeof document !== 'undefined' && document.hidden) {
      this.fadeActiveDeckTo(0, 180, true);
      return;
    }

    if (!this.activeDeck) {
      this.loadAndPlayTrackForMode(this.bgmMode);
      return;
    }

    if (this.activeDeck.el.paused) {
      this.tryPlayActiveDeck();
    }
    this.fadeActiveDeckTo(target, fadeDurationMs, false);
  }

  private syncProceduralBgmVolume(): void {
    if (!this.bgmGain || !this.ctx) return;
    const isHidden = typeof document !== 'undefined' && document.hidden;
    const base = this.bgmMode === 'arena' ? 0.15 : 0.11;
    const target =
      this._muted || this._bgmMuted || !this.bgmMode || isHidden || this._bgmVolume <= 0
        ? 0.0001
        : (this._bgmPaused ? 0.04 : base) * this._bgmVolume;
    this.bgmGain.gain.setTargetAtTime(Math.max(0.0001, target), this.ctx.currentTime, 0.15);
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.08,
    delay = 0,
    bus: 'sfx' | 'bgm' = 'sfx',
    filterFreq?: number
  ): void {
    if (bus === 'sfx' && this._muted) return;
    if (bus === 'bgm' && (this._muted || this._bgmMuted)) return;
    const ctx = bus === 'bgm' ? this.ctx : this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const targetBus = bus === 'bgm' ? this.bgmGain : this.sfxGain;
    if (!targetBus) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    let filter: BiquadFilterNode | null = null;
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(24, freq), now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.025, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    if (filterFreq) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, now);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(targetBus);
    osc.onended = () => {
      try {
        osc.disconnect();
        filter?.disconnect();
        gain.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    };
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private playNoiseBurst(
    duration: number,
    startFreq: number,
    endFreq: number,
    gainPeak = 0.08,
    filterType: BiquadFilterType = 'bandpass',
    q = 1.6,
    delay = 0
  ): void {
    if (this._muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.sfxGain) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, now);
    filter.frequency.setValueAtTime(Math.max(60, startFreq), now);
    if (endFreq !== startFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), now + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.012, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    };
    src.start(now, Math.random() * 0.35, duration + 0.02);
    src.stop(now + duration + 0.03);
  }

  // ——— SFX: Movimento, Seleção, Arrasto, Flip & Close-up ———

  playSelect(): void {
    this.playTone(520, 680, 0.065, 'triangle', 0.055);
    this.playNoiseBurst(0.045, 1900, 1100, 0.025, 'highpass', 1.2);
  }

  playMove(): void {
    const now = performance.now();
    if (now - this.lastDragMs < 75) return;
    this.lastDragMs = now;
    this.playNoiseBurst(0.06, 950, 1650, 0.028, 'bandpass', 2.0);
  }

  playDragStart(): void {
    this.playNoiseBurst(0.09, 650, 1900, 0.04, 'bandpass', 1.8);
    this.playTone(280, 390, 0.07, 'sine', 0.04);
  }

  playDragRelease(): void {
    this.playNoiseBurst(0.08, 1650, 580, 0.035, 'bandpass', 1.6);
    this.playTone(320, 210, 0.065, 'triangle', 0.035);
  }

  playFlip(): void {
    this.playNoiseBurst(0.075, 2400, 820, 0.055, 'bandpass', 2.2);
    this.playTone(420, 640, 0.09, 'sine', 0.045, 0.02);
  }

  playZoomOpen(): void {
    this.playFlip();
    this.playTone(392, 587.3, 0.19, 'sine', 0.055, 0.02);
    this.playTone(587.3, 783.9, 0.22, 'triangle', 0.038, 0.06);
  }

  playZoomClose(): void {
    this.playNoiseBurst(0.065, 1500, 600, 0.032, 'bandpass', 1.8);
    this.playTone(520, 320, 0.13, 'sine', 0.04);
  }

  playError(): void {
    this.playTone(170, 130, 0.08, 'triangle', 0.06, 0);
    this.playTone(145, 110, 0.1, 'triangle', 0.05, 0.085);
  }

  // ——— SFX: Ações de Partida (Dano, Cura, Escudo, Combate, Evolução, Magia) ———

  playSummon(): void {
    this.playFlip();
    this.playTone(130, 72, 0.22, 'sine', 0.11);
    this.playTone(220, 330, 0.16, 'triangle', 0.085, 0.02);
    this.playTone(440, 523.2, 0.22, 'sine', 0.055, 0.06);
  }

  playEvolve(): void {
    this.playNoiseBurst(0.32, 420, 2600, 0.065, 'bandpass', 1.5);
    this.playTone(261.6, 261.6, 0.48, 'triangle', 0.075, 0);
    this.playTone(329.6, 329.6, 0.48, 'triangle', 0.075, 0.07);
    this.playTone(392.0, 392.0, 0.54, 'sine', 0.085, 0.14);
    this.playTone(523.2, 659.2, 0.62, 'sine', 0.095, 0.22);
    this.playTone(783.9, 1046.5, 0.45, 'sine', 0.05, 0.3);
  }

  playAttack(advantage = false): void {
    // Whoosh launch
    this.playNoiseBurst(0.11, 1800, 480, 0.07, 'bandpass', 1.4);
    this.playTone(advantage ? 210 : 165, 52, 0.18, 'sawtooth', 0.085, 0.02, 'sfx', 1100);
    if (advantage) {
      this.playTone(620, 880, 0.14, 'triangle', 0.055, 0.04);
    }
  }

  playDamage(heavy = false): void {
    this.playNoiseBurst(heavy ? 0.2 : 0.13, heavy ? 520 : 880, 140, heavy ? 0.13 : 0.09, 'lowpass', 1.1);
    this.playTone(heavy ? 125 : 155, 38, heavy ? 0.26 : 0.16, 'triangle', heavy ? 0.13 : 0.095);
    if (heavy) {
      this.playTone(90, 30, 0.32, 'sawtooth', 0.06, 0.02, 'sfx', 420);
    }
  }

  playHeal(): void {
    // Shimmering arcane harp arpeggio
    this.playTone(523.2, 523.2, 0.28, 'sine', 0.065, 0);
    this.playTone(659.2, 659.2, 0.3, 'sine', 0.065, 0.06);
    this.playTone(783.9, 783.9, 0.34, 'sine', 0.06, 0.12);
    this.playTone(987.7, 1046.5, 0.42, 'triangle', 0.045, 0.18);
  }

  playShield(): void {
    this.playTone(392, 587.3, 0.16, 'triangle', 0.065, 0);
    this.playTone(783.9, 783.9, 0.28, 'sine', 0.055, 0.04);
  }

  playSpell(): void {
    this.playNoiseBurst(0.28, 700, 2900, 0.06, 'bandpass', 2.4);
    this.playTone(520, 290, 0.25, 'sine', 0.08);
    this.playTone(780, 560, 0.22, 'triangle', 0.05, 0.06);
    this.playTone(1046.5, 783.9, 0.24, 'sine', 0.035, 0.11);
  }

  playRelic(): void {
    this.playTone(480, 640, 0.13, 'triangle', 0.065);
    this.playTone(720, 960, 0.18, 'sine', 0.055, 0.05);
    this.playNoiseBurst(0.06, 2200, 1400, 0.03, 'highpass', 1.2, 0.02);
  }

  playTurn(): void {
    this.playTone(329.6, 392.0, 0.16, 'sine', 0.055);
    this.playTone(493.8, 523.2, 0.18, 'triangle', 0.035, 0.05);
  }

  playVictory(): void {
    this.playNoiseBurst(0.35, 1200, 3200, 0.045, 'bandpass', 1.8, 0.15);
    this.playTone(392, 392, 0.24, 'triangle', 0.085, 0);
    this.playTone(493.8, 493.8, 0.24, 'triangle', 0.085, 0.12);
    this.playTone(587.3, 587.3, 0.3, 'triangle', 0.085, 0.24);
    this.playTone(783.9, 783.9, 0.65, 'sine', 0.1, 0.36);
    this.playTone(987.7, 1046.5, 0.55, 'sine', 0.055, 0.44);
  }

  playDefeat(): void {
    this.playTone(293.6, 261.6, 0.28, 'triangle', 0.075, 0);
    this.playTone(220, 174.6, 0.5, 'sine', 0.085, 0.18);
    this.playTone(130.8, 98, 0.6, 'triangle', 0.06, 0.32, 'sfx', 480);
  }

  // ——— BGM Engine (MP3 Playlist com Crossfade + Fallback Procedural) ———

  public startBgm(mode: BgmMode): void {
    this.bindVisibilityListener();
    const modeChanged = this.bgmMode !== mode;
    this.bgmMode = mode;

    if (this.useProceduralFallback) {
      if (modeChanged) this.bgmStep = 0;
      this.syncProceduralBgmVolume();
      if (this.unlocked && !this._muted && !this._bgmMuted && (!this.bgmTimer || modeChanged)) {
        this.startLoopTimer();
      }
      return;
    }

    // If the currently playing track belongs to the requested mode, keep it seamlessly without restarting
    if (this.activeDeck && isTrackInMode(mode, this.activeDeck.track.id)) {
      this.syncBgmPlayback();
      return;
    }

    this.loadAndPlayTrackForMode(mode);
  }

  public stopBgm(): void {
    this.bgmMode = null;
    this.pendingUnlockPlay = false;

    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }

    if (this.activeDeck) {
      this.retireActiveDeck(320);
    }
    this.syncProceduralBgmVolume();
  }

  public pauseBgm(paused: boolean): void {
    this._bgmPaused = paused;
    this.syncBgmPlayback();
  }

  private loadAndPlayTrackForMode(mode: BgmMode): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      return;
    }

    const prevTrackId = this.activeDeck?.track.id ?? null;
    const nextTrack = pickNextBgmTrack(mode, prevTrackId, Math.random, BGM_PLAYLISTS, this.failedTrackIds);

    if (!nextTrack) {
      // Every MP3 track failed to load — fall back cleanly to procedural loop
      this.useProceduralFallback = true;
      this.syncProceduralBgmVolume();
      if (this.unlocked && !this._muted && !this._bgmMuted) {
        this.startLoopTimer();
      }
      return;
    }

    if (this.activeDeck) {
      this.retireActiveDeck(850);
    }

    const el = new Audio(resolveAssetUrl(nextTrack.src));
    el.preload = 'auto';
    el.volume = 0;

    // Seamless native loop when mode only has 1 playable track
    const playableCount = BGM_PLAYLISTS[mode].filter((t) => !this.failedTrackIds.has(t.id)).length;
    el.loop = playableCount <= 1;

    const onEnded = () => {
      if (this.activeDeck?.el !== el) return;
      if (this.bgmMode && !this._muted && !this._bgmMuted) {
        this.loadAndPlayTrackForMode(this.bgmMode);
      }
    };

    const onError = () => {
      if (this.activeDeck?.el !== el) return;
      this.failedTrackIds.add(nextTrack.id);
      this.clearActiveDeckImmediate();
      if (this.bgmMode) {
        this.loadAndPlayTrackForMode(this.bgmMode);
      }
    };

    el.addEventListener('ended', onEnded);
    el.addEventListener('error', onError);

    const cleanup = () => {
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('error', onError);
    };

    this.activeDeck = { el, track: nextTrack, cleanup };
    this.activeVolume = 0;
    this.notify();

    if (!this._muted && !this._bgmMuted && this._bgmVolume > 0 && !(typeof document !== 'undefined' && document.hidden)) {
      this.tryPlayActiveDeck();
    }
  }

  private tryPlayActiveDeck(): void {
    const deck = this.activeDeck;
    if (!deck || this._muted || this._bgmMuted) return;

    const target = this.getTargetVolume();
    deck.el.muted = false;
    const playPromise = deck.el.play();

    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          if (this.activeDeck !== deck) return;
          this.pendingUnlockPlay = false;
          this.unlocked = true;
          this.fadeActiveDeckTo(this.getTargetVolume(), 900, false);
        })
        .catch(() => {
          if (this.activeDeck !== deck) return;
          // Autoplay blocked until first pointer/keyboard gesture
          this.pendingUnlockPlay = true;
        });
    } else {
      this.pendingUnlockPlay = false;
      this.fadeActiveDeckTo(target, 900, false);
    }
  }

  private fadeActiveDeckTo(target: number, durationMs: number, pauseAtZero: boolean): void {
    const deck = this.activeDeck;
    if (!deck || typeof window === 'undefined') return;

    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }

    const clampedTarget = Math.max(0, Math.min(1, target));
    const startVol = this.activeVolume;

    if (Math.abs(clampedTarget - startVol) < 0.005 || durationMs <= 0) {
      this.activeVolume = clampedTarget;
      try {
        deck.el.volume = clampedTarget;
      } catch {
        // Ignore read-only volume platforms
      }
      if (clampedTarget === 0 && pauseAtZero) {
        deck.el.pause();
      }
      return;
    }

    const steps = Math.max(1, Math.round(durationMs / 35));
    let step = 0;

    this.fadeTimer = window.setInterval(() => {
      if (this.activeDeck !== deck) {
        if (this.fadeTimer !== null) {
          window.clearInterval(this.fadeTimer);
          this.fadeTimer = null;
        }
        return;
      }

      step += 1;
      const t = Math.min(1, step / steps);
      const nextVol = startVol + (clampedTarget - startVol) * t;
      this.activeVolume = nextVol;

      try {
        deck.el.volume = Math.max(0, Math.min(1, nextVol));
      } catch {
        // Ignore read-only volume platforms
      }

      if (t >= 1) {
        if (this.fadeTimer !== null) {
          window.clearInterval(this.fadeTimer);
          this.fadeTimer = null;
        }
        if (clampedTarget === 0 && pauseAtZero) {
          deck.el.pause();
        }
      }
    }, 35);
  }

  private retireActiveDeck(fadeOutMs: number): void {
    const deck = this.activeDeck;
    if (!deck) return;

    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }

    deck.cleanup();
    this.activeDeck = null;
    const startVol = this.activeVolume;
    this.activeVolume = 0;

    if (typeof window === 'undefined' || startVol <= 0.01 || fadeOutMs <= 0 || deck.el.paused) {
      deck.el.pause();
      deck.el.removeAttribute('src');
      deck.el.load();
      return;
    }

    const entry: { el: HTMLAudioElement; timer: number | null } = { el: deck.el, timer: null };
    this.outgoingDecks.add(entry);

    const steps = Math.max(1, Math.round(fadeOutMs / 35));
    let step = 0;

    entry.timer = window.setInterval(() => {
      step += 1;
      const t = Math.min(1, step / steps);
      const vol = startVol * (1 - t);
      try {
        entry.el.volume = Math.max(0, Math.min(1, vol));
      } catch {
        // Ignore read-only volume platforms
      }
      if (t >= 1) {
        if (entry.timer !== null) window.clearInterval(entry.timer);
        this.outgoingDecks.delete(entry);
        entry.el.pause();
        entry.el.removeAttribute('src');
        entry.el.load();
      }
    }, 35);
  }

  private clearActiveDeckImmediate(): void {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    if (this.activeDeck) {
      this.activeDeck.cleanup();
      this.activeDeck.el.pause();
      this.activeDeck.el.removeAttribute('src');
      this.activeDeck.el.load();
      this.activeDeck = null;
      this.activeVolume = 0;
    }
  }

  private startLoopTimer(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    // 16-step dark-fantasy loop in D Dorian (D, E, F, G, A, B, C)
    const stepMs = this.bgmMode === 'arena' ? 420 : 620;
    const playStep = () => {
      if (this._muted || this._bgmMuted || !this.bgmMode || !this.ctx || this.ctx.state !== 'running') return;
      if (typeof document !== 'undefined' && document.hidden) return;

      const s = this.bgmStep % 16;
      this.bgmStep++;

      if (this.bgmMode === 'portal') {
        // Serene mystical pads + harp notes
        const pads: Record<number, [number, number]> = {
          0: [146.8, 220.0], // Dm
          4: [130.8, 196.0], // C
          8: [116.5, 174.6], // Bb
          12: [130.8, 196.0] // C
        };
        if (pads[s]) {
          const [root, fifth] = pads[s];
          this.playTone(root, root, 2.4, 'sine', 0.28, 0, 'bgm', 520);
          this.playTone(fifth, fifth, 2.4, 'triangle', 0.12, 0, 'bgm', 480);
        }
        const arp = [293.6, 0, 349.2, 440.0, 392.0, 0, 329.6, 0, 293.6, 0, 349.2, 523.2, 440.0, 0, 392.0, 329.6];
        const note = arp[s];
        if (note > 0) {
          this.playTone(note, note, 0.95, 'sine', 0.16, 0, 'bgm', 1400);
        }
      } else {
        // Arena: driving arcane pulse + tactical bass + harp motif
        const bassSeq = [73.4, 73.4, 87.3, 73.4, 65.4, 65.4, 73.4, 82.4, 58.3, 58.3, 73.4, 87.3, 65.4, 73.4, 82.4, 65.4];
        const bass = bassSeq[s];
        this.playTone(bass, bass * 0.98, 0.34, 'triangle', s % 4 === 0 ? 0.34 : 0.2, 0, 'bgm', 320);

        // Ambient chord swell every 4 steps
        const chords: Record<number, number> = { 0: 146.8, 4: 130.8, 8: 116.5, 12: 164.8 };
        if (chords[s]) {
          const c = chords[s];
          this.playTone(c * 2, c * 2, 1.5, 'sine', 0.11, 0, 'bgm', 900);
        }

        // Delicate mystical plucked motif
        const motif = [293.6, 0, 440.0, 349.2, 0, 392.0, 0, 329.6, 293.6, 0, 523.2, 440.0, 392.0, 0, 349.2, 329.6];
        const n = motif[s];
        if (n > 0) {
          this.playTone(n, n, 0.42, 'sine', 0.13, 0, 'bgm', 1650);
        }
      }
    };

    playStep();
    this.bgmTimer = window.setInterval(playStep, stepMs);
  }
}

export const arcanaAudio = new ArcanaAudio();
