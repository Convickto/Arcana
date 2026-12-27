import type { CardDef, RelicEffectId, SpellEffectId, TalentId } from './cards';

export type EffectCategory = 'heal' | 'shield' | 'attack' | 'damage' | 'draw' | 'hybrid';

export type EffectIconKey =
  | 'heart_pulse'
  | 'shield'
  | 'swords'
  | 'flame'
  | 'crosshair'
  | 'sun'
  | 'sparkles'
  | 'layers'
  | 'trending_up';

export interface EffectIconMeta {
  category: EffectCategory;
  icon: EffectIconKey;
  color: string;
  bg: string;
  border: string;
  shortLabel: string;
  categoryLabel: string;
}

export const TALENT_EFFECT_ICON_MAP: Record<TalentId, EffectIconMeta> = {
  tide_recovery: {
    category: 'heal',
    icon: 'heart_pulse',
    color: '#62E8A2',
    bg: 'rgba(18, 56, 39, 0.92)',
    border: 'rgba(98, 232, 162, 0.55)',
    shortLabel: '+1 DEF/turno',
    categoryLabel: 'Cura'
  },
  mist_veil: {
    category: 'heal',
    icon: 'heart_pulse',
    color: '#62E8A2',
    bg: 'rgba(18, 56, 39, 0.92)',
    border: 'rgba(98, 232, 162, 0.55)',
    shortLabel: '+2 Vida ao evoluir',
    categoryLabel: 'Cura'
  },
  obsidian_shell: {
    category: 'shield',
    icon: 'shield',
    color: '#7AD7F0',
    bg: 'rgba(15, 42, 60, 0.92)',
    border: 'rgba(122, 215, 240, 0.55)',
    shortLabel: '-1 dano/turno',
    categoryLabel: 'Escudo'
  },
  ember_instinct: {
    category: 'attack',
    icon: 'flame',
    color: '#FF9A6C',
    bg: 'rgba(64, 26, 16, 0.92)',
    border: 'rgba(255, 154, 108, 0.55)',
    shortLabel: '+1 ATQ vs ferido',
    categoryLabel: 'Ataque'
  },
  abyssal_strike: {
    category: 'attack',
    icon: 'crosshair',
    color: '#7AD7F0',
    bg: 'rgba(15, 42, 60, 0.92)',
    border: 'rgba(122, 215, 240, 0.55)',
    shortLabel: '+1 ATQ vs intacto',
    categoryLabel: 'Ataque'
  },
  blazing_tempo: {
    category: 'attack',
    icon: 'flame',
    color: '#FF9A6C',
    bg: 'rgba(64, 26, 16, 0.92)',
    border: 'rgba(255, 154, 108, 0.55)',
    shortLabel: '+1 ATQ no Núcleo',
    categoryLabel: 'Ataque'
  },
  cinder_fury: {
    category: 'attack',
    icon: 'trending_up',
    color: '#F4D38B',
    bg: 'rgba(58, 41, 15, 0.92)',
    border: 'rgba(244, 211, 139, 0.55)',
    shortLabel: '+1 ATQ/abate',
    categoryLabel: 'Evolução'
  },
  solar_surge: {
    category: 'damage',
    icon: 'sun',
    color: '#F6C65B',
    bg: 'rgba(62, 40, 14, 0.92)',
    border: 'rgba(246, 198, 91, 0.6)',
    shortLabel: '+1 dano no Núcleo',
    categoryLabel: 'Impacto'
  },
  spirit_link: {
    category: 'draw',
    icon: 'layers',
    color: '#C2A6F7',
    bg: 'rgba(38, 25, 62, 0.92)',
    border: 'rgba(194, 166, 247, 0.55)',
    shortLabel: '+1 carta ao evoluir',
    categoryLabel: 'Compra'
  },
  stone_thorns: {
    category: 'shield',
    icon: 'shield',
    color: '#C8B08A',
    bg: 'rgba(48, 39, 25, 0.92)',
    border: 'rgba(200, 176, 138, 0.58)',
    shortLabel: 'Retalia 1 dano',
    categoryLabel: 'Escudo'
  },
  wind_pierce: {
    category: 'attack',
    icon: 'crosshair',
    color: '#9BE3FF',
    bg: 'rgba(17, 46, 62, 0.92)',
    border: 'rgba(155, 227, 255, 0.58)',
    shortLabel: 'Ignora escudos',
    categoryLabel: 'Ataque'
  },
  grove_mend: {
    category: 'heal',
    icon: 'heart_pulse',
    color: '#7CE88F',
    bg: 'rgba(20, 52, 28, 0.92)',
    border: 'rgba(124, 232, 143, 0.58)',
    shortLabel: 'Cura aliada +1/t',
    categoryLabel: 'Cura'
  },
  arcane_resonance: {
    category: 'attack',
    icon: 'sparkles',
    color: '#C99BFF',
    bg: 'rgba(42, 22, 66, 0.92)',
    border: 'rgba(201, 155, 255, 0.58)',
    shortLabel: '+1 ATQ (4+ mão)',
    categoryLabel: 'Combo'
  }
};

