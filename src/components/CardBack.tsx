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
        ? 'arcana-board-card w-full h-full max-h-[164px] sm:w-[168px] sm:h-full sm:max-h-[clamp(180px,26vh,240px)] lg:w-[202px] lg:max-h-[clamp(210px,29.5vh,290px)] xl:w-[216px] xl:max-h-[clamp(220px,30vh,300px)]'
        : 'arcana-board-card w-full h-[164px] sm:w-[168px] sm:h-[234px] lg:w-[202px] lg:h-[272px]'
      : size === 'detail'
        ? 'w-full max-w-[260px] h-[346px]'
        : 'arcana-hand-card w-[126px] h-[176px] sm:w-[152px] sm:h-[214px] lg:w-[162px] lg:h-[222px]';

  const borderStyle = targeted
    ? 'border-[#F2746B] ring-2 ring-[#F2746B]/55 shadow-[0_0_20px_rgba(242,116,107,0.35),0_8px_20px_rgba(0,0,0,0.5)]'
    : 'border-[#D4A359]/60 hover:border-[#F0C87A] active:scale-[0.97] shadow-[0_8px_22px_rgba(0,0,0,0.55)]';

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
      className={`group relative flex overflow-hidden rounded-lg border bg-[#0B0E14] transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A359] ${sizeClass} ${borderStyle} ${
        hasAttacked ? 'opacity-70 saturate-75' : ''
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
        className="pointer-events-none absolute inset-1 rounded-[5px] border border-[#E7B75F]/30"
      />
    </Root>
  );
});
