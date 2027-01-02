import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { BookOpen, Cloud, FlaskConical, History, Layers, Library } from 'lucide-react';
import { CARD_CATALOG } from './data/cards';
import { auth } from './firebase';
import {
  loadOrSyncCloudProfile,
  recordMatchAndProgressToCloud,
  saveDeckToCloud,
  saveDiscoveredCardsToCloud,
  saveProfilePreferencesToCloud,
  signInWithGoogleCloud,
  signOutFromCloud,
  type MatchSummaryInput
} from './game/cloudSync';
import {
  getPlayerLevel,
  loadProgress,
  saveProgress,
  type AnimationSpeed,
  type PersistentProgress
} from './game/persistence';
import { arcanaAudio } from './game/audio';
import {
  resolveEffectiveDifficulty,
  type BotDifficulty,
  type DifficultySetting,
  type FilteredGameView,
  type HandSizeOption
} from './shared/protocol';
import { APP_VERSION } from './shared/version';
import type { OnlineMatchClient } from './game/onlineClient';
import { TitleScreen, type AppScreen } from './components/TitleScreen';
import { MatchLobbyModal } from './components/MatchLobbyModal';
import { MatchHistoryModal } from './components/MatchHistoryModal';
import { ArenaView } from './components/ArenaView';
import { AnalysisView } from './components/AnalysisView';
import { SimulatorView } from './components/SimulatorView';
import { EncyclopediaView } from './components/EncyclopediaView';
import { DeckBuilderView } from './components/DeckBuilderView';
import { OfflineIndicator } from './components/OfflineIndicator';

type MatchConfig =
  | { mode: 'local'; difficulty: BotDifficulty; initialNotice?: string }
  | { mode: 'online'; client: OnlineMatchClient; initialView: FilteredGameView };

const NAV_ITEMS: Array<{
  id: Exclude<AppScreen, 'title' | 'arena'>;
  label: string;
  shortLabel: string;
  icon: typeof BookOpen;
}> = [
  { id: 'analysis', label: 'Análise GDD', shortLabel: 'GDD', icon: BookOpen },
  { id: 'simulator', label: 'Simulador', shortLabel: 'Simular', icon: FlaskConical },
  { id: 'encyclopedia', label: 'Enciclopédia', shortLabel: 'Cartas', icon: Library },
  { id: 'deckbuilder', label: 'Deck Builder', shortLabel: 'Deck', icon: Layers }
];

