import {
  castSpell,
  createOnlineGameState,
  createPlayerView,
  discardCardFromHand,
  endTurn,
  enterCombatPhase,
  equipRelic,
  evolveCreature,
  mapEventForSeat,
  resolveAllPendingAttacks,
  resolveAttack,
  resolveDiscardPick,
  summonCreature,
  swapCardInHand,
  type GameState,
  type Side
} from '../src/game/engine';
import {
  normalizeHandSize,
  validateDeck,
  type ClientActionMessage,
  type HandSizeOption,
  type JoinRoomPayload,
  type PresenceJoinPayload,
  type QueueJoinPayload,
  type ServerMessage
} from '../src/shared/protocol';
import {
  buildPresenceList,
  cancelChallenge,
  CHALLENGE_TTL_MS,
  createChallenge,
  createLobbyRegistryState,
  findBestQueueOpponentIndex,
  pruneExpiredChallenges,
  releaseBusyPlayers,
  removePlayerFromLobby,
  respondToChallenge
} from '../src/shared/lobbyPresence';

/**
 * Minimal ambient Cloudflare Workers / Durable Objects types so the repository
 * type-checks cleanly under `tsc --noEmit` without requiring `@cloudflare/workers-types`.
 */
interface CfWebSocket extends EventTarget {
  accept(): void;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  readyState: number;
}

interface CfWebSocketPair {
  0: CfWebSocket;
  1: CfWebSocket;
}

interface CfDurableObjectStorage {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  setAlarm(scheduledTime: number | Date): Promise<void>;
  deleteAlarm(): Promise<void>;
}

interface CfDurableObjectState {
  storage: CfDurableObjectStorage;
}

interface CfDurableObjectStub {
  fetch(request: Request): Promise<Response>;
}

interface CfDurableObjectNamespace {
  idFromName(name: string): CfDurableObjectId;
  get(id: CfDurableObjectId): CfDurableObjectStub;
}

type CfDurableObjectId = object;

interface CfFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  MATCHMAKER: CfDurableObjectNamespace;
  MATCH_ROOM: CfDurableObjectNamespace;
  ASSETS: CfFetcher;
}

declare const WebSocketPair: {
  new (): CfWebSocketPair;
};

const TURN_DURATION_MS = 60_000;
const DISCONNECT_GRACE_MS = 45_000;
const MAX_PROCESSED_ACTION_IDS = 64;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeRoomCode(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return out;
}

function safeSend(ws: CfWebSocket | undefined, msg: ServerMessage): boolean {
  if (!ws) return false;
  if (typeof ws.readyState === 'number' && ws.readyState !== 1) return false;
  try {
    ws.send(JSON.stringify(msg));
    return true;
  } catch {
    return false;
  }
}

function upgradeWebSocket(): { client: CfWebSocket; server: CfWebSocket } {
  const pair = new WebSocketPair();
  const client = pair[0];
  const server = pair[1];
  server.accept();
  return { client, server };
}

function wsUpgradeResponse(client: CfWebSocket): Response {
  return new Response(null, {
    status: 101,
    webSocket: client
  } as ResponseInit);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type'
    }
  });
}

function sanitizeNickname(raw: unknown, fallback = 'Desperto'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, 18);
  return trimmed || fallback;
}

function extractRoomCode(pathname: string): string | null {
  const match = pathname.match(/^\/api\/room\/([A-Za-z0-9]{4,8})$/);
  return match ? match[1].toUpperCase() : null;
}

interface QueueEntry {
  ws: CfWebSocket;
  playerId: string;
  nickname: string;
  deck: string[];
  level: number;
  handSize: HandSizeOption;
  joinedAt: number;
}

/**
 * Global Matchmaker Durable Object:
 * - Maintains live online lobby presence (server-authoritative list of connected players)
 * - Handles direct player challenges (send, accept -> MatchRoom, decline, cancel, 25s expiry)
 * - Pairs players in the quick global queue into private MatchRoom DOs
 */
export class Matchmaker {
  private queue: QueueEntry[] = [];
  private lobby = createLobbyRegistryState();
  private playerSockets = new Map<string, CfWebSocket>();
  private socketPlayerIds = new Map<CfWebSocket, string>();

  constructor(_state: CfDurableObjectState, _env: Env) {}

  private notifyChallengeEnded(
    challengeId: string,
    fromPlayerId: string,
    toPlayerId: string,
    byNickname: string,
    reason: 'declined' | 'cancelled' | 'expired' | 'busy' | 'offline'
  ): void {
    const fromWs = this.playerSockets.get(fromPlayerId);
    const toWs = this.playerSockets.get(toPlayerId);
    safeSend(fromWs, { type: 'CHALLENGE_DECLINED', challengeId, byNickname, reason });
    safeSend(toWs, { type: 'CHALLENGE_DECLINED', challengeId, byNickname, reason });
  }

