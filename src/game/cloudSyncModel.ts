import { DEFAULT_PLAYER_DECK_30 } from '../data/cards';
import { normalizeHandSize, type BotDifficulty, type DifficultySetting, type HandSizeOption } from '../shared/protocol';
import type { AnimationSpeed, PersistentProgress } from './persistence';

export interface CloudUserProfileData {
  ownerId: string;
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

export interface MatchSummaryInput {
  mode: 'local' | 'online';
  opponentName: string;
  difficulty: BotDifficulty | 'online';
  result: 'victory' | 'defeat';
  turns: number;
  playerCoreHp: number;
  opponentCoreHp: number;
  evolutions: number;
  cardsPlayed: number;
  damageDealt: number;
  creaturesDefeated: number;
  handSize: HandSizeOption;
  xpGained: number;
}

export interface CloudMatchRecord extends MatchSummaryInput {
  id: string;
  ownerId: string;
  createdAtMs: number;
}

const VALID_DIFFICULTIES = new Set<string>(['auto', 'iniciante', 'intermediario', 'avancado', 'mestre']);
const VALID_MATCH_DIFFICULTIES = new Set<string>(['iniciante', 'intermediario', 'avancado', 'mestre', 'online']);
const VALID_SPEEDS = new Set<string>(['rapido', 'normal', 'instantaneo']);

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function sanitizeNickname(raw: unknown): string {
  const str = typeof raw === 'string' ? raw.trim().slice(0, 18) : '';
  return str.length >= 1 ? str : 'Desperto';
}

export const MAX_DISCOVERED_IDS = 128;

export function sanitizeDiscoveredIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const clean: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.length > 0 && !seen.has(item)) {
      seen.add(item);
      clean.push(item);
      if (clean.length >= MAX_DISCOVERED_IDS) break;
    }
  }
  return clean;
}

export function sanitizeDeck(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_PLAYER_DECK_30];
  const clean = raw.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, 36);
  if (clean.length < 20) return [...DEFAULT_PLAYER_DECK_30];
  return clean;
}

export function sanitizeProfileForCloud(progress: PersistentProgress, ownerId: string): CloudUserProfileData {
  const matchesPlayed = clampInt(progress.matchesPlayed, 0, 1000000);
  const matchesWon = clampInt(progress.matchesWon, 0, matchesPlayed);
  return {
    ownerId,
    nickname: sanitizeNickname(progress.nickname),
    xp: clampInt(progress.xp, 0, 10000000),
    discoveredIds: sanitizeDiscoveredIds(progress.discoveredIds),
    matchesPlayed,
    matchesWon,
    totalEvolutions: clampInt(progress.totalEvolutions, 0, 10000000),
    activeDeck: sanitizeDeck(progress.activeDeck),
    deckRuleSize: progress.deckRuleSize === 36 ? 36 : 30,
    aiDeckType: progress.aiDeckType === 'aggro' ? 'aggro' : 'control',
    difficultySetting: VALID_DIFFICULTIES.has(progress.difficultySetting) ? progress.difficultySetting : 'auto',
    animationSpeed: VALID_SPEEDS.has(progress.animationSpeed) ? progress.animationSpeed : 'rapido',
    handSize: normalizeHandSize(progress.handSize)
  };
}

export function sanitizeMatchRecordForCloud(
  summary: MatchSummaryInput,
  ownerId: string
): Omit<CloudMatchRecord, 'id' | 'createdAtMs'> {
  const opponentClean = (summary.opponentName || '').trim().slice(0, 24) || 'Oponente';
  return {
    ownerId,
    mode: summary.mode === 'online' ? 'online' : 'local',
    opponentName: opponentClean,
    difficulty: VALID_MATCH_DIFFICULTIES.has(summary.difficulty) ? summary.difficulty : 'iniciante',
    result: summary.result === 'victory' ? 'victory' : 'defeat',
    turns: clampInt(summary.turns, 1, 200),
    playerCoreHp: clampInt(summary.playerCoreHp, 0, 30),
    opponentCoreHp: clampInt(summary.opponentCoreHp, 0, 30),
    evolutions: clampInt(summary.evolutions, 0, 100),
    cardsPlayed: clampInt(summary.cardsPlayed, 0, 300),
    damageDealt: clampInt(summary.damageDealt, 0, 500),
    creaturesDefeated: clampInt(summary.creaturesDefeated, 0, 100),
    handSize: normalizeHandSize(summary.handSize),
    xpGained: clampInt(summary.xpGained, 0, 2000)
  };
}

