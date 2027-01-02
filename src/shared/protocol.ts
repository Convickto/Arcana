import { CARD_MAP } from '../data/cards';

export type BotDifficulty = 'iniciante' | 'intermediario' | 'avancado' | 'mestre';
export type DifficultySetting = 'auto' | BotDifficulty;
export type Seat = 'player' | 'ai';
export type HandSizeOption = 3 | 4 | 5;

export const VALID_HAND_SIZES: HandSizeOption[] = [3, 4, 5];
export const DEFAULT_HAND_SIZE: HandSizeOption = 4;
export const DISCARD_CARD_COST = 0;
export const SWAP_CARD_COST = 0;
export const DISCARD_OFFER_COUNT = 3;
export const HIDDEN_CARD_ID = '__hidden__';

export function normalizeHandSize(raw: unknown): HandSizeOption {
  if (raw === 3 || raw === 4 || raw === 5) return raw;
  return DEFAULT_HAND_SIZE;
}

export interface BotDifficultyInfo {
  id: BotDifficulty;
  label: string;
  levelRange: string;
  description: string;
}

export const BOT_DIFFICULTY_LIST: BotDifficultyInfo[] = [
  {
    id: 'iniciante',
    label: 'Iniciante',
    levelRange: 'Nv. 1–2',
    description: 'Jogadas simples e margem para aprender evoluções e vantagens elementais.'
  },
  {
    id: 'intermediario',
    label: 'Intermediário',
    levelRange: 'Nv. 3–5',
    description: 'Equilibrado: usa curva de energia, bloqueia ameaças e evolui quando seguro.'
  },
  {
    id: 'avancado',
    label: 'Avançado',
    levelRange: 'Nv. 6–9',
    description: 'Prioriza sinergias de talento, vantagens elementais e rotas evolutivas ideais.'
  },
  {
    id: 'mestre',
    label: 'Mestre',
    levelRange: 'Nv. 10+',
    description: 'Avalia múltiplas jogadas por turno buscando letal, trocas exatas e controle total.'
  }
];

export const BOT_DIFFICULTY_MAP: Record<BotDifficulty, BotDifficultyInfo> = {
  iniciante: BOT_DIFFICULTY_LIST[0],
  intermediario: BOT_DIFFICULTY_LIST[1],
  avancado: BOT_DIFFICULTY_LIST[2],
  mestre: BOT_DIFFICULTY_LIST[3]
};

export function getLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.max(0, xp) / 150) + 1);
}

export function getDifficultyForLevel(level: number): BotDifficulty {
  if (level <= 2) return 'iniciante';
  if (level <= 5) return 'intermediario';
  if (level <= 9) return 'avancado';
  return 'mestre';
}

export function resolveEffectiveDifficulty(setting: DifficultySetting, playerLevel: number): BotDifficulty {
  return setting === 'auto' ? getDifficultyForLevel(playerLevel) : setting;
}

export interface DeckValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Shared deck legality validator (used both in client Deck Builder / Online Lobby
 * and authoritatively inside Cloudflare MatchRoom Durable Object).
 */
export function validateDeck(deck: unknown, allowedSizes: number[] = [30, 36]): DeckValidationResult {
  if (!Array.isArray(deck)) {
    return { valid: false, error: 'Formato de grimório inválido.' };
  }
  if (!allowedSizes.includes(deck.length)) {
    return {
      valid: false,
      error: `O grimório precisa ter exatamente ${allowedSizes.join(' ou ')} cartas.`
    };
  }
  const counts: Record<string, number> = {};
  let creatureCount = 0;

  for (const rawId of deck) {
    if (typeof rawId !== 'string' || !CARD_MAP[rawId]) {
      return { valid: false, error: `Carta inválida no grimório: ${String(rawId)}.` };
    }
    const card = CARD_MAP[rawId];
    if (card.category === 'creature' && card.stage !== 1) {
      return { valid: false, error: `${card.name} é forma evoluída e não pode entrar no deck inicial.` };
    }
    counts[rawId] = (counts[rawId] ?? 0) + 1;
    if (counts[rawId] > 3) {
      return { valid: false, error: `${card.name} excede o limite de 3 cópias.` };
    }
    if (card.category === 'creature') {
      creatureCount += 1;
    }
  }

  if (creatureCount < 8) {
    return { valid: false, error: 'O grimório precisa ter pelo menos 8 criaturas de Estágio I.' };
  }

  return { valid: true };
}

export interface FilteredBoardCreature {
  instanceId: string;
  cardId: string;
  slot: number;
  currentDef: number;
  maxDef: number;
  damageTaken: number;
  baseAttack: number;
  tempAttackBonus: number;
  tempDefBonus: number;
  permanentAttackBonus: number;
  permanentDefBonus: number;
  relics: string[];
  turnsOnBoard: number;
  hasAttackedThisTurn: boolean;
  evolvedThisTurn: boolean;
  shellUsedThisTurn: boolean;
  evolutionHistory: string[];
  revealed: boolean;
  isHidden?: boolean;
}

