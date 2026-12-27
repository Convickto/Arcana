import {
  Crosshair,
  Flame,
  HeartPulse,
  Layers,
  Shield,
  Sparkles,
  Sun,
  Swords,
  TrendingUp
} from 'lucide-react';
import type { EffectIconKey } from '../data/effectIcons';

interface EffectGlyphProps {
  icon: EffectIconKey;
  className?: string;
  color?: string;
}

export function EffectGlyph({ icon, className = 'h-3.5 w-3.5', color }: EffectGlyphProps) {
  const style = color ? { color } : undefined;
  switch (icon) {
    case 'heart_pulse':
      return <HeartPulse className={className} style={style} />;
    case 'shield':
      return <Shield className={className} style={style} />;
    case 'swords':
      return <Swords className={className} style={style} />;
    case 'flame':
      return <Flame className={className} style={style} />;
    case 'crosshair':
      return <Crosshair className={className} style={style} />;
    case 'sun':
      return <Sun className={className} style={style} />;
    case 'sparkles':
      return <Sparkles className={className} style={style} />;
    case 'layers':
      return <Layers className={className} style={style} />;
    case 'trending_up':
      return <TrendingUp className={className} style={style} />;
  }
}
