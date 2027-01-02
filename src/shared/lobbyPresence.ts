import {
  DEFAULT_HAND_SIZE,
  normalizeHandSize,
  type HandSizeOption,
  type OnlinePlayerStatus,
  type OnlinePlayerSummary
} from './protocol';

export const CHALLENGE_TTL_MS = 25_000;

export interface LobbyPlayerRecord {
  playerId: string;
  nickname: string;
  level: number;
  status: OnlinePlayerStatus;
}

export interface PendingChallengeRecord {
  challengeId: string;
  fromPlayerId: string;
  fromNickname: string;
  fromLevel: number;
  handSize: HandSizeOption;
  toPlayerId: string;
  toNickname: string;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface LobbyRegistryState {
  players: Map<string, LobbyPlayerRecord>;
  challenges: Map<string, PendingChallengeRecord>;
}

export function createLobbyRegistryState(): LobbyRegistryState {
  return {
    players: new Map(),
    challenges: new Map()
  };
}

export function getDisplayStatus(
  state: LobbyRegistryState,
  playerId: string
): OnlinePlayerStatus {
  const player = state.players.get(playerId);
  if (!player) return 'busy';
  if (player.status === 'busy') return 'busy';
  for (const ch of state.challenges.values()) {
    if (ch.fromPlayerId === playerId || ch.toPlayerId === playerId) {
      return 'busy';
    }
  }
  return player.status;
}

const STATUS_ORDER: Record<OnlinePlayerStatus, number> = {
  available: 0,
  queueing: 1,
  busy: 2
};

export function buildPresenceList(
  state: LobbyRegistryState,
  excludePlayerId?: string
): OnlinePlayerSummary[] {
  const list: OnlinePlayerSummary[] = [];
  for (const p of state.players.values()) {
    if (excludePlayerId && p.playerId === excludePlayerId) continue;
    list.push({
      playerId: p.playerId,
      nickname: p.nickname,
      level: p.level,
      status: getDisplayStatus(state, p.playerId)
    });
  }
  list.sort((a, b) => {
    const rankDiff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (rankDiff !== 0) return rankDiff;
    return a.nickname.localeCompare(b.nickname, 'pt-BR');
  });
  return list;
}

export function findChallengeForPlayer(
  state: LobbyRegistryState,
  playerId: string
): PendingChallengeRecord | null {
  for (const ch of state.challenges.values()) {
    if (ch.fromPlayerId === playerId || ch.toPlayerId === playerId) return ch;
  }
  return null;
}

export function pruneExpiredChallenges(
  state: LobbyRegistryState,
  nowMs: number
): PendingChallengeRecord[] {
  const expired: PendingChallengeRecord[] = [];
  for (const [id, ch] of state.challenges.entries()) {
    if (nowMs >= ch.expiresAtMs) {
      state.challenges.delete(id);
      expired.push(ch);
    }
  }
  return expired;
}

export type CreateChallengeResult =
  | { ok: true; challenge: PendingChallengeRecord }
  | { ok: false; error: string };

export function createChallenge(
  state: LobbyRegistryState,
  fromPlayerId: string,
  toPlayerId: string,
  challengeId: string,
  nowMs: number,
  ttlMs = CHALLENGE_TTL_MS,
  handSize: HandSizeOption = DEFAULT_HAND_SIZE
): CreateChallengeResult {
  pruneExpiredChallenges(state, nowMs);

  if (fromPlayerId === toPlayerId) {
    return { ok: false, error: 'Você não pode desafiar a si mesmo.' };
  }

  const from = state.players.get(fromPlayerId);
  const to = state.players.get(toPlayerId);
  if (!from) {
    return { ok: false, error: 'Reconecte-se ao lobby antes de desafiar.' };
  }
  if (!to) {
    return { ok: false, error: 'Este jogador não está mais online.' };
  }
  if (from.status === 'busy' || findChallengeForPlayer(state, fromPlayerId)) {
    return { ok: false, error: 'Você já possui um desafio pendente.' };
  }
  if (to.status === 'busy' || findChallengeForPlayer(state, toPlayerId)) {
    return { ok: false, error: `${to.nickname} está ocupado no momento.` };
  }

  const challenge: PendingChallengeRecord = {
    challengeId,
    fromPlayerId: from.playerId,
    fromNickname: from.nickname,
    fromLevel: from.level,
    handSize: normalizeHandSize(handSize),
    toPlayerId: to.playerId,
    toNickname: to.nickname,
    createdAtMs: nowMs,
    expiresAtMs: nowMs + ttlMs
  };

  state.challenges.set(challengeId, challenge);
  return { ok: true, challenge };
}

export type RespondChallengeResult =
  | { ok: true; accepted: true; challenge: PendingChallengeRecord }
  | { ok: true; accepted: false; challenge: PendingChallengeRecord }
  | { ok: false; error: string; expired?: PendingChallengeRecord };

export function respondToChallenge(
  state: LobbyRegistryState,
  responderId: string,
  challengeId: string,
  accept: boolean,
  nowMs: number
): RespondChallengeResult {
  const ch = state.challenges.get(challengeId);
  if (!ch) {
    return { ok: false, error: 'Este desafio não está mais disponível.' };
  }
  if (ch.toPlayerId !== responderId) {
    return { ok: false, error: 'Apenas o jogador desafiado pode responder.' };
  }
  state.challenges.delete(challengeId);

  if (nowMs >= ch.expiresAtMs) {
    return { ok: false, error: 'Este desafio expirou.', expired: ch };
  }

  if (!accept) {
    return { ok: true, accepted: false, challenge: ch };
  }

  const from = state.players.get(ch.fromPlayerId);
  const to = state.players.get(ch.toPlayerId);
  if (!from || !to) {
    return { ok: false, error: 'O desafiante saiu do lobby.' };
  }

  from.status = 'busy';
  to.status = 'busy';
  return { ok: true, accepted: true, challenge: ch };
}

export function cancelChallenge(
  state: LobbyRegistryState,
  playerId: string,
  challengeId: string
): PendingChallengeRecord | null {
  const ch = state.challenges.get(challengeId);
  if (!ch || ch.fromPlayerId !== playerId) return null;
  state.challenges.delete(challengeId);
  return ch;
}

export function removePlayerFromLobby(
  state: LobbyRegistryState,
  playerId: string
): PendingChallengeRecord[] {
  state.players.delete(playerId);
  const affected: PendingChallengeRecord[] = [];
  for (const [id, ch] of state.challenges.entries()) {
    if (ch.fromPlayerId === playerId || ch.toPlayerId === playerId) {
      state.challenges.delete(id);
      affected.push(ch);
    }
  }
  return affected;
}

/**
 * Releases `'busy'` lobby players back to `'available'` when their match finishes.
 * Returns true if at least one player record transitioned from `'busy'`.
 */
export function releaseBusyPlayers(
  state: LobbyRegistryState,
  playerIds: string[],
  queueingPlayerIds?: ReadonlySet<string>
): boolean {
  let changed = false;
  for (const playerId of playerIds) {
    if (!playerId) continue;
    const rec = state.players.get(playerId);
    if (!rec || rec.status !== 'busy') continue;
    if (queueingPlayerIds?.has(playerId)) {
      rec.status = 'queueing';
    } else {
      rec.status = 'available';
    }
    changed = true;
  }
  return changed;
}

/**
 * Finds the closest-level waiting player in queue whose `handSize` matches `targetHandSize`.
 * Never pairs mismatched `handSize` preferences.
 */
export function findBestQueueOpponentIndex<T extends { level: number; handSize: HandSizeOption }>(
  queue: readonly T[],
  targetLevel: number,
  targetHandSize: HandSizeOption
): number {
  let bestIdx = -1;
  let bestDiff = Infinity;
  for (let i = 0; i < queue.length; i++) {
    if (queue[i].handSize !== targetHandSize) continue;
    const diff = Math.abs(queue[i].level - targetLevel);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}
