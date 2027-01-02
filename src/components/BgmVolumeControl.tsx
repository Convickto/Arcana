import { useEffect, useRef, useState } from 'react';
import { Music, Volume2, VolumeX } from 'lucide-react';
import { arcanaAudio } from '../game/audio';

interface BgmVolumeControlProps {
  variant?: 'popover' | 'inline';
  size?: 'title' | 'arena';
  testIdPrefix?: string;
}

export function BgmVolumeControl({
  variant = 'popover',
  size = 'title',
  testIdPrefix = 'bgm'
}: BgmVolumeControlProps) {
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(arcanaAudio.muted);
  const [bgmMuted, setBgmMuted] = useState(arcanaAudio.bgmMuted);
  const [bgmVolume, setBgmVolume] = useState(arcanaAudio.bgmVolume);
  const [trackTitle, setTrackTitle] = useState(arcanaAudio.currentBgmTrack?.title ?? 'Subterranean Pulse');

  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sync = () => {
      setMuted(arcanaAudio.muted);
      setBgmMuted(arcanaAudio.bgmMuted);
      setBgmVolume(arcanaAudio.bgmVolume);
      setTrackTitle(arcanaAudio.currentBgmTrack?.title ?? 'Subterranean Pulse');
    };
    sync();
    return arcanaAudio.subscribe(sync);
  }, []);

  useEffect(() => {
    if (!open || variant !== 'popover') return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, variant]);

  const effectivePct = bgmMuted ? 0 : Math.round(bgmVolume * 100);
  const isSilent = muted || bgmMuted || bgmVolume <= 0;

  const handleSliderChange = (pct: number) => {
    arcanaAudio.unlock();
    arcanaAudio.bgmVolume = pct / 100;
  };

  const handleToggleMute = () => {
    arcanaAudio.unlock();
    if (bgmMuted) {
      if (arcanaAudio.bgmVolume <= 0) {
        arcanaAudio.bgmVolume = 0.5;
      } else {
        arcanaAudio.bgmMuted = false;
      }
    } else {
      arcanaAudio.bgmMuted = true;
    }
  };

  const sliderBackground = `linear-gradient(to right, #D4A359 0%, #D4A359 ${effectivePct}%, rgba(255,255,255,0.16) ${effectivePct}%, rgba(255,255,255,0.16) 100%)`;

  if (variant === 'inline') {
    return (
      <div
        data-testid={`${testIdPrefix}-inline-control`}
        className="rounded-lg border border-white/12 bg-[#121722]/90 px-3.5 py-3 text-left"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Music className={`h-3.5 w-3.5 shrink-0 ${isSilent ? 'text-[#6F706D]' : 'text-[#F4D38B]'}`} />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#EFE7D6]">Volume da Música</div>
              <div className="truncate text-[10px] text-[#9C968A]">{trackTitle}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#F4D38B]">
              {effectivePct}%
            </span>
            <button
              type="button"
              data-testid={`${testIdPrefix}-inline-mute`}
              onClick={handleToggleMute}
              aria-label={bgmMuted ? 'Ativar música de fundo' : 'Silenciar música de fundo'}
              className={`rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors ${
                bgmMuted
                  ? 'border-white/15 bg-white/5 text-[#B8B0A0] hover:text-white'
                  : 'border-[#D8A756]/50 bg-[#D4A359]/15 text-[#F4D38B] hover:border-[#E7BE70]'
              }`}
            >
              {bgmMuted ? 'Ativar' : 'Mudo'}
            </button>
          </div>
        </div>
        <div className="mt-2.5 flex items-center gap-2.5">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={effectivePct}
            data-testid={`${testIdPrefix}-inline-slider`}
            aria-label="Volume da música de fundo"
            onChange={(e) => handleSliderChange(Number(e.target.value))}
            style={{ background: sliderBackground }}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full accent-[#D4A359]"
          />
        </div>
        {muted && (
          <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-[#F28D85]">
            <span>Áudio geral silenciado</span>
            <button
              type="button"
              onClick={() => {
                arcanaAudio.muted = false;
              }}
              className="underline hover:text-[#FFD6D2]"
            >
              Reativar áudio
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        tabIndex={size === 'arena' ? -1 : 0}
        data-testid={`${testIdPrefix}-volume-trigger`}
        onClick={() => {
          arcanaAudio.unlock();
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Volume da música (${effectivePct}%)`}
        title={`Música (${effectivePct}%)`}
        className={
          size === 'arena'
            ? `arcana-iron-btn flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border transition-colors hover:border-[#E7BE70] ${
                isSilent ? 'border-white/10 text-[#6F706D]' : 'border-[#D8A756]/55 text-[#F4D38B]'
              }`
            : `inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                isSilent
                  ? 'border-white/15 bg-[#0C1018]/80 text-[#9C968A] hover:border-[#D4A359]/60 hover:text-[#E6DFD2]'
                  : 'border-[#D4A359]/45 bg-[#0C1018]/85 text-[#F4D38B] hover:border-[#E7BE70]'
              }`
        }
      >
        {isSilent ? <VolumeX className="h-4 w-4 shrink-0" /> : <Music className="h-3.5 w-3.5 shrink-0" />}
        {size === 'title' && (
          <span className="hidden sm:inline font-mono text-[11px] tabular-nums">{effectivePct}%</span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Controle de volume da música"
          data-testid={`${testIdPrefix}-volume-popover`}
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-[#D8A756]/45 bg-[#0C1018]/96 p-3.5 text-left shadow-[0_14px_40px_rgba(0,0,0,0.88)] backdrop-blur-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F6EFE2]">
                <Music className="h-3.5 w-3.5 shrink-0 text-[#D4A359]" />
                <span>Música (BGM)</span>
              </div>
              <div className="mt-0.5 truncate text-[10px] text-[#9E978B]">{trackTitle}</div>
            </div>
            <button
              type="button"
              data-testid={`${testIdPrefix}-mute-toggle`}
              onClick={handleToggleMute}
              aria-label={bgmMuted ? 'Ativar música de fundo' : 'Silenciar música de fundo'}
              className={`shrink-0 rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors ${
                bgmMuted
                  ? 'border-white/15 bg-white/5 text-[#BEB7AA] hover:text-white'
                  : 'border-[#D8A756]/50 bg-[#D4A359]/15 text-[#F4D38B] hover:border-[#E7BE70]'
              }`}
            >
              {bgmMuted ? 'Ativar' : 'Mudo'}
            </button>
          </div>

          <div className="mt-3 flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={bgmMuted ? 'Ativar música' : 'Silenciar música'}
              className="text-[#BEB7AA] hover:text-[#F4D38B] transition-colors"
            >
              {isSilent ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-[#D4A359]" />}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={effectivePct}
              data-testid={`${testIdPrefix}-volume-slider`}
              aria-label="Volume da música de fundo"
              onChange={(e) => handleSliderChange(Number(e.target.value))}
              style={{ background: sliderBackground }}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full accent-[#D4A359]"
            />
            <span
              data-testid={`${testIdPrefix}-volume-value`}
              className="w-9 text-right font-mono text-[11px] font-semibold tabular-nums text-[#F4D38B]"
            >
              {effectivePct}%
            </span>
          </div>

          {muted && (
            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[10px] text-[#F28D85]">
              <span>Som geral no mudo</span>
              <button
                type="button"
                onClick={() => {
                  arcanaAudio.muted = false;
                }}
                className="font-semibold text-[#F4D38B] underline hover:text-[#FFE3A0]"
              >
                Reativar
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
