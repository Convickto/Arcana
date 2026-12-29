import { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, RotateCcw, Sparkles, X } from 'lucide-react';
import { ELEMENTS } from '../data/elements';
import type { EvolutionVideoSpec } from '../game/evolutionVideo';
import { CardArt } from './CardArt';

interface EvolutionVideoModalProps {
  specs: EvolutionVideoSpec[];
  initialIndex?: number;
  onClose: () => void;
}

/**
 * Player interativo para assistir e navegar pelas animações de evolução
 * (ex.: as 8 transições sequenciais da linhagem Astris) dentro da Enciclopédia.
 */
export function EvolutionVideoModal({ specs, initialIndex = 0, onClose }: EvolutionVideoModalProps) {
  const [index, setIndex] = useState(() => Math.max(0, Math.min(specs.length - 1, initialIndex)));
  const [replayNonce, setReplayNonce] = useState(0);
  const [ended, setEnded] = useState(false);

  const current = specs[index];
  const el = current ? ELEMENTS[current.toCard.element] : ELEMENTS.arcane;

  useEffect(() => {
    setEnded(false);
  }, [index, replayNonce]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight' && index < specs.length - 1) {
        setIndex((i) => Math.min(specs.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' && index > 0) {
        setIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, specs.length, onClose]);

  if (!current) return null;

  const canPrev = index > 0;
  const canNext = index < specs.length - 1;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/86 p-3 sm:p-5 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-label={`Animação de evolução para ${current.toCard.name}`}
      data-testid="evolution-video-modal"
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[#F4C86A]/45 bg-[#0F141F] p-4 sm:p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-display font-semibold uppercase tracking-[0.2em] text-[#F4C86A]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Animação de Evolução · {index + 1}/{specs.length}</span>
            </div>
            <h3 className="mt-1 flex flex-wrap items-center gap-1.5 font-display text-lg sm:text-xl font-bold text-[#F6F0E4]">
              {current.fromCard && (
                <>
                  <span className="text-[#C8C2B6]">{current.fromCard.name}</span>
                  <ArrowRight className="h-4 w-4 text-[#F4C86A] shrink-0" />
                </>
              )}
              <span style={{ color: el.color }}>{current.toCard.name}</span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar player de evolução"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-[#161D2B] text-[#C8C2B6] hover:text-white"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div
          className="relative w-full aspect-[4/3] overflow-hidden rounded-xl border-2 bg-[#090C12]"
          style={{
            borderColor: 'rgba(244, 200, 106, 0.7)',
            boxShadow: `0 0 36px ${el.color}44`
          }}
        >
          <CardArt
            key={`${current.videoPath}-${replayNonce}`}
            card={current.toCard}
            className="h-full w-full"
            playVideo
            videoOnly
            videoPathOverride={current.videoPath}
            videoCropTopOverride={current.videoCropTop}
            playbackRate={1}
            onVideoEnd={() => setEnded(true)}
          />

          {ended && (
            <button
              type="button"
              onClick={() => setReplayNonce((n) => n + 1)}
              className="absolute inset-0 flex items-center justify-center bg-black/42 transition-colors hover:bg-black/52"
              aria-label="Reproduzir novamente"
            >
              <span className="inline-flex items-center gap-2 rounded-full border border-[#F4C86A]/70 bg-[#121722]/92 px-5 py-2.5 text-xs font-semibold text-[#FFE59B] shadow-xl">
                <RotateCcw className="h-4 w-4" />
                Rever transição
              </span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={!canPrev}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-white/15 bg-[#161D2B] px-3 text-xs font-semibold text-[#E6DFD2] disabled:opacity-35 hover:border-[#F4C86A]/55"
          >
            <ChevronLeft className="h-4 w-4" />
            Anterior
          </button>

          <button
            type="button"
            onClick={() => setReplayNonce((n) => n + 1)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#F4C86A]/45 bg-[#241B0D] px-3.5 text-xs font-semibold text-[#F4D38B] hover:border-[#F4C86A]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Repetir
          </button>

          <button
            type="button"
            disabled={!canNext}
            onClick={() => setIndex((i) => Math.min(specs.length - 1, i + 1))}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-white/15 bg-[#161D2B] px-3 text-xs font-semibold text-[#E6DFD2] disabled:opacity-35 hover:border-[#F4C86A]/55"
          >
            Próxima
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {specs.length > 1 && (
          <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 pt-1">
            {specs.map((spec, i) => {
              const active = i === index;
              const numFrom = spec.fromCard?.id.split('_')[1] ?? '';
              const numTo = spec.toCard.id.split('_')[1] ?? '';
              return (
                <button
                  key={`${spec.fromCard?.id ?? 'base'}->${spec.toCard.id}-${i}`}
                  type="button"
                  onClick={() => setIndex(i)}
                  className={`rounded-md border px-2.5 py-1.5 font-mono text-[11px] font-semibold tabular-nums text-center transition-colors ${
                    active
                      ? 'border-[#F4C86A] bg-[#2B200F] text-[#FFE8A3]'
                      : 'border-white/10 bg-[#151C29] text-[#A8B0BE] hover:text-white'
                  }`}
                >
                  {numFrom && numTo ? `${Number(numFrom)}→${Number(numTo)}` : spec.toCard.name}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
