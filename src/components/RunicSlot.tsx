import { memo, useId } from 'react';

interface RunicSlotProps {
  /** Position number 1..3 engraved inside empty stone pad */
  index: number;
  /** Elemental hex color of occupant creature (ignites carved rune ring) */
  elementColor?: string;
  /** True when empty allied slot can accept the currently selected hand creature */
  highlightSummon?: boolean;
  /** True when occupied allied slot is affordable to evolve right now */
  canEvolve?: boolean;
  /** Targeting preview tone (crimson for enemy hit, emerald for ally buff/heal) */
  targetTone?: 'damage' | 'buff' | 'none';
  /** True when creature in slot is previewed as defeated */
  pendingKilled?: boolean;
  /** Optional subtle engraving label inside empty stone circle */
  emptyLabel?: string;
}

/**
 * Carved ancient stone runic medallion sitting underneath each battlefield card slot.
 * Reacts visually to creature elements, summoning readiness, evolution alchemy,
 * and spell/attack targeting without obscuring card readability.
 */
export const RunicSlot = memo(function RunicSlot({
  index,
  elementColor,
  highlightSummon = false,
  canEvolve = false,
  targetTone = 'none',
  pendingKilled = false,
  emptyLabel
}: RunicSlotProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `rune-glow-${uid}`;
  const isOccupied = Boolean(elementColor);
  const activeColor = pendingKilled
    ? '#F26C63'
    : targetTone === 'damage'
      ? '#F2746B'
      : targetTone === 'buff'
        ? '#6ED89E'
        : canEvolve
          ? '#F6C967'
          : highlightSummon
            ? '#F0C56C'
            : elementColor ?? '#B89B67';

  const glowActive = highlightSummon || canEvolve || targetTone !== 'none' || pendingKilled;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible"
    >
      {/* Recessed carved stone pad */}
      <div
        className={`absolute inset-0 rounded-xl transition-all duration-300 ${
          isOccupied
            ? 'border border-[#C9A86A]/22 bg-[#0B0E14]/28'
            : highlightSummon
              ? 'border border-[#F0C56C]/70 bg-[#2A2010]/38'
              : targetTone === 'damage'
                ? 'border border-[#F2746B]/75 bg-[#2A1111]/36'
                : targetTone === 'buff'
                  ? 'border border-[#6ED89E]/70 bg-[#0D2119]/36'
                  : 'border border-[#9A8562]/28 bg-[#12110E]/34'
        }`}
        style={{
          boxShadow: glowActive
            ? `inset 0 0 26px ${activeColor}32, 0 0 22px ${activeColor}38`
            : isOccupied
              ? `inset 0 0 20px ${activeColor}1c`
              : 'inset 0 3px 16px rgba(0, 0, 0, 0.58), inset 0 0 0 1px rgba(255, 224, 160, 0.06)'
        }}
      />

      {/* Corner carved stone rivets/brackets */}
      <span className="absolute top-1 left-1 h-2.5 w-2.5 border-t border-l rounded-tl-[2px] border-[#D8B474]/40" />
      <span className="absolute top-1 right-1 h-2.5 w-2.5 border-t border-r rounded-tr-[2px] border-[#D8B474]/40" />
      <span className="absolute bottom-1 left-1 h-2.5 w-2.5 border-b border-l rounded-bl-[2px] border-[#D8B474]/40" />
      <span className="absolute bottom-1 right-1 h-2.5 w-2.5 border-b border-r rounded-br-[2px] border-[#D8B474]/40" />

      {/* Engraved rotating SVG runic ring */}
      <svg
        viewBox="0 0 180 180"
        className={`h-[86%] w-[86%] max-h-[190px] max-w-[190px] transition-opacity duration-300 ${
          glowActive ? 'opacity-95' : isOccupied ? 'opacity-65' : 'opacity-48'
        }`}
      >
        <defs>
          <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={activeColor} stopOpacity={glowActive ? '0.28' : isOccupied ? '0.16' : '0.03'} />
            <stop offset="68%" stopColor={activeColor} stopOpacity="0.06" />
            <stop offset="100%" stopColor={activeColor} stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="90" cy="90" r="82" fill={`url(#${gradId})`} />

        {/* Outer carved ring */}
        <circle
          cx="90"
          cy="90"
          r="78"
          fill="none"
          stroke={activeColor}
          strokeWidth={glowActive ? '1.6' : '1.1'}
          strokeOpacity={glowActive ? '0.88' : '0.45'}
        />

        {/* Rotating runic compass & glyph ring */}
        <g
          className={highlightSummon || canEvolve || targetTone !== 'none' ? 'arcana-rune-spin' : ''}
          style={{ transformOrigin: '90px 90px' }}
        >
          <circle
            cx="90"
            cy="90"
            r="65"
            fill="none"
            stroke={activeColor}
            strokeWidth="0.9"
            strokeDasharray="6 7"
            strokeOpacity={glowActive ? '0.85' : '0.42'}
          />
          {/* 8 geometric Elder-Futhark-inspired carved rune ticks */}
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <g key={deg} transform={`rotate(${deg} 90 90)`}>
              <path
                d="M87 18 L90 12 L93 18 M90 12 L90 23"
                fill="none"
                stroke={activeColor}
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={glowActive ? '0.95' : '0.52'}
              />
            </g>
          ))}
        </g>

        {/* Inner etched ring */}
        <circle
          cx="90"
          cy="90"
          r="46"
          fill="none"
          stroke={activeColor}
          strokeWidth="0.85"
          strokeOpacity={glowActive ? '0.68' : '0.32'}
        />

        {/* Empty stone medallion numeral */}
        {!isOccupied && (
          <text
            x="90"
            y="95"
            textAnchor="middle"
            fill={highlightSummon ? '#FFE3A0' : '#D2C2A4'}
            fontFamily="Cinzel, Georgia, serif"
            fontSize={highlightSummon ? '15' : '12.5'}
            fontWeight="600"
            letterSpacing="2"
            opacity={highlightSummon ? '0.98' : '0.68'}
          >
            {emptyLabel ?? `POS. ${index + 1}`}
          </text>
        )}
      </svg>
    </div>
  );
});
