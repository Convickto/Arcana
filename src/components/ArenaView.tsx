import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronRight,
  Heart,
  Layers,
  Lock,
  Pause,
  RefreshCw,
  ScrollText,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn
} from 'lucide-react';
import {
  AI_DECK_IGNIS_AGGRO_30,
  AI_DECK_NYMPHA_CONTROL_30,
  CARD_CATALOG,
  CARD_MAP,
  type CardDef
} from '../data/cards';
import { ELEMENTS, type ElementId } from '../data/elements';
import {
  castSpell,
  computeNextAiAction,
  createInitialGameState,
  createPlayerView,
  discardCardFromHand,
  endTurn,
  equipRelic,
  evolveCreature,
  getCreatureAttack,
  getCreatureCurrentDef,
  getCreatureMaxDef,
  isCreatureDefeated,
  mapEventForSeat,
  pickBestDiscardOptionForAi,
  resolveAttack,
  resolveDiscardPick,
  summonCreature,
  swapCardInHand,
  type BoardCreature,
  type ChainHit,
  type GameState,
  type Side
} from '../game/engine';
import {
  CALLOUT_READ_TIMING,
  buildAttackSequence,
  buildContinuousFlightTimeline,
  getEnemyEffectRevealMs,
  getSpellEffectSummary,
  matchEnemyEffectCard,
  type AttackImpactStep,
  type FlightTargetSpec,
  type RectLike
} from '../game/combatChoreography';
import {
  getAttackPreview,
  getCardPreviewOnCreature,
  getEffectiveAtk,
  getRelicEffectSummary,
  matchAttackVideoCard,
  type CalloutTone,
  type FloatingPopup
} from '../game/combatPreview';
import {
  BOT_DIFFICULTY_MAP,
  DEFAULT_HAND_SIZE,
  HIDDEN_CARD_ID,
  VALID_HAND_SIZES,
  type BotDifficulty,
  type FilteredBoardCreature,
  type FilteredGameView,
  type FilteredLogEvent,
  type HandSizeOption
} from '../shared/protocol';
import type { OnlineMatchClient } from '../game/onlineClient';
import { arcanaAudio } from '../game/audio';
import { triggerHaptic } from '../game/haptics';
import type { AnimationSpeed } from '../game/persistence';
import type { MatchSummaryInput } from '../game/cloudSyncModel';
import { collectMatchVideoPaths, preloadVideoUrls } from '../game/videoPreload';
import {
  getEvolutionPlaybackConfig,
  resolveEvolutionFromEvent,
  resolveEvolutionVideo,
  type EvolutionVideoSpec
} from '../game/evolutionVideo';
import { ArenaInfoModal, type ArenaInfoTab } from './ArenaInfoModal';
import { BgmVolumeControl } from './BgmVolumeControl';
import { CardBack } from './CardBack';
import { CardSpotlight } from './CardSpotlight';
import { CardView } from './CardView';
import { CutInCardOverlay, type CutInOverlayData, type CutInPreviewMeta } from './CutInCardOverlay';
import { DiscardPickModal } from './DiscardPickModal';
import { ParticleCanvas, type ParticleCanvasHandle } from './ParticleCanvas';
import { RunicSlot } from './RunicSlot';
import { SanctuaryBackdrop } from './SanctuaryBackdrop';

interface ArenaViewProps {
  playerDeck: string[];
  aiDeckType: 'control' | 'aggro';
  mode?: 'local' | 'online';
  localDifficulty?: BotDifficulty;
  handSize?: HandSizeOption;
  onHandSizeChange?: (handSize: HandSizeOption) => void;
  initialNotice?: string;
  onlineClient?: OnlineMatchClient;
  initialOnlineView?: FilteredGameView;
  animationSpeed?: AnimationSpeed;
  onAnimationSpeedChange?: (speed: AnimationSpeed) => void;
  onExitToTitle: () => void;
  onProgressUpdate: (
    discoveredIds: string[],
    won: boolean,
    evolutions: number,
    summary?: Omit<MatchSummaryInput, 'xpGained'>
  ) => void;
}

type PopupTone = CalloutTone | 'dmg_in' | 'dmg_out' | 'heal_in' | 'heal_out';

type LocalFloatingPopup = Omit<FloatingPopup, 'tone'> & {
  tone: PopupTone;
};

interface FlyingCardState {
  sourceKey: string;
  card: CardDef;
  effectiveAttack: number;
  currentDef: number;
  maxDef: number;
  relicCount: number;
  isAttackBuffed: boolean;
  isDefBuffed: boolean;
  isEvolved: boolean;
  hasShieldReady: boolean;
  rect: RectLike;
  accentColor: string;
}

interface ImpactRingState {
  id: number;
  x: number;
  y: number;
  color: string;
  heavy: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scheduleChoreoTimer(
  ms: number,
  timersRef: React.MutableRefObject<number[]>,
  cb: () => void
): number {
  const id = window.setTimeout(() => {
    timersRef.current = timersRef.current.filter((t) => t !== id);
    cb();
  }, Math.max(0, ms));
  timersRef.current.push(id);
  return id;
}

function runContinuousWaapi(
  el: HTMLElement | null,
  keyframes: Keyframe[],
  durationMs: number,
  activeAnimRef: React.MutableRefObject<Animation | null>,
  timersRef: React.MutableRefObject<number[]>
): Promise<void> {
  if (!el || typeof el.animate !== 'function' || keyframes.length === 0 || durationMs <= 0) {
    return Promise.resolve();
  }
  if (activeAnimRef.current) {
    try {
      activeAnimRef.current.cancel();
    } catch {
      // ignore cancel errors
    }
    activeAnimRef.current = null;
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    try {
      const anim = el.animate(keyframes, {
        duration: durationMs,
        easing: 'linear',
        fill: 'forwards'
      });
      activeAnimRef.current = anim;
      anim.onfinish = () => {
        if (activeAnimRef.current === anim) activeAnimRef.current = null;
        finish();
      };
      anim.oncancel = () => {
        if (activeAnimRef.current === anim) activeAnimRef.current = null;
        finish();
      };
      // Safety net in case background tab suspends WAAPI callbacks
      scheduleChoreoTimer(durationMs + 90, timersRef, () => {
        if (activeAnimRef.current === anim) activeAnimRef.current = null;
        finish();
      });
    } catch {
      finish();
    }
  });
}

const POPUP_TONE_CLASS: Record<PopupTone, string> = {
  damage: 'border-[#F2746B]/80 bg-[#2A1014]/96 text-[#FFD1CC]',
  dmg_in: 'border-[#FF6B6B]/85 bg-[#2E0F13]/96 text-[#FFD0CC]',
  dmg_out: 'border-[#93E5FF]/85 bg-[#0D1E2B]/96 text-[#EFFAFF]',
  destroy: 'border-[#FF8A80]/90 bg-[#3B1014]/96 text-[#FFE4E1]',
  buff: 'border-[#7FE0A1]/75 bg-[#0E241C]/96 text-[#C3F8D6]',
  heal: 'border-[#5EE6A0]/80 bg-[#0D291E]/96 text-[#C8FBE0]',
  heal_in: 'border-[#5EE6A0]/80 bg-[#0D291E]/96 text-[#C8FBE0]',
  heal_out: 'border-[#F6D06B]/80 bg-[#2A220D]/96 text-[#FFF1C2]',
  evolve: 'border-[#F4D38B]/80 bg-[#2A210F]/96 text-[#FFE9B8]',
  relic: 'border-[#E7B75F]/75 bg-[#261D0F]/96 text-[#FBE0A3]',
  spell: 'border-[#89CDE2]/75 bg-[#0F212E]/96 text-[#C8EEFF]',
  shield: 'border-[#7AD7F0]/85 bg-[#0D2130]/96 text-[#C2ECFF]',
  summon: 'border-[#D4A359]/70 bg-[#191612]/96 text-[#F4D38B]'
};

const LOG_KIND_META: Record<string, { label: string; colorClass: string }> = {
  attack: { label: 'ATQ', colorClass: 'text-[#93E5FF] border-[#93E5FF]/35 bg-[#0D2130]' },
  damage: { label: 'DANO', colorClass: 'text-[#FF8A80] border-[#FF8A80]/35 bg-[#2B1216]' },
  destroy: { label: 'ABATE', colorClass: 'text-[#FF8A80] border-[#FF8A80]/45 bg-[#361116]' },
  heal: { label: 'CURA', colorClass: 'text-[#5EE6A0] border-[#5EE6A0]/35 bg-[#0E281E]' },
  buff: { label: 'BÔNUS', colorClass: 'text-[#F6D06B] border-[#F6D06B]/35 bg-[#2A210E]' },
  spell: { label: 'MAGIA', colorClass: 'text-[#89CDE2] border-[#89CDE2]/35 bg-[#0E212E]' },
  relic: { label: 'RELÍQ.', colorClass: 'text-[#E7B75F] border-[#E7B75F]/35 bg-[#261D0F]' },
  evolve: { label: 'EVOL.', colorClass: 'text-[#F4D38B] border-[#F4D38B]/45 bg-[#2D220E]' },
  summon: { label: 'INVOC.', colorClass: 'text-[#D4A359] border-[#D4A359]/35 bg-[#1B1711]' },
  reveal: { label: 'REVEL.', colorClass: 'text-[#F4D38B] border-[#F4D38B]/30 bg-[#231D11]' },
  discard: { label: 'DESC.', colorClass: 'text-[#B2B8C6] border-white/15 bg-[#161B26]' },
  swap: { label: 'TROCA', colorClass: 'text-[#C3B1E8] border-[#C3B1E8]/30 bg-[#1B162B]' },
  phase: { label: 'TURNO', colorClass: 'text-[#E7B75F] border-[#E7B75F]/30 bg-[#1D1811]' }
};

function getDamageColor(targetSide: Side, isShield = false): string {
  if (isShield) return '#7AD7F0';
  return targetSide === 'player' ? '#FF6B6B' : '#93E5FF';
}

function getDamageTone(targetSide: Side, isKilled = false, isShield = false): PopupTone {
  if (isShield) return 'shield';
  if (isKilled && targetSide === 'player') return 'destroy';
  return targetSide === 'player' ? 'dmg_in' : 'dmg_out';
}

function getHealColor(targetSide: Side): string {
  return targetSide === 'player' ? '#5EE6A0' : '#F6D06B';
}

function getHealTone(targetSide: Side): PopupTone {
  return targetSide === 'player' ? 'heal_in' : 'heal_out';
}

function buildLocalAttackCutInMeta(
  creature: BoardCreature,
  card: CardDef,
  opposingBoard: (BoardCreature | null)[],
  targetSlot: number | undefined,
  result: { damageDealt: number; mod: number; chainHits: ChainHit[] },
  isIncoming: boolean
): CutInPreviewMeta {
  const effectiveAttack = getCreatureAttack(creature);
  const currentDef = getCreatureCurrentDef(creature);
  const maxDef = getCreatureMaxDef(creature);
  const directLaneTarget = typeof targetSlot === 'number' ? opposingBoard[targetSlot] : opposingBoard[creature.slot];
  const redirectedTarget =
    directLaneTarget ?? opposingBoard.find((c) => c !== null) ?? null;
  const primaryTarget = typeof targetSlot === 'number' ? directLaneTarget : redirectedTarget;
  const isDirectCore = !primaryTarget;
  const isHiddenTarget = Boolean(primaryTarget && !primaryTarget.revealed);
  const targetWillDie =
    primaryTarget !== null &&
    primaryTarget !== undefined &&
    primaryTarget.revealed &&
    result.damageDealt >= getCreatureCurrentDef(primaryTarget);
  const chainCount = result.chainHits.length;

  let summaryText = '';
  if (result.damageDealt <= 0) {
    summaryText = 'Bloq. (0)';
  } else if (isDirectCore) {
    summaryText = `→ -${result.damageDealt} Vida`;
  } else if (isHiddenTarget) {
    summaryText = `→ -${result.damageDealt} (Oculta)`;
  } else if (targetWillDie) {
    summaryText = `KO! (-${result.damageDealt} DEF)`;
  } else {
    summaryText = `→ -${result.damageDealt} DEF`;
  }

  return {
    effectiveAttack,
    currentDef,
    maxDef,
    relicCount: creature.relics.length,
    isAttackBuffed: effectiveAttack > (card.attack ?? creature.baseAttack),
    isDefBuffed: maxDef > (card.defense ?? maxDef),
    isEvolved: creature.evolutionHistory.length > 1,
    hasShieldReady: card.talent === 'obsidian_shell' && !creature.shellUsedThisTurn,
    summaryText,
    summaryTone: isIncoming ? 'attack_in' : 'attack_out',
    extraBadge: chainCount > 0 ? `Seq. +${chainCount}` : undefined
  };
}

function buildOnlineAttackCutInMeta(
  creature: FilteredBoardCreature | null | undefined,
  card: CardDef,
  primaryEv: FilteredLogEvent,
  chainCount: number,
  isIncoming: boolean
): CutInPreviewMeta {
  const amt = primaryEv.amount ?? 0;
  const isCore = primaryEv.targetSlot === 'core';
  const summaryText =
    amt <= 0
      ? 'Bloq. (0)'
      : isCore
        ? `→ -${amt} Vida`
        : primaryEv.text.toLowerCase().includes('derrot') || primaryEv.text.toLowerCase().includes('abat')
          ? `KO! (-${amt} DEF)`
          : `→ -${amt} DEF`;

  return {
    effectiveAttack: creature ? getEffectiveAtk(creature) : card.attack,
    currentDef: creature ? creature.currentDef : card.defense,
    maxDef: creature ? creature.maxDef : card.defense,
    relicCount: creature?.relics.length ?? 0,
    isAttackBuffed: creature ? isStatAttackBuffed(creature, card) : false,
    isDefBuffed: creature ? isStatDefBuffed(creature, card) : false,
    isEvolved: creature ? creature.evolutionHistory.length > 1 : false,
    hasShieldReady: creature ? card.talent === 'obsidian_shell' && !creature.shellUsedThisTurn : false,
    summaryText,
    summaryTone: isIncoming ? 'attack_in' : 'attack_out',
    extraBadge: chainCount > 0 ? `Seq. +${chainCount}` : undefined
  };
}

function isStatAttackBuffed(c: FilteredBoardCreature, def: CardDef): boolean {
  return getEffectiveAtk(c) > (def.attack ?? c.baseAttack);
}

function isStatDefBuffed(c: FilteredBoardCreature, def: CardDef): boolean {
  return c.maxDef > (def.defense ?? c.maxDef);
}

function toPreRevealSnapshot(c: BoardCreature): FilteredBoardCreature {
  return {
    instanceId: c.instanceId,
    cardId: c.cardId,
    slot: c.slot,
    currentDef: getCreatureCurrentDef(c),
    maxDef: getCreatureMaxDef(c),
    damageTaken: c.damageTaken,
    baseAttack: c.baseAttack,
    tempAttackBonus: c.tempAttackBonus,
    tempDefBonus: c.tempDefBonus,
    permanentAttackBonus: c.permanentAttackBonus,
    permanentDefBonus: c.permanentDefBonus,
    relics: [...c.relics],
    turnsOnBoard: c.turnsOnBoard,
    hasAttackedThisTurn: c.hasAttackedThisTurn,
    evolvedThisTurn: c.evolvedThisTurn,
    shellUsedThisTurn: c.shellUsedThisTurn,
    evolutionHistory: [...c.evolutionHistory],
    revealed: true,
    isHidden: false
  };
}

const SORTED_CARDS_BY_NAME_LEN: CardDef[] = [...CARD_CATALOG].sort((a, b) => b.name.length - a.name.length);

function findCardFromEventText(text: string): CardDef | undefined {
  const lower = text.toLowerCase();
  return SORTED_CARDS_BY_NAME_LEN.find((c) => lower.includes(c.name.toLowerCase()));
}

const SPEED_CONFIG: Record<
  AnimationSpeed,
  {
    label: string;
    playbackRate: number;
    maxVideoMs: number;
    staticMs: number;
    bannerActionMs: number;
    bannerImportantMs: number;
    bannerHitMs: number;
  }
> = {
  normal: {
    label: 'Normal',
    playbackRate: 1.5,
    maxVideoMs: 3600,
    staticMs: 1100,
    bannerActionMs: CALLOUT_READ_TIMING.bannerActionMs,
    bannerImportantMs: CALLOUT_READ_TIMING.bannerImportantMs,
    bannerHitMs: CALLOUT_READ_TIMING.bannerHitMs
  },
  rapido: {
    label: 'Rápido',
    playbackRate: 3.0,
    maxVideoMs: 1850,
    staticMs: 780,
    bannerActionMs: CALLOUT_READ_TIMING.bannerActionMs,
    bannerImportantMs: CALLOUT_READ_TIMING.bannerImportantMs,
    bannerHitMs: CALLOUT_READ_TIMING.bannerHitMs
  },
  instantaneo: {
    label: 'Instant.',
    playbackRate: 4.0,
    maxVideoMs: 0,
    staticMs: 0,
    bannerActionMs: CALLOUT_READ_TIMING.bannerActionMs,
    bannerImportantMs: CALLOUT_READ_TIMING.bannerImportantMs,
    bannerHitMs: CALLOUT_READ_TIMING.bannerHitMs
  }
};

interface SpotlightTarget {
  card: CardDef;
  side?: Side;
  slot?: number;
  label?: string;
  effectiveAttack?: number;
  currentDef?: number;
  maxDef?: number;
  creature?: FilteredBoardCreature;
  opposingCreature?: FilteredBoardCreature | null;
  opposingBoard?: (FilteredBoardCreature | null)[];
  attackerHandCount?: number;
}

const PHASE_LABELS: Array<{ id: GameState['phase']; label: string }> = [
  { id: 'preparation', label: 'Preparação' },
  { id: 'summon', label: 'Invocação' },
  { id: 'evolution', label: 'Evolução' },
  { id: 'combat', label: 'Combate' },
  { id: 'end', label: 'Fim' }
];

