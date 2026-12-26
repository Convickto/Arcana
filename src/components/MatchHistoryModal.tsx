import { useEffect, useState } from 'react';
import { Cloud, CloudOff, History, LogIn, LogOut, ShieldCheck, Trophy, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { fetchRecentMatchesFromCloud, type CloudMatchRecord } from '../game/cloudSync';
import { BOT_DIFFICULTY_MAP } from '../shared/protocol';
import type { PersistentProgress } from '../game/persistence';

interface MatchHistoryModalProps {
  user: User | null;
  progress: PersistentProgress;
  syncing: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onClose: () => void;
}

function formatDatePt(ms: number): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function MatchHistoryModal({
  user,
  progress,
  syncing,
  authError,
  onSignIn,
  onSignOut,
  onClose
}: MatchHistoryModalProps) {
  const [matches, setMatches] = useState<CloudMatchRecord[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setMatches([]);
      setLoadError(null);
      return;
    }
    let active = true;
    setLoadingMatches(true);
    setLoadError(null);
    void fetchRecentMatchesFromCloud(user.uid)
      .then((list) => {
        if (active) setMatches(list);
      })
      .catch(() => {
        if (active) setLoadError('Não foi possível carregar o histórico agora.');
      })
      .finally(() => {
        if (active) setLoadingMatches(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const winRate =
    progress.matchesPlayed > 0
      ? Math.round((progress.matchesWon / progress.matchesPlayed) * 100)
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/78 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Conta na Nuvem e Histórico de Partidas"
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border-t sm:border border-[#D4A359]/40 bg-[#101520] px-5 pt-3 pb-safe sm:p-6 shadow-2xl text-[#F3EFE6]"
      >
        <div className="w-10 h-1.5 rounded-full bg-white/15 mx-auto mb-3 sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <h2 className="font-display text-xl font-bold tracking-wide text-[#F6F0E4] flex items-center gap-2">
              <History className="h-5 w-5 text-[#D4A359]" />
              Progresso & Histórico
            </h2>
            <p className="mt-0.5 text-xs text-[#9BA3B4]">
              Salve seu deck, cartas descobertas e partidas na nuvem com Firebase
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar histórico"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9BA3B4] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Account Strip */}
        <div className="mt-4 rounded-xl border border-white/10 bg-[#0B0F18] p-3.5 space-y-3">
          {user ? (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2.5">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName ?? 'Jogador'}
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-full border border-[#D4A359]/45 object-cover shrink-0"
                  />
                ) : (
                  <div className="h-9 w-9 rounded-full border border-[#D4A359]/45 bg-[#1B2333] flex items-center justify-center shrink-0">
                    <Cloud className="h-4 w-4 text-[#D4A359]" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[#F6F0E4]">
                    {user.displayName ?? progress.nickname}
                  </div>
                  <div className="truncate text-[11px] text-[#7FE0A1] flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3 shrink-0" />
                    {syncing ? 'Sincronizando com a nuvem...' : 'Salvo na nuvem (Firebase)'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[38px] shrink-0 rounded-lg border border-white/15 bg-[#141A26] px-3 text-xs font-medium text-[#D8D1C3] hover:border-white/35 flex items-center gap-1.5"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sair
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs text-[#BEB7AA]">
                <CloudOff className="h-4 w-4 text-[#E7B75F] shrink-0" />
                <span>
                  Você está jogando no modo local (salvo só neste navegador). Entre com Google para sincronizar entre dispositivos.
                </span>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="min-h-[44px] w-full rounded-xl bg-[#D4A359] px-4 text-sm font-semibold text-[#0B0E14] hover:bg-[#E4B870] flex items-center justify-center gap-2"
              >
                <LogIn className="h-4 w-4" />
                Entrar com Google
              </button>
            </div>
          )}

          {authError && (
            <p className="text-xs text-[#F7B1AA] rounded-lg border border-[#F28D85]/35 bg-[#2C1414]/60 px-3 py-2">
              {authError}
            </p>
          )}
        </div>

        {/* Summary Metrics */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-white/8 bg-[#141B29] p-2.5">
            <div className="font-mono text-lg font-bold text-[#F6F0E4] tabular-nums">
              {progress.matchesPlayed}
            </div>
            <div className="text-[10.5px] text-[#9BA3B4]">Partidas</div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#141B29] p-2.5">
            <div className="font-mono text-lg font-bold text-[#7FE0A1] tabular-nums">
              {winRate}%
            </div>
            <div className="text-[10.5px] text-[#9BA3B4]">Vitórias ({progress.matchesWon})</div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#141B29] p-2.5">
            <div className="font-mono text-lg font-bold text-[#F4D38B] tabular-nums">
              {progress.totalEvolutions}
            </div>
            <div className="text-[10.5px] text-[#9BA3B4]">Evoluções</div>
          </div>
        </div>

        {/* Recent Matches List */}
        <div className="mt-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9BA3B4]">
            Últimas Partidas na Nuvem
          </h3>

          {!user ? (
            <div className="rounded-xl border border-white/8 bg-[#0B0F18] p-4 text-center text-xs text-[#8E96A6]">
              Faça login com Google acima para salvar e consultar seu histórico completo.
            </div>
          ) : loadingMatches ? (
            <div className="rounded-xl border border-white/8 bg-[#0B0F18] p-4 text-center text-xs text-[#BEB7AA]">
              Carregando partidas...
            </div>
          ) : loadError ? (
            <div className="rounded-xl border border-[#F28D85]/35 bg-[#2C1414]/60 p-3 text-xs text-[#F7B1AA]">
              {loadError}
            </div>
          ) : matches.length === 0 ? (
            <div className="rounded-xl border border-white/8 bg-[#0B0F18] p-4 text-center text-xs text-[#8E96A6]">
              Nenhuma partida registrada na nuvem ainda. Termine um duelo para vê-la aqui!
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {matches.map((m) => {
                const won = m.result === 'victory';
                const diffLabel =
                  m.difficulty === 'online'
                    ? '1v1 Online'
                    : BOT_DIFFICULTY_MAP[m.difficulty]?.label ?? m.difficulty;
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#141B29] px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <Trophy
                          className={`h-3.5 w-3.5 shrink-0 ${
                            won ? 'text-[#7FE0A1]' : 'text-[#F28D85]'
                          }`}
                        />
                        <span className={won ? 'text-[#7FE0A1]' : 'text-[#F28D85]'}>
                          {won ? 'Vitória' : 'Derrota'}
                        </span>
                        <span className="text-[#8E96A6]">·</span>
                        <span className="truncate text-[#F6F0E4]">{m.opponentName}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#9BA3B4] tabular-nums">
                        {diffLabel} · {m.turns}t · Núcleo {m.playerCoreHp}×{m.opponentCoreHp} · {m.evolutions} evo
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-semibold text-[#F4D38B] tabular-nums">
                        +{m.xpGained} XP
                      </div>
                      <div className="text-[10px] text-[#8E96A6]">
                        {formatDatePt(m.createdAtMs)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
