import type {
  ChallengeEndReason,
  ClientActionMessage,
  FilteredGameView,
  FilteredLogEvent,
  HandSizeOption,
  IncomingChallenge,
  JoinRoomPayload,
  OnlinePlayerSummary,
  OutgoingChallenge,
  PresenceJoinPayload,
  QueueJoinPayload,
  ServerMessage
} from '../shared/protocol';

export interface OnlineClientCallbacks {
  onWaiting?: (roomCode: string) => void;
  onState?: (view: FilteredGameView, newEvents: FilteredLogEvent[]) => void;
  onOpponentStatus?: (connected: boolean) => void;
  onError?: (message: string) => void;
  onClose?: () => void;
}

export interface MatchmakingCallbacks {
  onQueued?: (queueSize: number) => void;
  onMatchFound: (roomCode: string, opponentName: string, client: OnlineMatchClient) => void;
  onFallbackToLocal: (reason: 'timeout' | 'unavailable') => void;
  onError?: (message: string) => void;
}

export interface JoinIdentity {
  playerId: string;
  nickname: string;
  deck: string[];
  level: number;
  handSize?: HandSizeOption;
}

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generatePrivateRoomCode(length = 6): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return code;
}

function buildWsUrl(path: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${path}`;
}

export type OnlineProbeState = 'online' | 'offline' | 'error';

export async function checkOnlineServerStatus(): Promise<{
  online: boolean;
  queueSize: number;
  state: OnlineProbeState;
}> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch('/api/status', { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) return { online: false, queueSize: 0, state: 'offline' };
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) return { online: false, queueSize: 0, state: 'offline' };
    const data = (await res.json()) as { online?: boolean; queueSize?: number };
    const isOnline = Boolean(data.online);
    return {
      online: isOnline,
      queueSize: typeof data.queueSize === 'number' ? data.queueSize : 0,
      state: isOnline ? 'online' : 'offline'
    };
  } catch {
    return { online: false, queueSize: 0, state: 'error' };
  } finally {
    window.clearTimeout(timer);
  }
}

export const RECONNECT_BACKOFF_MS = [800, 1600, 3200, 5000] as const;

export function getReconnectDelayMs(attemptIndex: number): number | null {
  if (!Number.isInteger(attemptIndex) || attemptIndex < 0) return null;
  return RECONNECT_BACKOFF_MS[attemptIndex] ?? null;
}

let fallbackActionCounter = 0;

export function createClientActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  fallbackActionCounter += 1;
  return `act_${Date.now().toString(36)}_${fallbackActionCounter.toString(36)}`;
}

/**
 * Browser WebSocket client for an authoritative ARCANA MatchRoom Durable Object.
 * Includes heartbeat pings, idempotent actionIds, and multi-attempt backoff reconnects.
 */
export class OnlineMatchClient {
  private ws: WebSocket | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private disposed = false;
  private reconnectAttempts = 0;
  private callbacks: OnlineClientCallbacks = {};
  public readonly roomCode: string;
  private readonly identity: JoinIdentity;

  constructor(roomCode: string, identity: JoinIdentity) {
    this.roomCode = roomCode.trim().toUpperCase();
    this.identity = identity;
  }

  public setCallbacks(callbacks: OnlineClientCallbacks): void {
    this.callbacks = callbacks;
  }

  private scheduleReconnect(): boolean {
    const delay = getReconnectDelayMs(this.reconnectAttempts);
    if (delay === null) return false;
    this.reconnectAttempts += 1;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
    return true;
  }

  public connect(): void {
    if (this.disposed) return;
    try {
      const ws = new WebSocket(buildWsUrl(`/api/room/${this.roomCode}`));
      this.ws = ws;

      ws.addEventListener('open', () => {
        if (this.disposed) {
          ws.close();
          return;
        }
        this.reconnectAttempts = 0;
        const joinPayload: JoinRoomPayload = {
          type: 'JOIN_ROOM',
          playerId: this.identity.playerId,
          nickname: this.identity.nickname,
          deck: this.identity.deck,
          handSize: this.identity.handSize
        };
        ws.send(JSON.stringify(joinPayload));
        this.startHeartbeat();
      });

      ws.addEventListener('message', (ev) => {
        if (typeof ev.data !== 'string') return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(ev.data) as ServerMessage;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'WAITING_OPPONENT':
            this.callbacks.onWaiting?.(msg.roomCode);
            break;
          case 'STATE':
            this.callbacks.onState?.(msg.view, msg.newEvents);
            break;
          case 'OPPONENT_STATUS':
            this.callbacks.onOpponentStatus?.(msg.connected);
            break;
          case 'ERROR':
            this.callbacks.onError?.(msg.message);
            break;
          case 'PONG':
            break;
        }
      });

      ws.addEventListener('close', () => {
        this.stopHeartbeat();
        if (this.disposed || this.ws !== ws) return;
        this.ws = null;
        if (this.scheduleReconnect()) {
          return;
        }
        this.callbacks.onClose?.();
      });

      ws.addEventListener('error', () => {
        // Error is followed by close event where fallback/reconnect happens
      });
    } catch {
      if (this.scheduleReconnect()) {
        return;
      }
      this.callbacks.onError?.('Não foi possível conectar ao servidor da partida.');
      this.callbacks.onClose?.();
    }
  }

  public send(action: ClientActionMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      const payload =
        action.type === 'PING' || action.actionId
          ? action
          : { ...action, actionId: createClientActionId() };
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.send({ type: 'PING' });
    }, 20_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'client_exit');
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }
}

/**
 * Connects to the global Cloudflare Matchmaker DO and automatically falls back
 * to the local leveled bot algorithm if no player joins within `timeoutMs`
 * or if the online worker endpoint is unavailable.
 */
export function startMatchmaking(
  identity: JoinIdentity,
  callbacks: MatchmakingCallbacks,
  timeoutMs = 12_000
): () => void {
  let cancelled = false;
  let settled = false;
  let ws: WebSocket | null = null;
  let timeoutId: number | null = null;
  let retryTimerId: number | null = null;
  let sawQueued = false;
  let retried = false;

  const cleanup = () => {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
      timeoutId = null;
    }
    if (retryTimerId !== null) {
      window.clearTimeout(retryTimerId);
      retryTimerId = null;
    }
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'LEAVE_QUEUE' }));
        }
        ws.close(1000, 'queue_exit');
      } catch {
        // Ignore
      }
      ws = null;
    }
  };

  timeoutId = window.setTimeout(() => {
    if (cancelled || settled) return;
    settled = true;
    cleanup();
    callbacks.onFallbackToLocal('timeout');
  }, timeoutMs);

  const openQueueSocket = () => {
    if (cancelled || settled) return;
    try {
      ws = new WebSocket(buildWsUrl('/api/matchmaker'));
    } catch {
      settled = true;
      cleanup();
      callbacks.onFallbackToLocal('unavailable');
      return;
    }

    const activeWs = ws;

    activeWs.addEventListener('open', () => {
      if (cancelled || settled || ws !== activeWs) return;
      const payload: QueueJoinPayload = {
        type: 'JOIN_QUEUE',
        playerId: identity.playerId,
        nickname: identity.nickname,
        deck: identity.deck,
        level: identity.level,
        handSize: identity.handSize
      };
      activeWs.send(JSON.stringify(payload));
    });

    activeWs.addEventListener('message', (ev) => {
      if (cancelled || settled || ws !== activeWs || typeof ev.data !== 'string') return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(ev.data) as ServerMessage;
      } catch {
        return;
      }
      if (msg.type === 'QUEUED') {
        sawQueued = true;
        callbacks.onQueued?.(msg.queueSize);
      } else if (msg.type === 'MATCH_FOUND') {
        settled = true;
        cleanup();
        const client = new OnlineMatchClient(msg.roomCode, {
          ...identity,
          handSize: msg.handSize ?? identity.handSize
        });
        callbacks.onMatchFound(msg.roomCode, msg.opponentName, client);
      } else if (msg.type === 'ERROR') {
        settled = true;
        cleanup();
        callbacks.onError?.(msg.message);
      }
    });

    const handleDisconnect = () => {
      if (cancelled || settled || ws !== activeWs) return;
      ws = null;
      if (sawQueued && !retried) {
        retried = true;
        retryTimerId = window.setTimeout(() => openQueueSocket(), 1500);
        return;
      }
      settled = true;
      cleanup();
      callbacks.onFallbackToLocal('unavailable');
    };

    activeWs.addEventListener('error', handleDisconnect);
    activeWs.addEventListener('close', handleDisconnect);
  };

  void (async () => {
    const status = await checkOnlineServerStatus();
    if (cancelled || settled) return;
    if (status.state === 'offline') {
      settled = true;
      cleanup();
      callbacks.onFallbackToLocal('unavailable');
      return;
    }
    openQueueSocket();
  })();

  return () => {
    cancelled = true;
    cleanup();
  };
}

export interface LobbyPresenceCallbacks {
  onConnectionChange?: (connected: boolean) => void;
  onPresenceList?: (players: OnlinePlayerSummary[], totalOnline: number) => void;
  onIncomingChallenge?: (challenge: IncomingChallenge) => void;
  onOutgoingChallenge?: (challenge: OutgoingChallenge) => void;
  onChallengeEnded?: (challengeId: string, byNickname: string, reason: ChallengeEndReason) => void;
  onMatchFound?: (roomCode: string, opponentName: string, client: OnlineMatchClient) => void;
  onError?: (message: string) => void;
}

/**
 * Persistent WebSocket lobby client for live online player presence and
 * direct Challenge / Accept / Decline invitations via Cloudflare Matchmaker DO.
 */
export class LobbyPresenceClient {
  private ws: WebSocket | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private disposed = false;
  private identity: JoinIdentity;
  private callbacks: LobbyPresenceCallbacks;

  constructor(identity: JoinIdentity, callbacks: LobbyPresenceCallbacks) {
    this.identity = identity;
    this.callbacks = callbacks;
  }

  public updateIdentity(identity: JoinIdentity): void {
    this.identity = identity;
    this.sendPresenceJoin();
  }

  public setCallbacks(callbacks: LobbyPresenceCallbacks): void {
    this.callbacks = callbacks;
  }

  public connect(): void {
    if (this.disposed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    try {
      const ws = new WebSocket(buildWsUrl('/api/matchmaker'));
      this.ws = ws;

      ws.addEventListener('open', () => {
        if (this.disposed || this.ws !== ws) {
          ws.close();
          return;
        }
        this.callbacks.onConnectionChange?.(true);
        this.sendPresenceJoin();
        this.startHeartbeat();
      });

      ws.addEventListener('message', (ev) => {
        if (this.disposed || this.ws !== ws || typeof ev.data !== 'string') return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(ev.data) as ServerMessage;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'PRESENCE_LIST':
            this.callbacks.onPresenceList?.(msg.players, msg.totalOnline);
            break;
          case 'CHALLENGE_RECEIVED':
            this.callbacks.onIncomingChallenge?.(msg.challenge);
            break;
          case 'CHALLENGE_SENT':
            this.callbacks.onOutgoingChallenge?.(msg.challenge);
            break;
          case 'CHALLENGE_DECLINED':
            this.callbacks.onChallengeEnded?.(msg.challengeId, msg.byNickname, msg.reason);
            break;
          case 'MATCH_FOUND': {
            const client = new OnlineMatchClient(msg.roomCode, {
              ...this.identity,
              handSize: msg.handSize ?? this.identity.handSize
            });
            this.callbacks.onMatchFound?.(msg.roomCode, msg.opponentName, client);
            break;
          }
          case 'ERROR':
            this.callbacks.onError?.(msg.message);
            break;
          case 'PONG':
            break;
        }
      });

      const handleDrop = () => {
        if (this.ws !== ws) return;
        this.stopHeartbeat();
        this.ws = null;
        this.callbacks.onConnectionChange?.(false);
        if (this.disposed) return;
        if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          this.connect();
        }, 3000);
      };

      ws.addEventListener('close', handleDrop);
      ws.addEventListener('error', handleDrop);
    } catch {
      this.callbacks.onConnectionChange?.(false);
    }
  }

  private sendRaw(payload: object): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private sendPresenceJoin(): void {
    const payload: PresenceJoinPayload = {
      type: 'PRESENCE_JOIN',
      playerId: this.identity.playerId,
      nickname: this.identity.nickname,
      level: this.identity.level
    };
    this.sendRaw(payload);
  }

  public sendChallenge(targetPlayerId: string): boolean {
    return this.sendRaw({
      type: 'CHALLENGE_SEND',
      targetPlayerId,
      handSize: this.identity.handSize
    });
  }

  public respondToChallenge(challengeId: string, accept: boolean): boolean {
    return this.sendRaw({ type: 'CHALLENGE_RESPOND', challengeId, accept });
  }

  public cancelChallenge(challengeId: string): boolean {
    return this.sendRaw({ type: 'CHALLENGE_CANCEL', challengeId });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.sendRaw({ type: 'PING' });
    }, 20_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'lobby_exit');
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }
}