  private pruneExpired(): void {
    const expired = pruneExpiredChallenges(this.lobby, Date.now());
    for (const ch of expired) {
      this.notifyChallengeEnded(ch.challengeId, ch.fromPlayerId, ch.toPlayerId, ch.toNickname, 'expired');
    }
  }

  private broadcastPresence(): void {
    this.pruneExpired();
    const totalOnline = this.lobby.players.size;
    for (const [playerId, ws] of this.playerSockets.entries()) {
      const ok = safeSend(ws, {
        type: 'PRESENCE_LIST',
        players: buildPresenceList(this.lobby, playerId),
        totalOnline
      });
      if (!ok) {
        this.disconnectSocket(ws);
      }
    }
  }

  private disconnectSocket(server: CfWebSocket): void {
    this.queue = this.queue.filter((entry) => entry.ws !== server);
    const playerId = this.socketPlayerIds.get(server);
    if (!playerId) return;
    this.socketPlayerIds.delete(server);
    // Only clear presence if this socket is still the active socket for that playerId
    if (this.playerSockets.get(playerId) === server) {
      const leavingName = this.lobby.players.get(playerId)?.nickname ?? 'Oponente';
      this.playerSockets.delete(playerId);
      const affected = removePlayerFromLobby(this.lobby, playerId);
      for (const ch of affected) {
        this.notifyChallengeEnded(
          ch.challengeId,
          ch.fromPlayerId,
          ch.toPlayerId,
          leavingName,
          'offline'
        );
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/status') {
      this.pruneExpired();
      return jsonResponse({
        queueSize: this.queue.length,
        onlinePlayers: this.lobby.players.size
      });
    }

    if (url.pathname === '/match-ended' && request.method === 'POST') {
      let playerIds: string[] = [];
      try {
        const body = (await request.json()) as { playerIds?: unknown };
        if (Array.isArray(body.playerIds)) {
          playerIds = body.playerIds.filter((id): id is string => typeof id === 'string');
        }
      } catch {
        // Ignore malformed payload
      }
      const queueingIds = new Set(this.queue.map((e) => e.playerId));
      if (releaseBusyPlayers(this.lobby, playerIds, queueingIds)) {
        this.broadcastPresence();
      }
      return jsonResponse({ ok: true });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('WebSocket upgrade required', { status: 426 });
    }

    const { client, server } = upgradeWebSocket();

    const removeSocket = () => {
      const hadPresence = this.socketPlayerIds.has(server);
      this.disconnectSocket(server);
      if (hadPresence) this.broadcastPresence();
    };

    server.addEventListener('message', (event: Event) => {
      const data = (event as MessageEvent).data;
      if (typeof data !== 'string') return;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(data) as Record<string, unknown>;
      } catch {
        safeSend(server, { type: 'ERROR', message: 'Mensagem inválida.' });
        return;
      }

      if (parsed.type === 'PING') {
        this.pruneExpired();
        safeSend(server, { type: 'PONG' });
        return;
      }

      if (parsed.type === 'PRESENCE_JOIN') {
        const payload = parsed as unknown as PresenceJoinPayload;
        const playerId = typeof payload.playerId === 'string' && payload.playerId.length >= 6
          ? payload.playerId.slice(0, 64)
          : '';
        if (!playerId) {
          safeSend(server, { type: 'ERROR', message: 'Identificador de jogador inválido.' });
          return;
        }
        const prevWs = this.playerSockets.get(playerId);
        if (prevWs && prevWs !== server) {
          this.socketPlayerIds.delete(prevWs);
        }
        this.playerSockets.set(playerId, server);
        this.socketPlayerIds.set(server, playerId);

        const inQueue = this.queue.some((q) => q.playerId === playerId);
        this.lobby.players.set(playerId, {
          playerId,
          nickname: sanitizeNickname(payload.nickname, 'Desperto'),
          level: typeof payload.level === 'number' ? Math.max(1, Math.floor(payload.level)) : 1,
          status: inQueue ? 'queueing' : 'available'
        });

        this.broadcastPresence();
        return;
      }

      if (parsed.type === 'CHALLENGE_SEND') {
        const fromPlayerId = this.socketPlayerIds.get(server);
        if (!fromPlayerId) {
          safeSend(server, { type: 'ERROR', message: 'Conecte-se ao lobby antes de desafiar.' });
          return;
        }
        const targetPlayerId = typeof parsed.targetPlayerId === 'string' ? parsed.targetPlayerId : '';
        const challengeHandSize = normalizeHandSize(parsed.handSize);
        const challengeId = makeRoomCode(8);
        const result = createChallenge(
          this.lobby,
          fromPlayerId,
          targetPlayerId,
          challengeId,
          Date.now(),
          CHALLENGE_TTL_MS,
          challengeHandSize
        );
        if (!result.ok) {
          safeSend(server, { type: 'ERROR', message: result.error });
          this.broadcastPresence();
          return;
        }
        const { challenge } = result;
        const targetWs = this.playerSockets.get(challenge.toPlayerId);
        const delivered = safeSend(targetWs, {
          type: 'CHALLENGE_RECEIVED',
          challenge: {
            challengeId: challenge.challengeId,
            fromPlayerId: challenge.fromPlayerId,
            fromNickname: challenge.fromNickname,
            fromLevel: challenge.fromLevel,
            handSize: challenge.handSize,
            expiresAtMs: challenge.expiresAtMs
          }
        });
        if (!delivered) {
          cancelChallenge(this.lobby, fromPlayerId, challenge.challengeId);
          safeSend(server, { type: 'ERROR', message: 'O jogador saiu do lobby.' });
          this.broadcastPresence();
          return;
        }
        safeSend(server, {
          type: 'CHALLENGE_SENT',
          challenge: {
            challengeId: challenge.challengeId,
            toPlayerId: challenge.toPlayerId,
            toNickname: challenge.toNickname,
            expiresAtMs: challenge.expiresAtMs
          }
        });
        this.broadcastPresence();
        return;
      }

      if (parsed.type === 'CHALLENGE_RESPOND') {
        const responderId = this.socketPlayerIds.get(server);
        if (!responderId) {
          safeSend(server, { type: 'ERROR', message: 'Sessão do lobby expirada.' });
          return;
        }
        const challengeId = typeof parsed.challengeId === 'string' ? parsed.challengeId : '';
        const accept = Boolean(parsed.accept);
        const result = respondToChallenge(this.lobby, responderId, challengeId, accept, Date.now());
        if (!result.ok) {
          safeSend(server, { type: 'ERROR', message: result.error });
          if (result.expired) {
            this.notifyChallengeEnded(
              result.expired.challengeId,
              result.expired.fromPlayerId,
              result.expired.toPlayerId,
              result.expired.toNickname,
              'expired'
            );
          }
          this.broadcastPresence();
          return;
        }
        const { challenge } = result;
        if (!result.accepted) {
          this.notifyChallengeEnded(
            challenge.challengeId,
            challenge.fromPlayerId,
            challenge.toPlayerId,
            challenge.toNickname,
            'declined'
          );
          this.broadcastPresence();
          return;
        }

        // Pair both players immediately into a fresh private MatchRoom DO
        this.queue = this.queue.filter(
          (e) => e.playerId !== challenge.fromPlayerId && e.playerId !== challenge.toPlayerId
        );
        const fromWs = this.playerSockets.get(challenge.fromPlayerId);
        const toWs = this.playerSockets.get(challenge.toPlayerId);
        if (!fromWs || !toWs) {
          const fromRec = this.lobby.players.get(challenge.fromPlayerId);
          const toRec = this.lobby.players.get(challenge.toPlayerId);
          if (fromRec) fromRec.status = 'available';
          if (toRec) toRec.status = 'available';
          this.notifyChallengeEnded(
            challenge.challengeId,
            challenge.fromPlayerId,
            challenge.toPlayerId,
            challenge.toNickname,
            'offline'
          );
          this.broadcastPresence();
          return;
        }

        const roomCode = makeRoomCode(6);
        const sentFrom = safeSend(fromWs, {
          type: 'MATCH_FOUND',
          roomCode,
          seat: 'player',
          opponentName: challenge.toNickname,
          handSize: challenge.handSize
        });
        const sentTo = safeSend(toWs, {
          type: 'MATCH_FOUND',
          roomCode,
          seat: 'ai',
          opponentName: challenge.fromNickname,
          handSize: challenge.handSize
        });
        if (!sentFrom || !sentTo) {
          const fromRec = this.lobby.players.get(challenge.fromPlayerId);
          const toRec = this.lobby.players.get(challenge.toPlayerId);
          if (fromRec) fromRec.status = 'available';
          if (toRec) toRec.status = 'available';
          this.notifyChallengeEnded(
            challenge.challengeId,
            challenge.fromPlayerId,
            challenge.toPlayerId,
            challenge.toNickname,
            'offline'
          );
        }
        this.broadcastPresence();
        return;
      }

      if (parsed.type === 'CHALLENGE_CANCEL') {
        const playerId = this.socketPlayerIds.get(server);
        if (!playerId) return;
        const challengeId = typeof parsed.challengeId === 'string' ? parsed.challengeId : '';
        const cancelled = cancelChallenge(this.lobby, playerId, challengeId);
        if (cancelled) {
          this.notifyChallengeEnded(
            cancelled.challengeId,
            cancelled.fromPlayerId,
            cancelled.toPlayerId,
            cancelled.fromNickname,
            'cancelled'
          );
          this.broadcastPresence();
        }
        return;
      }

      if (parsed.type === 'LEAVE_QUEUE') {
        const playerId = this.socketPlayerIds.get(server);
        this.queue = this.queue.filter((entry) => entry.ws !== server);
        if (playerId) {
          const rec = this.lobby.players.get(playerId);
          if (rec && rec.status === 'queueing') rec.status = 'available';
          this.broadcastPresence();
        }
        return;
      }

      if (parsed.type === 'JOIN_QUEUE') {
        const payload = parsed as unknown as QueueJoinPayload;
        const playerId = typeof payload.playerId === 'string' && payload.playerId.length >= 6
          ? payload.playerId
          : '';
        if (!playerId) {
          safeSend(server, { type: 'ERROR', message: 'Identificador de jogador inválido.' });
          return;
        }
        const validation = validateDeck(payload.deck);
        if (!validation.valid) {
          safeSend(server, { type: 'ERROR', message: validation.error ?? 'Grimório inválido.' });
          return;
        }

        // Remove stale entries for the same playerId
        this.queue = this.queue.filter((e) => e.playerId !== playerId && e.ws !== server);

        const incoming: QueueEntry = {
          ws: server,
          playerId,
          nickname: sanitizeNickname(payload.nickname, 'Desperto'),
          deck: payload.deck,
          level: typeof payload.level === 'number' ? Math.max(1, Math.floor(payload.level)) : 1,
          handSize: normalizeHandSize(payload.handSize),
          joinedAt: Date.now()
        };

        // Mark player as queueing in presence if present
        const lobbyRec = this.lobby.players.get(playerId);
        if (lobbyRec) lobbyRec.status = 'queueing';

        // Find the closest-level live waiting opponent with matching handSize
        this.queue = this.queue.filter(
          (e) => typeof e.ws.readyState !== 'number' || e.ws.readyState === 1
        );
        while (this.queue.length > 0) {
          const bestIdx = findBestQueueOpponentIndex(this.queue, incoming.level, incoming.handSize);
          if (bestIdx === -1) break;
          const opponent = this.queue.splice(bestIdx, 1)[0];
          const roomCode = makeRoomCode(6);

          const notifiedOpponent = safeSend(opponent.ws, {
            type: 'MATCH_FOUND',
            roomCode,
            seat: 'player',
            opponentName: incoming.nickname,
            handSize: incoming.handSize
          });
          if (!notifiedOpponent) {
            // Stale opponent socket; try next player in queue
            continue;
          }
          safeSend(incoming.ws, {
            type: 'MATCH_FOUND',
            roomCode,
            seat: 'ai',
            opponentName: opponent.nickname,
            handSize: incoming.handSize
          });
          const oppRec = this.lobby.players.get(opponent.playerId);
          if (oppRec) oppRec.status = 'busy';
          if (lobbyRec) lobbyRec.status = 'busy';
          this.broadcastPresence();
          return;
        }

        this.queue.push(incoming);
        safeSend(server, {
          type: 'QUEUED',
          waitedMs: 0,
          queueSize: this.queue.length
        });
        this.broadcastPresence();
      }
    });

    server.addEventListener('close', removeSocket);
    server.addEventListener('error', removeSocket);

    return wsUpgradeResponse(client);
  }
}