/**
 * Merges local progress and cloud progress monotonically so login never loses XP, wins,
 * evolutions, or discovered cards from either device.
 */
export function mergeProgressWithCloud(
  local: PersistentProgress,
  cloud: Partial<CloudUserProfileData>
): { merged: PersistentProgress; shouldUpdateCloudCounters: boolean } {
  const localDisc = sanitizeDiscoveredIds(local.discoveredIds);
  const cloudDisc = sanitizeDiscoveredIds(cloud.discoveredIds);
  const discoveredIds = sanitizeDiscoveredIds([...cloudDisc, ...localDisc]);

  const cloudXp = typeof cloud.xp === 'number' ? clampInt(cloud.xp, 0, 10000000) : 0;
  const localXp = clampInt(local.xp, 0, 10000000);
  const xp = Math.max(cloudXp, localXp);

  const cloudPlayed = typeof cloud.matchesPlayed === 'number' ? clampInt(cloud.matchesPlayed, 0, 1000000) : 0;
  const localPlayed = clampInt(local.matchesPlayed, 0, 1000000);
  const matchesPlayed = Math.max(cloudPlayed, localPlayed);

  const cloudWon = typeof cloud.matchesWon === 'number' ? clampInt(cloud.matchesWon, 0, cloudPlayed) : 0;
  const localWon = clampInt(local.matchesWon, 0, localPlayed);
  const matchesWon = Math.min(matchesPlayed, Math.max(cloudWon, localWon));

  const cloudEvo = typeof cloud.totalEvolutions === 'number' ? clampInt(cloud.totalEvolutions, 0, 10000000) : 0;
  const localEvo = clampInt(local.totalEvolutions, 0, 10000000);
  const totalEvolutions = Math.max(cloudEvo, localEvo);

  const shouldUpdateCloudCounters =
    xp > cloudXp ||
    matchesPlayed > cloudPlayed ||
    matchesWon > cloudWon ||
    totalEvolutions > cloudEvo ||
    discoveredIds.length > cloudDisc.length;

  const merged: PersistentProgress = {
    playerId: local.playerId,
    nickname: sanitizeNickname(cloud.nickname ?? local.nickname),
    xp,
    discoveredIds,
    matchesPlayed,
    matchesWon,
    totalEvolutions,
    activeDeck: sanitizeDeck(cloud.activeDeck ?? local.activeDeck),
    deckRuleSize: cloud.deckRuleSize === 36 ? 36 : cloud.deckRuleSize === 30 ? 30 : local.deckRuleSize,
    aiDeckType: cloud.aiDeckType === 'aggro' ? 'aggro' : cloud.aiDeckType === 'control' ? 'control' : local.aiDeckType,
    difficultySetting:
      typeof cloud.difficultySetting === 'string' && VALID_DIFFICULTIES.has(cloud.difficultySetting)
        ? (cloud.difficultySetting as DifficultySetting)
        : local.difficultySetting,
    animationSpeed:
      typeof cloud.animationSpeed === 'string' && VALID_SPEEDS.has(cloud.animationSpeed)
        ? (cloud.animationSpeed as AnimationSpeed)
        : local.animationSpeed,
    handSize: cloud.handSize ? normalizeHandSize(cloud.handSize) : local.handSize
  };

  return { merged, shouldUpdateCloudCounters };
}
