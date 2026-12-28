import { CARD_MAP } from '../data/cards';
import { CardView } from './CardView';

interface DiscardPickModalProps {
  options: string[];
  onPick: (optionIndex: number) => void;
}

export function DiscardPickModal({ options, onPick }: DiscardPickModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="discard-pick-title"
      data-testid="discard-pick-modal"
    >
      <div className="arcana-obsidian-modal w-full max-w-2xl rounded-xl border border-[#D8A756]/65 p-4 sm:p-6 text-center shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
        <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#E4B870]">
          Visão do Grimório
        </div>
        <h2
          id="discard-pick-title"
          className="mt-1 font-display text-lg sm:text-2xl font-bold text-[#F6F0E4]"
        >
          Escolha 1 carta para a próxima rodada
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#BEB7AA]">
          {options.length > 1
            ? 'A carta escolhida será sacada no início do seu próximo turno. As demais voltam ao grimório e serão embaralhadas.'
            : 'Esta carta será garantida no início do seu próximo turno.'}
        </p>

        <div className="mt-4 sm:mt-5 flex flex-wrap items-stretch justify-center gap-3 sm:gap-4">
          {options.map((cardId, idx) => {
            const card = CARD_MAP[cardId];
            if (!card) return null;
            return (
              <div
                key={`${cardId}-${idx}`}
                className="flex flex-col items-center gap-2"
              >
                <div className="transition-transform duration-150 hover:-translate-y-1">
                  <CardView
                    card={card}
                    size="hand"
                    playable
                    onClick={() => onPick(idx)}
                  />
                </div>
                <button
                  type="button"
                  data-testid={`btn-discard-pick-${idx}`}
                  onClick={() => onPick(idx)}
                  aria-label={`Reservar ${card.name} para a próxima rodada`}
                  className="arcana-brass-cta min-h-[34px] rounded-md px-3.5 py-1.5 text-[11px] font-semibold tracking-wide text-[#0B0E14]"
                >
                  Reservar
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