interface SeatRecord {
  playerId: string;
  nickname: string;
  deck: string[];
  handSize?: HandSizeOption;
}

interface StoredRoom {
  roomCode: string;
  game: GameState | null;
  seats: {
    player?: SeatRecord;
    ai?: SeatRecord;
  };
  turnDeadlineMs?: number;
  disconnectedAt?: Partial<Record<Side, number>>;
  disconnectDeadlineMs?: number;
  processedActionIds?: string[];
  endReason?: 'core_zero' | 'deck_empty' | 'surrender' | 'disconnect_timeout';
}

/**
 * Authoritative 1v1 MatchRoom Durable Object.
 * Validates decks, enforces turn ownership, deduplicates actionIds, strips hidden data per player,
 * manages 60s turn timers + 45s disconnect_timeout via Durable Object Alarms, and frees busy lobby seats.
 */
export class MatchRoom {
  private room: StoredRoom | null = null;
  private sockets: Partial<Record<Side, CfWebSocket>> = {};
  private socketSeat = new Map<CfWebSocket, Side>();
  private actionChain: Promise<void> = Promise.resolve();

  constructor(private readonly ctx: CfDurableObjectState, private readonly env: Env) {}

  private async ensureLoaded(roomCode: string): Promise<StoredRoom> {
    if (this.room) return this.room;
    const saved = await this.ctx.storage.get<StoredRoom>('room');
    if (saved) {
      this.room = saved;
      return saved;
    }
    this.room = {
      roomCode,
      game: null,
      seats: {}
    };
    await this.ctx.storage.put('room', this.room);
    return this.room;
  }