export function ArenaView({
  playerDeck,
  aiDeckType,
  mode = 'local',
  localDifficulty = 'intermediario',
  handSize = DEFAULT_HAND_SIZE,
  onHandSizeChange,
  initialNotice,
  onlineClient,
  initialOnlineView,
  animationSpeed = 'rapido',
  onAnimationSpeedChange,
  onExitToTitle,
  onProgressUpdate
}: ArenaViewProps) {
  const isOnline = mode === 'online' && Boolean(onlineClient);
  const aiDeck = aiDeckType === 'aggro' ? AI_DECK_IGNIS_AGGRO_30 : AI_DECK_NYMPHA_CONTROL_30;
  const difficultyLabel = BOT_DIFFICULTY_MAP[localDifficulty].label;
  const speedCfg = SPEED_CONFIG[animationSpeed];

  const [game, setGame] = useState<GameState>(() => createInitialGameState(playerDeck, aiDeck, Math.random, handSize));
  const [onlineView, setOnlineView] = useState<FilteredGameView | null>(initialOnlineView ?? null);
  const [turnSecondsLeft, setTurnSecondsLeft] = useState<number | null>(null);
  const [selectedHandIdx, setSelectedHandIdx] = useState<number | null>(null);
  const [evolveSlot, setEvolveSlot] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [confirmSurrenderOpen, setConfirmSurrenderOpen] = useState(false);
  const [muted, setMuted] = useState(arcanaAudio.muted);
  const [showLog, setShowLog] = useState(false);

  useEffect(() => {
    return arcanaAudio.subscribe(() => {
      setMuted(arcanaAudio.muted);
    });
  }, []);
  const [infoTab, setInfoTab] = useState<ArenaInfoTab | null>(null);
  const [feedback, setFeedback] = useState<string>(
    initialNotice ??
      (isOnline
        ? initialOnlineView?.myTurn
          ? 'Partida online iniciada! É o seu turno de ataque.'
          : `Partida online iniciada! Aguardando ${initialOnlineView?.opponent.name ?? 'oponente'}...`
        : `Duelo vs Bot ${difficultyLabel} — defensor rival já em campo. Jogue, descarte ou troque cartas e encerre o turno.`)
  );
  const [popups, setPopups] = useState<LocalFloatingPopup[]>([]);
  const [animMap, setAnimMap] = useState<Record<string, string>>({});
  const [zoomPulse, setZoomPulse] = useState(false);
  const [hpFlash, setHpFlash] = useState<{ player: boolean; ai: boolean }>({ player: false, ai: false });
  const [cutIn, setCutIn] = useState<CutInOverlayData | null>(null);
  const [cutInReady, setCutInReady] = useState(false);
  const [flyingCard, setFlyingCard] = useState<FlyingCardState | null>(null);
  const [impactRings, setImpactRings] = useState<ImpactRingState[]>([]);
  const [pendingDamageMap, setPendingDamageMap] = useState<Record<string, number>>({});
  const [pendingCoreDelta, setPendingCoreDelta] = useState<{ player: number; ai: number }>({ player: 0, ai: 0 });
  const [pendingKilledMap, setPendingKilledMap] = useState<Record<string, boolean>>({});
  const [revealedOverrideMap, setRevealedOverrideMap] = useState<Record<string, FilteredBoardCreature>>({});
  const [spotlight, setSpotlight] = useState<SpotlightTarget | null>(null);
  const [autoResolving, setAutoResolving] = useState(false);
  const [onlineEndTurnPending, setOnlineEndTurnPending] = useState(false);
  const [choreoRunning, setChoreoRunning] = useState(false);

  const view: FilteredGameView = isOnline && onlineView ? onlineView : createPlayerView(game, 'player');
  const opponentLabel = isOnline ? view.opponent.name : `Bot ${difficultyLabel}`;
  const pendingAttackCount =
    view.status === 'playing' && view.myTurn
      ? view.me.board.filter((c) => c !== null && c.currentDef > 0 && !c.hasAttackedThisTurn).length
      : 0;

  const popupIdRef = useRef(1);
  const cutInIdRef = useRef(1);
  const impactRingIdRef = useRef(1);
  const reportedResultRef = useRef(false);
  const aiTimerRef = useRef<number | null>(null);
  const autoResolveTimerRef = useRef<number | null>(null);
  const cutInTimerRef = useRef<number | null>(null);
  const cutInDoneRef = useRef<(() => void) | null>(null);
  const cutInActiveRef = useRef(false);
  const cutInMaxVideoMsRef = useRef<number | null>(null);
  const choreoBusyRef = useRef(false);
  const choreoRunIdRef = useRef(0);
  const choreoTimersRef = useRef<number[]>([]);
  const fxTimersRef = useRef<number[]>([]);
  const animTokenRef = useRef<Record<string, number>>({});
  const activeWaapiRef = useRef<Animation | null>(null);
  const flyingCardElRef = useRef<HTMLDivElement | null>(null);
  const onlineQueueRef = useRef<Array<{ event: FilteredLogEvent; nextView: FilteredGameView }>>([]);
  const onlineDrainingRef = useRef(false);
  const particleRef = useRef<ParticleCanvasHandle | null>(null);
  const slotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const playerCoreRef = useRef<HTMLDivElement | null>(null);
  const aiCoreRef = useRef<HTMLButtonElement | null>(null);

  // Quietly preload MP4 animations for revealed creatures on either board or in hand so attacks start instantly
  const boardPreloadKey = [
    ...view.me.board.map((c) => (c && !c.isHidden && c.cardId !== HIDDEN_CARD_ID ? c.cardId : '')),
    ...view.opponent.board.map((c) => (c && !c.isHidden && c.cardId !== HIDDEN_CARD_ID ? c.cardId : ''))
  ].join(',');
  const handPreloadKey = view.me.hand.join(',');
  useEffect(() => {
    const boardIds = boardPreloadKey ? boardPreloadKey.split(',').filter(Boolean) : [];
    const handIds = handPreloadKey ? handPreloadKey.split(',').filter(Boolean) : [];
    const paths = collectMatchVideoPaths(boardIds, handIds, CARD_MAP);
    if (paths.length > 0) preloadVideoUrls(paths);
  }, [boardPreloadKey, handPreloadKey]);

  const clearChoreography = useCallback(() => {
    choreoRunIdRef.current += 1;
    choreoBusyRef.current = false;
    setChoreoRunning(false);
    for (const id of choreoTimersRef.current) window.clearTimeout(id);
    choreoTimersRef.current = [];
    for (const id of fxTimersRef.current) window.clearTimeout(id);
    fxTimersRef.current = [];
    if (activeWaapiRef.current) {
      try {
        activeWaapiRef.current.cancel();
      } catch {
        // ignore cancel errors
      }
      activeWaapiRef.current = null;
    }
    setFlyingCard(null);
    setImpactRings([]);
    setPendingDamageMap({});
    setPendingCoreDelta({ player: 0, ai: 0 });
    setPendingKilledMap({});
    setRevealedOverrideMap({});
  }, []);

  // Invariant guard: pending combat damage/KO overlays must never survive after choreography finishes
  useEffect(() => {
    if (!choreoRunning && !flyingCard) {
      setPendingDamageMap((prev) => (Object.keys(prev).length > 0 ? {} : prev));
      setPendingKilledMap((prev) => (Object.keys(prev).length > 0 ? {} : prev));
      setPendingCoreDelta((prev) => (prev.player !== 0 || prev.ai !== 0 ? { player: 0, ai: 0 } : prev));
      if (!cutIn && !onlineDrainingRef.current) {
        setRevealedOverrideMap((prev) => (Object.keys(prev).length > 0 ? {} : prev));
      }
    }
  }, [choreoRunning, flyingCard, cutIn]);

  const spawnImpactRing = useCallback((side: Side, slot: number | 'core', color: string, heavy = false) => {
    const el =
      slot === 'core'
        ? side === 'player'
          ? playerCoreRef.current
          : aiCoreRef.current
        : slotRefs.current[`${side}-${slot}`];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const id = impactRingIdRef.current++;
    setImpactRings((prev) => [
      ...prev.slice(-4),
      { id, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, color, heavy }
    ]);
    scheduleChoreoTimer(440, fxTimersRef, () => {
      setImpactRings((prev) => prev.filter((r) => r.id !== id));
    });
  }, []);

  const pushPopup = useCallback(
    (side: Side, slot: number | 'core', badge: string, tone: PopupTone, detail?: string) => {
      const id = popupIdRef.current++;
      setPopups((prev) => {
        const sameTarget = prev.filter((p) => p.side === side && p.slot === slot);
        const stackIndex = Math.min(2, sameTarget.length);
        return [...prev.slice(-10), { id, side, slot, badge, detail, tone, stackIndex }];
      });
      scheduleChoreoTimer(1680, fxTimersRef, () => {
        setPopups((prev) => prev.filter((p) => p.id !== id));
      });
    },
    []
  );

  const burstSlot = useCallback(
    (side: Side, slot: number | 'core', color: string, count = 24, style: 'burst' | 'rise' | 'slash' | 'spell' = 'burst') => {
      const mappedStyle: 'radial' | 'rise' | 'slash' | 'ring' =
        style === 'burst' ? 'radial' : style === 'spell' ? 'ring' : style;
      const el =
        slot === 'core'
          ? side === 'player'
            ? playerCoreRef.current
            : aiCoreRef.current
          : slotRefs.current[`${side}-${slot}`];
      if (el) {
        const rect = el.getBoundingClientRect();
        particleRef.current?.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, color, count, mappedStyle);
      } else {
        particleRef.current?.burstNormalized(0.5, side === 'ai' ? 0.28 : 0.56, color, count, mappedStyle);
      }
    },
    []
  );

  const triggerAnim = useCallback((key: string, cls: string, duration = 620) => {
    const token = (animTokenRef.current[key] ?? 0) + 1;
    animTokenRef.current[key] = token;
    setAnimMap((prev) => ({ ...prev, [key]: cls }));
    scheduleChoreoTimer(duration, fxTimersRef, () => {
      if (animTokenRef.current[key] !== token) return;
      setAnimMap((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    });
  }, []);

  const triggerZoomPulse = useCallback(() => {
    const token = (animTokenRef.current.__zoom ?? 0) + 1;
    animTokenRef.current.__zoom = token;
    setZoomPulse(false);
    requestAnimationFrame(() => {
      if (animTokenRef.current.__zoom !== token) return;
      setZoomPulse(true);
      scheduleChoreoTimer(460, fxTimersRef, () => {
        if (animTokenRef.current.__zoom === token) setZoomPulse(false);
      });
    });
  }, []);

  const triggerHpFlash = useCallback((side: Side) => {
    const k = `__hp_${side}`;
    const token = (animTokenRef.current[k] ?? 0) + 1;
    animTokenRef.current[k] = token;
    setHpFlash((prev) => ({ ...prev, [side]: true }));
    scheduleChoreoTimer(450, fxTimersRef, () => {
      if (animTokenRef.current[k] === token) {
        setHpFlash((prev) => ({ ...prev, [side]: false }));
      }
    });
  }, []);

  const applyStepImpactFx = useCallback(
    (step: AttackImpactStep, _atkCard: CardDef | undefined, revealedSnapshot?: FilteredBoardCreature) => {
      const heavy = step.killed || step.damage >= 4 || step.isDirectCore;
      const targetKey = `${step.targetSide}-${step.targetSlot}`;
      const isShieldBlock = step.mitigated > 0 && step.damage === 0;
      const particleColor = getDamageColor(step.targetSide, isShieldBlock);
      const ringColor = step.killed ? '#FF6E64' : particleColor;
      const popupTone = getDamageTone(step.targetSide, step.killed, isShieldBlock);

      arcanaAudio.playDamage(heavy);
      triggerHaptic(step.killed || step.isDirectCore ? 'damage' : step.isChain ? 'advantage' : 'attack');
      spawnImpactRing(step.targetSide, step.targetSlot, ringColor, heavy);
      burstSlot(step.targetSide, step.targetSlot, particleColor, heavy ? 30 : 20, 'slash');

      if (step.targetSlot === 'core') {
        triggerHpFlash(step.targetSide);
        setPendingCoreDelta((prev) => ({
          ...prev,
          [step.targetSide]: prev[step.targetSide] + step.damage
        }));
      } else {
        if (revealedSnapshot) {
          arcanaAudio.playFlip();
          setRevealedOverrideMap((prev) => ({ ...prev, [targetKey]: revealedSnapshot }));
          triggerAnim(targetKey, 'animate-flip-in', 520);
        } else {
          triggerAnim(targetKey, 'animate-hit-heavy', 360);
        }
        setPendingDamageMap((prev) => ({
          ...prev,
          [targetKey]: (prev[targetKey] ?? 0) + step.damage
        }));
        if (step.killed) {
          setPendingKilledMap((prev) => ({ ...prev, [targetKey]: true }));
        }
      }

      const detailParts: string[] = [];
      if (revealedSnapshot) detailParts.push('Revelada!');
      if (step.isChain) detailParts.push('Sequência');
      else if (step.isCoreSplash) detailParts.push('Pulso Solar');
      if (step.mitigated > 0) detailParts.push(`Casca -${step.mitigated}`);

      pushPopup(
        step.targetSide,
        step.targetSlot,
        step.killed ? `${step.popupBadge} KO!` : step.popupBadge,
        popupTone,
        detailParts.length > 0 ? detailParts.join(' · ') : step.popupDetail
      );
    },
    [burstSlot, pushPopup, spawnImpactRing, triggerAnim, triggerHpFlash]
  );

  const runAttackChoreography = useCallback(
    async (
      attackerSide: Side,
      slot: number,
      targetSlot: number | undefined,
      prevGame: GameState,
      res: { damageDealt: number; retaliation: number; mod: number; chainHits: ChainHit[]; state: GameState },
      onComplete: () => void
    ) => {
      const rawAttacker = prevGame.players[attackerSide].board[slot];
      const atkCard = rawAttacker ? CARD_MAP[rawAttacker.cardId] : undefined;
      const steps = buildAttackSequence({
        attackerSide,
        attackerSlot: slot,
        attackerCard: atkCard,
        targetSlot,
        prevGame,
        result: res
      });
      const sourceEl = slotRefs.current[`${attackerSide}-${slot}`];

      const getTargetEl = (step: Pick<AttackImpactStep, 'targetSide' | 'targetSlot'>) =>
        step.targetSlot === 'core'
          ? step.targetSide === 'player'
            ? playerCoreRef.current
            : aiCoreRef.current
          : slotRefs.current[`${step.targetSide}-${step.targetSlot}`];

      // Instant mode or reduced motion or missing DOM rect: skip flight animation while preserving EVERY sequential readable legend
      if (
        !rawAttacker ||
        !atkCard ||
        !sourceEl ||
        steps.length === 0 ||
        animationSpeed === 'instantaneo' ||
        prefersReducedMotion()
      ) {
        for (const s of steps) {
          const heavy = s.killed || s.damage >= 4 || s.isDirectCore;
          const isShieldBlock = s.mitigated > 0 && s.damage === 0;
          const particleColor = getDamageColor(s.targetSide, isShieldBlock);
          if (s.targetSlot === 'core') {
            triggerHpFlash(s.targetSide);
          } else {
            triggerAnim(`${s.targetSide}-${s.targetSlot}`, 'animate-hit', 280);
          }
          burstSlot(s.targetSide, s.targetSlot, particleColor, heavy ? 26 : 18, 'slash');
          pushPopup(
            s.targetSide,
            s.targetSlot,
            s.killed ? `${s.popupBadge} KO!` : s.popupBadge,
            getDamageTone(s.targetSide, s.killed, isShieldBlock),
            s.popupDetail
          );
        }
        const afterAttacker = res.state.players[attackerSide].board[slot];
        if (afterAttacker && afterAttacker.permanentAttackBonus > rawAttacker!.permanentAttackBonus) {
          pushPopup(attackerSide, slot, '+1 ATQ', 'buff', 'Fúria Crescente');
        }
        onComplete();
        return;
      }

      const runId = ++choreoRunIdRef.current;
      choreoBusyRef.current = true;
      setChoreoRunning(true);
      const alive = () => choreoRunIdRef.current === runId;

      // Measure all DOM bounds ONCE upfront so zero layout reflows happen during flight
      const sourceRectRaw = sourceEl.getBoundingClientRect();
      const sourceRect: RectLike = {
        left: sourceRectRaw.left,
        top: sourceRectRaw.top,
        width: sourceRectRaw.width,
        height: sourceRectRaw.height
      };
      const targets: FlightTargetSpec[] = steps.map((step) => {
        const el = getTargetEl(step);
        const r = el ? el.getBoundingClientRect() : null;
        return {
          rect: r
            ? { left: r.left, top: r.top, width: r.width, height: r.height }
            : {
                left: sourceRect.left,
                top: attackerSide === 'player' ? sourceRect.top - 160 : sourceRect.top + 160,
                width: sourceRect.width,
                height: sourceRect.height
              },
          stopRatio: step.targetSlot === 'core' ? 0.72 : 0.78,
          heavy: step.killed || step.damage >= 4 || step.isDirectCore
        };
      });

      const timeline = buildContinuousFlightTimeline(sourceRect, targets, animationSpeed);
      const accentColor = ELEMENTS[atkCard.element].color;

      setFlyingCard({
        sourceKey: `${attackerSide}-${slot}`,
        card: atkCard,
        effectiveAttack: getCreatureAttack(rawAttacker),
        currentDef: getCreatureCurrentDef(rawAttacker),
        maxDef: getCreatureMaxDef(rawAttacker),
        relicCount: rawAttacker.relics.length,
        isAttackBuffed: getCreatureAttack(rawAttacker) > (atkCard.attack ?? rawAttacker.baseAttack),
        isDefBuffed: getCreatureMaxDef(rawAttacker) > (atkCard.defense ?? getCreatureMaxDef(rawAttacker)),
        isEvolved: rawAttacker.evolutionHistory.length > 1,
        hasShieldReady: atkCard.talent === 'obsidian_shell' && !rawAttacker.shellUsedThisTurn,
        rect: sourceRect,
        accentColor
      });

      // Single RAF to ensure mounted ref exists before launching composite animation
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      if (!alive()) return;

      const flyEl = flyingCardElRef.current;
      if (flyEl) {
        flyEl.style.left = `${sourceRect.left}px`;
        flyEl.style.top = `${sourceRect.top}px`;
        flyEl.style.width = `${sourceRect.width}px`;
        flyEl.style.height = `${sourceRect.height}px`;
      }

      // Schedule impact FX cleanly at exact timeline collision timestamps (zero motion stalls!)
      const afterAttacker = res.state.players[attackerSide].board[slot];
      const gainedCinderFury = Boolean(afterAttacker && afterAttacker.permanentAttackBonus > rawAttacker.permanentAttackBonus);

      const firedSteps = new Set<number>();
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        const hitTime = timeline.impactTimesMs[i] ?? 0;
        const preTarget =
          step.targetSide === 'ai' && typeof step.targetSlot === 'number'
            ? prevGame.players.ai.board[step.targetSlot]
            : null;
        const revealedSnap = preTarget && !preTarget.revealed ? toPreRevealSnapshot(preTarget) : undefined;
        scheduleChoreoTimer(hitTime, choreoTimersRef, () => {
          if (!alive()) return;
          firedSteps.add(i);
          applyStepImpactFx(step, atkCard, revealedSnap);
          if (i === steps.length - 1 && gainedCinderFury) {
            pushPopup(attackerSide, slot, '+1 ATQ', 'buff', 'Fúria Crescente');
          }
        });
      }

      await runContinuousWaapi(
        flyEl,
        timeline.keyframes,
        timeline.totalDurationMs,
        activeWaapiRef,
        choreoTimersRef
      );
      if (!alive()) return;

      // Invalidate this run & cancel any pending timers FIRST so a late main-thread setTimeout
      // (common on Android Chrome when compositor onfinish beats JS timers) can never re-populate pendingDamageMap.
      choreoRunIdRef.current += 1;
      for (const id of choreoTimersRef.current) window.clearTimeout(id);
      choreoTimersRef.current = [];

      // Flush non-sticky feedback for any step whose timer lagged behind WAAPI onfinish
      for (let i = 0; i < steps.length; i++) {
        if (firedSteps.has(i)) continue;
        const step = steps[i];
        const isShieldBlock = step.mitigated > 0 && step.damage === 0;
        const heavy = step.killed || step.damage >= 4 || step.isDirectCore;
        arcanaAudio.playDamage(heavy);
        burstSlot(step.targetSide, step.targetSlot, getDamageColor(step.targetSide, isShieldBlock), heavy ? 26 : 18, 'slash');
        pushPopup(
          step.targetSide,
          step.targetSlot,
          step.killed ? `${step.popupBadge} KO!` : step.popupBadge,
          getDamageTone(step.targetSide, step.killed, isShieldBlock),
          step.popupDetail
        );
        if (i === steps.length - 1 && gainedCinderFury) {
          pushPopup(attackerSide, slot, '+1 ATQ', 'buff', 'Fúria Crescente');
        }
      }

      setFlyingCard(null);
      setPendingDamageMap({});
      setPendingCoreDelta({ player: 0, ai: 0 });
      setPendingKilledMap({});
      setRevealedOverrideMap({});
      choreoBusyRef.current = false;
      setChoreoRunning(false);
      onComplete();
    },
    [animationSpeed, applyStepImpactFx, burstSlot, pushPopup, triggerAnim, triggerHpFlash]
  );

  const runOnlineAttackChoreography = useCallback(
    async (
      primaryEv: FilteredLogEvent,
      chainEvs: FilteredLogEvent[],
      latestView: FilteredGameView,
      onComplete: () => void
    ) => {
      const attackerSide: Side = primaryEv.side === 'me' ? 'player' : 'ai';
      const slot = primaryEv.slot;
      const sourceBoard = attackerSide === 'player' ? view.me.board : view.opponent.board;
      const latestSourceBoard = attackerSide === 'player' ? latestView.me.board : latestView.opponent.board;
      const prevAttacker = typeof slot === 'number' ? sourceBoard[slot] : null;
      const latestAttacker = typeof slot === 'number' ? latestSourceBoard[slot] : null;
      const resolvedAttacker =
        prevAttacker && !prevAttacker.isHidden && prevAttacker.cardId !== HIDDEN_CARD_ID
          ? prevAttacker
          : latestAttacker && !latestAttacker.isHidden && latestAttacker.cardId !== HIDDEN_CARD_ID
            ? latestAttacker
            : prevAttacker;
      const atkCard =
        (resolvedAttacker && !resolvedAttacker.isHidden ? CARD_MAP[resolvedAttacker.cardId] : undefined) ??
        (primaryEv.cardId ? CARD_MAP[primaryEv.cardId] : undefined) ??
        findCardFromEventText(primaryEv.text);
      const allEvs = [primaryEv, ...chainEvs];
      const sourceEl = typeof slot === 'number' ? slotRefs.current[`${attackerSide}-${slot}`] : null;

      if (attackerSide === 'ai' && typeof slot === 'number' && prevAttacker?.isHidden && latestAttacker && !latestAttacker.isHidden) {
        setRevealedOverrideMap((prev) => ({ ...prev, [`ai-${slot}`]: latestAttacker }));
      }

      if (
        !resolvedAttacker ||
        !atkCard ||
        !sourceEl ||
        animationSpeed === 'instantaneo' ||
        prefersReducedMotion()
      ) {
        for (let i = 0; i < allEvs.length; i++) {
          const ev = allEvs[i];
          const ts: Side = ev.targetSide === 'me' ? 'player' : 'ai';
          const isChain = i > 0;
          const prevTargetBoard = ts === 'player' ? view.me.board : view.opponent.board;
          const latestTargetBoard = ts === 'player' ? latestView.me.board : latestView.opponent.board;
          const prevTargetCreature = typeof ev.targetSlot === 'number' ? prevTargetBoard[ev.targetSlot] : null;
          const latestTargetCreature = typeof ev.targetSlot === 'number' ? latestTargetBoard[ev.targetSlot] : null;
          const isKilled = typeof ev.targetSlot === 'number' && prevTargetCreature !== null && latestTargetCreature === null;
          const hasCasca = Boolean(ev.mitigated ?? ev.text.includes('Casca'));
          const amt = ev.amount ?? 1;
          const color = getDamageColor(ts, hasCasca && amt === 0);
          if (ev.targetSlot === 'core') {
            triggerHpFlash(ts);
            burstSlot(ts, 'core', color, 24, 'slash');
            pushPopup(ts, 'core', `-${amt} Vida`, getDamageTone(ts, false, false), isChain ? 'Sequência' : 'Ataque direto');
          } else if (typeof ev.targetSlot === 'number') {
            triggerAnim(`${ts}-${ev.targetSlot}`, prevTargetCreature?.isHidden ? 'animate-flip-in' : 'animate-hit', 360);
            burstSlot(ts, ev.targetSlot, color, isKilled ? 28 : 20, 'slash');
            pushPopup(
              ts,
              ev.targetSlot,
              isKilled ? `-${amt} KO!` : `-${amt} DEF`,
              getDamageTone(ts, isKilled, hasCasca && amt === 0),
              hasCasca ? 'Casca -1' : isChain ? 'Sequência' : undefined
            );
          }
        }
        setRevealedOverrideMap({});
        setOnlineView(latestView);
        onComplete();
        return;
      }

      const runId = ++choreoRunIdRef.current;
      choreoBusyRef.current = true;
      setChoreoRunning(true);
      const alive = () => choreoRunIdRef.current === runId;

      const sourceRectRaw = sourceEl.getBoundingClientRect();
      const sourceRect: RectLike = {
        left: sourceRectRaw.left,
        top: sourceRectRaw.top,
        width: sourceRectRaw.width,
        height: sourceRectRaw.height
      };

      const getEl = (ev: FilteredLogEvent) => {
        const ts: Side = ev.targetSide === 'me' ? 'player' : 'ai';
        return ev.targetSlot === 'core'
          ? ts === 'player'
            ? playerCoreRef.current
            : aiCoreRef.current
          : typeof ev.targetSlot === 'number'
            ? slotRefs.current[`${ts}-${ev.targetSlot}`]
            : null;
      };

      const targets: FlightTargetSpec[] = allEvs.map((ev) => {
        const el = getEl(ev);
        const r = el ? el.getBoundingClientRect() : null;
        return {
          rect: r
            ? { left: r.left, top: r.top, width: r.width, height: r.height }
            : {
                left: sourceRect.left,
                top: attackerSide === 'player' ? sourceRect.top - 160 : sourceRect.top + 160,
                width: sourceRect.width,
                height: sourceRect.height
              },
          stopRatio: ev.targetSlot === 'core' ? 0.72 : 0.78,
          heavy: (ev.amount ?? 1) >= 4 || ev.targetSlot === 'core'
        };
      });

      const timeline = buildContinuousFlightTimeline(sourceRect, targets, animationSpeed);

      setFlyingCard({
        sourceKey: `${attackerSide}-${slot}`,
        card: atkCard,
        effectiveAttack: getEffectiveAtk(resolvedAttacker),
        currentDef: resolvedAttacker.currentDef || (atkCard.defense ?? 1),
        maxDef: resolvedAttacker.maxDef || (atkCard.defense ?? 1),
        relicCount: resolvedAttacker.relics.length,
        isAttackBuffed: isStatAttackBuffed(resolvedAttacker, atkCard),
        isDefBuffed: isStatDefBuffed(resolvedAttacker, atkCard),
        isEvolved: resolvedAttacker.evolutionHistory.length > 1,
        hasShieldReady: atkCard.talent === 'obsidian_shell' && !resolvedAttacker.shellUsedThisTurn,
        rect: sourceRect,
        accentColor: ELEMENTS[atkCard.element].color
      });

      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      if (!alive()) return;
      const flyEl = flyingCardElRef.current;
      if (flyEl) {
        flyEl.style.left = `${sourceRect.left}px`;
        flyEl.style.top = `${sourceRect.top}px`;
        flyEl.style.width = `${sourceRect.width}px`;
        flyEl.style.height = `${sourceRect.height}px`;
      }

      const firedEvs = new Set<number>();
      for (let i = 0; i < allEvs.length; i++) {
        const ev = allEvs[i];
        const hitTime = timeline.impactTimesMs[i] ?? 0;
        const tsSnap: Side = ev.targetSide === 'me' ? 'player' : 'ai';
        const targetBoardSnap = tsSnap === 'player' ? view.me.board : view.opponent.board;
        const latestTargetBoardSnap = tsSnap === 'player' ? latestView.me.board : latestView.opponent.board;
        const prevTargetSnap = typeof ev.targetSlot === 'number' ? targetBoardSnap[ev.targetSlot] : null;
        const latestTargetSnap = typeof ev.targetSlot === 'number' ? latestTargetBoardSnap[ev.targetSlot] : null;
        const targetCardSnap =
          (prevTargetSnap && !prevTargetSnap.isHidden ? CARD_MAP[prevTargetSnap.cardId] : undefined) ??
          (latestTargetSnap && !latestTargetSnap.isHidden ? CARD_MAP[latestTargetSnap.cardId] : undefined) ??
          findCardFromEventText(ev.text);

        scheduleChoreoTimer(hitTime, choreoTimersRef, () => {
          if (!alive()) return;
          firedEvs.add(i);
          const isChain = i > 0;
          const amt = ev.amount ?? 1;
          const hasCasca = Boolean(ev.mitigated ?? ev.text.includes('Casca'));
          const isShieldBlock = hasCasca && amt === 0;
          const wasTargetHidden = Boolean(prevTargetSnap?.isHidden);
          const isKilled = typeof ev.targetSlot === 'number' && prevTargetSnap !== null && latestTargetSnap === null;
          const particleColor = getDamageColor(tsSnap, isShieldBlock);
          const ringColor = isKilled ? '#FF6E64' : particleColor;
          const tone = getDamageTone(tsSnap, isKilled, isShieldBlock);
          arcanaAudio.playDamage(isKilled || amt >= 4 || ev.targetSlot === 'core');
          if (ev.targetSlot === 'core') {
            triggerHpFlash(tsSnap);
            spawnImpactRing(tsSnap, 'core', ringColor, true);
            burstSlot(tsSnap, 'core', particleColor, 26, 'slash');
            pushPopup(
              tsSnap,
              'core',
              `-${amt} Vida`,
              tone,
              ev.effectTag === 'solar_surge' ? 'Pulso Solar' : isChain ? 'Sequência' : 'Ataque direto'
            );
            setPendingCoreDelta((prev) => ({ ...prev, [tsSnap]: prev[tsSnap] + amt }));
          } else if (typeof ev.targetSlot === 'number') {
            const targetKey = `${tsSnap}-${ev.targetSlot}`;
            if (wasTargetHidden && tsSnap === 'ai') {
              arcanaAudio.playFlip();
              const revealSnap: FilteredBoardCreature | null =
                latestTargetSnap && !latestTargetSnap.isHidden
                  ? {
                      ...latestTargetSnap,
                      currentDef: Math.min(latestTargetSnap.maxDef, latestTargetSnap.currentDef + amt)
                    }
                  : targetCardSnap
                    ? {
                        instanceId: prevTargetSnap!.instanceId,
                        cardId: targetCardSnap.id,
                        slot: ev.targetSlot,
                        currentDef: targetCardSnap.defense ?? 1,
                        maxDef: targetCardSnap.defense ?? 1,
                        damageTaken: 0,
                        baseAttack: targetCardSnap.attack ?? 1,
                        tempAttackBonus: 0,
                        tempDefBonus: 0,
                        permanentAttackBonus: 0,
                        permanentDefBonus: 0,
                        relics: [],
                        turnsOnBoard: prevTargetSnap?.turnsOnBoard ?? 0,
                        hasAttackedThisTurn: prevTargetSnap?.hasAttackedThisTurn ?? false,
                        evolvedThisTurn: false,
                        shellUsedThisTurn: false,
                        evolutionHistory: [targetCardSnap.id],
                        revealed: true,
                        isHidden: false
                      }
                    : null;
              if (revealSnap) {
                setRevealedOverrideMap((prev) => ({ ...prev, [`ai-${ev.targetSlot}`]: revealSnap }));
              }
              triggerAnim(targetKey, 'animate-flip-in', 520);
            } else {
              triggerAnim(targetKey, 'animate-hit-heavy', 360);
            }
            if (isKilled) {
              setPendingKilledMap((prev) => ({ ...prev, [targetKey]: true }));
            }
            const detailParts: string[] = [];
            if (wasTargetHidden) detailParts.push('Revelada!');
            if (isChain) detailParts.push('Sequência');
            if (hasCasca) detailParts.push('Casca -1');
            spawnImpactRing(tsSnap, ev.targetSlot, ringColor, isKilled || amt >= 4);
            burstSlot(tsSnap, ev.targetSlot, particleColor, isKilled ? 30 : 20, 'slash');
            pushPopup(
              tsSnap,
              ev.targetSlot,
              isKilled ? `-${amt} KO!` : `-${amt} DEF`,
              tone,
              detailParts.length > 0 ? detailParts.join(' · ') : undefined
            );
            setPendingDamageMap((prev) => ({ ...prev, [targetKey]: (prev[targetKey] ?? 0) + amt }));
          }

          setFeedback(ev.text);
        });
      }

      await runContinuousWaapi(
        flyEl,
        timeline.keyframes,
        timeline.totalDurationMs,
        activeWaapiRef,
        choreoTimersRef
      );
      if (!alive()) return;

      // Cancel orphaned impact timers before clearing pending overlays so late timers can never leak state
      choreoRunIdRef.current += 1;
      for (const id of choreoTimersRef.current) window.clearTimeout(id);
      choreoTimersRef.current = [];

      for (let i = 0; i < allEvs.length; i++) {
        if (firedEvs.has(i)) continue;
        const ev = allEvs[i];
        const tsSnap: Side = ev.targetSide === 'me' ? 'player' : 'ai';
        const isChain = i > 0;
        const amt = ev.amount ?? 1;
        const hasCasca = Boolean(ev.mitigated ?? ev.text.includes('Casca'));
        const isShieldBlock = hasCasca && amt === 0;
        const prevBoard = tsSnap === 'player' ? view.me.board : view.opponent.board;
        const latestBoard = tsSnap === 'player' ? latestView.me.board : latestView.opponent.board;
        const isKilled =
          typeof ev.targetSlot === 'number' &&
          prevBoard[ev.targetSlot] !== null &&
          latestBoard[ev.targetSlot] === null;
        arcanaAudio.playDamage(isKilled || amt >= 4 || ev.targetSlot === 'core');
        if (ev.targetSlot === 'core') {
          triggerHpFlash(tsSnap);
          burstSlot(tsSnap, 'core', getDamageColor(tsSnap, isShieldBlock), 24, 'slash');
          pushPopup(tsSnap, 'core', `-${amt} Vida`, getDamageTone(tsSnap, false, isShieldBlock), isChain ? 'Sequência' : 'Ataque direto');
        } else if (typeof ev.targetSlot === 'number') {
          burstSlot(tsSnap, ev.targetSlot, getDamageColor(tsSnap, isShieldBlock), isKilled ? 28 : 20, 'slash');
          pushPopup(tsSnap, ev.targetSlot, isKilled ? `-${amt} KO!` : `-${amt} DEF`, getDamageTone(tsSnap, isKilled, isShieldBlock), hasCasca ? 'Casca -1' : isChain ? 'Sequência' : undefined);
        }
        setFeedback(ev.text);
      }

      setFlyingCard(null);
      setPendingDamageMap({});
      setPendingCoreDelta({ player: 0, ai: 0 });
      setPendingKilledMap({});
      setRevealedOverrideMap({});
      choreoBusyRef.current = false;
      setChoreoRunning(false);
      setOnlineView(latestView);
      onComplete();
    },
    [animationSpeed, burstSlot, pushPopup, spawnImpactRing, triggerAnim, triggerHpFlash, view.me.board, view.opponent.board]
  );

  const emitEvolveFeedback = useCallback(
    (side: Side, slot: number, _prevCard: CardDef | undefined, evoCard: CardDef | undefined, _damageTaken: number) => {
      pushPopup(
        side,
        slot,
        'EVOLUIU!',
        'evolve',
        evoCard ? `→ ${evoCard.name}` : undefined
      );
      if (evoCard?.talent === 'spirit_link') {
        pushPopup(side, slot, '+1 CARTA', 'buff', 'Elo Espiritual');
      } else if (evoCard?.talent === 'mist_veil') {
        const healColor = getHealColor(side);
        burstSlot(side, 'core', healColor, 18, 'rise');
        pushPopup(side, 'core', '+2 Vida', getHealTone(side), 'Véu de Névoa');
      }
    },
    [burstSlot, pushPopup]
  );

  const finishCutIn = useCallback(() => {
    if (cutInTimerRef.current) {
      window.clearTimeout(cutInTimerRef.current);
      cutInTimerRef.current = null;
    }
    const done = cutInDoneRef.current;
    cutInDoneRef.current = null;
    cutInActiveRef.current = false;
    cutInMaxVideoMsRef.current = null;
    setCutIn(null);
    setCutInReady(false);
    if (done) done();
  }, []);

  const handleCutInVideoReady = useCallback(() => {
    setCutInReady(true);
    if (cutInTimerRef.current) {
      window.clearTimeout(cutInTimerRef.current);
    }
    // Start the playback cap only once frame 0 is actually ready/playing
    const capMs = cutInMaxVideoMsRef.current ?? speedCfg.maxVideoMs;
    cutInTimerRef.current = window.setTimeout(finishCutIn, capMs);
  }, [finishCutIn, speedCfg.maxVideoMs]);

  const triggerCutIn = useCallback(
    (
      card: CardDef,
      label: string,
      color: string,
      onDone?: () => void,
      meta?: CutInPreviewMeta,
      minDurationMs?: number
    ) => {
      if (cutInTimerRef.current) {
        window.clearTimeout(cutInTimerRef.current);
        cutInTimerRef.current = null;
      }
      cutInMaxVideoMsRef.current = null;
      const forceShow = typeof minDurationMs === 'number' && minDurationMs > 0;
      if (animationSpeed === 'instantaneo' && !forceShow) {
        cutInDoneRef.current = null;
        cutInActiveRef.current = false;
        setCutIn(null);
        setCutInReady(false);
        if (onDone) onDone();
        return;
      }
      const staticDuration = forceShow ? minDurationMs : speedCfg.staticMs;
      cutInDoneRef.current = onDone ?? null;
      cutInActiveRef.current = true;
      setCutInReady(!card.videoPath);
      setCutIn({
        id: cutInIdRef.current++,
        card,
        label,
        color,
        meta,
        progressDurationMs: !card.videoPath && forceShow ? staticDuration : undefined
      });
      // For videos, keep a safety timeout until onVideoReady resets the exact playback cap
      const duration = card.videoPath ? speedCfg.maxVideoMs + 800 : staticDuration;
      cutInTimerRef.current = window.setTimeout(finishCutIn, duration);
    },
    [animationSpeed, speedCfg.maxVideoMs, speedCfg.staticMs, finishCutIn]
  );

  const triggerEvolutionCutIn = useCallback(
    (
      spec: EvolutionVideoSpec,
      fromCardOverride: CardDef | undefined,
      isEnemy: boolean,
      meta: CutInPreviewMeta | undefined,
      onDone?: () => void
    ) => {
      if (cutInTimerRef.current) {
        window.clearTimeout(cutInTimerRef.current);
        cutInTimerRef.current = null;
      }
      const evoCfg = getEvolutionPlaybackConfig(animationSpeed);
      if (animationSpeed === 'instantaneo' || evoCfg.maxVideoMs <= 0) {
        cutInDoneRef.current = null;
        cutInActiveRef.current = false;
        cutInMaxVideoMsRef.current = null;
        setCutIn(null);
        setCutInReady(false);
        if (onDone) onDone();
        return;
      }
      const targetCard = spec.toCard;
      const shownFrom = spec.exactMatch ? (fromCardOverride ?? spec.fromCard) : spec.fromCard;
      cutInDoneRef.current = onDone ?? null;
      cutInActiveRef.current = true;
      cutInMaxVideoMsRef.current = evoCfg.maxVideoMs;
      setCutInReady(false);
      setCutIn({
        id: cutInIdRef.current++,
        card: targetCard,
        fromCard: shownFrom,
        label: isEnemy ? 'EVOLUÇÃO INIMIGA' : 'EVOLUÇÃO',
        color: ELEMENTS[targetCard.element].color,
        meta,
        videoPathOverride: spec.videoPath,
        videoCropTopOverride: spec.videoCropTop,
        isEvolution: true,
        progressDurationMs: Math.round(4200 / evoCfg.playbackRate),
        playbackRateOverride: evoCfg.playbackRate,
        maxDurationMsOverride: evoCfg.maxVideoMs
      });
      cutInTimerRef.current = window.setTimeout(finishCutIn, evoCfg.maxVideoMs + 1400);
    },
    [animationSpeed, finishCutIn]
  );

  const playEndTurnHealFx = useCallback(
    (prevEventCount: number, nextState: GameState) => {
      const added = Math.max(0, nextState.log.length - prevEventCount);
      if (added === 0) return;
      const newEvents = nextState.log.slice(0, added);
      let playedHeal = false;
      for (const ev of newEvents) {
        if (ev.kind === 'heal' && ev.targetSide && ev.targetSlot !== undefined) {
          if (!playedHeal) {
            arcanaAudio.playHeal();
            playedHeal = true;
          }
          const isPearl = ev.text.includes('Amuleto de Pérola');
          const healColor = getHealColor(ev.targetSide);
          const healTone = getHealTone(ev.targetSide);
          burstSlot(ev.targetSide, ev.targetSlot, healColor, 20, 'rise');
          pushPopup(
            ev.targetSide,
            ev.targetSlot,
            `+${ev.amount ?? 1} ${ev.targetSlot === 'core' ? 'Vida' : 'DEF'}`,
            healTone,
            isPearl ? 'Amuleto de Pérola' : 'Maré Serena'
          );
        }
      }
    },
    [burstSlot, pushPopup]
  );

  const restartMatch = useCallback((overrideHandSize?: unknown) => {
    const resolvedHandSize: HandSizeOption =
      overrideHandSize === 3 || overrideHandSize === 4 || overrideHandSize === 5
        ? overrideHandSize
        : handSize;
    if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
    if (autoResolveTimerRef.current) window.clearTimeout(autoResolveTimerRef.current);
    if (cutInTimerRef.current) window.clearTimeout(cutInTimerRef.current);
    clearChoreography();
    cutInDoneRef.current = null;
    cutInActiveRef.current = false;
    onlineQueueRef.current = [];
    onlineDrainingRef.current = false;
    reportedResultRef.current = false;
    setSelectedHandIdx(null);
    setEvolveSlot(null);
    setSpotlight(null);
    setCutIn(null);
    setAutoResolving(false);
    setPaused(false);
    setPopups([]);
    arcanaAudio.pauseBgm(false);
    arcanaAudio.playTurn();
    setFeedback(`Nova partida iniciada (mão de ${resolvedHandSize} cartas). Defensor adversário já posicionado.`);
    setGame(createInitialGameState(playerDeck, aiDeck, Math.random, resolvedHandSize));
    document.body.dataset.state = 'playing';
  }, [playerDeck, aiDeck, handSize, clearChoreography]);

  // Mirror state machine to document.body.dataset.state & duck BGM when paused
  useEffect(() => {
    arcanaAudio.pauseBgm(paused && !isOnline);
    if (paused) {
      document.body.dataset.state = 'paused';
    } else if (view.status !== 'playing') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'playing';
    }
  }, [paused, isOnline, view.status]);

  // Turn timer ticker for authoritative online matches
  useEffect(() => {
    if (!isOnline || view.status !== 'playing' || !view.turnDeadlineMs) {
      setTurnSecondsLeft(null);
      return;
    }
    const update = () => {
      const remaining = Math.max(0, Math.ceil((view.turnDeadlineMs! - Date.now()) / 1000));
      setTurnSecondsLeft(remaining);
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [isOnline, view.status, view.turnDeadlineMs]);

  // Play FX/audio from incoming authoritative online server events sequentially so cut-ins never overlap
  const applyOnlineEventFx = useCallback(
    (ev: FilteredLogEvent, nextView: FilteredGameView) => {
      const visualSide: Side = ev.side === 'me' ? 'player' : 'ai';
      const visualTargetSide: Side = ev.targetSide === 'me' ? 'player' : 'ai';
      setOnlineView(nextView);
      setFeedback(ev.text);
      if (ev.kind === 'summon' && ev.slot !== undefined) {
        triggerAnim(`${visualSide}-${ev.slot}`, 'animate-flip-in', 520);
        burstSlot(visualSide, ev.slot, '#D4A359', 20, 'burst');
        pushPopup(visualSide, ev.slot, ev.side === 'opponent' ? 'OCULTA' : 'INVOCADA', 'summon');
      } else if (ev.kind === 'reveal' && ev.slot !== undefined) {
        arcanaAudio.playFlip();
        triggerAnim(`${visualSide}-${ev.slot}`, 'animate-flip-in', 520);
        burstSlot(visualSide, ev.slot, '#F4D38B', 20, 'rise');
        pushPopup(visualSide, ev.slot, 'REVELADA!', 'evolve');
      } else if (ev.kind === 'evolve' && ev.slot !== undefined) {
        arcanaAudio.playEvolve();
        triggerHaptic('evolve');
        triggerAnim(`${visualSide}-${ev.slot}`, 'animate-evolve', 640);
        triggerZoomPulse();
        burstSlot(visualSide, ev.slot, '#F4C86A', 30, 'rise');
        pushPopup(visualSide, ev.slot, 'EVOLUIU!', 'evolve');
      } else if (ev.kind === 'relic' && ev.slot !== undefined) {
        triggerAnim(`${visualSide}-${ev.slot}`, 'animate-zoom-pulse', 420);
        burstSlot(visualSide, ev.slot, '#E7B75F', 18, 'rise');
        pushPopup(visualSide, ev.slot, '+RELÍQUIA', 'relic');
      } else if (ev.kind === 'attack') {
        const amt = ev.amount ?? 1;
        const color = getDamageColor(visualTargetSide);
        arcanaAudio.playDamage(amt >= 4);
        if (ev.slot !== undefined) {
          triggerAnim(`${visualSide}-${ev.slot}`, visualSide === 'player' ? 'animate-lunge-up' : 'animate-lunge-down', 340);
        }
        if (ev.targetSlot === 'core') {
          triggerHaptic('damage');
          triggerHpFlash(visualTargetSide);
          burstSlot(visualTargetSide, 'core', color, 26, 'slash');
          pushPopup(visualTargetSide, 'core', `-${amt} Vida`, getDamageTone(visualTargetSide), 'Ataque direto');
        } else if (typeof ev.targetSlot === 'number') {
          triggerAnim(`${visualTargetSide}-${ev.targetSlot}`, 'animate-hit', 320);
          burstSlot(visualTargetSide, ev.targetSlot, color, 22, 'slash');
          pushPopup(visualTargetSide, ev.targetSlot, `-${amt} DEF`, getDamageTone(visualTargetSide));
        }
      } else if (ev.kind === 'damage' && ev.targetSlot !== undefined) {
        const amt = ev.amount ?? 1;
        const lowerText = ev.text.toLowerCase();
        const isChain =
          ev.effectTag === 'chain' ||
          (ev.effectTag === undefined && (lowerText.includes('sequência') || lowerText.includes('cadeia')));
        const hasCasca = Boolean(ev.mitigated ?? ev.text.includes('Casca'));
        const isShieldBlock = hasCasca && amt === 0;
        const color = getDamageColor(visualTargetSide, isShieldBlock);
        const detail = isChain ? (hasCasca ? 'Sequência · Casca -1' : 'Sequência') : undefined;
        if (ev.targetSlot === 'core') {
          triggerHpFlash(visualTargetSide);
          burstSlot(visualTargetSide, 'core', color, 20, 'slash');
          pushPopup(visualTargetSide, 'core', `-${amt} Vida`, getDamageTone(visualTargetSide, false, isShieldBlock), detail);
        } else if (typeof ev.targetSlot === 'number') {
          triggerAnim(`${visualTargetSide}-${ev.targetSlot}`, 'animate-hit', 280);
          burstSlot(visualTargetSide, ev.targetSlot, color, 16, 'slash');
          pushPopup(visualTargetSide, ev.targetSlot, `-${amt} DEF`, getDamageTone(visualTargetSide, false, isShieldBlock), detail);
        }
      } else if (ev.kind === 'heal') {
        arcanaAudio.playHeal();
        if (ev.targetSlot !== undefined) {
          burstSlot(visualTargetSide, ev.targetSlot, getHealColor(visualTargetSide), 20, 'rise');
          pushPopup(
            visualTargetSide,
            ev.targetSlot,
            `+${ev.amount ?? 1} ${ev.targetSlot === 'core' ? 'Vida' : 'DEF'}`,
            getHealTone(visualTargetSide)
          );
        }
      } else if (ev.kind === 'buff' && ev.slot !== undefined) {
        pushPopup(visualSide, ev.slot, '+1 ATQ', 'buff', 'Buff perm.');
      } else if (ev.kind === 'spell') {
        if (ev.targetSlot !== undefined) {
          const isSpellDamage = Boolean(ev.amount);
          const color = isSpellDamage ? getDamageColor(visualTargetSide) : '#7AD1E8';
          burstSlot(visualTargetSide, ev.targetSlot, color, 24, 'spell');
          if (ev.amount) {
            pushPopup(visualTargetSide, ev.targetSlot, `-${ev.amount}`, getDamageTone(visualTargetSide));
          }
        }
      } else if (ev.kind === 'phase') {
        arcanaAudio.playTurn();
      }
    },
    [burstSlot, pushPopup, triggerAnim, triggerHpFlash, triggerZoomPulse]
  );

  const drainOnlineQueue = useCallback(() => {
    if (onlineDrainingRef.current || cutInActiveRef.current || choreoBusyRef.current) return;
    let item = onlineQueueRef.current.shift();
    if (!item) return;

    // Coalesce reveal events belonging to an attack or spell batch so choreography handles them seamlessly
    while (
      item &&
      item.event.kind === 'reveal' &&
      onlineQueueRef.current.some((q) => q.event.kind === 'attack' || q.event.kind === 'spell')
    ) {
      if (item.event.side === 'opponent' && typeof item.event.slot === 'number') {
        const revealedSlot = item.nextView.opponent.board[item.event.slot];
        if (revealedSlot && !revealedSlot.isHidden) {
          setRevealedOverrideMap((prev) => ({ ...prev, [`ai-${item!.event.slot}`]: revealedSlot }));
          arcanaAudio.playFlip();
          triggerAnim(`ai-${item.event.slot}`, 'animate-flip-in', 520);
        }
      }
      item = onlineQueueRef.current.shift();
    }
    if (!item) return;

    const { event: ev, nextView } = item;
    const matchedVideoCard = matchAttackVideoCard(ev, CARD_CATALOG);

    // Group trailing sequential `damage` and `reveal` events belonging to the same attack volley
    if (ev.kind === 'attack') {
      const chainEvs: FilteredLogEvent[] = [];
      let latestView = nextView;
      while (onlineQueueRef.current.length > 0) {
        const peek = onlineQueueRef.current[0].event;
        if (peek.kind === 'reveal') {
          const revealItem = onlineQueueRef.current.shift()!;
          latestView = revealItem.nextView;
          continue;
        }
        if (
          peek.kind === 'damage' &&
          (peek.effectTag === 'chain' ||
            peek.effectTag === 'solar_surge' ||
            (peek.effectTag === undefined &&
              (peek.text.toLowerCase().includes('sequência') ||
                peek.text.toLowerCase().includes('cadeia') ||
                peek.text.toLowerCase().includes('pulso solar'))))
        ) {
          const nextItem = onlineQueueRef.current.shift()!;
          chainEvs.push(nextItem.event);
          latestView = nextItem.nextView;
          continue;
        }
        break;
      }

      onlineDrainingRef.current = true;
      arcanaAudio.playAttack(false);
      const launchFlight = () => {
        void runOnlineAttackChoreography(ev, chainEvs, latestView, () => {
          onlineDrainingRef.current = false;
          drainOnlineQueue();
        });
      };

      if (matchedVideoCard) {
        const atkSide: Side = ev.side === 'me' ? 'player' : 'ai';
        const atkBoard = atkSide === 'player' ? view.me.board : view.opponent.board;
        const latestAtkBoard = atkSide === 'player' ? latestView.me.board : latestView.opponent.board;
        const atkCreature =
          typeof ev.slot === 'number' ? (latestAtkBoard[ev.slot] ?? atkBoard[ev.slot]) : null;
        const meta = buildOnlineAttackCutInMeta(
          atkCreature && !atkCreature.isHidden ? atkCreature : null,
          matchedVideoCard,
          ev,
          chainEvs.length,
          atkSide === 'ai'
        );
        triggerCutIn(matchedVideoCard, atkSide === 'ai' ? 'ATAQUE INIMIGO' : 'ATAQUE', ELEMENTS[matchedVideoCard.element].color, launchFlight, meta);
      } else {
        launchFlight();
      }
      return;
    }

    if (ev.kind === 'evolve') {
      const parsed = resolveEvolutionFromEvent(ev, CARD_MAP);
      const evoSpec = parsed ? resolveEvolutionVideo(parsed.fromCard?.id, parsed.toCard.id, CARD_MAP) : null;
      if (evoSpec) {
        const evoVisualSide: Side = ev.side === 'me' ? 'player' : 'ai';
        const nextBoard = evoVisualSide === 'player' ? nextView.me.board : nextView.opponent.board;
        const evolvedCreature = typeof ev.slot === 'number' ? nextBoard[ev.slot] : null;
        const meta: CutInPreviewMeta = {
          effectiveAttack: evolvedCreature
            ? evolvedCreature.baseAttack + evolvedCreature.permanentAttackBonus + evolvedCreature.tempAttackBonus
            : evoSpec.toCard.attack,
          currentDef: evolvedCreature ? evolvedCreature.currentDef : evoSpec.toCard.defense,
          maxDef: evolvedCreature ? evolvedCreature.maxDef : evoSpec.toCard.defense,
          relicCount: evolvedCreature?.relics.length ?? 0,
          isEvolved: true,
          hasShieldReady: evoSpec.toCard.talent === 'obsidian_shell',
          summaryText: `Est. ${'I'.repeat(evoSpec.toCard.stage ?? 2)}`,
          summaryTone: evoVisualSide === 'player' ? 'heal_in' : 'heal_out'
        };
        onlineDrainingRef.current = true;
        arcanaAudio.playEvolve();
        triggerHaptic('evolve');
        triggerEvolutionCutIn(evoSpec, parsed?.fromCard, evoVisualSide === 'ai', meta, () => {
          applyOnlineEventFx(ev, nextView);
          onlineDrainingRef.current = false;
          drainOnlineQueue();
        });
        return;
      }
    }

    // Reveal opponent spell or relic card with a minimum hold time before applying its effect
    if (ev.side === 'opponent') {
      const effectCard = matchEnemyEffectCard(ev, CARD_CATALOG);
      if (effectCard) {
        onlineDrainingRef.current = true;
        if (effectCard.category === 'relic') {
          arcanaAudio.playRelic();
        } else if (effectCard.spellEffect === 'heal_creature_3' || effectCard.spellEffect === 'cleanse_and_draw') {
          arcanaAudio.playHeal();
        } else if (effectCard.spellEffect === 'tide_shield_2') {
          arcanaAudio.playShield();
        } else {
          arcanaAudio.playSpell();
        }

        const spellMeta = effectCard.category === 'spell' ? getSpellEffectSummary(effectCard) : null;
        let targetBadge: string | undefined;
        if (effectCard.category === 'relic' && typeof ev.slot === 'number') {
          const oppTarget = view.opponent.board[ev.slot];
          targetBadge =
            oppTarget && !oppTarget.isHidden
              ? CARD_MAP[oppTarget.cardId]?.name
              : `Carta Oculta · Pos. ${ev.slot + 1}`;
        } else if (effectCard.spellEffect === 'aoe_ember_1') {
          targetBadge = 'Seu Campo';
        } else if (effectCard.spellEffect === 'cleanse_and_draw') {
          targetBadge = 'Mão Inimiga';
        } else if (effectCard.spellEffect === 'tide_shield_2') {
          targetBadge = 'Núcleo Inimigo';
        } else if (ev.targetSlot === 'core') {
          targetBadge = ev.targetSide === 'me' ? 'Seu Núcleo' : 'Núcleo Inimigo';
        } else if (typeof ev.targetSlot === 'number') {
          const tBoard = ev.targetSide === 'me' ? view.me.board : view.opponent.board;
          const tCreature = tBoard[ev.targetSlot];
          targetBadge =
            tCreature && !tCreature.isHidden
              ? CARD_MAP[tCreature.cardId]?.name
              : `Carta Oculta · Pos. ${ev.targetSlot + 1}`;
        }

        const revealMeta: CutInPreviewMeta = {
          summaryText: effectCard.category === 'relic' ? getRelicEffectSummary(effectCard) : spellMeta?.summaryText,
          summaryTone: effectCard.category === 'relic' ? 'neutral' : spellMeta?.summaryTone,
          extraBadge: targetBadge
        };
        triggerCutIn(
          effectCard,
          effectCard.category === 'relic' ? 'RELÍQUIA INIMIGA' : 'MAGIA INIMIGA',
          ELEMENTS[effectCard.element].color,
          () => {
            applyOnlineEventFx(ev, nextView);
            onlineDrainingRef.current = false;
            drainOnlineQueue();
          },
          revealMeta,
          getEnemyEffectRevealMs(animationSpeed)
        );
        return;
      }
    }

    if (ev.kind === 'summon') arcanaAudio.playSummon();
    else if (ev.kind === 'reveal') arcanaAudio.playFlip();
    else if (ev.kind === 'relic') arcanaAudio.playRelic();
    else if (ev.kind === 'spell') arcanaAudio.playSpell();
    else if (ev.kind === 'discard') arcanaAudio.playDragRelease();
    applyOnlineEventFx(ev, nextView);
    drainOnlineQueue();
  }, [animationSpeed, applyOnlineEventFx, runOnlineAttackChoreography, triggerAnim, triggerCutIn, triggerEvolutionCutIn, view.me.board, view.opponent.board]);

  // Resume online event queue automatically after each cut-in or choreography completes
  useEffect(() => {
    if (isOnline && !cutIn && !choreoRunning && onlineQueueRef.current.length > 0) {
      drainOnlineQueue();
    }
  }, [isOnline, cutIn, choreoRunning, drainOnlineQueue]);

  // Subscribe to online match WebSocket updates
  useEffect(() => {
    if (!isOnline || !onlineClient) return;
    onlineClient.setCallbacks({
      onState: (nextView, newEvents) => {
        setOnlineEndTurnPending(false);
        if (newEvents.length > 0) {
          for (const ev of newEvents) {
            onlineQueueRef.current.push({ event: ev, nextView });
          }
          drainOnlineQueue();
        } else if (!onlineDrainingRef.current && !cutInActiveRef.current) {
          setOnlineView(nextView);
        }
        if (!nextView.myTurn) {
          setSelectedHandIdx(null);
          setEvolveSlot(null);
        }
      },
      onOpponentStatus: (connected) => {
        setOnlineView((prev) => (prev ? { ...prev, opponentConnected: connected } : prev));
        setFeedback(
          connected
            ? 'Oponente reconectado à arena.'
            : 'Oponente desconectou — aguardando reconexão...'
        );
      },
      onError: (msg) => {
        setOnlineEndTurnPending(false);
        arcanaAudio.playError();
        setFeedback(msg);
      },
      onClose: () => {
        setOnlineEndTurnPending(false);
        setFeedback('Conexão encerrada com o servidor.');
      }
    });
  }, [isOnline, onlineClient, drainOnlineQueue]);

  // Cleanup timers and active animations on unmount
  useEffect(() => {
    return () => {
      if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
      if (autoResolveTimerRef.current) window.clearTimeout(autoResolveTimerRef.current);
      if (cutInTimerRef.current) window.clearTimeout(cutInTimerRef.current);
      clearChoreography();
      cutInDoneRef.current = null;
      cutInActiveRef.current = false;
    };
  }, [clearChoreography]);

  // Persist victory / discovery once per match + celebratory FX
  useEffect(() => {
    if (view.status !== 'playing' && !reportedResultRef.current) {
      reportedResultRef.current = true;
      const discovered = isOnline
        ? Array.from(
            new Set([
              ...view.me.hand,
              ...view.me.board.map((c) => c?.cardId).filter((id): id is string => Boolean(id)),
              ...view.opponent.board.map((c) => c?.cardId).filter((id): id is string => Boolean(id))
            ])
          )
        : game.discoveredInMatch;
      const won = view.status === 'victory';
      const summary: Omit<MatchSummaryInput, 'xpGained'> = {
        mode: isOnline ? 'online' : 'local',
        opponentName: view.opponent.name || (isOnline ? 'Oponente Online' : 'Computador'),
        difficulty: isOnline ? 'online' : localDifficulty,
        result: won ? 'victory' : 'defeat',
        turns: Math.max(1, view.turn),
        playerCoreHp: Math.max(0, Math.min(30, view.me.coreHp)),
        opponentCoreHp: Math.max(0, Math.min(30, view.opponent.coreHp)),
        evolutions: view.myEvolutions,
        cardsPlayed: isOnline ? Math.max(0, view.turn) : game.stats.playerCardsPlayed,
        damageDealt: isOnline ? Math.max(0, 30 - view.opponent.coreHp) : game.stats.playerDamageDealt,
        creaturesDefeated: isOnline ? 0 : game.stats.playerCreaturesDefeated,
        handSize: view.handSize
      };
      onProgressUpdate(discovered, won, view.myEvolutions, summary);
      if (won) {
        arcanaAudio.playVictory();
        triggerHaptic('victory');
        particleRef.current?.confettiVictory();
      } else {
        arcanaAudio.playDefeat();
        triggerHaptic('defeat');
      }
    }
  }, [
    view.status,
    view.turn,
    view.handSize,
    view.me.coreHp,
    view.me.hand,
    view.me.board,
    view.opponent.name,
    view.opponent.coreHp,
    view.opponent.board,
    view.myEvolutions,
    isOnline,
    localDifficulty,
    game.discoveredInMatch,
    game.stats.playerCardsPlayed,
    game.stats.playerDamageDealt,
    game.stats.playerCreaturesDefeated,
    onProgressUpdate
  ]);

  // Keyboard shortcuts: Esc/P to Pause (or skip cut-in / close modals), M to Mute, R to Restart
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (cutIn && (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        finishCutIn();
        return;
      }
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        if (spotlight) {
          setSpotlight(null);
          return;
        }
        if (infoTab) {
          setInfoTab(null);
          return;
        }
        if (showLog) {
          setShowLog(false);
          return;
        }
        if (evolveSlot !== null) {
          setEvolveSlot(null);
          return;
        }
        if (selectedHandIdx !== null) {
          setSelectedHandIdx(null);
          return;
        }
        setPaused((p) => !p);
      } else if (e.key.toLowerCase() === 'm') {
        arcanaAudio.muted = !arcanaAudio.muted;
        setMuted(arcanaAudio.muted);
      } else if (e.key.toLowerCase() === 'r' && !isOnline && (paused || view.status !== 'playing')) {
        restartMatch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cutIn, finishCutIn, spotlight, infoTab, showLog, evolveSlot, selectedHandIdx, paused, isOnline, view.status, restartMatch]);

  // Automated leveled bot turn loop (local mode only)
  useEffect(() => {
    if (
      isOnline ||
      paused ||
      cutIn !== null ||
      choreoRunning ||
      flyingCard !== null ||
      game.status !== 'playing' ||
      game.activeSide !== 'ai'
    ) {
      return;
    }

    aiTimerRef.current = window.setTimeout(() => {
      if (cutInActiveRef.current || choreoBusyRef.current) return;
      const action = computeNextAiAction(game, localDifficulty);
      if (action.type === 'summon') {
        const res = summonCreature(game, 'ai', action.handIndex, action.slot);
        if (res.ok) {
          const commitSummon = () => {
            triggerAnim(`ai-${action.slot}`, 'animate-flip-in', 540);
            burstSlot('ai', action.slot, '#D4A359', 20, 'burst');
            pushPopup('ai', action.slot, 'OCULTA', 'summon', `Pos. ${action.slot + 1}`);
            setFeedback(
              res.state.log[0] ? mapEventForSeat(res.state.log[0], 'player').text : 'Adversário posicionou uma carta oculta.'
            );
            setGame(res.state);
          };
          arcanaAudio.playSummon();
          commitSummon();
        } else {
          setGame(endTurn(game));
        }
      } else if (action.type === 'evolve') {
        const prevCreature = game.players.ai.board[action.slot];
        const prevCard = prevCreature ? CARD_MAP[prevCreature.cardId] : undefined;
        const res = evolveCreature(game, 'ai', action.slot, action.targetId);
        if (res.ok) {
          const evoCard = CARD_MAP[action.targetId];
          const nextAiCreature = res.state.players.ai.board[action.slot];
          const commitAiEvolve = () => {
            triggerAnim(`ai-${action.slot}`, 'animate-evolve', 660);
            triggerZoomPulse();
            burstSlot('ai', action.slot, '#F4C86A', 30, 'rise');
            emitEvolveFeedback('ai', action.slot, prevCard, evoCard, prevCreature?.damageTaken ?? 0);
            setFeedback(res.state.log[0]?.text ?? 'Adversário evoluiu criatura.');
            setGame(res.state);
          };
          const evoSpec = resolveEvolutionVideo(prevCreature?.cardId, action.targetId, CARD_MAP);
          arcanaAudio.playEvolve();
          triggerHaptic('evolve');
          if (evoSpec) {
            const meta: CutInPreviewMeta = {
              effectiveAttack: nextAiCreature ? getCreatureAttack(nextAiCreature) : evoCard?.attack,
              currentDef: nextAiCreature ? getCreatureCurrentDef(nextAiCreature) : evoCard?.defense,
              maxDef: nextAiCreature ? getCreatureMaxDef(nextAiCreature) : evoCard?.defense,
              relicCount: nextAiCreature?.relics.length ?? 0,
              isEvolved: true,
              hasShieldReady: evoCard?.talent === 'obsidian_shell',
              summaryText: `Est. ${'I'.repeat(evoCard?.stage ?? 2)}`,
              summaryTone: 'heal_out'
            };
            triggerEvolutionCutIn(evoSpec, prevCard, true, meta, commitAiEvolve);
          } else {
            commitAiEvolve();
          }
        } else {
          setGame(endTurn(game));
        }
      } else if (action.type === 'relic') {
        const relicCard = CARD_MAP[game.players.ai.hand[action.handIndex]];
        const targetAi = game.players.ai.board[action.slot];
        const res = equipRelic(game, 'ai', action.handIndex, action.slot);
        if (res.ok) {
          const relicDelta = getRelicEffectSummary(relicCard);
          const commitRelic = () => {
            triggerAnim(`ai-${action.slot}`, 'animate-zoom-pulse', 440);
            burstSlot('ai', action.slot, '#E7B75F', 18, 'rise');
            pushPopup('ai', action.slot, relicDelta, 'relic', relicCard?.name);
            setFeedback(
              res.state.log[0] ? mapEventForSeat(res.state.log[0], 'player').text : 'Adversário equipou relíquia.'
            );
            setGame(res.state);
          };
          arcanaAudio.playRelic();
          if (relicCard) {
            const targetBadge =
              targetAi && targetAi.revealed
                ? CARD_MAP[targetAi.cardId]?.name
                : `Carta Oculta · Pos. ${action.slot + 1}`;
            triggerCutIn(
              relicCard,
              'RELÍQUIA INIMIGA',
              ELEMENTS[relicCard.element].color,
              commitRelic,
              {
                summaryText: relicDelta,
                summaryTone: 'neutral',
                extraBadge: targetBadge
              },
              getEnemyEffectRevealMs(animationSpeed)
            );
          } else {
            commitRelic();
          }
        } else {
          setGame(endTurn(game));
        }
      } else if (action.type === 'spell') {
        const spellCard = CARD_MAP[game.players.ai.hand[action.handIndex]];
        const res = castSpell(game, 'ai', action.handIndex, undefined, action.targetSlot);
        if (res.ok) {
          const elColor = spellCard ? ELEMENTS[spellCard.element].color : '#7AD1E8';
          const safeLogText = res.state.log[0] ? mapEventForSeat(res.state.log[0], 'player').text : undefined;
          const commitSpell = () => {
            if (spellCard?.spellEffect === 'direct_damage_2') {
              arcanaAudio.playDamage(false);
              const tSlot = action.targetSlot ?? game.players.player.board.findIndex((c) => c !== null);
              if (tSlot >= 0 && game.players.player.board[tSlot]) {
                const targetDef = CARD_MAP[game.players.player.board[tSlot]!.cardId];
                const mitigated = targetDef?.talent === 'obsidian_shell' && !game.players.player.board[tSlot]!.shellUsedThisTurn;
                burstSlot('player', tSlot, getDamageColor('player', false), 22, 'slash');
                pushPopup('player', tSlot, mitigated ? '-1 DEF' : '-2 DEF', getDamageTone('player', false, mitigated), mitigated ? 'Casca -1' : spellCard.name);
              } else {
                triggerHpFlash('player');
                burstSlot('player', 'core', getDamageColor('player'), 24, 'slash');
                pushPopup('player', 'core', '-2 Vida', 'dmg_in', spellCard.name);
              }
            } else if (spellCard?.spellEffect === 'aoe_ember_1') {
              arcanaAudio.playDamage(false);
              game.players.player.board.forEach((c, idx) => {
                if (!c) return;
                const td = CARD_MAP[c.cardId];
                const mitigated = td?.talent === 'obsidian_shell' && !c.shellUsedThisTurn;
                burstSlot('player', idx, getDamageColor('player', mitigated), 16, 'slash');
                pushPopup('player', idx, mitigated ? '0' : '-1 DEF', getDamageTone('player', false, mitigated), mitigated ? 'Casca bloqueou' : 'Chuva de Cinzas');
              });
            } else if (spellCard?.spellEffect === 'buff_attack_2' && action.targetSlot !== undefined) {
              burstSlot('ai', action.targetSlot, '#F4C86A', 20, 'spell');
              pushPopup('ai', action.targetSlot, '+2 ATQ', 'buff', 'Neste turno');
            } else if (spellCard?.spellEffect === 'heal_creature_3' && action.targetSlot !== undefined) {
              burstSlot('ai', action.targetSlot, getHealColor('ai'), 22, 'rise');
              pushPopup('ai', action.targetSlot, '+3 DEF', getHealTone('ai'), 'Orvalho');
            } else if (spellCard?.spellEffect === 'tide_shield_2') {
              burstSlot('ai', 'core', getHealColor('ai'), 22, 'rise');
              pushPopup('ai', 'core', '+2 Vida', getHealTone('ai'), 'Muralha de Maré');
            }
            if (spellCard?.spellEffect !== 'heal_creature_3' && spellCard?.spellEffect !== 'tide_shield_2') {
              burstSlot('ai', action.targetSlot ?? 1, elColor, 18, 'spell');
            }
            setFeedback(safeLogText ?? 'Adversário lançou magia.');
            setGame(res.state);
          };
          if (spellCard?.spellEffect === 'heal_creature_3' || spellCard?.spellEffect === 'cleanse_and_draw') {
            arcanaAudio.playHeal();
          } else if (spellCard?.spellEffect === 'tide_shield_2') {
            arcanaAudio.playShield();
          } else {
            arcanaAudio.playSpell();
          }
          if (spellCard) {
            const spellSummary = getSpellEffectSummary(spellCard);
            let targetBadge: string | undefined;
            if (spellCard.spellEffect === 'direct_damage_2') {
              const tSlot = action.targetSlot ?? game.players.player.board.findIndex((c) => c !== null);
              const tCreature = tSlot >= 0 ? game.players.player.board[tSlot] : null;
              targetBadge = tCreature ? CARD_MAP[tCreature.cardId]?.name : 'Seu Núcleo';
            } else if (spellCard.spellEffect === 'aoe_ember_1') {
              targetBadge = 'Seu Campo';
            } else if (spellCard.spellEffect === 'buff_attack_2' || spellCard.spellEffect === 'heal_creature_3') {
              const allyAi = action.targetSlot !== undefined ? game.players.ai.board[action.targetSlot] : null;
              targetBadge =
                allyAi && allyAi.revealed
                  ? CARD_MAP[allyAi.cardId]?.name
                  : action.targetSlot !== undefined
                    ? `Carta Oculta · Pos. ${action.targetSlot + 1}`
                    : undefined;
            } else if (spellCard.spellEffect === 'tide_shield_2') {
              targetBadge = 'Núcleo Inimigo';
            } else if (spellCard.spellEffect === 'cleanse_and_draw') {
              targetBadge = 'Mão Inimiga';
            }
            triggerCutIn(
              spellCard,
              'MAGIA INIMIGA',
              elColor,
              commitSpell,
              {
                summaryText: spellSummary.summaryText,
                summaryTone: spellSummary.summaryTone,
                extraBadge: targetBadge
              },
              getEnemyEffectRevealMs(animationSpeed)
            );
          } else {
            commitSpell();
          }
        } else {
          setGame(endTurn(game));
        }
      } else if (action.type === 'attack') {
        const prevSnapshot = game;
        const prevAttacker = game.players.ai.board[action.slot];
        const attackerCard = prevAttacker ? CARD_MAP[prevAttacker.cardId] : undefined;
        const res = resolveAttack(game, 'ai', action.slot, action.targetSlot);
        if (res.ok) {
          if (prevAttacker && !prevAttacker.revealed) {
            arcanaAudio.playFlip();
            setRevealedOverrideMap((prev) => ({
              ...prev,
              [`ai-${action.slot}`]: toPreRevealSnapshot(prevAttacker)
            }));
            triggerAnim(`ai-${action.slot}`, 'animate-flip-in', 520);
            burstSlot('ai', action.slot, '#F4D38B', 20, 'rise');
          }
          const commitAttack = () => {
            void runAttackChoreography('ai', action.slot, action.targetSlot, prevSnapshot, res, () => {
              setFeedback(res.state.log[0]?.text ?? 'Adversário atacou.');
              setGame(res.state);
            });
          };
          arcanaAudio.playAttack(res.mod > 0);
          if (attackerCard?.videoPath && prevAttacker) {
            const meta = buildLocalAttackCutInMeta(
              prevAttacker,
              attackerCard,
              game.players.player.board,
              action.targetSlot,
              res,
              true
            );
            triggerCutIn(attackerCard, 'ATAQUE INIMIGO', ELEMENTS[attackerCard.element].color, commitAttack, meta);
          } else {
            commitAttack();
          }
        } else {
          setGame(endTurn(game));
        }
      } else if (action.type === 'discard') {
        const res = discardCardFromHand(game, 'ai', action.handIndex);
        if (res.ok) {
          let nextState = res.state;
          if (nextState.players.ai.pendingDiscardOptions && nextState.players.ai.pendingDiscardOptions.length > 0) {
            const pickIdx = pickBestDiscardOptionForAi(nextState, 'ai');
            const pickRes = resolveDiscardPick(nextState, 'ai', pickIdx);
            if (pickRes.ok) nextState = pickRes.state;
          }
          arcanaAudio.playDragRelease();
          const gained = res.energyGained ?? 0;
          if (gained > 0) {
            pushPopup('ai', 'core', `+${gained}⚡`, 'buff', 'Descarte');
          }
          setFeedback(res.state.log[0]?.text ?? 'Adversário descartou uma carta.');
          setGame(nextState);
        } else {
          setGame(endTurn(game));
        }
      } else if (action.type === 'swap') {
        const res = swapCardInHand(game, 'ai', action.handIndex);
        if (res.ok) {
          arcanaAudio.playFlip();
          setFeedback(res.state.log[0]?.text ?? 'Adversário trocou uma carta.');
          setGame(res.state);
        } else {
          setGame(endTurn(game));
        }
      } else {
        arcanaAudio.playTurn();
        const prevCount = game.log.length;
        const next = endTurn(game);
        playEndTurnHealFx(prevCount, next);
        setFeedback(`Turno ${next.turn} — Mão completada (${next.players.player.hand.length}/${next.targetHandSize}). Jogue e encerre o turno.`);
        setGame(next);
      }
    }, Math.max(760, CALLOUT_READ_TIMING.actionCadenceMs + 380));

    return () => {
      if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
    };
  }, [isOnline, localDifficulty, game, paused, cutIn, choreoRunning, flyingCard, animationSpeed, pushPopup, runAttackChoreography, emitEvolveFeedback, triggerAnim, burstSlot, triggerZoomPulse, triggerHpFlash, triggerCutIn, triggerEvolutionCutIn, playEndTurnHealFx]);

  // Auto-resolve ALL remaining player board actions in strict left-to-right order (slot 0 -> 1 -> 2) on Encerrar Turno (local mode)
  useEffect(() => {
    if (isOnline || !autoResolving || paused || cutIn !== null || choreoRunning || flyingCard !== null) return;
    if (game.status !== 'playing' || game.activeSide !== 'player') {
      setAutoResolving(false);
      return;
    }

    autoResolveTimerRef.current = window.setTimeout(() => {
      if (cutInActiveRef.current || choreoBusyRef.current) return;
      const nextSlot = game.players.player.board.findIndex((c) => c !== null && !isCreatureDefeated(c) && !c.hasAttackedThisTurn);
      if (nextSlot >= 0) {
        const prevSnapshot = game;
        const attackerCreature = game.players.player.board[nextSlot];
        const attackerCard = attackerCreature ? CARD_MAP[attackerCreature.cardId] : undefined;
        const res = resolveAttack(game, 'player', nextSlot);
        if (res.ok) {
          const commitAutoAttack = () => {
            void runAttackChoreography('player', nextSlot, undefined, prevSnapshot, res, () => {
              setFeedback(res.state.log[0]?.text ?? 'Ataque resolvido.');
              if (res.state.status !== 'playing') {
                setAutoResolving(false);
              }
              setGame(res.state);
            });
          };
          arcanaAudio.playAttack(res.mod > 0);
          if (attackerCard?.videoPath && attackerCreature) {
            const meta = buildLocalAttackCutInMeta(
              attackerCreature,
              attackerCard,
              game.players.ai.board,
              undefined,
              res,
              false
            );
            triggerCutIn(attackerCard, 'ATAQUE', ELEMENTS[attackerCard.element].color, commitAutoAttack, meta);
          } else {
            commitAutoAttack();
          }
          return;
        }
      }

      // All player board actions resolved — hand off turn to AI and fire end/start-of-turn heals
      arcanaAudio.playTurn();
      const prevCount = game.log.length;
      const next = endTurn(game);
      playEndTurnHealFx(prevCount, next);
      setAutoResolving(false);
      setFeedback(`Turno de ${opponentLabel}...`);
      setGame(next);
    }, Math.max(460, CALLOUT_READ_TIMING.actionCadenceMs + 120));

    return () => {
      if (autoResolveTimerRef.current) window.clearTimeout(autoResolveTimerRef.current);
    };
  }, [isOnline, autoResolving, paused, cutIn, choreoRunning, flyingCard, game, opponentLabel, runAttackChoreography, triggerCutIn, playEndTurnHealFx]);

  const canEvolveFromView = (c: FilteredBoardCreature | null): { allowed: boolean; reason?: string; options: CardDef[] } => {
    if (view.status !== 'playing' || !view.myTurn) {
      return { allowed: false, reason: 'Não é o seu turno.', options: [] };
    }
    if (view.phase === 'combat' || view.phase === 'end') {
      return { allowed: false, reason: 'Evoluções ocorrem antes do combate.', options: [] };
    }
    if (!c) return { allowed: false, reason: 'Posição vazia.', options: [] };
    if (c.currentDef <= 0) return { allowed: false, reason: 'Criatura abatida (DEF 0) não pode evoluir.', options: [] };
    const def = CARD_MAP[c.cardId];
    const evolutionIds = def?.evolutions ?? [];
    if (evolutionIds.length === 0) return { allowed: false, reason: 'Forma final alcançada.', options: [] };
    if (c.turnsOnBoard < 1) return { allowed: false, reason: 'Precisa estar em campo desde o início do turno.', options: [] };
    if (c.evolvedThisTurn) return { allowed: false, reason: 'Já evoluiu neste turno.', options: [] };
    return { allowed: true, options: evolutionIds.map((id) => CARD_MAP[id]).filter(Boolean) };
  };

  const executeCastImmediateSpell = (index: number, card: CardDef) => {
    if (isOnline && onlineClient) {
      onlineClient.send({ type: 'CAST_SPELL', handIndex: index });
      setSelectedHandIdx(null);
      return;
    }
    const res = castSpell(game, 'player', index);
    if (res.ok) {
      const commitSpell = () => {
        if (card.spellEffect === 'cleanse_and_draw') {
          burstSlot('player', 1, '#5EE6A0', 26, 'rise');
          pushPopup('player', 1, '+2 CARTAS', 'buff', card.name);
        } else if (card.spellEffect === 'tide_shield_2') {
          burstSlot('player', 'core', getHealColor('player'), 26, 'rise');
          pushPopup('player', 'core', '+2 Vida', getHealTone('player'), card.name);
          const buffedSlot = game.players.player.board.findIndex((c) => c !== null && !isCreatureDefeated(c));
          if (buffedSlot >= 0) {
            pushPopup('player', buffedSlot, '+1 DEF', 'shield', 'Muralha (turno)');
          }
        } else {
          arcanaAudio.playDamage(false);
          game.players.ai.board.forEach((enemy, eIdx) => {
            if (!enemy) return;
            const ed = CARD_MAP[enemy.cardId];
            if (!enemy.revealed && ed) {
              triggerAnim(`ai-${eIdx}`, 'animate-flip-in', 520);
            }
            const mitigated = ed?.talent === 'obsidian_shell' && !enemy.shellUsedThisTurn;
            const died = res.state.players.ai.board[eIdx] === null;
            burstSlot('ai', eIdx, getDamageColor('ai', mitigated), died ? 28 : 18, 'spell');
            pushPopup(
              'ai',
              eIdx,
              mitigated ? '0 (Casca)' : died ? '-1 KO!' : '-1 DEF',
              getDamageTone('ai', died, mitigated),
              mitigated ? 'Casca bloqueou' : !enemy.revealed ? 'Revelada!' : 'Chuva de Cinzas'
            );
          });
        }
        setFeedback(res.state.log[0]?.text ?? `${card.name} conjurada.`);
        setGame(res.state);
      };
      if (card.spellEffect === 'cleanse_and_draw') arcanaAudio.playHeal();
      else if (card.spellEffect === 'tide_shield_2') arcanaAudio.playShield();
      else arcanaAudio.playSpell();
      triggerHaptic('spell');
      setSelectedHandIdx(null);
      commitSpell();
    } else {
      arcanaAudio.playError();
      setFeedback(res.error ?? 'Não foi possível conjurar agora.');
    }
  };

  const handleHandCardClick = (index: number) => {
    if (paused || autoResolving || cutInActiveRef.current || choreoBusyRef.current || view.status !== 'playing' || !view.myTurn) return;
    if (view.phase === 'combat') {
      arcanaAudio.playError();
      setFeedback('Você está na Fase de Combate. Ataque com suas criaturas ou encerre o turno.');
      return;
    }
    const cardId = view.me.hand[index];
    const card = CARD_MAP[cardId];
    if (!card) return;

    if (selectedHandIdx === index) {
      arcanaAudio.playDragRelease();
      triggerHaptic('tap');
      setSelectedHandIdx(null);
      setFeedback('Seleção cancelada.');
      return;
    }

    arcanaAudio.playSelect();
    triggerHaptic('tap');
    setSelectedHandIdx(index);

    if (card.cost > view.me.energy) {
      const swapHint = !view.me.usedSwapThisTurn && view.me.deckCount > 0 ? 'Trocar (Grátis)' : 'Troca indisponível';
      const discardHint =
        view.me.swappedHandIndex === index
          ? 'recebida na troca'
          : view.me.usedDiscardThisTurn
            ? 'Descarte já usado'
            : `Descartar (+${Math.min(card.cost, Math.max(0, 10 - view.me.energy))}⚡)`;
      setFeedback(`${card.name} custa ${card.cost}⚡ (você tem ${view.me.energy}⚡). Use ${discardHint} ou ${swapHint}.`);
      return;
    }

    if (card.category === 'creature') {
      setFeedback(`Toque em uma posição livre para invocar ${card.name}, ou escolha Descartar / Trocar.`);
    } else if (card.category === 'relic') {
      setFeedback(`Toque em uma criatura aliada para equipar ${card.name} (${getRelicEffectSummary(card)}), ou Descarte / Troque.`);
    } else if (card.spellEffect === 'aoe_ember_1' || card.spellEffect === 'cleanse_and_draw' || card.spellEffect === 'tide_shield_2') {
      setFeedback(`Toque em Jogar (${card.cost}⚡) para conjurar ${card.name}, ou escolha Descartar / Trocar.`);
    } else if (card.spellEffect === 'direct_damage_2') {
      setFeedback(`Toque em uma criatura inimiga ou no Núcleo adversário (-2 dano), ou Descarte / Troque.`);
    } else {
      setFeedback(`Toque em uma criatura aliada para aplicar ${card.name}, ou Descarte / Troque.`);
    }
  };

  const handlePlaySelectedCard = () => {
    if (selectedHandIdx === null || paused || autoResolving || cutInActiveRef.current || choreoBusyRef.current || view.status !== 'playing' || !view.myTurn) return;
    if (view.phase === 'combat') {
      arcanaAudio.playError();
      setFeedback('Você está na Fase de Combate.');
      return;
    }
    const card = CARD_MAP[view.me.hand[selectedHandIdx]];
    if (!card) return;
    if (card.cost > view.me.energy) {
      arcanaAudio.playError();
      triggerHaptic('tap');
      setFeedback(`Energia insuficiente para jogar ${card.name} (custa ${card.cost}⚡).`);
      return;
    }
    if (card.category === 'spell' && (card.spellEffect === 'aoe_ember_1' || card.spellEffect === 'cleanse_and_draw' || card.spellEffect === 'tide_shield_2')) {
      executeCastImmediateSpell(selectedHandIdx, card);
      return;
    }
    arcanaAudio.playSelect();
    if (card.category === 'creature') {
      setFeedback(`Toque em uma posição livre do seu campo para invocar ${card.name}.`);
    } else if (card.category === 'relic') {
      setFeedback(`Toque em uma criatura aliada em campo para equipar ${card.name}.`);
    } else if (card.spellEffect === 'direct_damage_2') {
      setFeedback(`Toque em uma criatura inimiga (ou no Núcleo se vazio) para lançar ${card.name}.`);
    } else {
      setFeedback(`Toque em uma criatura aliada em campo para aplicar ${card.name}.`);
    }
  };

  const handleDiscardSelectedCard = () => {
    if (selectedHandIdx === null || paused || autoResolving || cutInActiveRef.current || choreoBusyRef.current || view.status !== 'playing' || !view.myTurn) return;
    if (view.phase === 'combat') {
      arcanaAudio.playError();
      setFeedback('Descartes só podem ser feitos antes do combate.');
      return;
    }
    const card = CARD_MAP[view.me.hand[selectedHandIdx]];
    if (!card) return;
    if (isOnline && onlineClient) {
      onlineClient.send({ type: 'DISCARD_CARD', handIndex: selectedHandIdx });
      setSelectedHandIdx(null);
      return;
    }
    const res = discardCardFromHand(game, 'player', selectedHandIdx);
    if (res.ok) {
      arcanaAudio.playDragRelease();
      triggerHaptic('tap');
      setSelectedHandIdx(null);
      if ((res.energyGained ?? 0) > 0) {
        pushPopup('player', 'core', `+${res.energyGained}⚡`, 'buff', 'Descarte');
      }
      setFeedback(res.state.log[0]?.text ?? `${card.name} descartada.`);
      setGame(res.state);
    } else {
      arcanaAudio.playError();
      setFeedback(res.error ?? 'Não foi possível descartar esta carta.');
    }
  };

  const handlePickDiscardOption = (optionIndex: number) => {
    if (paused || view.status !== 'playing' || !view.myTurn) return;
    if (isOnline && onlineClient) {
      onlineClient.send({ type: 'PICK_DISCARD', optionIndex });
      return;
    }
    const res = resolveDiscardPick(game, 'player', optionIndex);
    if (res.ok) {
      arcanaAudio.playFlip();
      triggerHaptic('tap');
      const chosenName = res.chosenCardId ? (CARD_MAP[res.chosenCardId]?.name ?? res.chosenCardId) : 'Carta';
      pushPopup('player', 'core', 'Reservada', 'relic', chosenName);
      setFeedback(res.state.log[0]?.text ?? `${chosenName} reservada para a próxima rodada.`);
      setGame(res.state);
    } else {
      arcanaAudio.playError();
      setFeedback(res.error ?? 'Não foi possível reservar esta carta.');
    }
  };

  const handleSwapSelectedCard = () => {
    if (selectedHandIdx === null || paused || autoResolving || cutInActiveRef.current || choreoBusyRef.current || view.status !== 'playing' || !view.myTurn) return;
    if (view.phase === 'combat') {
      arcanaAudio.playError();
      setFeedback('Trocas só podem ser feitas antes do combate.');
      return;
    }
    const card = CARD_MAP[view.me.hand[selectedHandIdx]];
    if (!card) return;
    if (isOnline && onlineClient) {
      onlineClient.send({ type: 'SWAP_CARD', handIndex: selectedHandIdx });
      setSelectedHandIdx(null);
      return;
    }
    const res = swapCardInHand(game, 'player', selectedHandIdx);
    if (res.ok) {
      arcanaAudio.playFlip();
      triggerHaptic('tap');
      setSelectedHandIdx(null);
      setFeedback(res.state.log[0]?.text ?? `${card.name} trocada.`);
      setGame(res.state);
    } else {
      arcanaAudio.playError();
      setFeedback(res.error ?? 'Não foi possível trocar esta carta.');
    }
  };

  const handlePlayerSlotClick = (slot: number) => {
    if (paused || autoResolving || cutInActiveRef.current || choreoBusyRef.current || view.status !== 'playing' || !view.myTurn) return;
    const occupied = view.me.board[slot];

    // Playing selected card from hand
    if (selectedHandIdx !== null) {
      const card = CARD_MAP[view.me.hand[selectedHandIdx]];
      if (card?.category === 'creature') {
        if (isOnline && onlineClient) {
          onlineClient.send({ type: 'SUMMON', handIndex: selectedHandIdx, slot });
          setSelectedHandIdx(null);
          return;
        }
        const res = summonCreature(game, 'player', selectedHandIdx, slot);
        if (res.ok) {
          const elColor = ELEMENTS[card.element].color;
          const commitSummon = () => {
            triggerAnim(`player-${slot}`, 'animate-flip-in', 540);
            burstSlot('player', slot, elColor, 26, 'burst');
            pushPopup('player', slot, `${card.attack}/${card.defense}`, 'summon', 'Invocada');
            setFeedback(res.state.log[0]?.text ?? 'Criatura invocada!');
            setGame(res.state);
          };
          arcanaAudio.playSummon();
          triggerHaptic('summon');
          setSelectedHandIdx(null);
          commitSummon();
        } else {
          arcanaAudio.playError();
          setFeedback(res.error ?? 'Posição inválida.');
        }
        return;
      }
      if (card?.category === 'relic') {
        if (isOnline && onlineClient) {
          onlineClient.send({ type: 'EQUIP_RELIC', handIndex: selectedHandIdx, slot });
          setSelectedHandIdx(null);
          return;
        }
        const res = equipRelic(game, 'player', selectedHandIdx, slot);
        if (res.ok) {
          const relicDelta = getRelicEffectSummary(card);
          const commitRelic = () => {
            triggerAnim(`player-${slot}`, 'animate-zoom-pulse', 440);
            burstSlot('player', slot, '#E7B75F', 24, 'rise');
            pushPopup('player', slot, relicDelta, 'relic', card.name);
            setFeedback(res.state.log[0]?.text ?? 'Relíquia equipada.');
            setGame(res.state);
          };
          arcanaAudio.playRelic();
          triggerHaptic('summon');
          setSelectedHandIdx(null);
          commitRelic();
        } else {
          arcanaAudio.playError();
          setFeedback(res.error ?? 'Escolha uma criatura aliada.');
        }
        return;
      }
      if (card?.category === 'spell' && (card.spellEffect === 'buff_attack_2' || card.spellEffect === 'heal_creature_3')) {
        if (isOnline && onlineClient) {
          onlineClient.send({ type: 'CAST_SPELL', handIndex: selectedHandIdx, targetSlot: slot });
          setSelectedHandIdx(null);
          return;
        }
        const prevTarget = game.players.player.board[slot];
        const res = castSpell(game, 'player', selectedHandIdx, 'player', slot);
        if (res.ok) {
          const isHeal = card.spellEffect === 'heal_creature_3';
          const healedAmount = prevTarget ? Math.min(3, prevTarget.damageTaken) : 0;
          const commitSpell = () => {
            if (isHeal) {
              burstSlot('player', slot, getHealColor('player'), 26, 'rise');
              pushPopup('player', slot, `+${healedAmount} DEF`, getHealTone('player'), card.name);
            } else {
              burstSlot('player', slot, '#F4C86A', 24, 'spell');
              pushPopup('player', slot, '+2 ATQ', 'buff', 'Temporário (turno)');
            }
            triggerAnim(`player-${slot}`, 'animate-zoom-pulse', 440);
            setFeedback(res.state.log[0]?.text ?? 'Magia aplicada.');
            setGame(res.state);
          };
          if (isHeal) arcanaAudio.playHeal();
          else arcanaAudio.playSpell();
          triggerHaptic('spell');
          setSelectedHandIdx(null);
          commitSpell();
        } else {
          arcanaAudio.playError();
          setFeedback(res.error ?? 'Alvo inválido.');
        }
        return;
      }
    }

    if (!occupied) return;
    if (occupied.currentDef <= 0) {
      arcanaAudio.playError();
      setFeedback('Criatura abatida (DEF 0) não pode agir nem evoluir.');
      return;
    }

    const launchPlayerAttack = () => {
      if (isOnline && onlineClient) {
        onlineClient.send({ type: 'ATTACK', slot });
        return;
      }
      if (choreoBusyRef.current) return;
      const prevSnapshot = game;
      const atkCard = CARD_MAP[occupied.cardId];
      const res = resolveAttack(game, 'player', slot);
      if (res.ok) {
        const commitAttack = () => {
          void runAttackChoreography('player', slot, undefined, prevSnapshot, res, () => {
            setFeedback(res.state.log[0]?.text ?? 'Ataque resolvido.');
            setGame(res.state);
          });
        };
        arcanaAudio.playAttack(res.mod > 0);
        const atkCreature = prevSnapshot.players.player.board[slot];
        if (atkCard?.videoPath && atkCreature) {
          const meta = buildLocalAttackCutInMeta(
            atkCreature,
            atkCard,
            prevSnapshot.players.ai.board,
            undefined,
            res,
            false
          );
          triggerCutIn(atkCard, 'ATAQUE', ELEMENTS[atkCard.element].color, commitAttack, meta);
        } else {
          commitAttack();
        }
      }
    };

    const openCreatureSpotlight = () => {
      const def = CARD_MAP[occupied.cardId];
      if (def) {
        setSpotlight({
          card: def,
          side: 'player',
          slot,
          label: 'Sua Criatura',
          effectiveAttack: getEffectiveAtk(occupied),
          currentDef: occupied.currentDef,
          maxDef: occupied.maxDef,
          creature: occupied,
          opposingCreature: view.opponent.board[slot],
          opposingBoard: view.opponent.board
        });
      }
    };

    // In combat phase -> attack!
    if (view.phase === 'combat') {
      if (occupied.hasAttackedThisTurn) {
        openCreatureSpotlight();
        return;
      }
      launchPlayerAttack();
      return;
    }

    // Before combat: if an affordable evolution is available, open branching evolution picker!
    const evoCheck = canEvolveFromView(occupied);
    if (evoCheck.allowed && evoCheck.options.some((o) => o.cost <= player.energy)) {
      arcanaAudio.playFlip();
      triggerHaptic('tap');
      setEvolveSlot(slot);
      return;
    }

    // Otherwise attack smoothly straight from main phase
    if (!occupied.hasAttackedThisTurn) {
      launchPlayerAttack();
    } else {
      openCreatureSpotlight();
    }
  };

  const handleEnemyCoreClick = () => {
    if (cutInActiveRef.current || choreoBusyRef.current) return;
    if (!paused && !autoResolving && view.status === 'playing' && view.myTurn && selectedHandIdx !== null) {
      const card = CARD_MAP[view.me.hand[selectedHandIdx]];
      if (card?.category === 'spell' && card.spellEffect === 'direct_damage_2') {
        const hasEnemyCreature = view.opponent.board.some((c) => c !== null);
        if (hasEnemyCreature) {
          arcanaAudio.playError();
          setFeedback('Há criaturas inimigas em campo — escolha uma criatura para atingir com Lança de Brasa.');
          return;
        }
        if (isOnline && onlineClient) {
          onlineClient.send({ type: 'CAST_SPELL', handIndex: selectedHandIdx });
          setSelectedHandIdx(null);
          return;
        }
        const res = castSpell(game, 'player', selectedHandIdx, 'ai');
        if (res.ok) {
          const commitSpell = () => {
            arcanaAudio.playDamage(true);
            triggerHpFlash('ai');
            burstSlot('ai', 'core', getDamageColor('ai'), 26, 'slash');
            pushPopup('ai', 'core', '-2 Vida', 'dmg_out', card.name);
            setFeedback(res.state.log[0]?.text ?? 'Lança de Brasa atingiu o Núcleo adversário.');
            setGame(res.state);
          };
          arcanaAudio.playSpell();
          triggerHaptic('spell');
          setSelectedHandIdx(null);
          commitSpell();
        }
        return;
      }
    }
    setInfoTab('rules');
  };

  const handleEnemySlotClick = (slot: number) => {
    if (cutInActiveRef.current || choreoBusyRef.current) return;
    if (!paused && !autoResolving && view.status === 'playing' && view.myTurn && selectedHandIdx !== null) {
      const card = CARD_MAP[view.me.hand[selectedHandIdx]];
      if (card?.category === 'spell' && card.spellEffect === 'direct_damage_2') {
        if (!view.opponent.board[slot] && view.opponent.board.some((c) => c !== null)) {
          arcanaAudio.playError();
          setFeedback('Há criaturas inimigas em campo — escolha uma criatura para atingir com Lança de Brasa.');
          return;
        }
        if (isOnline && onlineClient) {
          onlineClient.send({ type: 'CAST_SPELL', handIndex: selectedHandIdx, targetSlot: slot });
          setSelectedHandIdx(null);
          return;
        }
        const targetEnemy = game.players.ai.board[slot];
        const targetDef = targetEnemy ? CARD_MAP[targetEnemy.cardId] : undefined;
        const mitigated = Boolean(targetEnemy && targetDef?.talent === 'obsidian_shell' && !targetEnemy.shellUsedThisTurn);
        const res = castSpell(game, 'player', selectedHandIdx, 'ai', slot);
        if (res.ok) {
          const hadEnemyCreature = targetEnemy !== null;
          const wasHiddenEnemy = Boolean(targetEnemy && !targetEnemy.revealed);
          const died = hadEnemyCreature && res.state.players.ai.board[slot] === null;
          const dmgDealt = mitigated ? 1 : 2;
          const commitSpell = () => {
            arcanaAudio.playDamage(true);
            if (hadEnemyCreature) {
              if (wasHiddenEnemy) arcanaAudio.playFlip();
              triggerAnim(`ai-${slot}`, wasHiddenEnemy ? 'animate-flip-in' : 'animate-hit', wasHiddenEnemy ? 520 : 300);
              burstSlot('ai', slot, getDamageColor('ai', false), died ? 30 : 24, 'slash');
              pushPopup(
                'ai',
                slot,
                died ? `-${dmgDealt} KO!` : `-${dmgDealt} DEF`,
                getDamageTone('ai', died, false),
                wasHiddenEnemy ? 'Revelada!' : mitigated ? 'Casca -1' : card.name
              );
            } else {
              triggerHpFlash('ai');
              burstSlot('ai', 'core', getDamageColor('ai'), 26, 'slash');
              pushPopup('ai', 'core', '-2 Vida', 'dmg_out', card.name);
            }
            setFeedback(res.state.log[0]?.text ?? 'Lança de Brasa atingiu o alvo.');
            setGame(res.state);
          };
          arcanaAudio.playSpell();
          triggerHaptic('spell');
          setSelectedHandIdx(null);
          commitSpell();
        }
        return;
      }
    }

    // If no targeting spell is active: protect hidden cards from being inspected, open Close-up 3D for revealed ones!
    const enemyCreature = revealedOverrideMap[`ai-${slot}`] ?? view.opponent.board[slot];
    if (enemyCreature) {
      if (enemyCreature.isHidden || enemyCreature.cardId === HIDDEN_CARD_ID) {
        arcanaAudio.playSelect();
        triggerAnim(`ai-${slot}`, 'animate-zoom-pulse', 340);
        setFeedback(`Carta inimiga na Pos. ${slot + 1} está oculta — revela ao atacar, defender ou sofrer efeito.`);
        return;
      }
      const def = CARD_MAP[enemyCreature.cardId];
      if (def) {
        setSpotlight({
          card: def,
          side: 'ai',
          slot,
          label: 'Criatura Inimiga',
          effectiveAttack: getEffectiveAtk(enemyCreature),
          currentDef: enemyCreature.currentDef,
          maxDef: enemyCreature.maxDef,
          creature: enemyCreature,
          opposingCreature: view.me.board[slot],
          opposingBoard: view.me.board
        });
      }
    }
  };

  const handleConfirmEvolution = (targetCardId: string) => {
    if (evolveSlot === null || autoResolving || cutInActiveRef.current || choreoBusyRef.current) return;
    if (isOnline && onlineClient) {
      onlineClient.send({ type: 'EVOLVE', slot: evolveSlot, targetId: targetCardId });
      setEvolveSlot(null);
      return;
    }
    const slot = evolveSlot;
    const prevCreature = game.players.player.board[slot];
    if (!prevCreature || isCreatureDefeated(prevCreature)) {
      setEvolveSlot(null);
      arcanaAudio.playError();
      setFeedback('Criatura abatida (DEF 0) não pode evoluir.');
      return;
    }
    const prevCard = CARD_MAP[prevCreature.cardId];
    const res = evolveCreature(game, 'player', slot, targetCardId);
    if (res.ok) {
      const evoCard = CARD_MAP[targetCardId];
      const nextCreature = res.state.players.player.board[slot];
      const commitPlayerEvolve = () => {
        triggerAnim(`player-${slot}`, 'animate-evolve', 660);
        triggerZoomPulse();
        burstSlot('player', slot, '#F4C86A', 34, 'rise');
        emitEvolveFeedback('player', slot, prevCard, evoCard, prevCreature?.damageTaken ?? 0);
        setFeedback(res.state.log[0]?.text ?? 'Evolução concluída!');
        setGame(res.state);
      };
      const evoSpec = resolveEvolutionVideo(prevCreature?.cardId, targetCardId, CARD_MAP);
      setEvolveSlot(null);
      arcanaAudio.playEvolve();
      triggerHaptic('evolve');
      if (evoSpec) {
        const meta: CutInPreviewMeta = {
          effectiveAttack: nextCreature ? getCreatureAttack(nextCreature) : evoCard?.attack,
          currentDef: nextCreature ? getCreatureCurrentDef(nextCreature) : evoCard?.defense,
          maxDef: nextCreature ? getCreatureMaxDef(nextCreature) : evoCard?.defense,
          relicCount: nextCreature?.relics.length ?? 0,
          isEvolved: true,
          hasShieldReady: evoCard?.talent === 'obsidian_shell',
          summaryText: `Est. ${'I'.repeat(evoCard?.stage ?? 2)}`,
          summaryTone: 'heal_in'
        };
        triggerEvolutionCutIn(evoSpec, prevCard, false, meta, commitPlayerEvolve);
      } else {
        commitPlayerEvolve();
      }
    } else {
      arcanaAudio.playError();
      setFeedback(res.error ?? 'Energia insuficiente para esta evolução.');
    }
  };

  const handleEndTurn = () => {
    if (
      paused ||
      autoResolving ||
      onlineEndTurnPending ||
      cutInActiveRef.current ||
      choreoBusyRef.current ||
      view.status !== 'playing' ||
      !view.myTurn
    ) {
      return;
    }
    if (view.me.pendingDiscardOptions && view.me.pendingDiscardOptions.length > 0) {
      arcanaAudio.playError();
      setFeedback('Escolha 1 carta para reservar antes de encerrar o turno.');
      return;
    }
    setSelectedHandIdx(null);
    setEvolveSlot(null);
    triggerHaptic('tap');

    const hasPendingActions = view.me.board.some((c) => c !== null && c.currentDef > 0 && !c.hasAttackedThisTurn);

    if (isOnline && onlineClient) {
      setOnlineEndTurnPending(true);
      if (hasPendingActions) {
        arcanaAudio.playSelect();
        setFeedback('Resolvendo ações das suas cartas em ordem...');
      } else {
        arcanaAudio.playTurn();
        setFeedback(`Turno de ${opponentLabel}...`);
      }
      onlineClient.send({ type: 'END_TURN' });
      return;
    }

    if (hasPendingActions) {
      arcanaAudio.playSelect();
      setFeedback('Resolvendo ações das suas cartas em ordem...');
      setAutoResolving(true);
      return;
    }

    arcanaAudio.playTurn();
    const prevCount = game.log.length;
    const next = endTurn(game);
    playEndTurnHealFx(prevCount, next);
    setFeedback(`Turno de ${opponentLabel}...`);
    setGame(next);
  };

  const handleSurrender = () => {
    if (isOnline && onlineClient) {
      onlineClient.send({ type: 'SURRENDER' });
      setConfirmSurrenderOpen(false);
      setPaused(false);
    }
  };

  const handleInspectSelected = () => {
    if (selectedHandIdx !== null) {
      const card = CARD_MAP[view.me.hand[selectedHandIdx]];
      if (card) {
        setSpotlight({
          card,
          label: card.stage ? `Estágio ${'I'.repeat(card.stage)}` : undefined
        });
        return;
      }
    }
    const ownSlot = view.me.board.findIndex(Boolean);
    if (ownSlot >= 0) {
      const creature = view.me.board[ownSlot]!;
      const card = CARD_MAP[creature.cardId];
      if (card) {
        setSpotlight({
          card,
          side: 'player',
          slot: ownSlot,
          label: 'Sua Criatura',
          effectiveAttack: getEffectiveAtk(creature),
          currentDef: creature.currentDef,
          maxDef: creature.maxDef,
          creature,
          opposingCreature: view.opponent.board[ownSlot],
          opposingBoard: view.opponent.board
        });
        return;
      }
    }
    const oppSlot = view.opponent.board.findIndex((c) => c !== null && !c.isHidden && c.cardId !== HIDDEN_CARD_ID);
    if (oppSlot >= 0) {
      const creature = view.opponent.board[oppSlot]!;
      const card = CARD_MAP[creature.cardId];
      if (card) {
        setSpotlight({
          card,
          side: 'ai',
          slot: oppSlot,
          label: 'Criatura Inimiga',
          effectiveAttack: getEffectiveAtk(creature),
          currentDef: creature.currentDef,
          maxDef: creature.maxDef,
          creature,
          opposingCreature: view.me.board[oppSlot],
          opposingBoard: view.me.board
        });
      }
    }
  };

  const player = view.me;
  const ai = view.opponent;
  const evolvingCreature = evolveSlot !== null ? player.board[evolveSlot] : null;
  const evolveOptions: CardDef[] = evolvingCreature
    ? (CARD_MAP[evolvingCreature.cardId]?.evolutions ?? []).map((id) => CARD_MAP[id]).filter(Boolean)
    : [];

  // Compute live dominant elements on board & selected hand card so the sanctuary reacts dynamically
  const playerDominantElement: ElementId | null = (() => {
    const first = player.board.find((c) => c !== null && c.currentDef > 0);
    return first ? (CARD_MAP[first.cardId]?.element ?? null) : null;
  })();
  const opponentDominantElement: ElementId | null = (() => {
    const first = ai.board.find(
      (c) => c !== null && c.currentDef > 0 && !c.isHidden && c.cardId !== HIDDEN_CARD_ID
    );
    return first ? (CARD_MAP[first.cardId]?.element ?? null) : null;
  })();
  const selectedHandElement: ElementId | null =
    selectedHandIdx !== null ? (CARD_MAP[player.hand[selectedHandIdx]]?.element ?? null) : null;
  const aiDisplayHp = Math.max(0, ai.coreHp - pendingCoreDelta.ai);
  const playerDisplayHp = Math.max(0, player.coreHp - pendingCoreDelta.player);
  const aiHpPct = Math.max(0, Math.min(100, Math.round((aiDisplayHp / Math.max(1, ai.maxCoreHp)) * 100)));
  const playerHpPct = Math.max(0, Math.min(100, Math.round((playerDisplayHp / Math.max(1, player.maxCoreHp)) * 100)));

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#090B10] text-[#F5EFE3] select-none">
      {/* Zero-GC pooled particle FX layer */}
      <ParticleCanvas ref={particleRef} />

      {/* Living, card-reactive ancient stone sanctuary backdrop */}
      <SanctuaryBackdrop
        playerElement={playerDominantElement}
        opponentElement={opponentDominantElement}
        selectedElement={selectedHandElement}
        myTurn={view.myTurn}
        phase={view.phase}
        combatReady={pendingAttackCount > 0}
      />

      {/* TOP FORGED SANCTUARY HUD RAIL */}
      <header className="arcana-hud-rail relative z-[35] flex items-center justify-between gap-1.5 sm:gap-3 border-b border-[#D8A756]/30 px-2 py-1.5 sm:px-6 sm:py-2 pt-safe shrink-0">
        {/* Opponent Core Ruby Crest */}
        <div className="relative flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            ref={aiCoreRef}
            type="button"
            onClick={handleEnemyCoreClick}
            className={`arcana-ruby-crest group relative flex min-h-[38px] sm:min-h-[44px] flex-col justify-center overflow-hidden rounded-lg border border-[#D46B62]/55 px-2.5 sm:px-3 py-1 transition-all hover:border-[#F6B27A] ${
              hpFlash.ai ? 'animate-hp-flash' : ''
            }`}
            aria-label={`Vida do Núcleo adversário: ${aiDisplayHp} de ${ai.maxCoreHp}`}
            title="Vida do Núcleo adversário (HP)"
          >
            <div className="flex items-center gap-1.5">
              <Heart className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-[#D94D47] text-[#FFACA6] drop-shadow-[0_0_6px_rgba(242,100,90,0.75)]" />
              <span className="font-mono text-sm sm:text-lg font-bold leading-none tabular-nums text-[#FFF4EA]">
                {aiDisplayHp}
              </span>
              <span className="text-[10.5px] text-[#C8B2AE] hidden sm:inline tabular-nums">/{ai.maxCoreHp}</span>
            </div>
            <div className="mt-1 h-[3px] w-full min-w-[46px] sm:min-w-[72px] overflow-hidden rounded-full bg-black/55">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${aiHpPct}%`,
                  background: 'linear-gradient(90deg, #A92C2B 0%, #F06D5E 100%)'
                }}
              />
            </div>
          </button>
          <span className="md:hidden inline-flex items-center gap-1 text-[10px] font-mono tabular-nums text-[#BEB39D] whitespace-nowrap">
            {isOnline && (
              <span
                data-testid="mobile-opponent-connection"
                className={`inline-flex items-center gap-1 rounded px-1 py-0.5 ${
                  view.opponentConnected
                    ? 'text-[#7FE0A1]'
                    : 'border border-[#F28D85]/45 bg-[#2C1414]/85 text-[#FFB0A9]'
                }`}
                title={view.opponentConnected ? 'Oponente conectado' : 'Oponente desconectado'}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    view.opponentConnected ? 'bg-[#7FE0A1]' : 'bg-[#F28D85] animate-pulse'
                  }`}
                />
                {!view.opponentConnected && <span>Off</span>}
              </span>
            )}
            <span>M{ai.handCount} · G{ai.deckCount}</span>
          </span>
          <div className="hidden md:block truncate">
            <div className="flex items-center gap-1.5 font-display text-xs font-bold tracking-[0.12em] text-[#F5EBD6]">
              <span>{opponentLabel}</span>
              {isOnline && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-mono ${
                    view.opponentConnected ? 'text-[#7FE0A1]' : 'text-[#FFB0A9]'
                  }`}
                  title={view.opponentConnected ? 'Conectado' : 'Desconectado'}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      view.opponentConnected ? 'bg-[#7FE0A1]' : 'bg-[#F28D85] animate-pulse'
                    }`}
                  />
                  {!view.opponentConnected && <span>Desconectado</span>}
                </span>
              )}
            </div>
            <div className="mt-0.5 text-[10.5px] text-[#B0A492] tabular-nums">
              Mão: <span className="font-mono text-[#E8DCC4]">{ai.handCount}</span>
              {' · '}Grimório: <span className="font-mono text-[#E8DCC4]">{ai.deckCount}</span>
              {' · '}Energia: <span className="font-mono text-[#F4D38B]">{ai.energy}/{ai.maxEnergy}</span>
              {ai.hasReservedNextDraw && (
                <>
                  {' · '}
                  <span className="inline-flex items-center gap-0.5 text-[#E7BE70]" title="Oponente reservou uma carta para a próxima rodada">
                    <Bookmark className="h-2.5 w-2.5" />Próx.
                  </span>
                </>
              )}
            </div>
          </div>
          {popups.filter((p) => p.side === 'ai' && p.slot === 'core').map((p) => (
            <div
              key={p.id}
              style={{ top: `${44 + p.stackIndex * 34}px` }}
              className={`animate-popup-burst pointer-events-none absolute left-2 z-50 flex flex-col items-center rounded-lg border px-2 py-0.5 shadow-xl ${POPUP_TONE_CLASS[p.tone]}`}
            >
              <span className="font-mono text-xs sm:text-sm font-bold leading-none whitespace-nowrap">{p.badge}</span>
              {p.detail && <span className="text-[9px] leading-tight opacity-90 whitespace-nowrap">{p.detail}</span>}
            </div>
          ))}
        </div>

        {/* Center Engraved Turn & Phase Ribbon */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 text-[11px] sm:text-xs shrink-0 rounded-lg border border-[#D8A756]/28 bg-[#0D0E13]/85 px-2.5 sm:px-4 py-1.5 shadow-[inset_0_1px_8px_rgba(0,0,0,0.6)]">
          <span className="font-display tabular-nums text-[#F6D383] font-bold tracking-wider">
            T{view.turn}
          </span>
          {isOnline && turnSecondsLeft !== null && (
            <span
              className={`font-mono tabular-nums font-semibold ${
                turnSecondsLeft <= 10 && view.myTurn
                  ? 'text-[#F2746B] animate-pulse'
                  : turnSecondsLeft <= 12
                    ? 'text-[#F28D85]'
                    : 'text-[#89CDE2]'
              }`}
            >
              {turnSecondsLeft}s
            </span>
          )}
          {!isOnline && (
            <span className="hidden sm:inline text-[10.5px] font-medium text-[#B8A98E]">
              {difficultyLabel}
            </span>
          )}
          {isOnline && view.roomCode && (
            <span className="hidden sm:inline text-[10.5px] font-mono text-[#B8A98E]">
              #{view.roomCode}
            </span>
          )}
          <span className="hidden lg:inline text-[#6E5C3E]">·</span>
          <div className="hidden lg:flex items-center gap-2.5">
            {PHASE_LABELS.map((ph, idx) => {
              const active = view.phase === ph.id;
              return (
                <div key={ph.id} className="flex items-center gap-2.5">
                  <span
                    className={
                      active
                        ? 'font-display font-bold tracking-wide text-[#FFE19A] underline decoration-[#E0A74B] decoration-2 underline-offset-[6px]'
                        : 'text-[#7F7A70]'
                    }
                  >
                    {ph.label}
                  </span>
                  {idx < PHASE_LABELS.length - 1 && (
                    <span aria-hidden="true" className="text-[8px] text-[#5B4F3B]">◆</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right utility controls (Regras, Histórico, BGM, SFX, Pausa) */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            tabIndex={-1}
            data-testid="btn-arena-info"
            onClick={() => {
              arcanaAudio.playSelect();
              setInfoTab('rules');
            }}
            aria-label="Abrir regras e matriz elemental"
            className="arcana-iron-btn flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-[#D8B474]/26 text-[#E2D6BE] hover:border-[#E7BE70] hover:text-[#FFE3A0] transition-colors"
          >
            <BookOpen className="h-4 w-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-testid="btn-history"
            onClick={() => {
              arcanaAudio.playSelect();
              setShowLog((v) => !v);
            }}
            aria-label="Abrir histórico de ações"
            title="Histórico de ações da partida"
            className={`arcana-iron-btn relative flex h-9 sm:h-10 items-center justify-center gap-1.5 rounded-lg border px-2.5 sm:px-3 transition-colors ${
              showLog
                ? 'border-[#E7BE70] text-[#FFE3A0]'
                : 'border-[#D8B474]/26 text-[#E2D6BE] hover:border-[#E7BE70] hover:text-[#FFE3A0]'
            }`}
          >
            <ScrollText className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline text-xs font-medium whitespace-nowrap">Histórico</span>
            {view.log.length > 0 && (
              <span className="font-mono text-[10px] font-bold tabular-nums text-[#F4D38B]">
                {Math.min(view.log.length, 99)}
              </span>
            )}
          </button>
          <BgmVolumeControl variant="popover" size="arena" testIdPrefix="arena-bgm" />
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              arcanaAudio.muted = !arcanaAudio.muted;
              setMuted(arcanaAudio.muted);
            }}
            aria-label={muted ? 'Ativar som' : 'Silenciar som'}
            className="arcana-iron-btn flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-[#D8B474]/26 text-[#E2D6BE] hover:border-[#E7BE70] hover:text-[#FFE3A0] transition-colors"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setPaused(true)}
            aria-label="Pausar e menu"
            className="arcana-iron-btn flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-[#D8B474]/26 text-[#E2D6BE] hover:border-[#E7BE70] hover:text-[#FFE3A0] transition-colors"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* MAIN PLAYFIELD (proportional flex rows so cards NEVER get sliced on short mobile iframes!) */}
      <main
        className={`relative z-10 flex flex-1 min-h-0 flex-col items-center justify-center gap-1.5 sm:gap-3 px-2 sm:px-4 py-1 sm:py-2 overflow-hidden ${
          zoomPulse ? 'animate-zoom-pulse' : ''
        }`}
      >
        {/* AI 3 Slots */}
        <div
          className="grid w-full flex-1 min-h-0 max-h-[164px] sm:max-h-[clamp(180px,26vh,240px)] lg:max-h-[clamp(210px,29.5vh,290px)] xl:max-h-[clamp(220px,30vh,300px)] max-w-[520px] sm:max-w-[660px] lg:max-w-[780px] xl:max-w-[840px] grid-cols-3 gap-1.5 sm:gap-5 lg:gap-7"
          data-testid="ai-board"
        >
          {[0, 1, 2].map((slot) => {
            const aiKey = `ai-${slot}`;
            const c = revealedOverrideMap[aiKey] ?? ai.board[slot];
            const isHiddenCard = Boolean(c && (c.isHidden || c.cardId === HIDDEN_CARD_ID));
            const cardDef = c && !isHiddenCard ? CARD_MAP[c.cardId] : null;
            const slotPopups = popups.filter((p) => p.side === 'ai' && p.slot === slot);
            const selectedCard = selectedHandIdx !== null ? CARD_MAP[player.hand[selectedHandIdx]] : null;
            const targetPreview =
              c && selectedCard && view.myTurn && view.phase !== 'combat' && selectedCard.cost <= player.energy
                ? getCardPreviewOnCreature(selectedCard, c, 'ai')
                : null;
            const isAiFlyingSource = flyingCard?.sourceKey === aiKey;
            const aiPendingDmg = pendingDamageMap[aiKey] ?? 0;
            const aiPendingKilled = Boolean(pendingKilledMap[aiKey]);
            return (
              <div
                key={slot}
                ref={(el) => { slotRefs.current[aiKey] = el; }}
                className={`relative flex h-full min-h-0 w-full items-center justify-center rounded-xl perspective-1000 transition-opacity ${
                  animMap[aiKey] ?? ''
                }`}
              >
                <RunicSlot
                  index={slot}
                  elementColor={cardDef ? ELEMENTS[cardDef.element].color : c && isHiddenCard ? '#D8A756' : undefined}
                  targetTone={targetPreview ? 'damage' : 'none'}
                  pendingKilled={aiPendingKilled}
                />
                {c && isHiddenCard ? (
                  <>
                    <div className={`relative z-10 h-full w-full flex items-center justify-center transition-[opacity,transform] duration-150 ${isAiFlyingSource ? 'opacity-0 scale-95 pointer-events-none' : 'opacity-100'}`}>
                      <CardBack
                        size="board"
                        fillHeight
                        hasAttacked={c.hasAttackedThisTurn}
                        targeted={Boolean(targetPreview)}
                        onClick={() => handleEnemySlotClick(slot)}
                        ariaLabel={`Carta oculta inimiga, posição ${slot + 1}`}
                      />
                    </div>
                    {targetPreview && (
                      <span
                        title={targetPreview.detail}
                        className={`animate-preview-pulse pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] sm:text-[10px] font-bold tabular-nums whitespace-nowrap shadow-lg ${POPUP_TONE_CLASS[targetPreview.lethal ? 'destroy' : targetPreview.tone]}`}
                      >
                        {targetPreview.badge}
                      </span>
                    )}
                  </>
                ) : c && cardDef ? (
                  <>
                    <div className={`relative z-10 h-full w-full flex items-center justify-center transition-[opacity,transform] duration-150 ${isAiFlyingSource ? 'opacity-0 scale-95 pointer-events-none' : aiPendingKilled ? 'opacity-45 grayscale-[0.65] scale-95' : 'opacity-100'}`}>
                      <CardView
                        card={cardDef}
                        size="board"
                        fillHeight
                        effectiveAttack={getEffectiveAtk(c)}
                        currentDef={Math.max(0, c.currentDef - aiPendingDmg)}
                        maxDef={c.maxDef}
                        relicCount={c.relics.length}
                        isAttackBuffed={isStatAttackBuffed(c, cardDef)}
                        isDefBuffed={isStatDefBuffed(c, cardDef)}
                        isEvolved={c.evolutionHistory.length > 1}
                        hasShieldReady={cardDef.talent === 'obsidian_shell' && !c.shellUsedThisTurn}
                        onClick={() => handleEnemySlotClick(slot)}
                        ariaLabel={`Inimigo ${cardDef.name}, posição ${slot + 1}`}
                      />
                    </div>
                    {targetPreview && (
                      <span
                        title={targetPreview.detail}
                        className={`animate-preview-pulse pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] sm:text-[10px] font-bold tabular-nums whitespace-nowrap shadow-lg ${POPUP_TONE_CLASS[targetPreview.lethal ? 'destroy' : targetPreview.tone]}`}
                      >
                        {targetPreview.badge}
                      </span>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleEnemySlotClick(slot)}
                    aria-label={`Posição inimiga ${slot + 1} vazia`}
                    className="relative z-10 h-full w-full rounded-xl transition-colors hover:bg-[#D8A756]/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C87A]"
                  >
                    <span className="sr-only">Pos. {slot + 1}</span>
                  </button>
                )}
                {slotPopups.map((p) => (
                  <div
                    key={p.id}
                    style={{ top: `${42 + p.stackIndex * 38}px` }}
                    className={`animate-popup-burst pointer-events-none absolute left-1/2 z-30 flex flex-col items-center rounded-lg border px-2 py-0.5 shadow-[0_8px_22px_rgba(0,0,0,0.72)] ${POPUP_TONE_CLASS[p.tone]}`}
                  >
                    <span className="font-mono text-xs sm:text-sm font-bold leading-none whitespace-nowrap">{p.badge}</span>
                    {p.detail && (
                      <span className="mt-0.5 text-[9px] font-medium leading-none opacity-95 whitespace-nowrap">
                        {p.detail}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>

        {/* Center Carved Sanctuary Battle Banner + Brass Close-Up Medallion */}
        <div className="flex w-full max-w-[940px] shrink-0 items-center justify-center gap-2 sm:gap-3 px-1">
          <div className="hidden md:flex flex-1 min-w-[32px] items-center gap-1.5">
            <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#D8A756]/55" />
            <span aria-hidden="true" className="text-[8px] text-[#D8A756]/70">◆</span>
          </div>
          <p className="flex-1 min-w-0 md:flex-initial md:max-w-[740px] truncate rounded-lg border border-[#D8A756]/42 bg-[#101118]/94 px-3.5 py-1.5 text-center text-[10.5px] sm:text-xs font-medium leading-normal tracking-wide text-[#F3E8D4] shadow-[0_6px_18px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,232,175,0.16)]">
            {feedback}
          </p>
          <button
            type="button"
            data-testid="btn-closeup"
            onClick={handleInspectSelected}
            disabled={
              selectedHandIdx === null &&
              !player.board.some(Boolean) &&
              !ai.board.some((c) => c !== null && !c.isHidden && c.cardId !== HIDDEN_CARD_ID)
            }
            aria-label="Abrir close-up 3D da carta"
            className="arcana-iron-btn flex h-8 w-8 sm:h-8.5 sm:w-8.5 shrink-0 items-center justify-center rounded-lg border border-[#D8A756]/55 text-[#F6D68B] hover:border-[#FFE19A] disabled:opacity-35 transition-colors"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <div className="hidden md:flex flex-1 min-w-[32px] items-center gap-1.5">
            <span aria-hidden="true" className="text-[8px] text-[#D8A756]/70">◆</span>
            <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#D8A756]/55" />
          </div>
        </div>

        {/* Player 3 Slots */}
        <div
          className="grid w-full flex-1 min-h-0 max-h-[164px] sm:max-h-[clamp(180px,26vh,240px)] lg:max-h-[clamp(210px,29.5vh,290px)] xl:max-h-[clamp(220px,30vh,300px)] max-w-[520px] sm:max-w-[660px] lg:max-w-[780px] xl:max-w-[840px] grid-cols-3 gap-1.5 sm:gap-5 lg:gap-7"
          data-testid="player-board"
        >
          {[0, 1, 2].map((slot) => {
            const c = player.board[slot];
            const cardDef = c ? CARD_MAP[c.cardId] : null;
            const evoCheck = c ? canEvolveFromView(c) : { allowed: false, options: [] };
            const affordableEvo = evoCheck.allowed && evoCheck.options.some((o) => o.cost <= player.energy);
            const selectedCard = selectedHandIdx !== null ? CARD_MAP[player.hand[selectedHandIdx]] : null;
            const highlightEmpty = !c && selectedCard?.category === 'creature' && selectedCard.cost <= player.energy;
            const slotPopups = popups.filter((p) => p.side === 'player' && p.slot === slot);

            const targetPreview =
              c && selectedCard && view.myTurn && view.phase !== 'combat' && selectedCard.cost <= player.energy
                ? getCardPreviewOnCreature(selectedCard, c, 'player')
                : null;

            const playerKey = `player-${slot}`;
            const isPlayerFlyingSource = flyingCard?.sourceKey === playerKey;
            const playerPendingDmg = pendingDamageMap[playerKey] ?? 0;
            const playerPendingKilled = Boolean(pendingKilledMap[playerKey]);

            const opposing = ai.board[slot];
            const attackPreview =
              c &&
              cardDef &&
              c.currentDef > 0 &&
              !playerPendingKilled &&
              c.currentDef - playerPendingDmg > 0 &&
              !c.hasAttackedThisTurn &&
              view.myTurn
                ? getAttackPreview(c, opposing, ai.board, player.hand.length)
                : null;

            return (
              <div
                key={slot}
                ref={(el) => { slotRefs.current[playerKey] = el; }}
                className={`relative flex h-full min-h-0 w-full items-center justify-center rounded-xl transition-colors perspective-1000 ${
                  animMap[playerKey] ?? ''
                }`}
              >
                <RunicSlot
                  index={slot}
                  elementColor={cardDef ? ELEMENTS[cardDef.element].color : undefined}
                  highlightSummon={Boolean(highlightEmpty)}
                  canEvolve={Boolean(c && c.currentDef > 0 && !playerPendingKilled && c.currentDef - playerPendingDmg > 0 && affordableEvo)}
                  targetTone={targetPreview ? 'buff' : 'none'}
                  pendingKilled={playerPendingKilled}
                  emptyLabel={highlightEmpty ? 'INVOCAR' : `POS. ${slot + 1}`}
                />
                {c && cardDef ? (
                  <>
                    <div className={`relative z-10 h-full w-full flex items-center justify-center transition-[opacity,transform] duration-150 ${isPlayerFlyingSource ? 'opacity-0 scale-95 pointer-events-none' : playerPendingKilled ? 'opacity-45 grayscale-[0.65] scale-95' : 'opacity-100'}`}>
                      <CardView
                        card={cardDef}
                        size="board"
                        fillHeight
                        effectiveAttack={getEffectiveAtk(c)}
                        currentDef={Math.max(0, c.currentDef - playerPendingDmg)}
                        maxDef={c.maxDef}
                        canEvolve={c.currentDef > 0 && !playerPendingKilled && c.currentDef - playerPendingDmg > 0 && affordableEvo}
                        canAttack={c.currentDef > 0 && !playerPendingKilled && c.currentDef - playerPendingDmg > 0 && view.myTurn && !affordableEvo && !c.hasAttackedThisTurn}
                        hasAttacked={c.hasAttackedThisTurn}
                        relicCount={c.relics.length}
                        isAttackBuffed={isStatAttackBuffed(c, cardDef)}
                        isDefBuffed={isStatDefBuffed(c, cardDef)}
                        isEvolved={c.evolutionHistory.length > 1}
                        hasShieldReady={cardDef.talent === 'obsidian_shell' && !c.shellUsedThisTurn}
                        hiddenFromOpponent={!c.revealed}
                        onClick={() => handlePlayerSlotClick(slot)}
                        ariaLabel={`${cardDef.name}, posição ${slot + 1}${affordableEvo ? ', pode evoluir' : ''}`}
                      />
                    </div>
                    {targetPreview ? (
                      <span
                        title={targetPreview.detail}
                        className={`animate-preview-pulse pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] sm:text-[10px] font-bold tabular-nums whitespace-nowrap shadow-lg ${POPUP_TONE_CLASS[targetPreview.tone]}`}
                      >
                        {targetPreview.badge}
                      </span>
                    ) : (
                      attackPreview && (
                        <span
                          title={attackPreview.tooltip}
                          data-testid={`lane-preview-${slot}`}
                          className={`pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 rounded-md border px-1.5 py-0.5 font-mono text-[9px] sm:text-[9.5px] font-semibold tabular-nums whitespace-nowrap shadow-md ${
                            view.phase === 'combat' ? 'animate-preview-pulse ' : ''
                          }${
                            attackPreview.defenderKilled || attackPreview.isDirectCore
                              ? 'bg-[#1D160F]/95 text-[#FBE0A3] border-[#E7B75F]/75'
                              : attackPreview.elementalMod > 0
                                ? 'bg-[#10251B]/95 text-[#8AE8AB] border-[#387D50]'
                                : attackPreview.elementalMod < 0 || attackPreview.attackerKilled
                                  ? 'bg-[#2C1414]/95 text-[#FFB0A9] border-[#8B3832]'
                                  : 'bg-[#101622]/95 text-[#D8D1C3] border-[#445066]'
                          }`}
                        >
                          {attackPreview.shortLabel}
                        </span>
                      )
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handlePlayerSlotClick(slot)}
                    aria-label={`Posição aliada ${slot + 1} vazia`}
                    className={`relative z-10 h-full w-full rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C87A] ${
                      highlightEmpty ? 'hover:bg-[#F0C56C]/12' : 'hover:bg-[#D8A756]/8'
                    }`}
                  >
                    <span className="sr-only">{highlightEmpty ? 'Invocar' : `Pos. ${slot + 1}`}</span>
                  </button>
                )}
                {slotPopups.map((p) => (
                  <div
                    key={p.id}
                    style={{ top: `${42 + p.stackIndex * 38}px` }}
                    className={`animate-popup-burst pointer-events-none absolute left-1/2 z-30 flex flex-col items-center rounded-lg border px-2 py-0.5 shadow-[0_8px_22px_rgba(0,0,0,0.72)] ${POPUP_TONE_CLASS[p.tone]}`}
                  >
                    <span className="font-mono text-xs sm:text-sm font-bold leading-none whitespace-nowrap">{p.badge}</span>
                    {p.detail && (
                      <span className="mt-0.5 text-[9px] font-medium leading-none opacity-95 whitespace-nowrap">
                        {p.detail}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </main>

      {/* BOTTOM FORGED SANCTUARY DOCK: Player Vitality Crest, Golden Mana Orbs, Hand Tray & Brass CTA */}
      <footer className="arcana-dock-rail arcana-arena-footer relative z-20 flex flex-col gap-1.5 sm:gap-2 border-t border-[#D8A756]/38 px-2 pt-2 pb-safe sm:px-6 sm:py-3 lg:flex-row lg:items-end lg:justify-between shrink-0">
        {/* Player Vitality Crest & Golden Energy Orbs */}
        <div className="flex items-center justify-between gap-2 sm:gap-3 lg:flex-col lg:items-start lg:gap-2.5 shrink-0 px-0.5 sm:px-0 lg:min-w-[168px]">
          <div className="relative flex items-center gap-2">
            <div
              ref={playerCoreRef}
              aria-label={`Vida do Seu Núcleo: ${playerDisplayHp} de ${player.maxCoreHp}`}
              title="Vida do Seu Núcleo (HP)"
              className={`arcana-ruby-crest flex flex-col justify-center rounded-lg border border-[#DC7167]/60 px-2.5 py-1 sm:px-3.5 sm:py-1.5 ${
                hpFlash.player ? 'animate-hp-flash' : ''
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Heart className="h-3.5 w-3.5 sm:h-4.5 sm:w-4.5 fill-[#DF4F48] text-[#FFB2AC] drop-shadow-[0_0_7px_rgba(242,100,90,0.8)]" />
                <span className="font-mono text-base sm:text-xl font-bold leading-none tabular-nums text-[#FFF4EA]">
                  {playerDisplayHp}
                </span>
                <span className="text-[10px] sm:text-[11px] font-medium text-[#D2B9B4]">Vida</span>
              </div>
              <div className="mt-1 h-[3px] w-full min-w-[60px] sm:min-w-[92px] overflow-hidden rounded-full bg-black/55">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${playerHpPct}%`,
                    background: 'linear-gradient(90deg, #B52F2C 0%, #F57363 100%)'
                  }}
                />
              </div>
            </div>
            {popups.filter((p) => p.side === 'player' && p.slot === 'core').map((p) => (
              <div
                key={p.id}
                style={{ top: `${-34 - p.stackIndex * 32}px` }}
                className={`animate-popup-burst pointer-events-none absolute left-10 z-40 flex flex-col items-center rounded-lg border px-2 py-0.5 shadow-xl ${POPUP_TONE_CLASS[p.tone]}`}
              >
                <span className="font-mono text-xs sm:text-sm font-bold leading-none whitespace-nowrap">{p.badge}</span>
                {p.detail && <span className="text-[9px] leading-tight opacity-90 whitespace-nowrap">{p.detail}</span>}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 lg:flex-col lg:items-start lg:gap-1">
            <div className="flex items-center gap-1 text-xs font-mono font-bold tabular-nums text-[#F8D783]">
              <Zap className="h-3.5 w-3.5 fill-[#F0B84F]/40" />
              <span>{player.energy}/{player.maxEnergy}</span>
            </div>
            <div className="flex items-center gap-1" aria-label={`Energia ${player.energy} de ${player.maxEnergy}`}>
              {Array.from({ length: 10 }).map((_, i) => (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rounded-full transition-all duration-200 ${
                    i < player.energy
                      ? 'border border-[#FFEAB0] shadow-[0_0_8px_rgba(244,196,90,0.85)]'
                      : i < player.maxEnergy
                        ? 'border border-[#D8A756]/55 bg-[#1B1710]'
                        : 'border border-white/10 bg-black/45'
                  }`}
                  style={
                    i < player.energy
                      ? { background: 'radial-gradient(circle at 32% 30%, #FFF7DB 0%, #F0B64A 52%, #9A6417 100%)' }
                      : undefined
                  }
                />
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="btn-open-deck"
              onClick={() => {
                arcanaAudio.playSelect();
                setInfoTab('deck');
              }}
              aria-label={`Ver cartas restantes no grimório: ${player.deckCount}`}
              className="arcana-iron-btn flex items-center gap-1.5 rounded-md border border-[#D8B474]/28 px-2.5 py-1 text-[10.5px] font-mono font-semibold tabular-nums text-[#ECE1CB] hover:border-[#E7BE70] transition-colors"
            >
              <Layers className="h-3 w-3 text-[#E7BE70]" />
              <span>{player.deckCount}</span>
            </button>
            <button
              type="button"
              data-testid="btn-open-discard"
              onClick={() => {
                arcanaAudio.playSelect();
                setInfoTab('discard');
              }}
              aria-label={`Ver pilhas de descarte: ${player.discardCount}`}
              className="arcana-iron-btn hidden lg:inline-flex items-center gap-1 rounded-md border border-[#D8B474]/20 px-2.5 py-1 text-[10.5px] font-mono tabular-nums text-[#B4A994] hover:border-[#E7BE70] transition-colors"
            >
              Desc. {player.discardCount}
            </button>
            {player.reservedNextDrawCardId && CARD_MAP[player.reservedNextDrawCardId] && (
              <button
                type="button"
                data-testid="btn-reserved-card"
                onClick={() => {
                  const reserved = CARD_MAP[player.reservedNextDrawCardId!];
                  if (reserved) setSpotlight({ card: reserved, label: 'Próxima Compra Reservada' });
                }}
                title={`Garantida na próxima rodada: ${CARD_MAP[player.reservedNextDrawCardId].name}`}
                className="inline-flex items-center gap-1 rounded-md border border-[#E7BE70]/55 bg-[#241C0E]/90 px-2 py-1 text-[10px] font-semibold text-[#F4D38B] hover:border-[#FFE19A] max-w-[140px]"
              >
                <Bookmark className="h-3 w-3 shrink-0" />
                <span className="truncate">{CARD_MAP[player.reservedNextDrawCardId].name}</span>
              </button>
            )}
          </div>
        </div>

        {/* Player Hand + Tactile Play / Discard / Swap Action Bar */}
        <div className="flex flex-col items-center min-w-0 flex-1">
          {selectedHandIdx !== null && view.myTurn && view.phase !== 'combat' && view.status === 'playing' && (() => {
            const selCard = CARD_MAP[player.hand[selectedHandIdx]];
            if (!selCard) return null;
            const hasPendingPick = Boolean(player.pendingDiscardOptions && player.pendingDiscardOptions.length > 0);
            const isSwappedCard = player.swappedHandIndex === selectedHandIdx;
            const energyGain = Math.min(selCard.cost, Math.max(0, 10 - player.energy));
            const canPlay = selCard.cost <= player.energy && !hasPendingPick;
            const canDiscard = !player.usedDiscardThisTurn && !isSwappedCard && !hasPendingPick;
            const canSwap = !player.usedSwapThisTurn && player.deckCount > 0 && !hasPendingPick;
            const discardLabel = isSwappedCard
              ? 'Travada (troca)'
              : player.usedDiscardThisTurn
                ? 'Descarte usado'
                : energyGain > 0
                  ? `Descartar (+${energyGain}⚡)`
                  : selCard.cost > 0
                    ? 'Descartar (Máx ⚡)'
                    : 'Descartar';
            const discardTitle = isSwappedCard
              ? 'Carta recebida na troca não pode ser descartada neste turno'
              : player.usedDiscardThisTurn
                ? 'Você já descartou uma carta neste turno (limite: 1x/turno)'
                : `Devolve +${energyGain}⚡ e revela até 3 cartas do grimório para escolher 1 para a próxima rodada`;
            const swapLabel = player.usedSwapThisTurn ? 'Troca usada' : 'Trocar (Grátis)';
            const swapTitle = player.usedSwapThisTurn
              ? 'Você já trocou uma carta neste turno (limite: 1x/turno)'
              : player.deckCount === 0
                ? 'Grimório vazio'
                : 'Troca grátis por 1 carta aleatória do grimório (a nova carta não pode ser descartada neste turno)';
            return (
              <div
                data-testid="hand-action-bar"
                className="mb-1 flex flex-wrap items-center justify-center gap-1.5 rounded-lg border border-[#D4A359]/45 bg-[#121826]/96 px-2 py-1 shadow-lg max-w-full"
              >
                <span className="hidden sm:inline truncate max-w-[140px] text-[11px] font-semibold text-[#F6F0E4] px-1">
                  {selCard.name}
                </span>
                <button
                  type="button"
                  data-testid="btn-hand-play"
                  disabled={!canPlay}
                  onClick={handlePlaySelectedCard}
                  className="min-h-[30px] rounded-md bg-[#D4A359] px-2.5 text-[11px] font-semibold text-[#0B0E14] hover:bg-[#E4B870] disabled:opacity-40 whitespace-nowrap"
                >
                  Jogar ({selCard.cost}⚡)
                </button>
                <button
                  type="button"
                  data-testid="btn-hand-discard"
                  disabled={!canDiscard}
                  onClick={handleDiscardSelectedCard}
                  title={discardTitle}
                  className="min-h-[30px] inline-flex items-center gap-1 rounded-md border border-[#5EE6A0]/45 bg-[#0F241D] px-2 text-[11px] font-medium text-[#A9F2C9] hover:border-[#5EE6A0] disabled:opacity-40 whitespace-nowrap"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>{discardLabel}</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-hand-swap"
                  disabled={!canSwap}
                  onClick={handleSwapSelectedCard}
                  title={swapTitle}
                  className="min-h-[30px] inline-flex items-center gap-1 rounded-md border border-[#89CDE2]/45 bg-[#10222E] px-2 text-[11px] font-medium text-[#B8EBFF] hover:border-[#89CDE2] disabled:opacity-40 whitespace-nowrap"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{swapLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedHandIdx(null)}
                  aria-label="Cancelar seleção da carta"
                  className="flex h-[30px] w-[30px] items-center justify-center rounded-md text-[#9BA3B4] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })()}
          <div
            className="arcana-hand-dock flex items-end justify-start lg:justify-center gap-1.5 sm:gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1 pt-2 px-0.5 max-w-full"
            data-testid="player-hand"
            onScroll={() => arcanaAudio.playMove()}
            onPointerDown={() => arcanaAudio.playDragStart()}
            onPointerUp={() => arcanaAudio.playDragRelease()}
          >
            {player.hand.map((cardId, idx) => {
              const card = CARD_MAP[cardId];
              if (!card) return null;
              const playable = view.myTurn && view.phase !== 'combat' && card.cost <= player.energy;
              const isSwappedCard = player.swappedHandIndex === idx;
              return (
                <div key={`${cardId}-${idx}`} className="relative shrink-0 snap-center">
                  <CardView
                    card={card}
                    size="hand"
                    selected={selectedHandIdx === idx}
                    playable={playable}
                    onClick={() => handleHandCardClick(idx)}
                  />
                  {isSwappedCard && (
                    <span
                      data-testid="swapped-card-lock"
                      title="Recebida na troca deste turno — não pode ser descartada agora"
                      className="pointer-events-none absolute top-[28px] right-2 z-10 inline-flex items-center gap-0.5 rounded bg-[#0E222E]/92 border border-[#89CDE2]/65 px-1 py-0.5 text-[9px] font-semibold text-[#B8EBFF] shadow"
                    >
                      <Lock className="h-2.5 w-2.5" />
                      Troca
                    </span>
                  )}
                </div>
              );
            })}
            {player.hand.length === 0 && (
              <div className="flex h-[150px] items-center px-6 text-xs text-[#8E96A6]">
                Sua mão está vazia.
              </div>
            )}
          </div>
        </div>

        {/* Embossed Antique-Brass Primary Action Button */}
        <div className="flex items-stretch lg:flex-col lg:min-w-[196px] shrink-0">
          <button
            type="button"
            disabled={!view.myTurn || view.status !== 'playing' || autoResolving || onlineEndTurnPending || choreoRunning}
            onClick={handleEndTurn}
            className={`arcana-brass-cta relative overflow-hidden w-full min-h-[44px] sm:min-h-[48px] flex items-center justify-center gap-1.5 rounded-xl lg:rounded-lg border border-[#FFE4A0]/75 px-5 font-display text-[13px] sm:text-sm font-bold tracking-[0.04em] transition-all active:scale-[0.97] disabled:opacity-45 disabled:grayscale whitespace-nowrap ${
              view.myTurn && pendingAttackCount > 0 && !autoResolving && !onlineEndTurnPending
                ? 'ring-2 ring-[#FFE59B]/70'
                : ''
            }`}
          >
            {view.myTurn && pendingAttackCount > 0 && !autoResolving && !onlineEndTurnPending && (
              <span
                aria-hidden="true"
                className="arcana-btn-sheen pointer-events-none absolute inset-y-0 -left-1/3 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
              />
            )}
            <span className="relative z-10">
              {autoResolving || onlineEndTurnPending
                ? 'Resolvendo...'
                : view.myTurn
                  ? pendingAttackCount > 0
                    ? `Atacar (${pendingAttackCount}) & Passar`
                    : 'Encerrar Turno'
                  : isOnline
                    ? 'Turno Oponente'
                    : 'Aguardando Bot'}
            </span>
            <ChevronRight className="relative z-10 h-4 w-4 shrink-0" />
          </button>
        </div>
      </footer>

      {/* MATCH LOG DRAWER (Bottom sheet on mobile, right drawer on desktop) */}
      {showLog && (
        <div className="fixed inset-0 z-30 flex items-end sm:items-stretch sm:justify-end bg-black/50 sm:bg-transparent">
          <aside
            data-testid="history-drawer"
            className="arcana-obsidian-modal w-full sm:w-88 max-h-[68dvh] sm:max-h-none sm:mt-[60px] rounded-t-3xl sm:rounded-none border-t sm:border-t-0 sm:border-l border-[#D8A756]/35 p-4 flex flex-col pb-safe"
          >
            <div className="w-10 h-1.5 rounded-full bg-white/15 mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div>
                <h3 className="font-display text-sm font-semibold text-[#F3EFE6]">Histórico de Ações</h3>
                <p className="text-[10.5px] text-[#8E96A8]">{view.log.length} eventos registrados</p>
              </div>
              <button
                type="button"
                onClick={() => setShowLog(false)}
                aria-label="Fechar histórico"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9BA3B4] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1 text-xs">
              {view.log.length === 0 ? (
                <p className="py-6 text-center text-[#8E96A8]">Nenhuma ação registrada ainda.</p>
              ) : (
                view.log.map((ev) => {
                  const tagMeta = LOG_KIND_META[ev.kind] ?? {
                    label: ev.kind.toUpperCase(),
                    colorClass: 'text-[#9BA3B4] border-white/15 bg-[#151A26]'
                  };
                  return (
                    <div key={ev.id} className="flex items-start gap-2 border-b border-white/6 pb-2 text-[#D5CEBF]">
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-bold tracking-wide leading-none mt-0.5 ${tagMeta.colorClass}`}
                      >
                        {tagMeta.label}
                      </span>
                      <span className="leading-snug">{ev.text}</span>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* BRANCHING EVOLUTION MODAL (Tactile Bottom Sheet on Mobile) */}
      {evolvingCreature && evolveOptions.length > 0 && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/75 sm:p-4">
          <div className="arcana-obsidian-modal w-full max-w-3xl max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-xl border-t sm:border border-[#D8A756]/55 px-4 pt-3 pb-safe sm:p-6">
            <div className="w-10 h-1.5 rounded-full bg-white/15 mx-auto mb-3 sm:hidden" />
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3.5">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#F6F0E4]">
                  Evoluir {CARD_MAP[evolvingCreature.cardId]?.name}
                </h2>
                <p className="mt-1 text-xs text-[#BEB7AA]">
                  Energia: <span className="font-mono text-[#F4D38B]">{player.energy}</span>
                  {' · '}Dano mantido: <span className="font-mono text-[#F28D85]">{evolvingCreature.damageTaken}</span>
                  {' · '}Relíquias: <span className="font-mono">{evolvingCreature.relics.length}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEvolveSlot(null)}
                aria-label="Cancelar evolução"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9BA3B4] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 pb-2">
              {evolveOptions.map((opt) => {
                const affordable = opt.cost <= player.energy;
                const el = ELEMENTS[opt.element];
                const newMaxDef = (opt.defense ?? 1) + evolvingCreature.permanentDefBonus;
                const newCurDef = Math.max(1, newMaxDef - evolvingCreature.damageTaken);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!affordable}
                    onClick={() => handleConfirmEvolution(opt.id)}
                    className={`flex sm:flex-col items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                      affordable
                        ? 'border-[#3A4357] bg-[#161D2B] active:scale-[0.99] hover:border-[#E7B75F]'
                        : 'border-white/8 bg-[#121620] opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <div className="w-[104px] sm:w-auto shrink-0">
                      <CardView
                        card={opt}
                        size="board"
                        asElement="div"
                        effectiveAttack={(opt.attack ?? 0) + evolvingCreature.permanentAttackBonus}
                        currentDef={newCurDef}
                        maxDef={newMaxDef}
                      />
                    </div>
                    <div className="flex-1 min-w-0 w-full space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs font-medium">
                        <span className="truncate" style={{ color: el.color }}>{opt.archetypeRole}</span>
                        <span className="font-mono tabular-nums text-[#F4D38B] shrink-0">Custo {opt.cost}</span>
                      </div>
                      <div className="font-display text-sm font-semibold text-[#F6F0E4] sm:hidden">{opt.name}</div>
                      <p className="text-[11px] leading-snug text-[#B4AEA2]">{opt.talentText}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {paused && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="arcana-obsidian-modal w-full max-w-sm rounded-xl border border-[#D8A756]/50 p-6 text-center">
            <h2 className="font-display text-2xl font-bold text-[#F6F0E4]">
              {isOnline ? 'Menu da Partida' : 'Partida Pausada'}
            </h2>
            <p className="mt-1.5 text-xs text-[#9BA3B4]">
              Turno {view.turn} · {player.coreHp} HP vs {ai.coreHp} HP
              {isOnline && view.roomCode ? ` · Sala #${view.roomCode}` : ''}
            </p>
            {onAnimationSpeedChange && (
              <div className="mt-5 text-left space-y-1.5">
                <span className="block text-[11px] font-medium text-[#9BA3B4]">Velocidade das animações</span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B0F18] p-1 border border-white/8">
                  {(['normal', 'rapido', 'instantaneo'] as const).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => onAnimationSpeedChange(sp)}
                      className={`min-h-[34px] rounded-md text-[11px] font-semibold transition-colors ${
                        animationSpeed === sp
                          ? 'bg-[#D4A359] text-[#0B0E14]'
                          : 'text-[#9BA3B4] hover:text-white'
                      }`}
                    >
                      {SPEED_CONFIG[sp].label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {!isOnline && onHandSizeChange && (
              <div className="mt-4 text-left space-y-1.5">
                <span className="block text-[11px] font-medium text-[#9BA3B4]">
                  Mão completada por turno ({handSize} cartas)
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B0F18] p-1 border border-white/8">
                  {VALID_HAND_SIZES.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => {
                        onHandSizeChange(sz);
                        restartMatch(sz);
                      }}
                      className={`min-h-[34px] rounded-md text-[11px] font-semibold transition-colors ${
                        handSize === sz
                          ? 'bg-[#D4A359] text-[#0B0E14]'
                          : 'text-[#9BA3B4] hover:text-white'
                      }`}
                    >
                      {sz} cartas
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-4">
              <BgmVolumeControl variant="inline" testIdPrefix="arena-pause-bgm" />
            </div>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setConfirmSurrenderOpen(false);
                  setPaused(false);
                }}
                className="w-full rounded-md bg-[#D4A359] py-2.5 text-sm font-semibold text-[#0B0E14] hover:bg-[#E4B870]"
              >
                Retomar Partida
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSurrenderOpen(false);
                  setPaused(false);
                  setInfoTab('deck');
                }}
                className="w-full rounded-md border border-white/15 bg-[#161C28] py-2.5 text-sm font-medium text-[#D8D1C3] hover:border-[#D4A359]/60"
              >
                Grimório & Regras
              </button>
              {isOnline ? (
                <button
                  type="button"
                  onClick={() => setConfirmSurrenderOpen(true)}
                  className="w-full rounded-md border border-[#F28D85]/45 bg-[#2C1414]/70 py-2.5 text-sm font-medium text-[#F7B1AA] hover:border-[#F28D85]"
                >
                  Render-se (Desistir)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => restartMatch()}
                  className="w-full rounded-md border border-white/15 bg-[#1A2130] py-2.5 text-sm font-medium text-[#F3EFE6] hover:border-[#D4A359]/60"
                >
                  Reiniciar Duelo
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setConfirmSurrenderOpen(false);
                  onExitToTitle();
                }}
                className="w-full rounded-md py-2.5 text-sm font-medium text-[#B8B0A0] hover:text-white"
              >
                Voltar ao Portal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SURRENDER CONFIRMATION MODAL */}
      {isOnline && confirmSurrenderOpen && view.status === 'playing' && (
        <div className="fixed inset-0 z-[56] flex items-center justify-center bg-black/80 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar rendição"
            className="arcana-obsidian-modal w-full max-w-xs rounded-xl border border-[#F28D85]/55 p-6 text-center shadow-2xl"
          >
            <h3 className="font-display text-lg font-bold text-[#F6F0E4]">
              Confirmar Rendição?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#BEB7AA]">
              Você perderá esta partida imediatamente e o oponente receberá a vitória.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleSurrender}
                className="min-h-[42px] w-full rounded-md border border-[#F28D85]/60 bg-[#7A2321] py-2 text-xs font-semibold text-[#FFF4F2] hover:bg-[#942C29]"
              >
                Confirmar Rendição
              </button>
              <button
                type="button"
                onClick={() => setConfirmSurrenderOpen(false)}
                className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#161C28] py-2 text-xs font-medium text-[#D8D1C3] hover:border-white/35"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / DEFEAT MODAL */}
      {view.status !== 'playing' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="arcana-obsidian-modal w-full max-w-md rounded-xl border border-[#D8A756]/60 p-7 text-center">
            <h2 className="font-display text-3xl font-bold text-[#F6F0E4]">
              {view.status === 'victory' ? 'Vitória' : 'Derrota'}
            </h2>
            <p className="mt-2 text-sm text-[#BEB7AA]">
              {view.endReason === 'disconnect_timeout'
                ? view.status === 'victory'
                  ? 'Seu oponente desconectou por mais de 45s. Vitória por tempo de reconexão.'
                  : 'Sua conexão ficou ausente por mais de 45s e a partida foi encerrada.'
                : view.endReason === 'surrender'
                  ? view.status === 'victory'
                    ? 'Seu oponente se rendeu.'
                    : 'Você se rendeu desta partida.'
                  : view.endReason === 'deck_empty'
                    ? view.status === 'victory'
                      ? 'Seu oponente ficou sem cartas para continuar o duelo.'
                      : 'Você ficou sem cartas no baralho, na mão e na mesa e perdeu o duelo.'
                    : view.status === 'victory'
                      ? 'O Núcleo adversário colapsou sob sua estratégia.'
                      : 'Seu Núcleo chegou a zero. Ajuste seu deck ou linha evolutiva.'}
            </p>
            <div className="mt-6 grid grid-cols-3 gap-3 border-y border-white/10 py-4 font-mono tabular-nums">
              <div>
                <div className="text-xl font-semibold text-[#F4D38B]">{view.turn}</div>
                <div className="font-sans text-[11px] text-[#9BA3B4]">Turnos</div>
              </div>
              <div>
                <div className="text-xl font-semibold text-[#F3EFE6]">{view.myEvolutions}</div>
                <div className="font-sans text-[11px] text-[#9BA3B4]">Evoluções</div>
              </div>
              <div>
                <div className="text-xl font-semibold text-[#89CDE2]">
                  {isOnline ? `+${(view.status === 'victory' ? 100 : 40) + view.myEvolutions * 15}` : game.stats.playerDamageDealt}
                </div>
                <div className="font-sans text-[11px] text-[#9BA3B4]">
                  {isOnline ? 'XP ganho' : 'Dano total'}
                </div>
              </div>
            </div>
            <div className="mt-6 flex flex-col gap-2.5">
              {!isOnline && (
                <button
                  type="button"
                  data-start="true"
                  onClick={() => restartMatch()}
                  className="w-full rounded-md bg-[#D4A359] py-2.5 text-sm font-semibold text-[#0B0E14] hover:bg-[#E4B870]"
                >
                  Jogar Novamente
                </button>
              )}
              <button
                type="button"
                onClick={onExitToTitle}
                className={`w-full rounded-md py-2.5 text-sm font-medium ${
                  isOnline
                    ? 'bg-[#D4A359] font-semibold text-[#0B0E14] hover:bg-[#E4B870]'
                    : 'border border-white/15 text-[#D8D1C3] hover:border-[#D4A359]/60'
                }`}
              >
                Voltar ao Portal
              </button>
            </div>
          </div>
        </div>
      )}
      {/* CINEMATIC CUT-IN OVERLAY (Framed with live stats, effect icons & impact preview — tap to skip) */}
      {cutIn && (
        <CutInCardOverlay
          cutIn={cutIn}
          ready={cutInReady}
          playbackRate={cutIn.playbackRateOverride ?? speedCfg.playbackRate}
          onVideoReady={handleCutInVideoReady}
          onSkip={finishCutIn}
        />
      )}

      {/* PHYSICAL IMPACT SHOCKWAVE RINGS */}
      {impactRings.length > 0 && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[44] overflow-hidden">
          {impactRings.map((ring) => (
            <div
              key={ring.id}
              data-testid="impact-ring"
              style={{
                left: `${ring.x}px`,
                top: `${ring.y}px`,
                width: ring.heavy ? '156px' : '124px',
                height: ring.heavy ? '156px' : '124px',
                borderColor: ring.color,
                boxShadow: `0 0 28px ${ring.color}`
              }}
              className="animate-impact-ring absolute rounded-full border-4"
            />
          ))}
        </div>
      )}

      {/* PHYSICAL SEQUENTIAL FLYING CARD COLLISION CLONE */}
      {flyingCard && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[43] overflow-hidden">
          <div
            ref={flyingCardElRef}
            data-testid="flying-card"
            style={{
              left: `${flyingCard.rect.left}px`,
              top: `${flyingCard.rect.top}px`,
              width: `${flyingCard.rect.width}px`,
              height: `${flyingCard.rect.height}px`
            }}
            className="absolute flex items-center justify-center will-change-transform rounded-lg shadow-[0_20px_42px_rgba(0,0,0,0.82)]"
          >
            <CardView
              card={flyingCard.card}
              size="board"
              fillHeight
              foil={false}
              asElement="div"
              effectiveAttack={flyingCard.effectiveAttack}
              currentDef={flyingCard.currentDef}
              maxDef={flyingCard.maxDef}
              relicCount={flyingCard.relicCount}
              isAttackBuffed={flyingCard.isAttackBuffed}
              isDefBuffed={flyingCard.isDefBuffed}
              isEvolved={flyingCard.isEvolved}
              hasShieldReady={flyingCard.hasShieldReady}
            />
            <span
              className="pointer-events-none absolute -top-2.5 -right-2.5 z-10 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-[#F6F0E4] shadow-lg"
              style={{
                borderColor: flyingCard.accentColor,
                backgroundColor: '#0D131F'
              }}
            >
              ATQ {flyingCard.effectiveAttack}
            </span>
          </div>
        </div>
      )}

      {/* DISCARD DISCOVER MODAL (pick 1 of up to 3 deck cards for next turn) */}
      {view.status === 'playing' && view.myTurn && view.me.pendingDiscardOptions && view.me.pendingDiscardOptions.length > 0 && (
        <DiscardPickModal
          options={view.me.pendingDiscardOptions}
          onPick={handlePickDiscardOption}
        />
      )}

      {/* IN-MATCH DECK / DISCARD / RULES MODAL */}
      {infoTab && (
        <ArenaInfoModal
          initialTab={infoTab}
          view={view}
          opponentLabel={opponentLabel}
          onInspectCard={(card) => setSpotlight({ card })}
          onClose={() => setInfoTab(null)}
        />
      )}

      {/* INTERACTIVE 3D CLOSE-UP SPOTLIGHT (always synced with live view board state) */}
      {spotlight && (() => {
        const liveCreature =
          spotlight.side !== undefined && spotlight.slot !== undefined
            ? (spotlight.side === 'player' ? view.me.board[spotlight.slot] : view.opponent.board[spotlight.slot])
            : spotlight.creature;
        const resolvedCreature = spotlight.side !== undefined ? (liveCreature ?? undefined) : spotlight.creature;
        const liveCard = resolvedCreature ? (CARD_MAP[resolvedCreature.cardId] ?? spotlight.card) : spotlight.card;
        const liveOpposing =
          spotlight.side !== undefined && spotlight.slot !== undefined
            ? (spotlight.side === 'player' ? view.opponent.board[spotlight.slot] : view.me.board[spotlight.slot])
            : spotlight.opposingCreature;
        const liveOpposingBoard =
          spotlight.side !== undefined
            ? (spotlight.side === 'player' ? view.opponent.board : view.me.board)
            : spotlight.opposingBoard;
        const liveAttackerHandCount =
          spotlight.side === 'player'
            ? view.me.hand.length
            : spotlight.side === 'ai'
              ? view.opponent.handCount
              : spotlight.attackerHandCount;

        return (
          <CardSpotlight
            card={liveCard}
            label={spotlight.label}
            effectiveAttack={resolvedCreature ? getEffectiveAtk(resolvedCreature) : spotlight.effectiveAttack}
            currentDef={resolvedCreature ? resolvedCreature.currentDef : spotlight.currentDef}
            maxDef={resolvedCreature ? resolvedCreature.maxDef : spotlight.maxDef}
            creature={resolvedCreature}
            opposingCreature={liveOpposing}
            opposingBoard={liveOpposingBoard}
            attackerHandCount={liveAttackerHandCount}
            onClose={() => setSpotlight(null)}
          />
        );
      })()}
    </div>
  );
}