export const SPELL_EFFECT_ICON_MAP: Record<SpellEffectId, EffectIconMeta> = {
  direct_damage_2: {
    category: 'damage',
    icon: 'crosshair',
    color: '#FF8A7A',
    bg: 'rgba(64, 20, 20, 0.92)',
    border: 'rgba(255, 138, 122, 0.55)',
    shortLabel: '2 dano direto',
    categoryLabel: 'Dano'
  },
  aoe_ember_1: {
    category: 'damage',
    icon: 'sparkles',
    color: '#FF9A6C',
    bg: 'rgba(64, 26, 16, 0.92)',
    border: 'rgba(255, 154, 108, 0.55)',
    shortLabel: '1 dano em área',
    categoryLabel: 'Área'
  },
  buff_attack_2: {
    category: 'attack',
    icon: 'swords',
    color: '#F4D38B',
    bg: 'rgba(58, 41, 15, 0.92)',
    border: 'rgba(244, 211, 139, 0.55)',
    shortLabel: '+2 ATQ (turno)',
    categoryLabel: 'Buff'
  },
  heal_creature_3: {
    category: 'heal',
    icon: 'heart_pulse',
    color: '#62E8A2',
    bg: 'rgba(18, 56, 39, 0.92)',
    border: 'rgba(98, 232, 162, 0.55)',
    shortLabel: 'Cura 3 DEF',
    categoryLabel: 'Cura'
  },
  tide_shield_2: {
    category: 'shield',
    icon: 'shield',
    color: '#7AD7F0',
    bg: 'rgba(15, 42, 60, 0.92)',
    border: 'rgba(122, 215, 240, 0.55)',
    shortLabel: '+2 Vida / +1 DEF',
    categoryLabel: 'Escudo'
  },
  cleanse_and_draw: {
    category: 'draw',
    icon: 'layers',
    color: '#C2A6F7',
    bg: 'rgba(38, 25, 62, 0.92)',
    border: 'rgba(194, 166, 247, 0.55)',
    shortLabel: 'Compra 2 cartas',
    categoryLabel: 'Compra'
  }
};

export const RELIC_EFFECT_ICON_MAP: Record<RelicEffectId, EffectIconMeta> = {
  atk_plus_1: {
    category: 'attack',
    icon: 'swords',
    color: '#FF9A6C',
    bg: 'rgba(64, 26, 16, 0.92)',
    border: 'rgba(255, 154, 108, 0.55)',
    shortLabel: '+1 ATQ perm.',
    categoryLabel: 'Ataque'
  },
  ember_blade: {
    category: 'attack',
    icon: 'flame',
    color: '#FF9A6C',
    bg: 'rgba(64, 26, 16, 0.92)',
    border: 'rgba(255, 154, 108, 0.55)',
    shortLabel: '+2 ATQ perm.',
    categoryLabel: 'Ataque'
  },
  def_plus_2: {
    category: 'shield',
    icon: 'shield',
    color: '#7AD7F0',
    bg: 'rgba(15, 42, 60, 0.92)',
    border: 'rgba(122, 215, 240, 0.55)',
    shortLabel: '+2 DEF, cura 1',
    categoryLabel: 'Escudo'
  },
  basalt_aegis: {
    category: 'shield',
    icon: 'shield',
    color: '#7AD7F0',
    bg: 'rgba(15, 42, 60, 0.92)',
    border: 'rgba(122, 215, 240, 0.55)',
    shortLabel: '+2 DEF, cura 2',
    categoryLabel: 'Escudo'
  },
  pearl_amulet: {
    category: 'heal',
    icon: 'heart_pulse',
    color: '#62E8A2',
    bg: 'rgba(18, 56, 39, 0.92)',
    border: 'rgba(98, 232, 162, 0.55)',
    shortLabel: '+1 DEF, +1 Vida/t',
    categoryLabel: 'Cura'
  },
  tidal_lens: {
    category: 'hybrid',
    icon: 'sparkles',
    color: '#F4D38B',
    bg: 'rgba(58, 41, 15, 0.92)',
    border: 'rgba(244, 211, 139, 0.55)',
    shortLabel: '+1 ATQ / +1 DEF',
    categoryLabel: 'Híbrido'
  }
};

export function getCardEffectIconMeta(card: CardDef | undefined): EffectIconMeta | null {
  if (!card) return null;
  if (card.talent) return TALENT_EFFECT_ICON_MAP[card.talent];
  if (card.spellEffect) return SPELL_EFFECT_ICON_MAP[card.spellEffect];
  if (card.relicEffect) return RELIC_EFFECT_ICON_MAP[card.relicEffect];
  return null;
}