export interface FilteredOwnPlayer {
  id: Seat;
  name: string;
  coreHp: number;
  maxCoreHp: number;
  energy: number;
  maxEnergy: number;
  deckCount: number;
  /** Unordered counts of cards remaining in own draw pile (never leaks draw order). */
  deckRemaining: Record<string, number>;
  hand: string[];
  discardCount: number;
  discard: string[];
  board: (FilteredBoardCreature | null)[];
  usedDiscardThisTurn: boolean;
  usedSwapThisTurn: boolean;
  swappedHandIndex: number | null;
  pendingDiscardOptions: string[] | null;
  reservedNextDrawCardId: string | null;
}

export interface FilteredOpponentPlayer {
  id: Seat;
  name: string;
  coreHp: number;
  maxCoreHp: number;
  energy: number;
  maxEnergy: number;
  deckCount: number;
  handCount: number;
  discardCount: number;
  discard: string[];
  board: (FilteredBoardCreature | null)[];
  hasReservedNextDraw: boolean;
  hasPendingDiscardPick: boolean;
}

export interface FilteredLogEvent {
  id: number;
  kind: 'summon' | 'reveal' | 'evolve' | 'attack' | 'damage' | 'heal' | 'spell' | 'relic' | 'destroy' | 'draw' | 'discard' | 'buff' | 'phase' | 'win';
  side: 'me' | 'opponent';
  slot?: number;
  targetSide?: 'me' | 'opponent';
  targetSlot?: number | 'core';
  amount?: number;
  text: string;
  cardId?: string;
  fromCardId?: string;
  relicId?: string;
  effectTag?: 'chain' | 'solar_surge' | 'stone_thorns';
  mitigated?: boolean;
}

/**
 * Fog-of-War safe match snapshot sent by the authoritative server to each player.
 * Neither player ever receives the opponent's hand card IDs or deck order.
 */
export interface FilteredGameView {
  roomCode?: string;
  turn: number;
  handSize: HandSizeOption;
  phase: 'preparation' | 'summon' | 'evolution' | 'combat' | 'end';
  status: 'playing' | 'victory' | 'defeat';
  myTurn: boolean;
  mySeat: Seat;
  me: FilteredOwnPlayer;
  opponent: FilteredOpponentPlayer;
  log: FilteredLogEvent[];
  turnDeadlineMs?: number;
  opponentConnected: boolean;
  myEvolutions: number;
  endReason?: 'core_zero' | 'deck_empty' | 'surrender' | 'disconnect_timeout';
}

export type ClientActionMessage =
  | { type: 'SUMMON'; handIndex: number; slot: number; actionId?: string }
  | { type: 'EVOLVE'; slot: number; targetId: string; actionId?: string }
  | { type: 'CAST_SPELL'; handIndex: number; targetSlot?: number; actionId?: string }
  | { type: 'EQUIP_RELIC'; handIndex: number; slot: number; actionId?: string }
  | { type: 'DISCARD_CARD'; handIndex: number; actionId?: string }
  | { type: 'PICK_DISCARD'; optionIndex: number; actionId?: string }
  | { type: 'SWAP_CARD'; handIndex: number; actionId?: string }
  | { type: 'ATTACK'; slot: number; targetSlot?: number; actionId?: string }
  | { type: 'ENTER_COMBAT'; actionId?: string }
  | { type: 'END_TURN'; actionId?: string }
  | { type: 'SURRENDER'; actionId?: string }
  | { type: 'PING' };

export interface JoinRoomPayload {
  type: 'JOIN_ROOM';
  playerId: string;
  nickname: string;
  deck: string[];
  handSize?: HandSizeOption;
}

export interface QueueJoinPayload {
  type: 'JOIN_QUEUE';
  playerId: string;
  nickname: string;
  deck: string[];
  level: number;
  handSize?: HandSizeOption;
}

export type OnlinePlayerStatus = 'available' | 'queueing' | 'busy';

export interface OnlinePlayerSummary {
  playerId: string;
  nickname: string;
  level: number;
  status: OnlinePlayerStatus;
}

export interface IncomingChallenge {
  challengeId: string;
  fromPlayerId: string;
  fromNickname: string;
  fromLevel: number;
  handSize?: HandSizeOption;
  expiresAtMs: number;
}

export interface OutgoingChallenge {
  challengeId: string;
  toPlayerId: string;
  toNickname: string;
  expiresAtMs: number;
}

export type ChallengeEndReason = 'declined' | 'cancelled' | 'expired' | 'busy' | 'offline';

export interface PresenceJoinPayload {
  type: 'PRESENCE_JOIN';
  playerId: string;
  nickname: string;
  level: number;
}

export type ServerMessage =
  | { type: 'QUEUED'; waitedMs: number; queueSize: number }
  | { type: 'MATCH_FOUND'; roomCode: string; seat: Seat; opponentName: string; handSize?: HandSizeOption }
  | { type: 'WAITING_OPPONENT'; roomCode: string }
  | { type: 'PRESENCE_LIST'; players: OnlinePlayerSummary[]; totalOnline: number }
  | { type: 'CHALLENGE_RECEIVED'; challenge: IncomingChallenge }
  | { type: 'CHALLENGE_SENT'; challenge: OutgoingChallenge }
  | { type: 'CHALLENGE_DECLINED'; challengeId: string; byNickname: string; reason: ChallengeEndReason }
  | { type: 'STATE'; view: FilteredGameView; newEvents: FilteredLogEvent[] }
  | { type: 'OPPONENT_STATUS'; connected: boolean }
  | { type: 'ERROR'; message: string }
  | { type: 'PONG' };