  private async persist(): Promise<void> {
    if (this.room) {
      await this.ctx.storage.put('room', this.room);
    }
  }

  private async notifyMatchEnded(room: StoredRoom): Promise<void> {
    const playerIds = [room.seats.player?.playerId, room.seats.ai?.playerId].filter(
      (id): id is string => typeof id === 'string' && id.length > 0
    );
    if (playerIds.length === 0) return;
    try {
      const mm = this.env.MATCHMAKER.get(this.env.MATCHMAKER.idFromName('global'));
      await mm.fetch(
        new Request('https://internal/match-ended', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ playerIds })
        })
      );
    } catch {
      // Non-fatal if Matchmaker notification fails transiently
    }
  }

  private normalizeActionId(raw: unknown): string | undefined {
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim().slice(0, 64);
    return trimmed || undefined;
  }

  private isDuplicateAction(room: StoredRoom, actionId: string | undefined): boolean {
    if (!actionId || !room.processedActionIds) return false;
    return room.processedActionIds.includes(actionId);
  }

  private markActionProcessed(room: StoredRoom, actionId: string | undefined): void {
    if (!actionId) return;
    const next = [...(room.processedActionIds ?? []), actionId];
    room.processedActionIds = next.slice(-MAX_PROCESSED_ACTION_IDS);
  }

  private resetTurnDeadline(room: StoredRoom, now = Date.now()): void {
    if (!room.game || room.game.status !== 'playing') {
      room.turnDeadlineMs = undefined;
      return;
    }
    room.turnDeadlineMs = now + TURN_DURATION_MS;
  }

  private async rescheduleAlarm(room: StoredRoom): Promise<void> {
    if (!room.game || room.game.status !== 'playing') {
      room.turnDeadlineMs = undefined;
      room.disconnectedAt = undefined;
      room.disconnectDeadlineMs = undefined;
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const dcTimes = Object.values(room.disconnectedAt ?? {}).filter(
      (t): t is number => typeof t === 'number' && Number.isFinite(t)
    );
    room.disconnectDeadlineMs =
      dcTimes.length > 0 ? Math.min(...dcTimes) + DISCONNECT_GRACE_MS : undefined;

    const candidates = [room.turnDeadlineMs, room.disconnectDeadlineMs].filter(
      (t): t is number => typeof t === 'number' && Number.isFinite(t)
    );
    if (candidates.length === 0) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    await this.ctx.storage.setAlarm(Math.min(...candidates));
  }

  private async onSeatDisconnected(room: StoredRoom, seat: Side): Promise<void> {
    if (!room.game || room.game.status !== 'playing') return;
    if (this.sockets[seat]) return;
    room.disconnectedAt = {
      ...(room.disconnectedAt ?? {}),
      [seat]: Date.now()
    };
    await this.rescheduleAlarm(room);
    await this.persist();
  }

  private broadcastState(room: StoredRoom, previousMaxEventId: number): void {
    if (!room.game) return;
    const addedEvents = room.game.log
      .filter((ev) => ev.id > previousMaxEventId)
      .sort((a, b) => a.id - b.id);

    for (const seat of ['player', 'ai'] as Side[]) {
      const ws = this.sockets[seat];
      if (!ws) continue;
      const other: Side = seat === 'player' ? 'ai' : 'player';
      const view = createPlayerView(room.game, seat, {
        roomCode: room.roomCode,
        turnDeadlineMs: room.turnDeadlineMs,
        opponentConnected: Boolean(this.sockets[other]),
        endReason: room.endReason
      });
      safeSend(ws, {
        type: 'STATE',
        view,
        newEvents: addedEvents.map((ev) => mapEventForSeat(ev, seat))
      });
    }
  }

  private sendSingleState(room: StoredRoom, seat: Side): void {
    if (!room.game) return;
    const ws = this.sockets[seat];
    if (!ws) return;
    const other: Side = seat === 'player' ? 'ai' : 'player';
    const view = createPlayerView(room.game, seat, {
      roomCode: room.roomCode,
      turnDeadlineMs: room.turnDeadlineMs,
      opponentConnected: Boolean(this.sockets[other]),
      endReason: room.endReason
    });
    safeSend(ws, { type: 'STATE', view, newEvents: [] });
  }

  async alarm(): Promise<void> {
    const saved = await this.ctx.storage.get<StoredRoom>('room');
    if (!saved || !saved.game || saved.game.status !== 'playing') {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    this.room = saved;
    const now = Date.now();

    const expiredSeats: Side[] = (['player', 'ai'] as Side[]).filter((seat) => {
      const dcAt = saved.disconnectedAt?.[seat];
      return typeof dcAt === 'number' && !this.sockets[seat] && now >= dcAt + DISCONNECT_GRACE_MS;
    });

    if (expiredSeats.length > 0) {
      const prevMaxId = saved.game.nextEventId - 1;
      const bothDisconnected = !this.sockets.player && !this.sockets.ai;

      if (bothDisconnected) {
        const playerDc = saved.disconnectedAt?.player ?? now;
        const aiDc = saved.disconnectedAt?.ai ?? now;
        const winnerSide: Side = playerDc <= aiDc ? 'ai' : 'player';
        saved.game.status = winnerSide === 'player' ? 'victory' : 'defeat';
        saved.game.endReason = 'disconnect_timeout';
        saved.endReason = 'disconnect_timeout';
        saved.game.log = [
          {
            id: saved.game.nextEventId++,
            kind: 'win' as const,
            side: winnerSide,
            text: 'Ambos os jogadores desconectaram. Partida encerrada por inatividade.'
          },
          ...saved.game.log
        ].slice(0, 60);
      } else {
        const timedOutSeat = expiredSeats[0];
        const winnerSide: Side = timedOutSeat === 'player' ? 'ai' : 'player';
        const loser = saved.game.players[timedOutSeat];
        loser.coreHp = 0;
        saved.game.status = winnerSide === 'player' ? 'victory' : 'defeat';
        saved.game.endReason = 'disconnect_timeout';
        saved.endReason = 'disconnect_timeout';
        saved.game.log = [
          {
            id: saved.game.nextEventId++,
            kind: 'win' as const,
            side: winnerSide,
            text: `${loser.name} desconectou por mais de 45s.`
          },
          ...saved.game.log
        ].slice(0, 60);
      }

      await this.rescheduleAlarm(saved);
      await this.persist();
      this.broadcastState(saved, prevMaxId);
      await this.notifyMatchEnded(saved);
      return;
    }

    // Safety net: if the Durable Object restarted and lost socket references, arm disconnect grace
    // for absent sockets so alarm() can never loop indefinitely on an abandoned room.
    if (!this.sockets.player && !this.sockets.ai) {
      saved.disconnectedAt = {
        player: saved.disconnectedAt?.player ?? now,
        ai: saved.disconnectedAt?.ai ?? now
      };
    }

    if (typeof saved.turnDeadlineMs === 'number' && now >= saved.turnDeadlineMs) {
      const prevMaxId = saved.game.nextEventId - 1;
      const volley = resolveAllPendingAttacks(saved.game, saved.game.activeSide);
      saved.game = volley.state;
      if (saved.game.status === 'playing') {
        saved.game = endTurn(saved.game);
        this.resetTurnDeadline(saved, now);
      } else {
        saved.endReason = saved.game.endReason ?? 'core_zero';
      }
      await this.rescheduleAlarm(saved);
      await this.persist();
      this.broadcastState(saved, prevMaxId);
      if (saved.game.status !== 'playing') {
        await this.notifyMatchEnded(saved);
      }
      return;
    }

    await this.rescheduleAlarm(saved);
    await this.persist();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const roomCode = extractRoomCode(url.pathname) ?? 'ROOM00';

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('WebSocket upgrade required', { status: 426 });
    }

    const room = await this.ensureLoaded(roomCode);
    const { client, server } = upgradeWebSocket();

    const handleDisconnect = () => {
      const seat = this.socketSeat.get(server);
      this.socketSeat.delete(server);
      if (seat && this.sockets[seat] === server) {
        delete this.sockets[seat];
        const other: Side = seat === 'player' ? 'ai' : 'player';
        safeSend(this.sockets[other], { type: 'OPPONENT_STATUS', connected: false });
        this.actionChain = this.actionChain
          .then(() => this.onSeatDisconnected(room, seat))
          .catch(() => {});
      }
    };

    server.addEventListener('message', (event: Event) => {
      const data = (event as MessageEvent).data;
      if (typeof data !== 'string') return;
      this.actionChain = this.actionChain
        .then(() => this.handleMessage(room, server, data))
        .catch(() => {
          safeSend(server, { type: 'ERROR', message: 'Erro ao processar ação na sala.' });
        });
    });

    server.addEventListener('close', handleDisconnect);
    server.addEventListener('error', handleDisconnect);

    return wsUpgradeResponse(client);
  }

  private async handleMessage(room: StoredRoom, ws: CfWebSocket, raw: string): Promise<void> {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      safeSend(ws, { type: 'ERROR', message: 'Pacote inválido.' });
      return;
    }

    if (parsed.type === 'PING') {
      safeSend(ws, { type: 'PONG' });
      return;
    }

    if (parsed.type === 'JOIN_ROOM') {
      const payload = parsed as unknown as JoinRoomPayload;
      const playerId = typeof payload.playerId === 'string' && payload.playerId.length >= 6
        ? payload.playerId
        : '';
      if (!playerId) {
        safeSend(ws, { type: 'ERROR', message: 'ID de jogador inválido.' });
        return;
      }

      const validation = validateDeck(payload.deck);
      if (!validation.valid) {
        safeSend(ws, { type: 'ERROR', message: validation.error ?? 'Grimório inválido.' });
        return;
      }

      // Check reconnection or open seat assignment
      let seat: Side | null = null;
      if (room.seats.player?.playerId === playerId) seat = 'player';
      else if (room.seats.ai?.playerId === playerId) seat = 'ai';
      else if (!room.seats.player) seat = 'player';
      else if (!room.seats.ai) seat = 'ai';

      if (!seat) {
        safeSend(ws, { type: 'ERROR', message: 'Esta sala já está cheia.' });
        return;
      }

      room.seats[seat] = {
        playerId,
        nickname: sanitizeNickname(payload.nickname, seat === 'player' ? 'Desperto 1' : 'Desperto 2'),
        deck: payload.deck,
        handSize: normalizeHandSize(payload.handSize)
      };
      this.sockets[seat] = ws;
      this.socketSeat.set(ws, seat);

      if (room.disconnectedAt?.[seat] !== undefined) {
        const nextDc = { ...room.disconnectedAt };
        delete nextDc[seat];
        room.disconnectedAt = Object.keys(nextDc).length > 0 ? nextDc : undefined;
      }

      const other: Side = seat === 'player' ? 'ai' : 'player';
      safeSend(this.sockets[other], { type: 'OPPONENT_STATUS', connected: true });

      if (room.seats.player && room.seats.ai && !room.game) {
        const playerPref = room.seats.player.handSize;
        const aiPref = room.seats.ai.handSize;
        const roomHandSize = playerPref ?? aiPref ?? 4;
        room.game = createOnlineGameState(
          room.seats.player.nickname,
          room.seats.player.deck,
          room.seats.ai.nickname,
          room.seats.ai.deck,
          Math.random,
          roomHandSize
        );
        if (playerPref !== undefined && aiPref !== undefined && playerPref !== aiPref) {
          room.game.log = [
            {
              id: room.game.nextEventId++,
              kind: 'phase' as const,
              side: 'player' as const,
              text: `Regra da sala privada: mão de ${roomHandSize} cartas (definida por ${room.seats.player.nickname}).`
            },
            ...room.game.log
          ].slice(0, 60);
        }
        room.endReason = undefined;
        this.resetTurnDeadline(room);
        await this.rescheduleAlarm(room);
        await this.persist();
        this.broadcastState(room, 0);
        return;
      }

      await this.rescheduleAlarm(room);
      await this.persist();
      if (room.game) {
        this.sendSingleState(room, seat);
      } else {
        safeSend(ws, { type: 'WAITING_OPPONENT', roomCode: room.roomCode });
      }
      return;
    }

    // All gameplay commands require a seated socket & active match
    const seat = this.socketSeat.get(ws);
    if (!seat || !room.game) {
      safeSend(ws, { type: 'ERROR', message: 'Você não está em uma partida ativa.' });
      return;
    }

    const action = parsed as unknown as ClientActionMessage;
    const actionId = this.normalizeActionId((parsed as { actionId?: unknown }).actionId);
    if (this.isDuplicateAction(room, actionId)) {
      return;
    }

    if (action.type === 'SURRENDER') {
      if (room.game.status !== 'playing') return;
      this.markActionProcessed(room, actionId);
      const prevMaxId = room.game.nextEventId - 1;
      const loser = room.game.players[seat];
      loser.coreHp = 0;
      room.game.status = seat === 'player' ? 'defeat' : 'victory';
      room.game.endReason = 'surrender';
      room.endReason = 'surrender';
      const winnerSide: Side = seat === 'player' ? 'ai' : 'player';
      room.game.log = [
        {
          id: room.game.nextEventId++,
          kind: 'win' as const,
          side: winnerSide,
          text: `${loser.name} se rendeu.`
        },
        ...room.game.log
      ].slice(0, 60);
      await this.rescheduleAlarm(room);
      await this.persist();
      this.broadcastState(room, prevMaxId);
      await this.notifyMatchEnded(room);
      return;
    }

    if (room.game.status !== 'playing') {
      safeSend(ws, { type: 'ERROR', message: 'A partida já foi encerrada.' });
      return;
    }

    if (room.game.activeSide !== seat) {
      safeSend(ws, { type: 'ERROR', message: 'Aguarde o turno do oponente.' });
      return;
    }

    const prevMaxId = room.game.nextEventId - 1;

    switch (action.type) {
      case 'SUMMON': {
        const res = summonCreature(room.game, seat, action.handIndex, action.slot);
        if (!res.ok) {
          safeSend(ws, { type: 'ERROR', message: res.error ?? 'Invocação inválida.' });
          return;
        }
        room.game = res.state;
        break;
      }
      case 'EVOLVE': {
        const res = evolveCreature(room.game, seat, action.slot, action.targetId);
        if (!res.ok) {
          safeSend(ws, { type: 'ERROR', message: res.error ?? 'Evolução inválida.' });
          return;
        }
        room.game = res.state;
        break;
      }
      case 'EQUIP_RELIC': {
        const res = equipRelic(room.game, seat, action.handIndex, action.slot);
        if (!res.ok) {
          safeSend(ws, { type: 'ERROR', message: res.error ?? 'Relíquia inválida.' });
          return;
        }
        room.game = res.state;
        break;
      }
      case 'CAST_SPELL': {
        const res = castSpell(room.game, seat, action.handIndex, undefined, action.targetSlot);
        if (!res.ok) {
          safeSend(ws, { type: 'ERROR', message: res.error ?? 'Magia inválida.' });
          return;
        }
        room.game = res.state;
        break;
      }
      case 'DISCARD_CARD': {
        const res = discardCardFromHand(room.game, seat, action.handIndex);
        if (!res.ok) {
          safeSend(ws, { type: 'ERROR', message: res.error ?? 'Descarte inválido.' });
          return;
        }
        room.game = res.state;
        break;
      }
      case 'PICK_DISCARD': {
        const res = resolveDiscardPick(room.game, seat, action.optionIndex);
        if (!res.ok) {
          safeSend(ws, { type: 'ERROR', message: res.error ?? 'Escolha inválida.' });
          return;
        }
        room.game = res.state;
        break;
      }
      case 'SWAP_CARD': {
        const res = swapCardInHand(room.game, seat, action.handIndex);
        if (!res.ok) {
          safeSend(ws, { type: 'ERROR', message: res.error ?? 'Troca inválida.' });
          return;
        }
        room.game = res.state;
        break;
      }
      case 'ATTACK': {
        const res = resolveAttack(room.game, seat, action.slot, action.targetSlot);
        if (!res.ok) {
          safeSend(ws, { type: 'ERROR', message: res.error ?? 'Ataque inválido.' });
          return;
        }
        room.game = res.state;
        break;
      }
      case 'ENTER_COMBAT': {
        room.game = enterCombatPhase(room.game);
        break;
      }
      case 'END_TURN': {
        const volley = resolveAllPendingAttacks(room.game, seat);
        room.game = volley.state;
        if (room.game.status === 'playing') {
          room.game = endTurn(room.game);
          this.resetTurnDeadline(room);
        }
        await this.rescheduleAlarm(room);
        break;
      }
      default: {
        safeSend(ws, { type: 'ERROR', message: 'Ação desconhecida.' });
        return;
      }
    }

    this.markActionProcessed(room, actionId);

    if (room.game.status !== 'playing') {
      room.endReason = room.game.endReason ?? 'core_zero';
      await this.rescheduleAlarm(room);
    }

    await this.persist();
    this.broadcastState(room, prevMaxId);
    if (room.game.status !== 'playing') {
      await this.notifyMatchEnded(room);
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET,POST,OPTIONS',
          'access-control-allow-headers': 'content-type'
        }
      });
    }

    if (url.pathname === '/api/status') {
      try {
        const mm = env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'));
        const statusRes = await mm.fetch(new Request('https://internal/status'));
        const statusData = (await statusRes.json()) as { queueSize?: number; onlinePlayers?: number };
        return jsonResponse({
          ok: true,
          online: true,
          runtime: 'cloudflare-durable-objects',
          queueSize: statusData.queueSize ?? 0,
          onlinePlayers: statusData.onlinePlayers ?? 0
        });
      } catch {
        return jsonResponse({
          ok: true,
          online: true,
          runtime: 'cloudflare-durable-objects',
          queueSize: 0,
          onlinePlayers: 0
        });
      }
    }

    if (url.pathname === '/api/matchmaker') {
      const mm = env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'));
      return mm.fetch(request);
    }

    const roomCode = extractRoomCode(url.pathname);
    if (roomCode) {
      const roomObj = env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName(roomCode));
      return roomObj.fetch(request);
    }

    return env.ASSETS.fetch(request);
  }
};
