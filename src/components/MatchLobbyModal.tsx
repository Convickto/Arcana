import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Globe,
  KeyRound,
  Loader2,
  Swords,
  User,
  X
} from 'lucide-react';
import {
  BOT_DIFFICULTY_LIST,
  BOT_DIFFICULTY_MAP,
  VALID_HAND_SIZES,
  getDifficultyForLevel,
  resolveEffectiveDifficulty,
  validateDeck,
  type BotDifficulty,
  type ChallengeEndReason,
  type DifficultySetting,
  type FilteredGameView,
  type HandSizeOption,
  type IncomingChallenge,
  type OnlinePlayerSummary,
  type OutgoingChallenge
} from '../shared/protocol';
import {
  checkOnlineServerStatus,
  generatePrivateRoomCode,
  LobbyPresenceClient,
  OnlineMatchClient,
  startMatchmaking
} from '../game/onlineClient';
import { getXpProgressInLevel, type PersistentProgress } from '../game/persistence';

type LobbyTab = 'online' | 'private' | 'local';

interface MatchLobbyModalProps {
  progress: PersistentProgress;
  onUpdateProfile: (nickname: string, difficultySetting: DifficultySetting) => void;
  onHandSizeChange: (handSize: HandSizeOption) => void;
  onStartLocal: (difficulty: BotDifficulty, reasonMessage?: string) => void;
  onStartOnline: (client: OnlineMatchClient, initialView: FilteredGameView) => void;
  onClose: () => void;
  onOpenDeckBuilder: () => void;
}

const QUEUE_TIMEOUT_SEC = 12;

