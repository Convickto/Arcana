import { memo } from 'react';
import { HERO_ART } from '../data/cards';
import { resolveAssetUrl } from '../utils/assets';

interface CardBackProps {
  size?: 'hand' | 'board' | 'detail';
  fillHeight?: boolean;
  hasAttacked?: boolean;
  targeted?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  title?: string;
  asElement?: 'button' | 'div';
}

export const CardBack = memo(function CardBack({
  size = 'board',
  fillHeight = false,
  hasAttacked = false,
  targeted = false,
  onClick,
  ariaLabel = 'Carta oculta virada para baixo',
  title = 'Carta oculta — revela no momento da ação',
  asElement = 'button'
}: CardBackProps) {
  const sizeClass =
    size === 'board'
      ? fillHeight
        ? 'arcana-board-card w-full h-full max-h-[164px] sm:w-[168px] sm:h-full sm:max-h-[clamp(180px,26vh,240px)] lg:w-[206px] lg:max-h-[clamp(210px,29.5vh,290px)] xl:w-[220px] xl:max-h-[clamp(220px,30vh,300px)]'
        : 'arcana-board-card w-full h-[164px] sm:w-[168px] sm:h-[234px] lg:w-[206px] lg:h-[272px]'
      : size === 'detail'
        ? 'w-full max-w-[260px] h-[346px]'
        : 'arcana-hand-card w-[126px] h-[176px] sm:w-[154px] sm:h-[214px] lg:w-[166px] lg:h-[224px]';

  const borderStyle = targeted
    ? 'border-[#F2746B] ring-2 ring-[#F2746B]/60 shadow-[0_0_24px_rgba(242,116,107,0.45),0_12px_26px_rgba(0,0,0,0.65)]'
    : 'border-[#D8A756]/75 hover:border-[#F7D78C] active:scale-[0.97] shadow-[0_12px_26px_rgba(0,0,0,0.65)]';

  const Root = asElement;

  return (
    <Root
      {...(asElement === 'button'
        ? {
            type: 'button' as const,
            onClick,
            'aria-label': ariaLabel,
            title
          }
        : {})}
      data-card-back="true"
      className={`group relative flex overflow-hidden rounded-[10px] border-[1.5px] bg-[#0B0E14] transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C87A] ${sizeClass} ${borderStyle} ${
        hasAttacked ? 'opacity-72 saturate-70' : ''
      }`}
    >
      <img
        src={resolveAssetUrl(HERO_ART.cardBack)}
        alt="Verso das cartas ARCANA"
        draggable={false}
        className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[3px] rounded-[7px] border border-[#F0CB80]/42"
      />
      <span aria-hidden="true" className="pointer-events-none absolute top-[4px] left-[4px] h-2.5 w-2.5 border-t border-l border-[#FFE2A0]/70 rounded-tl-[4px]" />
      <span aria-hidden="true" className="pointer-events-none absolute top-[4px] right-[4px] h-2.5 w-2.5 border-t border-r border-[#FFE2A0]/70 rounded-tr-[4px]" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-[4px] left-[4px] h-2.5 w-2.5 border-b border-l border-[#FFE2A0]/70 rounded-bl-[4px]" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-[4px] right-[4px] h-2.5 w-2.5 border-b border-r border-[#FFE2A0]/70 rounded-br-[4px]" />
    </Root>
  );
});
