import { DEFAULT_PLAYER_DECK_30 } from '../data/cards';
import {
  DEFAULT_HAND_SIZE,
  getLevelFromXp,
  normalizeHandSize,
  type BotDifficulty,
  type DifficultySetting,
  type HandSizeOption
} from '../shared/protocol';

export type AnimationSpeed = 'rapido' | 'normal' | 'instantaneo';

export interface PersistentProgress {
  playerId: string;
  nickname: string;
  xp: number;
  discoveredIds: string[];
  matchesPlayed: number;
  matchesWon: number;
  totalEvolutions: number;
  activeDeck: string[];
  deckRuleSize: 30 | 36;
  aiDeckType: 'control' | 'aggro';
  difficultySetting: DifficultySetting;
  animationSpeed: AnimationSpeed;
  handSize: HandSizeOption;
}

const STORAGE_KEY = 'arcana_tcg_progress_v1';

const VALID_SPEEDS: Set<string> = new Set<string>(['rapido', 'normal', 'instantaneo']);

const VALID_DIFFICULTIES: Set<string> = new Set<string>([
  'auto',
  'iniciante',
  'intermediario',
  'avancado',
  'mestre'
]);

function generatePlayerId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function makeDefaultProgress(): PersistentProgress {
  return {
    playerId: generatePlayerId(),
    nickname: 'Desperto',
    xp: 0,
    discoveredIds: ['ignis_001', 'nympha_001', 'spell_001', 'spell_004', 'relic_001'],
    matchesPlayed: 0,
    matchesWon: 0,
    totalEvolutions: 0,
    activeDeck: [...DEFAULT_PLAYER_DECK_30],
    deckRuleSize: 30,
    aiDeckType: 'control',
    difficultySetting: 'auto',
    animationSpeed: 'rapido',
    handSize: DEFAULT_HAND_SIZE
  };
}

export function getPlayerLevel(progress: Pick<PersistentProgress, 'xp'>): number {
  return getLevelFromXp(progress.xp);
}

export function getXpProgressInLevel(xp: number): { current: number; needed: number; level: number } {
  const safeXp = Math.max(0, xp);
  const level = getLevelFromXp(safeXp);
  const current = safeXp % 150;
  return { current, needed: 150, level };
}

export function loadProgress(): PersistentProgress {
  const fallback = makeDefaultProgress();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistentProgress>;
    const legacyXp =
      typeof parsed.xp === 'number'
        ? parsed.xp
        : (typeof parsed.matchesWon === 'number' ? parsed.matchesWon * 100 : 0) +
          (typeof parsed.totalEvolutions === 'number' ? parsed.totalEvolutions * 15 : 0);
    const difficultySetting: DifficultySetting =
      typeof parsed.difficultySetting === 'string' && VALID_DIFFICULTIES.has(parsed.difficultySetting)
        ? (parsed.difficultySetting as DifficultySetting)
        : 'auto';

    const animationSpeed: AnimationSpeed =
      typeof parsed.animationSpeed === 'string' && VALID_SPEEDS.has(parsed.animationSpeed)
        ? (parsed.animationSpeed as AnimationSpeed)
        : 'rapido';

    return {
      playerId: typeof parsed.playerId === 'string' && parsed.playerId.length >= 6 ? parsed.playerId : fallback.playerId,
      nickname: typeof parsed.nickname === 'string' && parsed.nickname.trim() ? parsed.nickname.trim().slice(0, 18) : fallback.nickname,
      xp: legacyXp,
      discoveredIds: Array.isArray(parsed.discoveredIds) ? parsed.discoveredIds : fallback.discoveredIds,
      matchesPlayed: typeof parsed.matchesPlayed === 'number' ? parsed.matchesPlayed : 0,
      matchesWon: typeof parsed.matchesWon === 'number' ? parsed.matchesWon : 0,
      totalEvolutions: typeof parsed.totalEvolutions === 'number' ? parsed.totalEvolutions : 0,
      activeDeck: Array.isArray(parsed.activeDeck) && parsed.activeDeck.length >= 20 ? parsed.activeDeck : fallback.activeDeck,
      deckRuleSize: parsed.deckRuleSize === 36 ? 36 : 30,
      aiDeckType: parsed.aiDeckType === 'aggro' ? 'aggro' : 'control',
      difficultySetting,
      animationSpeed,
      handSize: normalizeHandSize(parsed.handSize)
    };
  } catch {
    return fallback;
  }
}

export function saveProgress(progress: PersistentProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

export type { BotDifficulty, DifficultySetting, HandSizeOption };