export default function App() {
  const [screen, setScreen] = useState<AppScreen>(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('autostart=1')) {
      return 'arena';
    }
    return 'title';
  });

  const [progress, setProgress] = useState<PersistentProgress>(() => loadProgress());
  const [lobbyOpen, setLobbyOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [matchConfig, setMatchConfig] = useState<MatchConfig | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const progressRef = useRef<PersistentProgress>(progress);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  const playerLevel = getPlayerLevel(progress);

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  // Listen to Firebase Auth state & sync player profile on sign-in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) return;
      setCloudSyncing(true);
      setAuthError(null);
      void loadOrSyncCloudProfile(user.uid, progressRef.current)
        .then((merged) => {
          setProgress(merged);
        })
        .catch(() => {
          setAuthError('Não foi possível sincronizar agora; seus dados seguem salvos localmente.');
        })
        .finally(() => {
          setCloudSyncing(false);
        });
    });
    return unsubscribe;
  }, []);

  const handleSignIn = useCallback(async () => {
    setAuthError(null);
    setCloudSyncing(true);
    try {
      await signInWithGoogleCloud();
    } catch {
      setAuthError('Login cancelado ou bloqueado pelo navegador. Tente novamente.');
      setCloudSyncing(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthError(null);
    try {
      await signOutFromCloud();
    } catch {
      setAuthError('Não foi possível sair da conta agora.');
    }
  }, []);

  // Unlock procedural Web Audio & BGM loop cleanly on first user gesture
  useEffect(() => {
    const unlock = () => {
      arcanaAudio.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    if (screen === 'title') {
      document.body.dataset.state = 'title';
      arcanaAudio.startBgm('portal');
    } else if (screen === 'arena') {
      arcanaAudio.startBgm('arena');
    } else {
      document.body.dataset.state = screen;
      arcanaAudio.startBgm('portal');
    }
  }, [screen]);

  const handleMatchProgress = useCallback(
    (
      discoveredIds: string[],
      won: boolean,
      evolutions: number,
      summary?: Omit<MatchSummaryInput, 'xpGained'>
    ) => {
      const xpGain = (won ? 100 : 40) + evolutions * 15;
      const prev = progressRef.current;
      const merged = Array.from(new Set([...prev.discoveredIds, ...discoveredIds]));
      const next: PersistentProgress = {
        ...prev,
        xp: prev.xp + xpGain,
        discoveredIds: merged,
        matchesPlayed: prev.matchesPlayed + 1,
        matchesWon: prev.matchesWon + (won ? 1 : 0),
        totalEvolutions: prev.totalEvolutions + evolutions
      };
      setProgress(next);

      if (authReady && authUser && summary) {
        setCloudSyncing(true);
        void recordMatchAndProgressToCloud(authUser.uid, next, {
          ...summary,
          xpGained: xpGain
        })
          .catch(() => {
            // Local progress already saved; error logged in handleFirestoreError
          })
          .finally(() => setCloudSyncing(false));
      }
    },
    [authReady, authUser]
  );

  const handleUnlockAll = useCallback(() => {
    const allIds = CARD_CATALOG.map((c) => c.id);
    setProgress((prev) => ({
      ...prev,
      discoveredIds: allIds
    }));
    if (authReady && authUser) {
      void saveDiscoveredCardsToCloud(authUser.uid, allIds).catch(() => {});
    }
  }, [authReady, authUser]);

  const handleSaveDeck = useCallback(
    (activeDeck: string[], deckRuleSize: 30 | 36, aiDeckType: 'control' | 'aggro') => {
      setProgress((prev) => ({ ...prev, activeDeck, deckRuleSize, aiDeckType }));
      if (authReady && authUser) {
        void saveDeckToCloud(authUser.uid, { activeDeck, deckRuleSize, aiDeckType }).catch(() => {});
      }
    },
    [authReady, authUser]
  );

  const handleUpdateProfile = useCallback(
    (nickname: string, difficultySetting: DifficultySetting) => {
      const prev = progressRef.current;
      setProgress((p) => ({ ...p, nickname, difficultySetting }));
      if (authReady && authUser) {
        void saveProfilePreferencesToCloud(authUser.uid, {
          nickname,
          difficultySetting,
          animationSpeed: prev.animationSpeed,
          handSize: prev.handSize
        }).catch(() => {});
      }
    },
    [authReady, authUser]
  );

  const handleUpdateAnimationSpeed = useCallback(
    (animationSpeed: AnimationSpeed) => {
      const prev = progressRef.current;
      setProgress((p) => ({ ...p, animationSpeed }));
      if (authReady && authUser) {
        void saveProfilePreferencesToCloud(authUser.uid, {
          nickname: prev.nickname,
          difficultySetting: prev.difficultySetting,
          animationSpeed,
          handSize: prev.handSize
        }).catch(() => {});
      }
    },
    [authReady, authUser]
  );

  const handleUpdateHandSize = useCallback(
    (handSize: HandSizeOption) => {
      const prev = progressRef.current;
      setProgress((p) => ({ ...p, handSize }));
      if (authReady && authUser) {
        void saveProfilePreferencesToCloud(authUser.uid, {
          nickname: prev.nickname,
          difficultySetting: prev.difficultySetting,
          animationSpeed: prev.animationSpeed,
          handSize
        }).catch(() => {});
      }
    },
    [authReady, authUser]
  );

  const startLocalMatch = useCallback(
    (difficulty?: BotDifficulty, initialNotice?: string) => {
      const resolved = difficulty ?? resolveEffectiveDifficulty(progress.difficultySetting, playerLevel);
      setLobbyOpen(false);
      setMatchConfig({ mode: 'local', difficulty: resolved, initialNotice });
      setScreen('arena');
    },
    [progress.difficultySetting, playerLevel]
  );

  const startOnlineMatch = useCallback((client: OnlineMatchClient, initialView: FilteredGameView) => {
    setLobbyOpen(false);
    setMatchConfig({ mode: 'online', client, initialView });
    setScreen('arena');
  }, []);

  const exitArenaToTitle = useCallback(() => {
    setMatchConfig((prev) => {
      if (prev?.mode === 'online') prev.client.dispose();
      return null;
    });
    setScreen('title');
  }, []);

  if (screen === 'title') {
    return (
      <>
        <TitleScreen
          discoveredCount={progress.discoveredIds.length}
          matchesWon={progress.matchesWon}
          playerLevel={playerLevel}
          handSize={progress.handSize}
          isCloudSignedIn={Boolean(authUser)}
          onOpenHistory={() => setHistoryOpen(true)}
          onHandSizeChange={handleUpdateHandSize}
          onOpenLobby={() => setLobbyOpen(true)}
          onStartLocal={() => startLocalMatch()}
          onNavigate={setScreen}
        />
        {lobbyOpen && (
          <MatchLobbyModal
            progress={progress}
            onUpdateProfile={handleUpdateProfile}
            onHandSizeChange={handleUpdateHandSize}
            onStartLocal={startLocalMatch}
            onStartOnline={startOnlineMatch}
            onClose={() => setLobbyOpen(false)}
            onOpenDeckBuilder={() => setScreen('deckbuilder')}
          />
        )}
        {historyOpen && (
          <MatchHistoryModal
            user={authUser}
            progress={progress}
            syncing={cloudSyncing}
            authError={authError}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            onClose={() => setHistoryOpen(false)}
          />
        )}
      </>
    );
  }

  if (screen === 'arena') {
    const activeDifficulty =
      matchConfig?.mode === 'local'
        ? matchConfig.difficulty
        : resolveEffectiveDifficulty(progress.difficultySetting, playerLevel);

    return (
      <ArenaView
        playerDeck={progress.activeDeck}
        aiDeckType={progress.aiDeckType}
        mode={matchConfig?.mode === 'online' ? 'online' : 'local'}
        localDifficulty={activeDifficulty}
        handSize={progress.handSize}
        onHandSizeChange={handleUpdateHandSize}
        initialNotice={matchConfig?.mode === 'local' ? matchConfig.initialNotice : undefined}
        onlineClient={matchConfig?.mode === 'online' ? matchConfig.client : undefined}
        initialOnlineView={matchConfig?.mode === 'online' ? matchConfig.initialView : undefined}
        animationSpeed={progress.animationSpeed}
        onAnimationSpeedChange={handleUpdateAnimationSpeed}
        onExitToTitle={exitArenaToTitle}
        onProgressUpdate={handleMatchProgress}
      />
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === screen);

  return (
    <div className="min-h-[100dvh] bg-[#090B10] text-[#F5EFE3] flex flex-col">
      {/* Compact mobile top app bar (< md) + clean 3-zone forged obsidian-brass desktop header (md+) */}
      <header className="arcana-hud-rail sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#D8A756]/28 px-4 sm:px-6 h-[56px] pt-safe">
        <button
          type="button"
          onClick={() => setScreen('title')}
          className="font-display text-base sm:text-lg font-extrabold tracking-[0.2em] text-[#F8F0DC] whitespace-nowrap shrink-0 min-h-[44px] flex items-center hover:text-[#F6D68B] transition-colors"
        >
          ARCANA
        </button>

        {/* Mobile current page title */}
        <span className="md:hidden truncate text-xs font-medium text-[#BEB7AA]">
          {activeNav?.label}
        </span>

        {/* Desktop navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#B8B0A0]">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScreen(item.id)}
              className={`whitespace-nowrap shrink-0 transition-colors underline-offset-8 ${
                screen === item.id
                  ? 'text-[#F6F0E4] underline decoration-[#D4A359] decoration-2'
                  : 'hover:text-[#F6F0E4]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            aria-label={authUser ? 'Conta sincronizada e histórico' : 'Entrar com Google e histórico'}
            className="arcana-iron-btn flex h-9 w-9 items-center justify-center rounded-md border border-[#D8B474]/30 text-[#E6DAC2] hover:border-[#E7BE70] hover:text-[#FFE3A0] transition-colors"
          >
            {authUser ? <Cloud className="h-4 w-4 text-[#7FE0A1]" /> : <History className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => startLocalMatch()}
            className="arcana-brass-cta rounded-md border border-[#FFE4A0]/70 px-4 h-9 font-display text-xs font-bold tracking-[0.06em] transition-transform active:scale-[0.97] whitespace-nowrap shrink-0"
          >
            Jogar
          </button>
        </div>
      </header>

      <main className="flex-1 pb-28 md:pb-10">
        {screen === 'analysis' && <AnalysisView />}
        {screen === 'simulator' && <SimulatorView />}
        {screen === 'encyclopedia' && (
          <EncyclopediaView discoveredIds={progress.discoveredIds} onUnlockAll={handleUnlockAll} />
        )}
        {screen === 'deckbuilder' && (
          <DeckBuilderView
            activeDeck={progress.activeDeck}
            deckRuleSize={progress.deckRuleSize}
            aiDeckType={progress.aiDeckType}
            onSaveDeck={handleSaveDeck}
            onPlayWithDeck={() => startLocalMatch()}
          />
        )}
      </main>

      <footer className="hidden md:block pb-5 text-center font-mono text-[11px] text-[#788092] tabular-nums">
        ARCANA v{APP_VERSION}
      </footer>

      {/* Fixed Bottom Tab Bar for Mobile Thumb Navigation (<= 15% cap with compact top header) */}
      <nav
        aria-label="Navegação principal"
        className="arcana-dock-rail md:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-4 border-t border-[#D8A756]/32 pb-safe"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = screen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setScreen(item.id)}
              className={`min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-[#F4D38B]' : 'text-[#8E96A6]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {historyOpen && (
        <MatchHistoryModal
          user={authUser}
          progress={progress}
          syncing={cloudSyncing}
          authError={authError}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onClose={() => setHistoryOpen(false)}
        />
      )}
      <OfflineIndicator />
    </div>
  );
}