export function MatchLobbyModal({
  progress,
  onUpdateProfile,
  onHandSizeChange,
  onStartLocal,
  onStartOnline,
  onClose,
  onOpenDeckBuilder
}: MatchLobbyModalProps) {
  const [tab, setTab] = useState<LobbyTab>('online');
  const [nickname, setNickname] = useState(progress.nickname);
  const [difficultySetting, setDifficultySetting] = useState<DifficultySetting>(progress.difficultySetting);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [queueing, setQueueing] = useState(false);
  const [secondsWaited, setSecondsWaited] = useState(0);
  const [joinCode, setJoinCode] = useState('');
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [waitingRoom, setWaitingRoom] = useState(false);
  const [onlinePlayers, setOnlinePlayers] = useState<OnlinePlayerSummary[]>([]);
  const [totalOnline, setTotalOnline] = useState<number>(0);
  const [presenceConnected, setPresenceConnected] = useState(false);
  const [incomingChallenge, setIncomingChallenge] = useState<IncomingChallenge | null>(null);
  const [outgoingChallenge, setOutgoingChallenge] = useState<OutgoingChallenge | null>(null);
  const [challengeNotice, setChallengeNotice] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const cancelQueueRef = useRef<(() => void) | null>(null);
  const pendingRoomClientRef = useRef<OnlineMatchClient | null>(null);
  const presenceClientRef = useRef<LobbyPresenceClient | null>(null);
  const timerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const attachRoomClientRef = useRef<((client: OnlineMatchClient) => void) | null>(null);
  const stopQueueRef = useRef<(() => void) | null>(null);

  const xpInfo = useMemo(() => getXpProgressInLevel(progress.xp), [progress.xp]);
  const autoDifficulty = getDifficultyForLevel(xpInfo.level);
  const effectiveDifficulty = resolveEffectiveDifficulty(difficultySetting, xpInfo.level);
  const deckCheck = useMemo(() => validateDeck(progress.activeDeck), [progress.activeDeck]);

  const formatChallengeEnd = (byNickname: string, reason: ChallengeEndReason): string => {
    switch (reason) {
      case 'declined':
        return `${byNickname} recusou o desafio.`;
      case 'cancelled':
        return `${byNickname} cancelou o desafio.`;
      case 'expired':
        return 'O desafio expirou sem resposta.';
      case 'busy':
        return `${byNickname} entrou em outro duelo.`;
      case 'offline':
        return `${byNickname} saiu do lobby.`;
    }
  };

  const identitySnapshotRef = useRef({
    nickname: progress.nickname,
    activeDeck: progress.activeDeck,
    handSize: progress.handSize,
    level: xpInfo.level
  });
  identitySnapshotRef.current = {
    nickname: progress.nickname,
    activeDeck: progress.activeDeck,
    handSize: progress.handSize,
    level: xpInfo.level
  };

  useEffect(() => {
    let active = true;
    void checkOnlineServerStatus().then((res) => {
      if (!active) return;
      setServerOnline(res.online);
      if (!res.online) {
        setOnlinePlayers([]);
        setTotalOnline(0);
        return;
      }

      const snap = identitySnapshotRef.current;
      const lobbyClient = new LobbyPresenceClient(
        {
          playerId: progress.playerId,
          nickname: snap.nickname.trim().slice(0, 18) || 'Desperto',
          deck: snap.activeDeck,
          level: snap.level,
          handSize: snap.handSize
        },
        {
          onConnectionChange: (connected) => {
            if (!active) return;
            setPresenceConnected(connected);
          },
          onPresenceList: (players, total) => {
            if (!active) return;
            setOnlinePlayers(players);
            setTotalOnline(total);
          },
          onIncomingChallenge: (challenge) => {
            if (!active) return;
            setChallengeNotice(null);
            setStatusError(null);
            setIncomingChallenge(challenge);
          },
          onOutgoingChallenge: (challenge) => {
            if (!active) return;
            setChallengeNotice(null);
            setStatusError(null);
            setOutgoingChallenge(challenge);
          },
          onChallengeEnded: (challengeId, byNickname, reason) => {
            if (!active) return;
            setIncomingChallenge((prev) => (prev?.challengeId === challengeId ? null : prev));
            setOutgoingChallenge((prev) => (prev?.challengeId === challengeId ? null : prev));
            setChallengeNotice(formatChallengeEnd(byNickname, reason));
          },
          onMatchFound: (_roomCode, _oppName, client) => {
            if (!active) return;
            setIncomingChallenge(null);
            setOutgoingChallenge(null);
            setChallengeNotice(null);
            stopQueueRef.current?.();
            attachRoomClientRef.current?.(client);
          },
          onError: (msg) => {
            if (!active) return;
            setStatusError(msg);
          }
        }
      );
      presenceClientRef.current = lobbyClient;
      lobbyClient.connect();
    });
    return () => {
      active = false;
      presenceClientRef.current?.dispose();
      presenceClientRef.current = null;
      cancelQueueRef.current?.();
      pendingRoomClientRef.current?.dispose();
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, [progress.playerId]);

  // Smooth 1s countdown while an incoming or outgoing challenge is active
  useEffect(() => {
    if (!incomingChallenge && !outgoingChallenge) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [incomingChallenge, outgoingChallenge]);

  const persistProfile = () => {
    const cleanName = nickname.trim().slice(0, 18) || 'Desperto';
    setNickname(cleanName);
    onUpdateProfile(cleanName, difficultySetting);
    presenceClientRef.current?.updateIdentity({
      playerId: progress.playerId,
      nickname: cleanName,
      deck: progress.activeDeck,
      level: xpInfo.level,
      handSize: progress.handSize
    });
    return cleanName;
  };

  const stopQueue = () => {
    cancelQueueRef.current?.();
    cancelQueueRef.current = null;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setQueueing(false);
    setSecondsWaited(0);
  };

  const cancelPrivateRoom = () => {
    pendingRoomClientRef.current?.dispose();
    pendingRoomClientRef.current = null;
    setWaitingRoom(false);
    setCreatedCode(null);
  };

  const attachRoomClient = (client: OnlineMatchClient) => {
    pendingRoomClientRef.current = client;
    setWaitingRoom(true);
    setStatusError(null);
    client.setCallbacks({
      onWaiting: (roomCode) => {
        setCreatedCode(roomCode);
        setWaitingRoom(true);
      },
      onState: (view) => {
        // Hand ownership of active WebSocket client to ArenaView
        pendingRoomClientRef.current = null;
        setWaitingRoom(false);
        onStartOnline(client, view);
      },
      onError: (msg) => {
        setStatusError(msg);
        setWaitingRoom(false);
      },
      onClose: () => {
        setWaitingRoom(false);
        setStatusError((prev) => prev ?? 'Servidor online indisponível neste ambiente. Use o modo Vs Computador.');
      }
    });
    client.connect();
  };

  attachRoomClientRef.current = attachRoomClient;
  stopQueueRef.current = stopQueue;

  const handleChallengePlayer = (target: OnlinePlayerSummary) => {
    if (!deckCheck.valid) {
      setStatusError(deckCheck.error ?? 'Corrija seu grimório antes de desafiar.');
      return;
    }
    if (!presenceClientRef.current || !presenceConnected) {
      setStatusError('Reconectando ao lobby online. Tente novamente em instantes.');
      return;
    }
    persistProfile();
    setStatusError(null);
    setChallengeNotice(null);
    const sent = presenceClientRef.current.sendChallenge(target.playerId);
    if (!sent) {
      setStatusError('Não foi possível enviar o desafio agora.');
    }
  };

  const handleRespondChallenge = (accept: boolean) => {
    if (!incomingChallenge || !presenceClientRef.current) return;
    if (accept && !deckCheck.valid) {
      setStatusError(deckCheck.error ?? 'Corrija seu grimório antes de aceitar o duelo.');
      return;
    }
    const chId = incomingChallenge.challengeId;
    setStatusError(null);
    presenceClientRef.current.respondToChallenge(chId, accept);
    if (!accept) {
      setIncomingChallenge(null);
    }
  };

  const handleCancelOutgoingChallenge = () => {
    if (!outgoingChallenge || !presenceClientRef.current) return;
    presenceClientRef.current.cancelChallenge(outgoingChallenge.challengeId);
    setOutgoingChallenge(null);
  };

  const handleFindOpponent = () => {
    if (!deckCheck.valid) {
      setStatusError(deckCheck.error ?? 'Corrija seu grimório antes de jogar online.');
      return;
    }
    const cleanName = persistProfile();
    setStatusError(null);
    setQueueing(true);
    setSecondsWaited(0);

    timerRef.current = window.setInterval(() => {
      setSecondsWaited((s) => Math.min(QUEUE_TIMEOUT_SEC, s + 1));
    }, 1000);

    cancelQueueRef.current = startMatchmaking(
      {
        playerId: progress.playerId,
        nickname: cleanName,
        deck: progress.activeDeck,
        level: xpInfo.level,
        handSize: progress.handSize
      },
      {
        onMatchFound: (_roomCode, _oppName, client) => {
          stopQueue();
          attachRoomClient(client);
        },
        onFallbackToLocal: (reason) => {
          stopQueue();
          const msg =
            reason === 'timeout'
              ? `Nenhum oponente encontrado em ${QUEUE_TIMEOUT_SEC}s — iniciando contra Bot ${BOT_DIFFICULTY_MAP[effectiveDifficulty].label} (Nv. ${xpInfo.level}).`
              : `Servidor online indisponível neste endereço — iniciando contra Bot ${BOT_DIFFICULTY_MAP[effectiveDifficulty].label} (Nv. ${xpInfo.level}).`;
          onStartLocal(effectiveDifficulty, msg);
        },
        onError: (msg) => {
          stopQueue();
          setStatusError(msg);
        }
      },
      QUEUE_TIMEOUT_SEC * 1000
    );
  };

  const handleCreatePrivateRoom = () => {
    if (!deckCheck.valid) {
      setStatusError(deckCheck.error ?? 'Corrija seu grimório antes de criar sala.');
      return;
    }
    if (serverOnline === false) {
      setStatusError('Salas privadas funcionam após publicar no Cloudflare Workers. Você pode jogar agora contra o Computador.');
      return;
    }
    const cleanName = persistProfile();
    cancelPrivateRoom();
    const code = generatePrivateRoomCode(6);
    setCreatedCode(code);
    const client = new OnlineMatchClient(code, {
      playerId: progress.playerId,
      nickname: cleanName,
      deck: progress.activeDeck,
      level: xpInfo.level,
      handSize: progress.handSize
    });
    attachRoomClient(client);
  };

  const handleJoinPrivateRoom = () => {
    if (!deckCheck.valid) {
      setStatusError(deckCheck.error ?? 'Corrija seu grimório antes de entrar na sala.');
      return;
    }
    const normalized = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (normalized.length < 4) {
      setStatusError('Digite o código completo da sala (ex.: K7M2P9).');
      return;
    }
    if (serverOnline === false) {
      setStatusError('Salas privadas funcionam após publicar no Cloudflare Workers. Você pode jogar agora contra o Computador.');
      return;
    }
    const cleanName = persistProfile();
    cancelPrivateRoom();
    const client = new OnlineMatchClient(normalized, {
      playerId: progress.playerId,
      nickname: cleanName,
      deck: progress.activeDeck,
      level: xpInfo.level,
      handSize: progress.handSize
    });
    attachRoomClient(client);
  };

  const handleCopyCode = async () => {
    if (!createdCode) return;
    try {
      await navigator.clipboard.writeText(createdCode);
      setCopiedCode(true);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedCode(false);
      }, 1800);
    } catch {
      // Clipboard may be restricted in iframe
    }
  };

  const handleLaunchLocal = () => {
    persistProfile();
    onStartLocal(effectiveDifficulty);
  };

  const handleClose = () => {
    stopQueue();
    cancelPrivateRoom();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/78 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lobby de Duelo ARCANA"
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border-t sm:border border-[#D4A359]/40 bg-[#101520] px-5 pt-3 pb-safe sm:p-6 shadow-2xl text-[#F3EFE6]"
      >
        <div className="w-10 h-1.5 rounded-full bg-white/15 mx-auto mb-3 sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <h2 className="font-display text-xl font-bold tracking-wide text-[#F6F0E4]">
              Arena de Duelo
            </h2>
            <p className="mt-0.5 text-xs text-[#9BA3B4]">
              1v1 online no Cloudflare ou desafio tático local escalado ao seu nível
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar lobby"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9BA3B4] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Player Profile & Level Strip */}
        <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-white/10 bg-[#0B0F18] p-3">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <User className="h-4 w-4 text-[#D4A359] shrink-0" />
            <input
              type="text"
              maxLength={18}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              onBlur={persistProfile}
              placeholder="Seu nome"
              aria-label="Nome de jogador"
              className="w-full min-w-0 bg-transparent text-sm font-medium text-[#F6F0E4] placeholder:text-[#697286] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2.5 sm:border-l sm:border-white/10 sm:pl-3 shrink-0">
            <span className="font-mono text-xs font-bold text-[#F4D38B] whitespace-nowrap">
              Nv. {xpInfo.level}
            </span>
            <div className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden" aria-label={`XP ${xpInfo.current} de ${xpInfo.needed}`}>
              <div
                className="h-full bg-[#D4A359]"
                style={{ width: `${Math.min(100, Math.round((xpInfo.current / xpInfo.needed) * 100))}%` }}
              />
            </div>
            <span className="font-mono text-[10px] text-[#9BA3B4] tabular-nums whitespace-nowrap">
              {xpInfo.current}/{xpInfo.needed} XP
            </span>
          </div>
        </div>

        {/* Configured Hand Size per Turn */}
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B0F18] px-3 py-2">
          <div className="text-xs">
            <div className="font-medium text-[#E6DFD2]">Mão completada por turno</div>
            <div className="text-[10.5px] text-[#8E96A6]">Novas cartas completam a mão no início de cada turno</div>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#141A26] p-0.5 border border-white/10 shrink-0">
            {VALID_HAND_SIZES.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => onHandSizeChange(sz)}
                className={`min-h-[32px] min-w-[36px] rounded-md font-mono text-xs font-semibold transition-colors ${
                  progress.handSize === sz
                    ? 'bg-[#D4A359] text-[#0B0E14]'
                    : 'text-[#9BA3B4] hover:text-[#F3EFE6]'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        {/* Deck validity warning if invalid */}
        {!deckCheck.valid && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#F28D85]/40 bg-[#2C1414]/60 px-3 py-2 text-xs text-[#F7B1AA]">
            <span>{deckCheck.error}</span>
            <button
              type="button"
              onClick={() => {
                handleClose();
                onOpenDeckBuilder();
              }}
              className="shrink-0 underline font-semibold text-[#F6F0E4]"
            >
              Ajustar Deck
            </button>
          </div>
        )}

        {/* Incoming Challenge Banner (visible regardless of active tab) */}
        {incomingChallenge && (
          <div className="mt-3 rounded-xl border border-[#D4A359] bg-[#1E1A12] p-3.5 shadow-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Swords className="h-4 w-4 text-[#F4D38B] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#F6F0E4] truncate">
                    {incomingChallenge.fromNickname} <span className="font-mono text-xs text-[#F4D38B]">Nv. {incomingChallenge.fromLevel}</span>
                  </div>
                  <div className="text-[11px] text-[#BEB7AA]">
                    te desafiou para um duelo 1v1!
                    {incomingChallenge.handSize ? (
                      <span className="ml-1.5 font-mono text-[#F4D38B]">
                        · Mão {incomingChallenge.handSize} cartas
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-[#F4D38B] tabular-nums shrink-0">
                {Math.max(0, Math.ceil((incomingChallenge.expiresAtMs - nowTick) / 1000))}s
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleRespondChallenge(true)}
                className="min-h-[40px] flex-1 rounded-lg bg-[#D4A359] px-3 text-xs font-semibold text-[#0B0E14] hover:bg-[#E4B870]"
              >
                Aceitar Duelo
              </button>
              <button
                type="button"
                onClick={() => handleRespondChallenge(false)}
                className="min-h-[40px] rounded-lg border border-white/20 px-4 text-xs font-medium text-[#D5CEBF] hover:border-white/40"
              >
                Recusar
              </button>
            </div>
          </div>
        )}

        {/* Outgoing Challenge Banner */}
        {outgoingChallenge && !incomingChallenge && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#D4A359]/50 bg-[#141B29] px-3.5 py-2.5">
            <div className="flex items-center gap-2 min-w-0 text-xs text-[#E6DFD2]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F4D38B] shrink-0" />
              <span className="truncate">
                Aguardando <strong className="text-[#F6F0E4]">{outgoingChallenge.toNickname}</strong> ({Math.max(0, Math.ceil((outgoingChallenge.expiresAtMs - nowTick) / 1000))}s)
              </span>
            </div>
            <button
              type="button"
              onClick={handleCancelOutgoingChallenge}
              className="shrink-0 rounded-lg border border-white/15 px-3 py-1.5 text-[11px] font-medium text-[#D5CEBF] hover:border-white/35"
            >
              Cancelar
            </button>
          </div>
        )}

        {/* Mode Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-[#0B0F18] p-1 border border-white/8">
          <button
            type="button"
            onClick={() => {
              stopQueue();
              cancelPrivateRoom();
              setStatusError(null);
              setTab('online');
            }}
            className={`min-h-[42px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'online' ? 'bg-[#253044] text-[#F4D38B]' : 'text-[#9BA3B4] hover:text-[#F3EFE6]'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Online
          </button>
          <button
            type="button"
            onClick={() => {
              stopQueue();
              setStatusError(null);
              setTab('private');
            }}
            className={`min-h-[42px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'private' ? 'bg-[#253044] text-[#F4D38B]' : 'text-[#9BA3B4] hover:text-[#F3EFE6]'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Sala
          </button>
          <button
            type="button"
            onClick={() => {
              stopQueue();
              cancelPrivateRoom();
              setStatusError(null);
              setTab('local');
            }}
            className={`min-h-[42px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'local' ? 'bg-[#253044] text-[#F4D38B]' : 'text-[#9BA3B4] hover:text-[#F3EFE6]'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            Computador
          </button>
        </div>

        {/* Tab Content */}
        <div className="mt-4 pb-2">
          {tab === 'online' && (
            <div className="space-y-3">
              {/* Live Online Players List */}
              <div className="rounded-xl border border-white/10 bg-[#141B29] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#F6F0E4]">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        presenceConnected ? 'bg-[#7FE0A1]' : 'bg-[#697286]'
                      }`}
                    />
                    <span>
                      Jogadores Online {presenceConnected ? `(${totalOnline})` : ''}
                    </span>
                  </div>
                  <span className="text-[10.5px] text-[#9BA3B4]">
                    {serverOnline === false
                      ? 'Offline neste endereço'
                      : presenceConnected
                        ? 'Tempo real'
                        : 'Conectando...'}
                  </span>
                </div>

                {serverOnline === false ? (
                  <p className="text-xs text-[#E7B75F] leading-relaxed">
                    A lista de jogadores online e os desafios diretos funcionam no seu link{' '}
                    <span className="font-mono">*.workers.dev</span> da Cloudflare. Aqui, a partida inicia direto contra o Computador.
                  </p>
                ) : onlinePlayers.length === 0 ? (
                  <p className="py-2 text-center text-xs text-[#9BA3B4]">
                    Nenhum outro jogador conectado no lobby agora. Quando alguém abrir o lobby, aparecerá aqui para você desafiar.
                  </p>
                ) : (
                  <ul className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                    {onlinePlayers.map((p) => {
                      const canChallenge =
                        p.status !== 'busy' &&
                        !outgoingChallenge &&
                        !incomingChallenge &&
                        !queueing &&
                        !waitingRoom;
                      const dotClass =
                        p.status === 'available'
                          ? 'bg-[#7FE0A1]'
                          : p.status === 'queueing'
                            ? 'bg-[#E7B75F]'
                            : 'bg-[#697286]';
                      const statusLabel =
                        p.status === 'available'
                          ? 'Disponível'
                          : p.status === 'queueing'
                            ? 'Na fila'
                            : 'Ocupado';
                      return (
                        <li
                          key={p.playerId}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0C1018] px-3 py-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F6F0E4] truncate">
                                <span className="truncate">{p.nickname}</span>
                                <span className="font-mono text-[10px] text-[#F4D38B] shrink-0">
                                  Nv. {p.level}
                                </span>
                              </div>
                              <div className="text-[10px] text-[#8E96A6]">{statusLabel}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!canChallenge}
                            onClick={() => handleChallengePlayer(p)}
                            className={`min-h-[32px] shrink-0 rounded-lg px-3 text-[11px] font-semibold transition-colors ${
                              canChallenge
                                ? 'bg-[#D4A359] text-[#0B0E14] hover:bg-[#E4B870]'
                                : 'border border-white/10 bg-white/5 text-[#697286] cursor-not-allowed'
                            }`}
                          >
                            {p.status === 'busy' ? 'Em duelo' : 'Desafiar'}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {challengeNotice && (
                  <p className="rounded-lg border border-white/10 bg-[#0C1018] px-2.5 py-1.5 text-[11px] text-[#E7B75F]">
                    {challengeNotice}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#141B29] px-4 py-3 text-xs">
                <p className="text-[#BEB7AA] leading-relaxed">
                  Ou use a fila rápida: se ninguém aparecer em{' '}
                  <span className="font-mono text-[#F4D38B]">{QUEUE_TIMEOUT_SEC}s</span>, inicia contra o algoritmo local no nível{' '}
                  <span className="font-semibold text-[#F6F0E4]">
                    {BOT_DIFFICULTY_MAP[effectiveDifficulty].label}
                  </span>.
                </p>
              </div>

              {queueing || waitingRoom ? (
                <div className="rounded-xl border border-[#D4A359]/40 bg-[#141B29] p-4 text-center space-y-3">
                  <div className="flex items-center justify-center gap-2 text-sm font-semibold text-[#F4D38B]">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {waitingRoom
                        ? 'Oponente encontrado! Conectando à arena...'
                        : `Buscando jogador… ${secondsWaited}s / ${QUEUE_TIMEOUT_SEC}s`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#D4A359] transition-all duration-700"
                      style={{ width: `${Math.min(100, Math.round((secondsWaited / QUEUE_TIMEOUT_SEC) * 100))}%` }}
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        stopQueue();
                        cancelPrivateRoom();
                        handleLaunchLocal();
                      }}
                      className="min-h-[44px] flex-1 rounded-xl bg-[#D4A359] px-4 text-xs font-semibold text-[#0B0E14] hover:bg-[#E4B870]"
                    >
                      Jogar agora vs Computador
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        stopQueue();
                        cancelPrivateRoom();
                      }}
                      className="min-h-[44px] rounded-xl border border-white/15 px-4 text-xs font-medium text-[#D5CEBF] hover:border-white/30"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleFindOpponent}
                    className="min-h-[48px] w-full flex items-center justify-center gap-2 rounded-xl bg-[#D4A359] px-5 text-sm font-semibold text-[#0B0E14] hover:bg-[#E4B870] active:scale-[0.99]"
                  >
                    <Swords className="h-4 w-4" />
                    Buscar Oponente (Fila Rápida)
                  </button>
                  <button
                    type="button"
                    onClick={handleLaunchLocal}
                    className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#151C2A] px-4 text-xs font-medium text-[#D8D1C3] hover:border-[#D4A359]/60"
                  >
                    Jogar agora vs Computador ({BOT_DIFFICULTY_MAP[effectiveDifficulty].label})
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'private' && (
            <div className="space-y-3">
              {waitingRoom && createdCode ? (
                <div className="rounded-xl border border-[#D4A359]/45 bg-[#141B29] p-4 text-center space-y-3">
                  <p className="text-xs text-[#9BA3B4]">Compartilhe este código com seu oponente:</p>
                  <div className="flex items-center justify-center gap-2">
                    <span className="font-mono text-2xl font-bold tracking-[0.22em] text-[#F4D38B]">
                      {createdCode}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      aria-label="Copiar código da sala"
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0C1018] text-[#D8D1C3] hover:border-[#D4A359]"
                    >
                      {copiedCode ? <Check className="h-4 w-4 text-[#7FE0A1]" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                  <div className="flex items-center justify-center gap-2 text-xs text-[#BEB7AA]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A359]" />
                    <span>Aguardando oponente entrar...</span>
                  </div>
                  <button
                    type="button"
                    onClick={cancelPrivateRoom}
                    className="min-h-[42px] w-full rounded-xl border border-white/15 text-xs font-medium text-[#D5CEBF] hover:border-white/30"
                  >
                    Cancelar Sala
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleCreatePrivateRoom}
                    className="min-h-[48px] w-full rounded-xl bg-[#D4A359] px-5 text-sm font-semibold text-[#0B0E14] hover:bg-[#E4B870]"
                  >
                    Criar Sala Privada
                  </button>

                  <div className="rounded-xl border border-white/10 bg-[#141B29] p-3.5 space-y-2.5">
                    <label htmlFor="join-room-code" className="block text-xs font-medium text-[#BEB7AA]">
                      Entrar com Código
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="join-room-code"
                        type="text"
                        maxLength={8}
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        placeholder="EX: K7M2P9"
                        className="min-h-[44px] flex-1 rounded-lg border border-white/15 bg-[#0C1018] px-3 font-mono text-sm tracking-[0.16em] uppercase text-[#F6F0E4] placeholder:text-[#5F687B] focus:border-[#D4A359] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleJoinPrivateRoom}
                        className="min-h-[44px] rounded-lg border border-[#D4A359]/50 bg-[#1E2738] px-4 text-xs font-semibold text-[#F4D38B] hover:bg-[#273248]"
                      >
                        Entrar
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'local' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setDifficultySetting('auto')}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    difficultySetting === 'auto'
                      ? 'border-[#D4A359] bg-[#D4A359]/12'
                      : 'border-white/10 bg-[#141B29] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#F6F0E4]">
                      Automático · Nv. {xpInfo.level}
                    </span>
                    <span className="font-mono text-xs text-[#F4D38B]">
                      {BOT_DIFFICULTY_MAP[autoDifficulty].label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#9BA3B4]">
                    Ajusta o algoritmo interno automaticamente conforme você sobe de nível.
                  </p>
                </button>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {BOT_DIFFICULTY_LIST.map((tier) => {
                    const selected = difficultySetting === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => setDifficultySetting(tier.id)}
                        className={`rounded-xl border p-2.5 text-left transition-colors ${
                          selected
                            ? 'border-[#D4A359] bg-[#D4A359]/12'
                            : 'border-white/10 bg-[#141B29] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-[#F6F0E4]">{tier.label}</span>
                          <span className="font-mono text-[10px] text-[#9BA3B4]">{tier.levelRange}</span>
                        </div>
                        <p className="mt-1 text-[10.5px] leading-snug text-[#9BA3B4]">
                          {tier.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={handleLaunchLocal}
                className="min-h-[48px] w-full rounded-xl bg-[#D4A359] px-5 text-sm font-semibold text-[#0B0E14] hover:bg-[#E4B870]"
              >
                Iniciar Partida Local ({BOT_DIFFICULTY_MAP[effectiveDifficulty].label})
              </button>
            </div>
          )}

          {statusError && (
            <p className="mt-3 rounded-lg border border-[#F28D85]/35 bg-[#2C1414]/60 px-3 py-2 text-xs text-[#F7B1AA]">
              {statusError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
