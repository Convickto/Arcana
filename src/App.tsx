import { useCallback, useEffect, useState } from 'react';
import { BookOpen, FlaskConical, Layers, Library } from 'lucide-react';
import { CARD_CATALOG } from './data/cards';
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
import type { OnlineMatchClient } from './game/onlineClient';
import { TitleScreen, type AppScreen } from './components/TitleScreen';
import { MatchLobbyModal } from './components/MatchLobbyModal';
import { ArenaView } from './components/ArenaView';
import { AnalysisView } from './components/AnalysisView';
import { SimulatorView } from './components/SimulatorView';
import { EncyclopediaView } from './components/EncyclopediaView';
import { DeckBuilderView } from './components/DeckBuilderView';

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
  const [matchConfig, setMatchConfig] = useState<MatchConfig | null>(null);

  const playerLevel = getPlayerLevel(progress);

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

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

  const handleMatchProgress = useCallback((discoveredIds: string[], won: boolean, evolutions: number) => {
    setProgress((prev) => {
      const merged = Array.from(new Set([...prev.discoveredIds, ...discoveredIds]));
      const xpGain = (won ? 100 : 40) + evolutions * 15;
      return {
        ...prev,
        xp: prev.xp + xpGain,
        discoveredIds: merged,
        matchesPlayed: prev.matchesPlayed + 1,
        matchesWon: prev.matchesWon + (won ? 1 : 0),
        totalEvolutions: prev.totalEvolutions + evolutions
      };
    });
  }, []);

  const handleUnlockAll = useCallback(() => {
    setProgress((prev) => ({
      ...prev,
      discoveredIds: CARD_CATALOG.map((c) => c.id)
    }));
  }, []);

  const handleSaveDeck = useCallback((activeDeck: string[], deckRuleSize: 30 | 36, aiDeckType: 'control' | 'aggro') => {
    setProgress((prev) => ({ ...prev, activeDeck, deckRuleSize, aiDeckType }));
  }, []);

  const handleUpdateProfile = useCallback((nickname: string, difficultySetting: DifficultySetting) => {
    setProgress((prev) => ({ ...prev, nickname, difficultySetting }));
  }, []);

  const handleUpdateAnimationSpeed = useCallback((animationSpeed: AnimationSpeed) => {
    setProgress((prev) => ({ ...prev, animationSpeed }));
  }, []);

  const handleUpdateHandSize = useCallback((handSize: HandSizeOption) => {
    setProgress((prev) => ({ ...prev, handSize }));
  }, []);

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
    <div className="min-h-[100dvh] bg-[#0B0E14] text-[#F3EFE6] flex flex-col">
      {/* Compact mobile top app bar (< md) + clean 3-zone desktop header (md+) */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-white/10 bg-[#0C1018]/95 backdrop-blur-md px-4 sm:px-6 h-[54px] pt-safe">
        <button
          type="button"
          onClick={() => setScreen('title')}
          className="font-display text-base sm:text-lg font-bold tracking-[0.18em] text-[#F6F0E4] whitespace-nowrap shrink-0 min-h-[44px] flex items-center hover:text-[#F4D38B] transition-colors"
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

        <button
          type="button"
          onClick={() => startLocalMatch()}
          className="rounded-md bg-[#D4A359] px-3.5 sm:px-4 h-9 sm:py-2 text-xs font-semibold text-[#0B0E14] hover:bg-[#E4B870] transition-colors whitespace-nowrap shrink-0"
        >
          Jogar
        </button>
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

      {/* Fixed Bottom Tab Bar for Mobile Thumb Navigation (<= 15% cap with compact top header) */}
      <nav
        aria-label="Navegação principal"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-4 border-t border-white/10 bg-[#0C1018]/96 backdrop-blur-md pb-safe"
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
    </div>
  );
}
