import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  Heart,
  Layers,
  Music,
  Pause,
  ScrollText,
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
  HERO_ART,
  type CardDef
} from '../data/cards';
import { ELEMENTS } from '../data/elements';
import {
  castSpell,
  computeNextAiAction,
  createInitialGameState,
  createPlayerView,
  endTurn,
  equipRelic,
  evolveCreature,
  getCreatureAttack,
  getCreatureCurrentDef,
  getCreatureMaxDef,
  resolveAttack,
  summonCreature,
  type ChainHit,
  type GameState,
  type Side
} from '../game/engine';
import {
  CALLOUT_READ_TIMING,
  buildAttackSequence,
  buildContinuousFlightTimeline,
  type AttackImpactStep,
  type FlightTargetSpec,
  type RectLike
} from '../game/combatChoreography';
import {
  calloutFromLogEvent,
  getAttackPreview,
  getCardPreviewOnCreature,
  getEffectiveAtk,
  getRelicEffectSummary,
  matchAttackVideoCard,
  type ActionCallout,
  type CalloutTone,
  type FloatingPopup
} from '../game/combatPreview';
import {
  BOT_DIFFICULTY_MAP,
  type BotDifficulty,
  type FilteredBoardCreature,
  type FilteredGameView,
  type FilteredLogEvent
} from '../shared/protocol';
import type { OnlineMatchClient } from '../game/onlineClient';
import { arcanaAudio } from '../game/audio';
import { triggerHaptic } from '../game/haptics';
import type { AnimationSpeed } from '../game/persistence';
import { collectMatchVideoPaths, preloadVideoUrls } from '../game/videoPreload';
import { ActionCalloutFeed } from './ActionCalloutFeed';
import { ArenaInfoModal, type ArenaInfoTab } from './ArenaInfoModal';
import { CardArt } from './CardArt';
import { CardSpotlight } from './CardSpotlight';
import { CardView } from './CardView';
import { ParticleCanvas, type ParticleCanvasHandle } from './ParticleCanvas';

interface ArenaViewProps {
  playerDeck: string[];
  aiDeckType: 'control' | 'aggro';
  mode?: 'local' | 'online';
  localDifficulty?: BotDifficulty;
  initialNotice?: string;
  onlineClient?: OnlineMatchClient;
  initialOnlineView?: FilteredGameView;
  animationSpeed?: AnimationSpeed;
  onAnimationSpeedChange?: (speed: AnimationSpeed) => void;
  onExitToTitle: () => void;
  onProgressUpdate: (discoveredIds: string[], won: boolean, evolutions: number) => void;
}

interface CutInBanner {
  id: number;
  card: CardDef;
  label: string;
  color: string;
}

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

const POPUP_TONE_CLASS: Record<CalloutTone, string> = {
  damage: 'border-[#F2746B]/70 bg-[#241013]/95 text-[#FFD1CC]',
  destroy: 'border-[#FF8A80]/85 bg-[#331015]/96 text-[#FFE2DF]',
  buff: 'border-[#7FE0A1]/70 bg-[#0E241C]/95 text-[#C3F8D6]',
  heal: 'border-[#7FE0A1]/70 bg-[#0D231F]/95 text-[#C0F7D6]',
  evolve: 'border-[#F4D38B]/80 bg-[#2A210F]/96 text-[#FFE9B8]',
  relic: 'border-[#E7B75F]/75 bg-[#261D0F]/95 text-[#FBE0A3]',
  spell: 'border-[#89CDE2]/75 bg-[#0F212E]/95 text-[#C8EEFF]',
  shield: 'border-[#89CDE2]/75 bg-[#0F1F2C]/95 text-[#C2ECFF]',
  summon: 'border-[#D4A359]/65 bg-[#191612]/95 text-[#F4D38B]'
};

function isStatAttackBuffed(c: FilteredBoardCreature, def: CardDef): boolean {
  return getEffectiveAtk(c) > (def.attack ?? c.baseAttack);
}

function isStatDefBuffed(c: FilteredBoardCreature, def: CardDef): boolean {
  return c.maxDef > (def.defense ?? c.maxDef);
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

  const [game, setGame] = useState<GameState>(() => createInitialGameState(playerDeck, aiDeck));
  const [onlineView, setOnlineView] = useState<FilteredGameView | null>(initialOnlineView ?? null);
  const [turnSecondsLeft, setTurnSecondsLeft] = useState<number | null>(null);
  const [selectedHandIdx, setSelectedHandIdx] = useState<number | null>(null);
  const [evolveSlot, setEvolveSlot] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(arcanaAudio.muted);
  const [bgmMuted, setBgmMuted] = useState(arcanaAudio.bgmMuted);
  const [showLog, setShowLog] = useState(false);
  const [infoTab, setInfoTab] = useState<ArenaInfoTab | null>(null);
  const [feedback, setFeedback] = useState<string>(
    initialNotice ??
      (isOnline
        ? initialOnlineView?.myTurn
          ? 'Partida online iniciada! É o seu turno.'
          : `Partida online iniciada! Aguardando ${initialOnlineView?.opponent.name ?? 'oponente'}...`
        : `Duelo vs Bot ${difficultyLabel} — invoque cartas e toque em Encerrar Turno.`)
  );
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [activeCallout, setActiveCallout] = useState<ActionCallout | null>(null);
  const [animMap, setAnimMap] = useState<Record<string, string>>({});
  const [zoomPulse, setZoomPulse] = useState(false);
  const [hpFlash, setHpFlash] = useState<{ player: boolean; ai: boolean }>({ player: false, ai: false });
  const [cutIn, setCutIn] = useState<CutInBanner | null>(null);
  const [cutInReady, setCutInReady] = useState(false);
  const [flyingCard, setFlyingCard] = useState<FlyingCardState | null>(null);
  const [impactRings, setImpactRings] = useState<ImpactRingState[]>([]);
  const [pendingDamageMap, setPendingDamageMap] = useState<Record<string, number>>({});
  const [pendingCoreDelta, setPendingCoreDelta] = useState<{ player: number; ai: number }>({ player: 0, ai: 0 });
  const [pendingKilledMap, setPendingKilledMap] = useState<Record<string, boolean>>({});
  const [spotlight, setSpotlight] = useState<SpotlightTarget | null>(null);
  const [autoResolving, setAutoResolving] = useState(false);
  const [choreoRunning, setChoreoRunning] = useState(false);
  const [calloutBusy, setCalloutBusy] = useState(false);

  const view: FilteredGameView = isOnline && onlineView ? onlineView : createPlayerView(game, 'player');
  const opponentLabel = isOnline ? view.opponent.name : `Bot ${difficultyLabel}`;

  const popupIdRef = useRef(1);
  const calloutIdRef = useRef(1);
  const calloutQueueRef = useRef<ActionCallout[]>([]);
  const calloutTimerRef = useRef<number | null>(null);
  const calloutActiveRef = useRef(false);
  const cutInIdRef = useRef(1);
  const impactRingIdRef = useRef(1);
  const reportedResultRef = useRef(false);
  const aiTimerRef = useRef<number | null>(null);
  const autoResolveTimerRef = useRef<number | null>(null);
  const cutInTimerRef = useRef<number | null>(null);
  const cutInDoneRef = useRef<(() => void) | null>(null);
  const cutInActiveRef = useRef(false);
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

  // Quietly preload MP4 animations for creatures on either board or in hand so attacks start instantly
  const boardPreloadKey = [
    ...view.me.board.map((c) => c?.cardId ?? ''),
    ...view.opponent.board.map((c) => c?.cardId ?? '')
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
  }, []);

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
    (side: Side, slot: number | 'core', badge: string, tone: CalloutTone, detail?: string) => {
      const id = popupIdRef.current++;
      setPopups((prev) => {
        const sameTarget = prev.filter((p) => p.side === side && p.slot === slot);
        const stackIndex = Math.min(2, sameTarget.length);
        return [...prev.slice(-10), { id, side, slot, badge, detail, tone, stackIndex }];
      });
      scheduleChoreoTimer(1520, fxTimersRef, () => {
        setPopups((prev) => prev.filter((p) => p.id !== id));
      });
    },
    []
  );

  const advanceCalloutQueue = useCallback(() => {
    if (calloutActiveRef.current) return;
    const next = calloutQueueRef.current.shift();
    if (!next) {
      calloutActiveRef.current = false;
      setCalloutBusy(false);
      setActiveCallout(null);
      return;
    }
    calloutActiveRef.current = true;
    setCalloutBusy(true);
    setActiveCallout(next);
    const ms = next.durationMs ?? CALLOUT_READ_TIMING.bannerActionMs;
    calloutTimerRef.current = window.setTimeout(() => {
      calloutTimerRef.current = null;
      calloutActiveRef.current = false;
      setActiveCallout(null);
      if (calloutQueueRef.current.length > 0) {
        advanceCalloutQueue();
      } else {
        setCalloutBusy(false);
      }
    }, ms);
  }, []);

  const pushCallout = useCallback(
    (entry: Omit<ActionCallout, 'id'>) => {
      const important = entry.tone === 'evolve' || entry.tone === 'spell' || entry.tone === 'destroy';
      const durationMs =
        entry.durationMs ??
        (important ? CALLOUT_READ_TIMING.bannerImportantMs : CALLOUT_READ_TIMING.bannerActionMs);
      const item: ActionCallout = { ...entry, id: calloutIdRef.current++, durationMs };
      // Fila cadenciada FIFO: garante leitura completa de cada ação sem atropelar legendas anteriores
      if (calloutQueueRef.current.length >= 16) {
        calloutQueueRef.current.shift();
      }
      calloutQueueRef.current.push(item);
      setCalloutBusy(true);
      if (!calloutActiveRef.current) {
        advanceCalloutQueue();
      }
    },
    [advanceCalloutQueue]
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
    (step: AttackImpactStep, atkCard: CardDef | undefined) => {
      const heavy = step.killed || step.damage >= 4 || step.isDirectCore;
      const targetKey = `${step.targetSide}-${step.targetSlot}`;
      const ringColor = step.killed
        ? '#FF7E75'
        : step.isChain || step.isCoreSplash
          ? '#89CDE2'
          : step.mitigated > 0 && step.damage === 0
            ? '#89CDE2'
            : '#F4C86A';

      arcanaAudio.playDamage(heavy);
      triggerHaptic(step.killed || step.isDirectCore ? 'damage' : step.isChain ? 'advantage' : 'attack');
      spawnImpactRing(step.targetSide, step.targetSlot, ringColor, heavy);
      burstSlot(step.targetSide, step.targetSlot, ringColor, heavy ? 28 : 18, 'slash');

      if (step.targetSlot === 'core') {
        triggerHpFlash(step.targetSide);
        setPendingCoreDelta((prev) => ({
          ...prev,
          [step.targetSide]: prev[step.targetSide] + step.damage
        }));
      } else {
        triggerAnim(targetKey, 'animate-hit-heavy', 320);
        setPendingDamageMap((prev) => ({
          ...prev,
          [targetKey]: (prev[targetKey] ?? 0) + step.damage
        }));
        if (step.killed) {
          setPendingKilledMap((prev) => ({ ...prev, [targetKey]: true }));
        }
      }

      pushPopup(step.targetSide, step.targetSlot, step.popupBadge, step.tone, step.popupDetail);
      pushCallout({
        tone: step.tone,
        card: atkCard,
        cardRole: step.cardRole,
        targetCard: step.targetCard,
        targetRole: step.targetRole,
        effects: step.effects,
        tag: step.bannerTag,
        title: step.bannerTitle,
        detail: step.bannerDetail,
        delta: step.bannerDelta,
        stepNumber: step.stepNumber,
        totalSteps: step.totalSteps,
        durationMs: step.totalSteps > 1 ? CALLOUT_READ_TIMING.bannerHitMs : CALLOUT_READ_TIMING.bannerActionMs
      });
    },
    [burstSlot, pushCallout, pushPopup, spawnImpactRing, triggerAnim, triggerHpFlash]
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
          if (s.targetSlot === 'core') {
            triggerHpFlash(s.targetSide);
          } else {
            triggerAnim(`${s.targetSide}-${s.targetSlot}`, 'animate-hit', 280);
          }
          burstSlot(s.targetSide, s.targetSlot, s.isChain ? '#89CDE2' : '#F4C86A', heavy ? 24 : 16, 'slash');
          pushPopup(s.targetSide, s.targetSlot, s.popupBadge, s.tone, s.popupDetail);
          pushCallout({
            tone: s.tone,
            card: atkCard,
            cardRole: s.cardRole,
            targetCard: s.targetCard,
            targetRole: s.targetRole,
            effects: s.effects,
            tag: s.bannerTag,
            title: s.bannerTitle,
            detail: s.bannerDetail,
            delta: s.bannerDelta,
            stepNumber: s.stepNumber,
            totalSteps: s.totalSteps,
            durationMs: steps.length > 1 ? CALLOUT_READ_TIMING.bannerHitMs : CALLOUT_READ_TIMING.bannerActionMs
          });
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

      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        const hitTime = timeline.impactTimesMs[i] ?? 0;
        scheduleChoreoTimer(hitTime, choreoTimersRef, () => {
          if (!alive()) return;
          applyStepImpactFx(step, atkCard);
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

      setFlyingCard(null);
      setPendingDamageMap({});
      setPendingCoreDelta({ player: 0, ai: 0 });
      setPendingKilledMap({});
      choreoBusyRef.current = false;
      setChoreoRunning(false);
      onComplete();
    },
    [animationSpeed, applyStepImpactFx, burstSlot, pushCallout, pushPopup, triggerAnim, triggerHpFlash]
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
      const rawAttacker = typeof slot === 'number' ? sourceBoard[slot] : null;
      const atkCard = rawAttacker ? CARD_MAP[rawAttacker.cardId] : undefined;
      const allEvs = [primaryEv, ...chainEvs];
      const sourceEl = typeof slot === 'number' ? slotRefs.current[`${attackerSide}-${slot}`] : null;

      if (
        !rawAttacker ||
        !atkCard ||
        !sourceEl ||
        animationSpeed === 'instantaneo' ||
        prefersReducedMotion()
      ) {
        for (let i = 0; i < allEvs.length; i++) {
          const ev = allEvs[i];
          const ts: Side = ev.targetSide === 'me' ? 'player' : 'ai';
          const isChain = i > 0;
          const targetBoard = ts === 'player' ? view.me.board : view.opponent.board;
          const targetCreature = typeof ev.targetSlot === 'number' ? targetBoard[ev.targetSlot] : null;
          const targetCard = targetCreature ? CARD_MAP[targetCreature.cardId] : undefined;
          const hasCasca = ev.text.includes('Casca');
          const effs: string[] = [];
          if (isChain) effs.push('Ataque em sequência');
          if (hasCasca) effs.push('Reação: Casca Ancestral (-1 dano)');
          if (ev.text.includes('Pulso Solar')) effs.push('Pulso Solar (+1 Vida Núcleo)');
          if (ev.targetSlot === 'core') {
            triggerHpFlash(ts);
            burstSlot(ts, 'core', '#F2746B', 22, 'slash');
            pushPopup(ts, 'core', `-${ev.amount ?? 1} Vida`, 'damage', ev.kind === 'damage' ? 'Sequência!' : 'Ataque direto');
          } else if (typeof ev.targetSlot === 'number') {
            triggerAnim(`${ts}-${ev.targetSlot}`, 'animate-hit', 280);
            burstSlot(ts, ev.targetSlot, ev.kind === 'damage' ? '#89CDE2' : '#F4C86A', 18, 'slash');
            pushPopup(ts, ev.targetSlot, `-${ev.amount ?? 1} DEF`, ev.kind === 'damage' ? 'spell' : 'damage');
          }
          const callout = calloutFromLogEvent(ev, {
            card: atkCard,
            cardRole: isChain ? 'Sequência' : 'Atacante',
            targetCard,
            targetRole: hasCasca ? 'Reação: Casca' : targetCard ? 'Defensora' : undefined,
            effects: effs.length > 0 ? effs : undefined
          });
          if (callout) {
            pushCallout({
              ...callout,
              stepNumber: i + 1,
              totalSteps: allEvs.length,
              durationMs: allEvs.length > 1 ? CALLOUT_READ_TIMING.bannerHitMs : CALLOUT_READ_TIMING.bannerActionMs
            });
          }
        }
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
        effectiveAttack: getEffectiveAtk(rawAttacker),
        currentDef: rawAttacker.currentDef,
        maxDef: rawAttacker.maxDef,
        relicCount: rawAttacker.relics.length,
        isAttackBuffed: isStatAttackBuffed(rawAttacker, atkCard),
        isDefBuffed: isStatDefBuffed(rawAttacker, atkCard),
        isEvolved: rawAttacker.evolutionHistory.length > 1,
        hasShieldReady: atkCard.talent === 'obsidian_shell' && !rawAttacker.shellUsedThisTurn,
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

      for (let i = 0; i < allEvs.length; i++) {
        const ev = allEvs[i];
        const hitTime = timeline.impactTimesMs[i] ?? 0;
        const tsSnap: Side = ev.targetSide === 'me' ? 'player' : 'ai';
        const targetBoardSnap = tsSnap === 'player' ? view.me.board : view.opponent.board;
        const targetCreatureSnap = typeof ev.targetSlot === 'number' ? targetBoardSnap[ev.targetSlot] : null;
        const targetCardSnap = targetCreatureSnap ? CARD_MAP[targetCreatureSnap.cardId] : undefined;

        scheduleChoreoTimer(hitTime, choreoTimersRef, () => {
          if (!alive()) return;
          const isChain = i > 0;
          const amt = ev.amount ?? 1;
          const hasCasca = ev.text.includes('Casca');
          const effs: string[] = [];
          if (isChain) effs.push('Ataque em sequência');
          if (hasCasca) effs.push('Reação: Casca Ancestral (-1 dano)');
          if (ev.text.includes('Pulso Solar')) effs.push('Pulso Solar (+1 Vida Núcleo)');
          arcanaAudio.playDamage(amt >= 4 || ev.targetSlot === 'core');
          if (ev.targetSlot === 'core') {
            triggerHpFlash(tsSnap);
            spawnImpactRing(tsSnap, 'core', isChain ? '#89CDE2' : '#F2746B', true);
            burstSlot(tsSnap, 'core', isChain ? '#89CDE2' : '#F2746B', 24, 'slash');
            pushPopup(tsSnap, 'core', `-${amt} Vida`, isChain ? 'spell' : 'damage', isChain ? 'Sequência!' : 'Ataque direto');
            setPendingCoreDelta((prev) => ({ ...prev, [tsSnap]: prev[tsSnap] + amt }));
          } else if (typeof ev.targetSlot === 'number') {
            triggerAnim(`${tsSnap}-${ev.targetSlot}`, 'animate-hit-heavy', 320);
            spawnImpactRing(tsSnap, ev.targetSlot, isChain ? '#89CDE2' : '#F4C86A', amt >= 4);
            burstSlot(tsSnap, ev.targetSlot, isChain ? '#89CDE2' : '#F4C86A', 20, 'slash');
            pushPopup(tsSnap, ev.targetSlot, `-${amt} DEF`, isChain ? 'spell' : 'damage', isChain ? 'Sequência!' : undefined);
            setPendingDamageMap((prev) => ({ ...prev, [`${tsSnap}-${ev.targetSlot}`]: (prev[`${tsSnap}-${ev.targetSlot}`] ?? 0) + amt }));
          }

          const c = calloutFromLogEvent(ev, {
            card: atkCard,
            cardRole: isChain ? 'Sequência' : 'Atacante',
            targetCard: targetCardSnap,
            targetRole: hasCasca ? 'Reação: Casca' : targetCardSnap ? 'Defensora' : undefined,
            effects: effs.length > 0 ? effs : undefined
          });
          if (c) {
            pushCallout({
              ...c,
              stepNumber: i + 1,
              totalSteps: allEvs.length,
              durationMs: allEvs.length > 1 ? CALLOUT_READ_TIMING.bannerHitMs : CALLOUT_READ_TIMING.bannerActionMs
            });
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

      setFlyingCard(null);
      setPendingDamageMap({});
      setPendingCoreDelta({ player: 0, ai: 0 });
      setPendingKilledMap({});
      choreoBusyRef.current = false;
      setChoreoRunning(false);
      setOnlineView(latestView);
      onComplete();
    },
    [animationSpeed, burstSlot, pushCallout, pushPopup, spawnImpactRing, triggerAnim, triggerHpFlash, view.me.board, view.opponent.board]
  );

  const emitEvolveFeedback = useCallback(
    (side: Side, slot: number, prevCard: CardDef | undefined, evoCard: CardDef | undefined, damageTaken: number) => {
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
        pushPopup(side, 'core', '+2 Vida', 'heal', 'Véu de Névoa');
      }
      const evoEffects: string[] = [];
      if (evoCard?.talent === 'spirit_link') evoEffects.push('Elo Espiritual (+1 carta)');
      if (evoCard?.talent === 'mist_veil') evoEffects.push('Véu de Névoa (+2 Vida Núcleo)');
      evoEffects.push(`Dano preservado: ${damageTaken}`);

      pushCallout({
        tone: 'evolve',
        card: evoCard,
        cardRole: 'Evolução',
        targetCard: prevCard,
        targetRole: 'Forma base',
        effects: evoEffects,
        tag: 'Evolução',
        title: `${prevCard?.name ?? 'Criatura'} → ${evoCard?.name ?? ''}`,
        detail:
          evoCard?.talent === 'spirit_link'
            ? `${evoCard.name} ativou Elo Espiritual (+1 carta). Dano preservado na nova forma: ${damageTaken}.`
            : evoCard?.talent === 'mist_veil'
              ? `${evoCard.name} ativou Véu de Névoa (+2 Vida no Núcleo). Dano preservado na nova forma: ${damageTaken}.`
              : `${prevCard?.name ?? 'Criatura'} evoluiu para ${evoCard?.name ?? ''}, mantendo ${damageTaken} de dano já recebido.`,
        delta: `Est. ${'I'.repeat(evoCard?.stage ?? 2)}`
      });
    },
    [pushPopup, pushCallout]
  );

  const finishCutIn = useCallback(() => {
    if (cutInTimerRef.current) {
      window.clearTimeout(cutInTimerRef.current);
      cutInTimerRef.current = null;
    }
    const done = cutInDoneRef.current;
    cutInDoneRef.current = null;
    cutInActiveRef.current = false;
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
    cutInTimerRef.current = window.setTimeout(finishCutIn, speedCfg.maxVideoMs);
  }, [finishCutIn, speedCfg.maxVideoMs]);

  const triggerCutIn = useCallback(
    (card: CardDef, label: string, color: string, onDone?: () => void) => {
      if (cutInTimerRef.current) {
        window.clearTimeout(cutInTimerRef.current);
        cutInTimerRef.current = null;
      }
      if (animationSpeed === 'instantaneo') {
        cutInDoneRef.current = null;
        cutInActiveRef.current = false;
        setCutIn(null);
        setCutInReady(false);
        if (onDone) onDone();
        return;
      }
      cutInDoneRef.current = onDone ?? null;
      cutInActiveRef.current = true;
      setCutInReady(!card.videoPath);
      setCutIn({ id: cutInIdRef.current++, card, label, color });
      // For videos, keep a safety timeout until onVideoReady resets the exact playback cap
      const duration = card.videoPath ? speedCfg.maxVideoMs + 800 : speedCfg.staticMs;
      cutInTimerRef.current = window.setTimeout(finishCutIn, duration);
    },
    [animationSpeed, speedCfg.maxVideoMs, speedCfg.staticMs, finishCutIn]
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
          const boardSlot = isPearl ? ev.slot : typeof ev.targetSlot === 'number' ? ev.targetSlot : undefined;
          const boardCreature =
            boardSlot !== undefined ? nextState.players[ev.targetSide].board[boardSlot] : null;
          const creatureCard = boardCreature ? CARD_MAP[boardCreature.cardId] : undefined;
          const pearlRelic = CARD_MAP.relic_005;

          burstSlot(ev.targetSide, ev.targetSlot, '#7FE0A1', 18, 'rise');
          pushPopup(
            ev.targetSide,
            ev.targetSlot,
            `+${ev.amount ?? 1} ${ev.targetSlot === 'core' ? 'Vida' : 'DEF'}`,
            'heal',
            isPearl ? 'Amuleto de Pérola' : 'Maré Serena'
          );
          pushCallout({
            tone: 'heal',
            card: creatureCard ?? (isPearl ? pearlRelic : undefined),
            cardRole: creatureCard ? (isPearl ? 'Portadora' : 'Passiva') : 'Relíquia',
            targetCard: isPearl && creatureCard ? pearlRelic : undefined,
            targetRole: isPearl && creatureCard ? 'Relíquia ativa' : undefined,
            effects: [
              isPearl
                ? 'Amuleto de Pérola (+1 Vida do Núcleo)'
                : 'Maré Serena (+1 DEF no início do turno)'
            ],
            tag: isPearl ? 'Relíquia · Recuperação' : 'Passiva · Recuperação',
            title: isPearl
              ? `${creatureCard?.name ?? 'Relíquia'} · Amuleto de Pérola`
              : `${creatureCard?.name ?? 'Criatura'} · Maré Serena`,
            detail: ev.text,
            delta: `+${ev.amount ?? 1} ${ev.targetSlot === 'core' ? 'Vida' : 'DEF'}`
          });
        }
      }
    },
    [burstSlot, pushPopup, pushCallout]
  );

  const restartMatch = useCallback(() => {
    if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
    if (autoResolveTimerRef.current) window.clearTimeout(autoResolveTimerRef.current);
    if (cutInTimerRef.current) window.clearTimeout(cutInTimerRef.current);
    if (calloutTimerRef.current) window.clearTimeout(calloutTimerRef.current);
    calloutTimerRef.current = null;
    calloutQueueRef.current = [];
    calloutActiveRef.current = false;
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
    setCalloutBusy(false);
    setPaused(false);
    setPopups([]);
    setActiveCallout(null);
    arcanaAudio.pauseBgm(false);
    arcanaAudio.playTurn();
    setFeedback('Nova partida iniciada. Invoque cartas e encerre o turno.');
    setGame(createInitialGameState(playerDeck, aiDeck));
    document.body.dataset.state = 'playing';
  }, [playerDeck, aiDeck, clearChoreography]);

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
        pushPopup(visualSide, ev.slot, 'INVOCADA', 'summon');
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
        arcanaAudio.playDamage((ev.amount ?? 0) >= 4);
        if (ev.slot !== undefined) {
          triggerAnim(`${visualSide}-${ev.slot}`, visualSide === 'player' ? 'animate-lunge-up' : 'animate-lunge-down', 340);
        }
        if (ev.targetSlot === 'core') {
          triggerHaptic('damage');
          triggerHpFlash(visualTargetSide);
          burstSlot(visualTargetSide, 'core', '#F2746B', 26, 'slash');
          pushPopup(visualTargetSide, 'core', `-${ev.amount ?? 1} HP`, 'damage', 'Ataque direto');
        } else if (typeof ev.targetSlot === 'number') {
          triggerAnim(`${visualTargetSide}-${ev.targetSlot}`, 'animate-hit', 300);
          burstSlot(visualTargetSide, ev.targetSlot, '#F2746B', 22, 'slash');
          pushPopup(visualTargetSide, ev.targetSlot, `-${ev.amount ?? 1}`, 'damage');
        }
      } else if (ev.kind === 'damage' && ev.targetSlot !== undefined) {
        const lowerText = ev.text.toLowerCase();
        const isChain = lowerText.includes('sequência') || lowerText.includes('cadeia');
        const detail = isChain ? (ev.text.includes('Casca -1') ? 'Sequência · Casca -1' : 'Sequência!') : undefined;
        if (ev.targetSlot === 'core') {
          triggerHpFlash(visualTargetSide);
          burstSlot(visualTargetSide, 'core', isChain ? '#89CDE2' : '#F2746B', 18, 'slash');
          pushPopup(visualTargetSide, 'core', `-${ev.amount ?? 1} HP`, isChain ? 'spell' : 'damage', detail);
        } else if (typeof ev.targetSlot === 'number') {
          triggerAnim(`${visualTargetSide}-${ev.targetSlot}`, 'animate-hit', 260);
          burstSlot(visualTargetSide, ev.targetSlot, isChain ? '#F4C86A' : '#F2746B', 14, 'slash');
          pushPopup(visualTargetSide, ev.targetSlot, `-${ev.amount ?? 1}`, isChain ? 'spell' : 'damage', detail);
        }
      } else if (ev.kind === 'heal') {
        arcanaAudio.playHeal();
        if (ev.targetSlot !== undefined) {
          burstSlot(visualTargetSide, ev.targetSlot, '#7FE0A1', 18, 'rise');
          pushPopup(visualTargetSide, ev.targetSlot, `+${ev.amount ?? 1} CURA`, 'heal');
        }
      } else if (ev.kind === 'buff' && ev.slot !== undefined) {
        pushPopup(visualSide, ev.slot, '+1 ATQ', 'buff', 'Buff perm.');
      } else if (ev.kind === 'spell') {
        if (ev.targetSlot !== undefined) {
          burstSlot(visualTargetSide, ev.targetSlot, '#7AD1E8', 24, 'spell');
          if (ev.amount) {
            pushPopup(visualTargetSide, ev.targetSlot, `-${ev.amount}`, 'spell');
          }
        }
      } else if (ev.kind === 'phase') {
        arcanaAudio.playTurn();
      }
      const slotCard =
        typeof ev.slot === 'number'
          ? CARD_MAP[(ev.side === 'me' ? nextView.me.board : nextView.opponent.board)[ev.slot]?.cardId ?? '']
          : undefined;
      const targetBoard = ev.targetSide === 'me' ? nextView.me.board : nextView.opponent.board;
      const targetSlotCard =
        typeof ev.targetSlot === 'number' ? CARD_MAP[targetBoard[ev.targetSlot]?.cardId ?? ''] : undefined;
      const callout = calloutFromLogEvent(ev, {
        card: slotCard,
        targetCard: targetSlotCard
      });
      if (callout) pushCallout(callout);
    },
    [burstSlot, pushPopup, pushCallout, triggerAnim, triggerHpFlash, triggerZoomPulse]
  );

  const drainOnlineQueue = useCallback(() => {
    if (onlineDrainingRef.current || cutInActiveRef.current || choreoBusyRef.current || calloutActiveRef.current) return;
    const item = onlineQueueRef.current.shift();
    if (!item) return;
    const { event: ev, nextView } = item;
    const matchedVideoCard = matchAttackVideoCard(ev, CARD_CATALOG);

    // Group trailing sequential `damage` events belonging to the same attack volley
    if (ev.kind === 'attack') {
      const chainEvs: FilteredLogEvent[] = [];
      let latestView = nextView;
      while (
        onlineQueueRef.current.length > 0 &&
        onlineQueueRef.current[0].event.kind === 'damage' &&
        (onlineQueueRef.current[0].event.text.toLowerCase().includes('sequência') ||
          onlineQueueRef.current[0].event.text.toLowerCase().includes('cadeia') ||
          onlineQueueRef.current[0].event.text.toLowerCase().includes('pulso solar'))
      ) {
        const nextItem = onlineQueueRef.current.shift()!;
        chainEvs.push(nextItem.event);
        latestView = nextItem.nextView;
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
        triggerCutIn(matchedVideoCard, 'ATAQUE', ELEMENTS[matchedVideoCard.element].color, launchFlight);
      } else {
        launchFlight();
      }
      return;
    }

    if (ev.kind === 'summon') arcanaAudio.playSummon();
    else if (ev.kind === 'relic') arcanaAudio.playRelic();
    else if (ev.kind === 'spell') arcanaAudio.playSpell();
    applyOnlineEventFx(ev, nextView);
    if (!calloutActiveRef.current) {
      drainOnlineQueue();
    }
  }, [applyOnlineEventFx, runOnlineAttackChoreography, triggerCutIn]);

  // Resume online event queue automatically after each readable callout finishes
  useEffect(() => {
    if (isOnline && !calloutBusy && !cutIn && !choreoRunning && onlineQueueRef.current.length > 0) {
      drainOnlineQueue();
    }
  }, [isOnline, calloutBusy, cutIn, choreoRunning, drainOnlineQueue]);

  // Subscribe to online match WebSocket updates
  useEffect(() => {
    if (!isOnline || !onlineClient) return;
    onlineClient.setCallbacks({
      onState: (nextView, newEvents) => {
        if (newEvents.length > 0) {
          for (const ev of newEvents) {
            onlineQueueRef.current.push({ event: ev, nextView });
          }
          drainOnlineQueue();
        } else if (!onlineDrainingRef.current && !cutInActiveRef.current && !calloutActiveRef.current) {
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
        arcanaAudio.playError();
        setFeedback(msg);
      },
      onClose: () => {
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
      if (calloutTimerRef.current) window.clearTimeout(calloutTimerRef.current);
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
      onProgressUpdate(discovered, view.status === 'victory', view.myEvolutions);
      if (view.status === 'victory') {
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
    view.me.hand,
    view.me.board,
    view.opponent.board,
    view.myEvolutions,
    isOnline,
    game.discoveredInMatch,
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

  // Automated leveled bot turn loop (local mode only — cadenced cleanly after each readable legend finishes)
  useEffect(() => {
    if (
      isOnline ||
      paused ||
      cutIn !== null ||
      choreoRunning ||
      flyingCard !== null ||
      calloutBusy ||
      game.status !== 'playing' ||
      game.activeSide !== 'ai'
    ) {
      return;
    }

    aiTimerRef.current = window.setTimeout(() => {
      if (cutInActiveRef.current || choreoBusyRef.current || calloutActiveRef.current) return;
      const action = computeNextAiAction(game, localDifficulty);
      if (action.type === 'summon') {
        const res = summonCreature(game, 'ai', action.handIndex, action.slot);
        if (res.ok) {
          const summoned = CARD_MAP[game.players.ai.hand[action.handIndex]];
          const elColor = summoned ? ELEMENTS[summoned.element].color : '#89CDE2';
          const commitSummon = () => {
            triggerAnim(`ai-${action.slot}`, 'animate-flip-in', 540);
            burstSlot('ai', action.slot, elColor, 20, 'burst');
            if (summoned) {
              pushPopup('ai', action.slot, `${summoned.attack}/${summoned.defense}`, 'summon', 'Invocada');
              pushCallout({
                tone: 'summon',
                card: summoned,
                cardRole: 'Invocada',
                effects: summoned.talentName ? [`Passiva: ${summoned.talentName}`] : undefined,
                tag: 'Invocação Inimiga',
                title: summoned.name,
                detail: summoned.talentName ? `${summoned.talentName}: ${summoned.talentText}` : summoned.description,
                delta: `Pos. ${action.slot + 1}`
              });
            }
            setFeedback(res.state.log[0]?.text ?? 'Adversário invocou criatura.');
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
          arcanaAudio.playEvolve();
          triggerHaptic('evolve');
          triggerAnim(`ai-${action.slot}`, 'animate-evolve', 660);
          triggerZoomPulse();
          burstSlot('ai', action.slot, '#F4C86A', 30, 'rise');
          emitEvolveFeedback('ai', action.slot, prevCard, evoCard, prevCreature?.damageTaken ?? 0);
          setFeedback(res.state.log[0]?.text ?? 'Adversário evoluiu criatura.');
          setGame(res.state);
        } else {
          setGame(endTurn(game));
        }
      } else if (action.type === 'relic') {
        const relicCard = CARD_MAP[game.players.ai.hand[action.handIndex]];
        const targetCreature = game.players.ai.board[action.slot];
        const targetCard = targetCreature ? CARD_MAP[targetCreature.cardId] : undefined;
        const res = equipRelic(game, 'ai', action.handIndex, action.slot);
        if (res.ok) {
          const relicDelta = getRelicEffectSummary(relicCard);
          const commitRelic = () => {
            triggerAnim(`ai-${action.slot}`, 'animate-zoom-pulse', 440);
            burstSlot('ai', action.slot, '#E7B75F', 18, 'rise');
            pushPopup('ai', action.slot, relicDelta, 'relic', relicCard?.name);
            pushCallout({
              tone: 'relic',
              card: relicCard,
              cardRole: 'Relíquia',
              targetCard,
              targetRole: 'Equipada',
              effects: [relicDelta],
              tag: 'Relíquia Inimiga',
              title: `${relicCard?.name ?? 'Relíquia'} → ${targetCard?.name ?? 'Criatura'}`,
              detail: relicCard?.description ?? `Equipada em ${targetCard?.name ?? 'criatura'}: ${relicDelta}.`,
              delta: relicDelta
            });
            setFeedback(res.state.log[0]?.text ?? 'Adversário equipou relíquia.');
            setGame(res.state);
          };
          arcanaAudio.playRelic();
          commitRelic();
        } else {
          setGame(endTurn(game));
        }
      } else if (action.type === 'spell') {
        const spellCard = CARD_MAP[game.players.ai.hand[action.handIndex]];
        const res = castSpell(game, 'ai', action.handIndex, undefined, action.targetSlot);
        if (res.ok) {
          const elColor = spellCard ? ELEMENTS[spellCard.element].color : '#7AD1E8';
          const commitSpell = () => {
            let linkedTargetCard: CardDef | undefined;
            let linkedTargetRole: string | undefined;
            const spellEffects: string[] = [];

            if (spellCard?.spellEffect === 'direct_damage_2') {
              arcanaAudio.playDamage(false);
              const tSlot = action.targetSlot ?? game.players.player.board.findIndex((c) => c !== null);
              if (tSlot >= 0 && game.players.player.board[tSlot]) {
                const targetDef = CARD_MAP[game.players.player.board[tSlot]!.cardId];
                const mitigated = targetDef?.talent === 'obsidian_shell' && !game.players.player.board[tSlot]!.shellUsedThisTurn;
                linkedTargetCard = targetDef;
                linkedTargetRole = mitigated ? 'Reação: Casca' : 'Alvo';
                if (mitigated) spellEffects.push('Reação: Casca Ancestral (-1 dano)');
                else spellEffects.push('-2 DEF direta');
                pushPopup('player', tSlot, mitigated ? '-1' : '-2 DEF', mitigated ? 'shield' : 'damage', mitigated ? 'Casca -1' : spellCard.name);
              } else {
                spellEffects.push('-2 Vida no Núcleo');
                pushPopup('player', 'core', '-2 Vida', 'damage', spellCard.name);
              }
            } else if (spellCard?.spellEffect === 'aoe_ember_1') {
              arcanaAudio.playDamage(false);
              let cascaBlockedCount = 0;
              game.players.player.board.forEach((c, idx) => {
                if (!c) return;
                const td = CARD_MAP[c.cardId];
                if (!linkedTargetCard) linkedTargetCard = td;
                const mitigated = td?.talent === 'obsidian_shell' && !c.shellUsedThisTurn;
                if (mitigated) {
                  cascaBlockedCount += 1;
                  linkedTargetCard = td;
                  linkedTargetRole = 'Reação: Casca';
                }
                pushPopup('player', idx, mitigated ? '0' : '-1 DEF', mitigated ? 'shield' : 'damage', mitigated ? 'Casca bloqueou' : 'Chuva de Cinzas');
              });
              spellEffects.push('Dano em área (-1 DEF)');
              if (cascaBlockedCount > 0) spellEffects.push('Reação: Casca Ancestral bloqueou');
            } else if (spellCard?.spellEffect === 'buff_attack_2' && action.targetSlot !== undefined) {
              const allied = game.players.ai.board[action.targetSlot];
              linkedTargetCard = allied ? CARD_MAP[allied.cardId] : undefined;
              linkedTargetRole = 'Fortalecida';
              spellEffects.push('+2 ATQ neste turno');
              pushPopup('ai', action.targetSlot, '+2 ATQ', 'buff', 'Neste turno');
            } else if (spellCard?.spellEffect === 'heal_creature_3' && action.targetSlot !== undefined) {
              const allied = game.players.ai.board[action.targetSlot];
              linkedTargetCard = allied ? CARD_MAP[allied.cardId] : undefined;
              linkedTargetRole = 'Curada';
              spellEffects.push('Restaura até 3 DEF');
              pushPopup('ai', action.targetSlot, '+3 DEF', 'heal', 'Orvalho');
            } else if (spellCard?.spellEffect === 'tide_shield_2') {
              const protectedSlot = game.players.ai.board.findIndex((c) => c !== null);
              linkedTargetCard = protectedSlot >= 0 ? CARD_MAP[game.players.ai.board[protectedSlot]!.cardId] : undefined;
              linkedTargetRole = linkedTargetCard ? '+1 DEF turno' : undefined;
              spellEffects.push('+2 Vida Núcleo');
              if (linkedTargetCard) spellEffects.push('+1 DEF temporário');
              pushPopup('ai', 'core', '+2 Vida', 'heal', 'Muralha de Maré');
            }
            pushCallout({
              tone: spellCard?.spellEffect === 'heal_creature_3' || spellCard?.spellEffect === 'tide_shield_2' ? 'heal' : 'spell',
              card: spellCard,
              cardRole: 'Magia',
              targetCard: linkedTargetCard,
              targetRole: linkedTargetRole,
              effects: spellEffects.length > 0 ? spellEffects : undefined,
              tag: 'Magia Inimiga',
              title: linkedTargetCard ? `${spellCard?.name ?? 'Magia'} → ${linkedTargetCard.name}` : (spellCard?.name ?? 'Magia'),
              detail: res.state.log[0]?.text ?? spellCard?.description ?? 'Magia lançada.'
            });
            burstSlot('ai', action.targetSlot ?? 1, elColor, 26, 'spell');
            setFeedback(res.state.log[0]?.text ?? 'Adversário lançou magia.');
            setGame(res.state);
          };
          if (spellCard?.spellEffect === 'heal_creature_3' || spellCard?.spellEffect === 'cleanse_and_draw') {
            arcanaAudio.playHeal();
          } else if (spellCard?.spellEffect === 'tide_shield_2') {
            arcanaAudio.playShield();
          } else {
            arcanaAudio.playSpell();
          }
          commitSpell();
        } else {
          setGame(endTurn(game));
        }
      } else if (action.type === 'attack') {
        const prevSnapshot = game;
        const attackerCard = game.players.ai.board[action.slot]
          ? CARD_MAP[game.players.ai.board[action.slot]!.cardId]
          : undefined;
        const res = resolveAttack(game, 'ai', action.slot, action.targetSlot);
        if (res.ok) {
          const commitAttack = () => {
            void runAttackChoreography('ai', action.slot, action.targetSlot, prevSnapshot, res, () => {
              setFeedback(res.state.log[0]?.text ?? 'Adversário atacou.');
              setGame(res.state);
            });
          };
          arcanaAudio.playAttack(res.mod > 0);
          if (attackerCard?.videoPath) {
            triggerCutIn(attackerCard, 'ATAQUE', ELEMENTS[attackerCard.element].color, commitAttack);
          } else {
            commitAttack();
          }
        } else {
          setGame(endTurn(game));
        }
      } else {
        arcanaAudio.playTurn();
        const prevCount = game.log.length;
        const next = endTurn(game);
        playEndTurnHealFx(prevCount, next);
        setFeedback(`Turno ${next.turn} — Invoque cartas e encerre o turno.`);
        setGame(next);
      }
    }, Math.max(520, CALLOUT_READ_TIMING.actionCadenceMs + 240));

    return () => {
      if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
    };
  }, [isOnline, localDifficulty, game, paused, cutIn, choreoRunning, flyingCard, calloutBusy, pushPopup, pushCallout, runAttackChoreography, emitEvolveFeedback, triggerAnim, burstSlot, triggerZoomPulse, triggerHpFlash, triggerCutIn, playEndTurnHealFx]);

  // Auto-resolve ALL remaining player board actions in strict left-to-right order (slot 0 -> 1 -> 2) on Encerrar Turno (local mode)
  useEffect(() => {
    if (isOnline || !autoResolving || paused || cutIn !== null || choreoRunning || flyingCard !== null || calloutBusy) return;
    if (game.status !== 'playing' || game.activeSide !== 'player') {
      setAutoResolving(false);
      return;
    }

    autoResolveTimerRef.current = window.setTimeout(() => {
      if (cutInActiveRef.current || choreoBusyRef.current || calloutActiveRef.current) return;
      const nextSlot = game.players.player.board.findIndex((c) => c !== null && !c.hasAttackedThisTurn);
      if (nextSlot >= 0) {
        const prevSnapshot = game;
        const attackerCard = game.players.player.board[nextSlot]
          ? CARD_MAP[game.players.player.board[nextSlot]!.cardId]
          : undefined;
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
          if (attackerCard?.videoPath) {
            triggerCutIn(attackerCard, 'ATAQUE', ELEMENTS[attackerCard.element].color, commitAutoAttack);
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
    }, CALLOUT_READ_TIMING.actionCadenceMs);

    return () => {
      if (autoResolveTimerRef.current) window.clearTimeout(autoResolveTimerRef.current);
    };
  }, [isOnline, autoResolving, paused, cutIn, choreoRunning, flyingCard, calloutBusy, game, opponentLabel, runAttackChoreography, triggerCutIn, playEndTurnHealFx]);

  const canEvolveFromView = (c: FilteredBoardCreature | null): { allowed: boolean; reason?: string; options: CardDef[] } => {
    if (view.status !== 'playing' || !view.myTurn) {
      return { allowed: false, reason: 'Não é o seu turno.', options: [] };
    }
    if (view.phase === 'combat' || view.phase === 'end') {
      return { allowed: false, reason: 'Evoluções ocorrem antes do combate.', options: [] };
    }
    if (!c) return { allowed: false, reason: 'Posição vazia.', options: [] };
    const def = CARD_MAP[c.cardId];
    const evolutionIds = def?.evolutions ?? [];
    if (evolutionIds.length === 0) return { allowed: false, reason: 'Forma final alcançada.', options: [] };
    if (c.turnsOnBoard < 1) return { allowed: false, reason: 'Precisa estar em campo desde o início do turno.', options: [] };
    if (c.evolvedThisTurn) return { allowed: false, reason: 'Já evoluiu neste turno.', options: [] };
    return { allowed: true, options: evolutionIds.map((id) => CARD_MAP[id]).filter(Boolean) };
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
    if (card.cost > view.me.energy) {
      arcanaAudio.playError();
      triggerHaptic('tap');
      setFeedback(`Energia insuficiente para ${card.name} (custa ${card.cost}).`);
      return;
    }

    // Immediate non-targeted spells
    if (card.category === 'spell' && (card.spellEffect === 'aoe_ember_1' || card.spellEffect === 'cleanse_and_draw' || card.spellEffect === 'tide_shield_2')) {
      if (isOnline && onlineClient) {
        onlineClient.send({ type: 'CAST_SPELL', handIndex: index });
        setSelectedHandIdx(null);
        return;
      }
      const res = castSpell(game, 'player', index);
      if (res.ok) {
        const elColor = ELEMENTS[card.element].color;
        const commitSpell = () => {
          if (card.spellEffect === 'cleanse_and_draw') {
            burstSlot('player', 1, '#7FE0A1', 26, 'rise');
            pushPopup('player', 1, '+2 CARTAS', 'buff', card.name);
            pushCallout({
              tone: 'buff',
              card,
              cardRole: 'Magia',
              effects: ['Compra +2 cartas do grimório'],
              tag: 'Compra',
              title: card.name,
              detail: 'Você comprou 2 cartas do grimório para ampliar opções de evolução e reação.',
              delta: '+2 Cartas'
            });
          } else if (card.spellEffect === 'tide_shield_2') {
            burstSlot('player', 'core', '#89CDE2', 26, 'spell');
            pushPopup('player', 'core', '+2 Vida', 'heal', card.name);
            const buffedSlot = game.players.player.board.findIndex((c) => c !== null);
            const buffedCard = buffedSlot >= 0 ? CARD_MAP[game.players.player.board[buffedSlot]!.cardId] : undefined;
            if (buffedSlot >= 0) {
              pushPopup('player', buffedSlot, '+1 DEF', 'shield', 'Muralha (turno)');
            }
            pushCallout({
              tone: 'shield',
              card,
              cardRole: 'Magia',
              targetCard: buffedCard,
              targetRole: buffedCard ? '+1 DEF turno' : undefined,
              effects: buffedCard
                ? ['+2 Vida no Núcleo', '+1 DEF temporário neste turno']
                : ['+2 Vida no Núcleo'],
              tag: 'Proteção',
              title: buffedCard ? `${card.name} → ${buffedCard.name}` : card.name,
              detail: buffedCard
                ? `Seu Núcleo recuperou +2 de Vida e ${buffedCard.name} ganhou +1 DEF até o fim do turno.`
                : 'Seu Núcleo recuperou +2 de Vida.',
              delta: '+2 Vida'
            });
          } else {
            arcanaAudio.playDamage(false);
            burstSlot('ai', 1, '#F2746B', 30, 'spell');
            let hitCount = 0;
            let reactCard: CardDef | undefined;
            let anyBlocked = false;
            game.players.ai.board.forEach((enemy, eIdx) => {
              if (!enemy) return;
              hitCount += 1;
              const ed = CARD_MAP[enemy.cardId];
              if (!reactCard) reactCard = ed;
              const mitigated = ed?.talent === 'obsidian_shell' && !enemy.shellUsedThisTurn;
              if (mitigated) {
                anyBlocked = true;
                reactCard = ed;
              }
              const died = res.state.players.ai.board[eIdx] === null;
              pushPopup(
                'ai',
                eIdx,
                mitigated ? '0 (Casca)' : died ? '-1 KO!' : '-1 DEF',
                mitigated ? 'shield' : died ? 'destroy' : 'damage',
                mitigated ? 'Casca bloqueou' : 'Chuva de Cinzas'
              );
            });
            pushCallout({
              tone: 'spell',
              card,
              cardRole: 'Magia em Área',
              targetCard: reactCard,
              targetRole: anyBlocked ? 'Reação: Casca' : reactCard ? 'Atingida' : undefined,
              effects: [
                'Causa 1 de dano em cada inimiga (-1 DEF)',
                ...(anyBlocked ? ['Reação: Casca Ancestral bloqueou 1 dano'] : [])
              ],
              tag: 'Magia em Área',
              title: card.name,
              detail:
                hitCount > 0
                  ? `Atingiu ${hitCount} criatura(s) inimiga(s) (-1 DEF)${anyBlocked ? '. Casca Ancestral bloqueou o dano no alvo protegido.' : '.'}`
                  : 'Nenhuma criatura inimiga em campo para atingir.',
              delta: '-1 DEF'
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
      return;
    }

    if (selectedHandIdx === index) {
      arcanaAudio.playDragRelease();
      triggerHaptic('tap');
      setSelectedHandIdx(null);
      setFeedback('Seleção cancelada.');
    } else {
      arcanaAudio.playSelect();
      triggerHaptic('tap');
      setSelectedHandIdx(index);
      if (card.category === 'creature') setFeedback(`Toque em uma posição livre para invocar ${card.name}.`);
      else if (card.category === 'relic') setFeedback(`Toque em uma criatura aliada para equipar ${card.name} (${getRelicEffectSummary(card)}).`);
      else if (card.spellEffect === 'direct_damage_2') setFeedback(`Toque em uma criatura inimiga ou no Núcleo adversário (-2 dano).`);
      else setFeedback(`Toque em uma criatura aliada para aplicar ${card.name}.`);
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
            pushCallout({
              tone: 'summon',
              card,
              cardRole: 'Invocada',
              effects: card.talentName ? [`Passiva: ${card.talentName}`] : undefined,
              tag: 'Invocação',
              title: card.name,
              detail: card.talentName ? `${card.talentName}: ${card.talentText}` : card.description,
              delta: `Pos. ${slot + 1}`
            });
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
        const targetCreature = game.players.player.board[slot];
        const targetCard = targetCreature ? CARD_MAP[targetCreature.cardId] : undefined;
        const res = equipRelic(game, 'player', selectedHandIdx, slot);
        if (res.ok) {
          const relicDelta = getRelicEffectSummary(card);
          const commitRelic = () => {
            triggerAnim(`player-${slot}`, 'animate-zoom-pulse', 440);
            burstSlot('player', slot, '#E7B75F', 24, 'rise');
            pushPopup('player', slot, relicDelta, 'relic', card.name);
            pushCallout({
              tone: 'relic',
              card,
              cardRole: 'Relíquia',
              targetCard,
              targetRole: 'Equipada',
              effects: [relicDelta, 'Mantida ao evoluir'],
              tag: 'Relíquia',
              title: `${card.name} → ${targetCard?.name ?? 'Aliada'}`,
              detail: `${card.description} Aplicado em ${targetCard?.name ?? 'aliada'} (Pos. ${slot + 1}).`,
              delta: relicDelta
            });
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
        const targetCard = prevTarget ? CARD_MAP[prevTarget.cardId] : undefined;
        const res = castSpell(game, 'player', selectedHandIdx, 'player', slot);
        if (res.ok) {
          const isHeal = card.spellEffect === 'heal_creature_3';
          const healedAmount = prevTarget ? Math.min(3, prevTarget.damageTaken) : 0;
          const commitSpell = () => {
            if (isHeal) {
              burstSlot('player', slot, '#7FE0A1', 26, 'rise');
              pushPopup('player', slot, `+${healedAmount} DEF`, 'heal', card.name);
              pushCallout({
                tone: 'heal',
                card,
                cardRole: 'Magia',
                targetCard,
                targetRole: 'Curada',
                effects: [`Recupera até 3 de DEF (+${healedAmount} agora)`],
                tag: 'Recuperação de DEF',
                title: `${card.name} → ${targetCard?.name ?? 'Aliada'}`,
                detail: `${targetCard?.name ?? 'Aliada'} recuperou ${healedAmount} de Defesa (sem ultrapassar a DEF máxima).`,
                delta: `+${healedAmount} DEF`
              });
            } else {
              burstSlot('player', slot, '#F4C86A', 24, 'spell');
              pushPopup('player', slot, '+2 ATQ', 'buff', 'Temporário (turno)');
              pushCallout({
                tone: 'buff',
                card,
                cardRole: 'Magia',
                targetCard,
                targetRole: 'Fortalecida',
                effects: ['+2 ATQ até o fim do turno'],
                tag: 'Fortalecimento',
                title: `${card.name} → ${targetCard?.name ?? 'Aliada'}`,
                detail: `${targetCard?.name ?? 'Aliada'} recebeu +2 ATQ temporário até o fim deste turno.`,
                delta: '+2 ATQ'
              });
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

    // In combat phase -> attack!
    if (view.phase === 'combat') {
      if (occupied.hasAttackedThisTurn) {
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
        return;
      }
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
        if (atkCard?.videoPath) {
          triggerCutIn(atkCard, 'ATAQUE', ELEMENTS[atkCard.element].color, commitAttack);
        } else {
          commitAttack();
        }
      }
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
        if (atkCard?.videoPath) {
          triggerCutIn(atkCard, 'ATAQUE', ELEMENTS[atkCard.element].color, commitAttack);
        } else {
          commitAttack();
        }
      }
    } else {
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
            burstSlot('ai', 'core', '#F2746B', 26, 'slash');
            pushPopup('ai', 'core', '-2 Vida', 'damage', card.name);
            pushCallout({
              tone: 'spell',
              card,
              cardRole: 'Magia Direta',
              effects: ['-2 na Vida do Núcleo inimigo'],
              tag: 'Magia Direta',
              title: `${card.name} → Núcleo Inimigo`,
              detail: 'Campo adversário vazio: atingiu a Vida do Núcleo adversário diretamente.',
              delta: '-2 Vida'
            });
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
          const died = hadEnemyCreature && res.state.players.ai.board[slot] === null;
          const dmgDealt = mitigated ? 1 : 2;
          const commitSpell = () => {
            arcanaAudio.playDamage(true);
            if (hadEnemyCreature) {
              triggerAnim(`ai-${slot}`, 'animate-hit', 300);
              burstSlot('ai', slot, '#F2746B', 28, 'slash');
              pushPopup(
                'ai',
                slot,
                died ? `-${dmgDealt} KO!` : `-${dmgDealt} DEF`,
                died ? 'destroy' : mitigated ? 'shield' : 'damage',
                mitigated ? 'Casca -1' : card.name
              );
              pushCallout({
                tone: died ? 'destroy' : 'spell',
                card,
                cardRole: 'Magia',
                targetCard: targetDef,
                targetRole: mitigated ? 'Reação: Casca' : died ? 'Abatida' : 'Alvo',
                effects: [
                  'Causa 2 de dano direto (-2 DEF)',
                  ...(mitigated ? ['Reação: Casca Ancestral (-1 dano)'] : [])
                ],
                tag: 'Magia Direta',
                title: `${card.name} → ${targetDef?.name ?? 'Alvo'}`,
                detail: `${targetDef?.name ?? 'Alvo'} perdeu ${dmgDealt} de DEF${mitigated ? ' (Casca Ancestral bloqueou 1)' : ''}${died ? ' — derrotada!' : ''}.`,
                delta: `-${dmgDealt} DEF`
              });
            } else {
              triggerHpFlash('ai');
              burstSlot('ai', 'core', '#F2746B', 26, 'slash');
              pushPopup('ai', 'core', '-2 Vida', 'damage', card.name);
              pushCallout({
                tone: 'spell',
                card,
                cardRole: 'Magia Direta',
                effects: ['-2 na Vida do Núcleo inimigo'],
                tag: 'Magia Direta',
                title: `${card.name} → Núcleo Inimigo`,
                detail: 'Atingiu a Vida do Núcleo adversário diretamente.',
                delta: '-2 Vida'
              });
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

    // If no targeting spell is active, tapping an enemy creature opens its Close-up 3D with full live status breakdown!
    const enemyCreature = view.opponent.board[slot];
    if (enemyCreature) {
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
    const prevCreature = game.players.player.board[evolveSlot];
    const prevCard = prevCreature ? CARD_MAP[prevCreature.cardId] : undefined;
    const res = evolveCreature(game, 'player', evolveSlot, targetCardId);
    if (res.ok) {
      const evoCard = CARD_MAP[targetCardId];
      arcanaAudio.playEvolve();
      triggerHaptic('evolve');
      triggerAnim(`player-${evolveSlot}`, 'animate-evolve', 660);
      triggerZoomPulse();
      burstSlot('player', evolveSlot, '#F4C86A', 34, 'rise');
      emitEvolveFeedback('player', evolveSlot, prevCard, evoCard, prevCreature?.damageTaken ?? 0);
      setFeedback(res.state.log[0]?.text ?? 'Evolução concluída!');
      setGame(res.state);
      setEvolveSlot(null);
    } else {
      arcanaAudio.playError();
      setFeedback(res.error ?? 'Energia insuficiente para esta evolução.');
    }
  };

  const handleEndTurn = () => {
    if (paused || autoResolving || cutInActiveRef.current || choreoBusyRef.current || view.status !== 'playing' || !view.myTurn) return;
    setSelectedHandIdx(null);
    setEvolveSlot(null);
    triggerHaptic('tap');

    if (isOnline && onlineClient) {
      onlineClient.send({ type: 'END_TURN' });
      setFeedback(`Turno de ${opponentLabel}...`);
      return;
    }

    const hasPendingActions = game.players.player.board.some((c) => c !== null && !c.hasAttackedThisTurn);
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
    const oppSlot = view.opponent.board.findIndex(Boolean);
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

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#0B0E14] text-[#F3EFE6] select-none">
      {/* Zero-GC pooled particle FX layer */}
      <ParticleCanvas ref={particleRef} />

      {/* Arena Table Texture Backdrop */}
      <img
        src={HERO_ART.arenaTable}
        alt="Mesa arcana de duelo"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#090C12]/80 via-[#0B0E14]/35 to-[#090C12]/90" />

      {/* TOP HUD STRIP (compact, fits cleanly even at 360px narrow mobile iframe) */}
      <header className="relative z-[35] flex items-center justify-between gap-1 sm:gap-2 border-b border-[#D4A359]/20 bg-[#0C1018]/94 px-1.5 py-1 sm:px-6 sm:py-1.5 pt-safe shrink-0">
        {/* Opponent Core */}
        <div className="relative flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            ref={aiCoreRef}
            type="button"
            onClick={handleEnemyCoreClick}
            className={`flex min-h-[36px] sm:min-h-[40px] items-center gap-1 sm:gap-1.5 rounded-lg border border-[#3A4357] bg-[#141A26] px-2 sm:px-2.5 py-1 hover:border-[#D4A359]/60 ${
              hpFlash.ai ? 'animate-hp-flash' : ''
            }`}
            aria-label={`Vida do Núcleo adversário: ${Math.max(0, ai.coreHp - pendingCoreDelta.ai)} de ${ai.maxCoreHp}`}
            title="Vida do Núcleo adversário (HP)"
          >
            <Heart className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#F2746B]" />
            <span className="font-mono text-sm sm:text-lg font-semibold leading-none tabular-nums text-[#F3EFE6]">
              {Math.max(0, ai.coreHp - pendingCoreDelta.ai)}
            </span>
            <span className="text-[11px] text-[#9BA3B4] hidden sm:inline">/{ai.maxCoreHp} Vida</span>
          </button>
          <span className="md:hidden text-[10px] font-mono tabular-nums text-[#9BA3B4] whitespace-nowrap">
            M{ai.handCount} · G{ai.deckCount}
          </span>
          <div className="hidden md:block truncate">
            <div className="flex items-center gap-1.5 font-display text-xs font-semibold tracking-wider text-[#E6DFD2]">
              <span>{opponentLabel}</span>
              {isOnline && (
                <span
                  className={`h-2 w-2 rounded-full ${view.opponentConnected ? 'bg-[#7FE0A1]' : 'bg-[#F28D85]'}`}
                  title={view.opponentConnected ? 'Conectado' : 'Desconectado'}
                />
              )}
            </div>
            <div className="text-[11px] text-[#8E96A6] tabular-nums">
              Mão: {ai.handCount} · Grimório: {ai.deckCount} · Energia: {ai.energy}/{ai.maxEnergy}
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

        {/* Center Turn & Phase Indicator */}
        <div className="flex items-center gap-1.5 sm:gap-3 text-[11px] sm:text-xs shrink-0">
          <span className="font-mono tabular-nums text-[#E7B75F] font-semibold">
            T{view.turn}
          </span>
          {isOnline && turnSecondsLeft !== null && (
            <span
              className={`font-mono tabular-nums font-semibold ${
                turnSecondsLeft <= 12 ? 'text-[#F28D85]' : 'text-[#89CDE2]'
              }`}
            >
              {turnSecondsLeft}s
            </span>
          )}
          {!isOnline && (
            <span className="hidden sm:inline text-[10.5px] font-mono text-[#9BA3B4]">
              {difficultyLabel}
            </span>
          )}
          {isOnline && view.roomCode && (
            <span className="hidden sm:inline text-[10.5px] font-mono text-[#9BA3B4]">
              #{view.roomCode}
            </span>
          )}
          <span className="hidden lg:inline text-[#4B5568]">·</span>
          <div className="hidden lg:flex items-center gap-2">
            {PHASE_LABELS.map((ph) => {
              const active = view.phase === ph.id;
              return (
                <span
                  key={ph.id}
                  className={active ? 'font-semibold text-[#F4D38B] underline underline-offset-4' : 'text-[#778196]'}
                >
                  {ph.label}
                </span>
              );
            })}
          </div>
        </div>

        {/* Right utility controls (Grimório/Regras, Log, BGM, SFX, Pause) */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            tabIndex={-1}
            data-testid="btn-arena-info"
            onClick={() => {
              arcanaAudio.playSelect();
              setInfoTab('rules');
            }}
            aria-label="Abrir regras e matriz elemental"
            className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-white/12 bg-[#141A26] text-[#D8D1C3] hover:border-[#D4A359]/60"
          >
            <BookOpen className="h-4 w-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              arcanaAudio.playSelect();
              setShowLog((v) => !v);
            }}
            aria-label="Alternar registro da partida"
            className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-white/12 bg-[#141A26] text-[#D8D1C3] hover:border-[#D4A359]/60"
          >
            <ScrollText className="h-4 w-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              arcanaAudio.bgmMuted = !arcanaAudio.bgmMuted;
              setBgmMuted(arcanaAudio.bgmMuted);
            }}
            aria-label={bgmMuted ? 'Ativar música de fundo' : 'Pausar música de fundo'}
            className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border bg-[#141A26] hover:border-[#D4A359]/60 ${
              bgmMuted ? 'border-white/10 text-[#6F788C]' : 'border-[#D4A359]/40 text-[#E7B75F]'
            }`}
          >
            <Music className="h-4 w-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              arcanaAudio.muted = !arcanaAudio.muted;
              setMuted(arcanaAudio.muted);
            }}
            aria-label={muted ? 'Ativar som' : 'Silenciar som'}
            className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-white/12 bg-[#141A26] text-[#D8D1C3] hover:border-[#D4A359]/60"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setPaused(true)}
            aria-label="Pausar e menu"
            className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-white/12 bg-[#141A26] text-[#D8D1C3] hover:border-[#D4A359]/60"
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
          className="grid w-full flex-1 min-h-0 max-h-[164px] sm:max-h-[216px] max-w-[520px] grid-cols-3 gap-1.5 sm:gap-6"
          data-testid="ai-board"
        >
          {[0, 1, 2].map((slot) => {
            const c = ai.board[slot];
            const cardDef = c ? CARD_MAP[c.cardId] : null;
            const slotPopups = popups.filter((p) => p.side === 'ai' && p.slot === slot);
            const selectedCard = selectedHandIdx !== null ? CARD_MAP[player.hand[selectedHandIdx]] : null;
            const targetPreview =
              c && selectedCard && view.myTurn && view.phase !== 'combat'
                ? getCardPreviewOnCreature(selectedCard, c, 'ai')
                : null;
            const aiKey = `ai-${slot}`;
            const isAiFlyingSource = flyingCard?.sourceKey === aiKey;
            const aiPendingDmg = pendingDamageMap[aiKey] ?? 0;
            const aiPendingKilled = Boolean(pendingKilledMap[aiKey]);
            return (
              <div
                key={slot}
                ref={(el) => { slotRefs.current[aiKey] = el; }}
                className={`relative flex h-full min-h-0 w-full items-center justify-center rounded-lg border border-dashed bg-[#0C111B]/45 perspective-1000 transition-opacity ${
                  targetPreview ? 'border-[#F2746B]/85' : 'border-[#D4A359]/25'
                } ${animMap[aiKey] ?? ''} ${aiPendingKilled ? 'ring-2 ring-[#FF6E64]/80' : ''}`}
              >
                {c && cardDef ? (
                  <>
                    <div className={`h-full w-full flex items-center justify-center transition-[opacity,transform] duration-150 ${isAiFlyingSource ? 'opacity-0 scale-95 pointer-events-none' : aiPendingKilled ? 'opacity-45 grayscale-[0.65] scale-95' : 'opacity-100'}`}>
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
                    className="h-full w-full text-[11px] text-[#6E778B] hover:text-[#D4A359] transition-colors"
                  >
                    Pos. {slot + 1}
                  </button>
                )}
                {slotPopups.map((p) => (
                  <div
                    key={p.id}
                    style={{ top: `${14 + p.stackIndex * 36}px` }}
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

        {/* Center Status Divider Line (matchup hint + feedback + quick Close-up 3D) */}
        <div className="flex w-full max-w-[680px] shrink-0 items-center justify-center gap-1.5 sm:gap-2">
          <div className="hidden sm:block h-px flex-1 bg-[#D4A359]/25" />
          <p className="flex-1 min-w-0 sm:flex-initial sm:max-w-[490px] truncate rounded-md bg-[#0E131E]/88 px-2.5 py-1 text-center text-[10.5px] sm:text-xs text-[#DFD7C8] border border-white/8">
            {feedback}
          </p>
          <button
            type="button"
            data-testid="btn-closeup"
            onClick={handleInspectSelected}
            disabled={selectedHandIdx === null && !player.board.some(Boolean) && !ai.board.some(Boolean)}
            aria-label="Abrir close-up 3D da carta"
            className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-md border border-[#D4A359]/40 bg-[#141A26] text-[#F4D38B] hover:border-[#D4A359] disabled:opacity-35"
          >
            <ZoomIn className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>
          <div className="hidden sm:block h-px flex-1 bg-[#D4A359]/25" />
        </div>

        {/* Player 3 Slots */}
        <div
          className="grid w-full flex-1 min-h-0 max-h-[164px] sm:max-h-[216px] max-w-[520px] grid-cols-3 gap-1.5 sm:gap-6"
          data-testid="player-board"
        >
          {[0, 1, 2].map((slot) => {
            const c = player.board[slot];
            const cardDef = c ? CARD_MAP[c.cardId] : null;
            const evoCheck = c ? canEvolveFromView(c) : { allowed: false, options: [] };
            const affordableEvo = evoCheck.allowed && evoCheck.options.some((o) => o.cost <= player.energy);
            const selectedCard = selectedHandIdx !== null ? CARD_MAP[player.hand[selectedHandIdx]] : null;
            const highlightEmpty = !c && selectedCard?.category === 'creature';
            const slotPopups = popups.filter((p) => p.side === 'player' && p.slot === slot);

            const targetPreview =
              c && selectedCard && view.myTurn && view.phase !== 'combat'
                ? getCardPreviewOnCreature(selectedCard, c, 'player')
                : null;

            const opposing = ai.board[slot];
            const attackPreview =
              c && cardDef && !c.hasAttackedThisTurn && view.myTurn
                ? getAttackPreview(c, opposing, ai.board)
                : null;

            const playerKey = `player-${slot}`;
            const isPlayerFlyingSource = flyingCard?.sourceKey === playerKey;
            const playerPendingDmg = pendingDamageMap[playerKey] ?? 0;
            const playerPendingKilled = Boolean(pendingKilledMap[playerKey]);

            return (
              <div
                key={slot}
                ref={(el) => { slotRefs.current[playerKey] = el; }}
                className={`relative flex h-full min-h-0 w-full items-center justify-center rounded-lg border transition-colors perspective-1000 ${
                  highlightEmpty
                    ? 'border-[#E7B75F] bg-[#E7B75F]/15'
                    : targetPreview
                      ? 'border-[#7FE0A1]/75 bg-[#0F201B]/45'
                      : 'border-dashed border-[#D4A359]/30 bg-[#0C111B]/50'
                } ${animMap[playerKey] ?? ''} ${playerPendingKilled ? 'ring-2 ring-[#FF6E64]/80' : ''}`}
              >
                {c && cardDef ? (
                  <>
                    <div className={`h-full w-full flex items-center justify-center transition-[opacity,transform] duration-150 ${isPlayerFlyingSource ? 'opacity-0 scale-95 pointer-events-none' : playerPendingKilled ? 'opacity-45 grayscale-[0.65] scale-95' : 'opacity-100'}`}>
                      <CardView
                        card={cardDef}
                        size="board"
                        fillHeight
                        effectiveAttack={getEffectiveAtk(c)}
                        currentDef={Math.max(0, c.currentDef - playerPendingDmg)}
                        maxDef={c.maxDef}
                        canEvolve={affordableEvo}
                        canAttack={view.myTurn && !affordableEvo && !c.hasAttackedThisTurn}
                        hasAttacked={c.hasAttackedThisTurn}
                        relicCount={c.relics.length}
                        isAttackBuffed={isStatAttackBuffed(c, cardDef)}
                        isDefBuffed={isStatDefBuffed(c, cardDef)}
                        isEvolved={c.evolutionHistory.length > 1}
                        hasShieldReady={cardDef.talent === 'obsidian_shell' && !c.shellUsedThisTurn}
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
                    className={`h-full w-full text-[11px] transition-colors ${
                      highlightEmpty ? 'font-semibold text-[#F4D38B]' : 'text-[#768096] hover:text-[#D4A359]'
                    }`}
                  >
                    {highlightEmpty ? 'Invocar' : `Pos. ${slot + 1}`}
                  </button>
                )}
                {slotPopups.map((p) => (
                  <div
                    key={p.id}
                    style={{ top: `${14 + p.stackIndex * 36}px` }}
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

      {/* BOTTOM THUMB DOCK: Player Vitality + Energy, Snap Hand Carousel & Full-Width Mobile CTAs */}
      <footer className="arcana-arena-footer relative z-20 flex flex-col gap-1.5 sm:gap-2 border-t border-[#D4A359]/25 bg-[#0C1018]/96 px-2 pt-1.5 pb-safe sm:px-6 sm:py-2.5 lg:flex-row lg:items-end lg:justify-between shrink-0">
        {/* Player Vitality & Energy Cluster (Single crisp row on mobile!) */}
        <div className="flex items-center justify-between gap-2 sm:gap-3 lg:flex-col lg:items-start lg:gap-2 shrink-0 px-0.5 sm:px-0">
          <div className="relative flex items-center gap-2">
            <div
              ref={playerCoreRef}
              aria-label={`Vida do Seu Núcleo: ${Math.max(0, player.coreHp - pendingCoreDelta.player)} de ${player.maxCoreHp}`}
              title="Vida do Seu Núcleo (HP)"
              className={`flex items-center gap-1.5 rounded-lg border border-[#F2746B]/40 bg-[#141A26] px-2 py-0.5 sm:px-2.5 sm:py-1 ${
                hpFlash.player ? 'animate-hp-flash' : ''
              }`}
            >
              <Heart className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#F2746B]" />
              <span className="font-mono text-base sm:text-xl font-semibold leading-none tabular-nums text-[#F6F0E4]">
                {Math.max(0, player.coreHp - pendingCoreDelta.player)}
              </span>
              <span className="text-[10px] sm:text-[11px] text-[#9BA3B4]">Vida</span>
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
            <div className="flex items-center gap-1 text-xs font-mono tabular-nums text-[#F4D38B]">
              <Zap className="h-3.5 w-3.5" />
              <span>{player.energy}/{player.maxEnergy}</span>
            </div>
            <div className="flex items-center gap-0.5 sm:gap-1" aria-label={`Energia ${player.energy} de ${player.maxEnergy}`}>
              {Array.from({ length: 10 }).map((_, i) => (
                <span
                  key={i}
                  className={`h-2 w-2 sm:w-2.5 rounded-[2px] ${
                    i < player.energy
                      ? 'bg-[#E7B75F]'
                      : i < player.maxEnergy
                        ? 'border border-[#E7B75F]/55 bg-transparent'
                        : 'bg-white/10'
                  }`}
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
              className="flex items-center gap-1 rounded-md border border-white/12 bg-[#141A26] px-2 py-1 text-[10.5px] font-mono tabular-nums text-[#D8D1C3] hover:border-[#D4A359]/60"
            >
              <Layers className="h-3 w-3 text-[#D4A359]" />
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
              className="hidden lg:inline-flex items-center gap-1 rounded-md border border-white/12 bg-[#141A26] px-2 py-1 text-[10.5px] font-mono tabular-nums text-[#9BA3B4] hover:border-[#D4A359]/60"
            >
              Desc. {player.discardCount}
            </button>
          </div>
        </div>

        {/* Player Hand — smooth horizontal snap carousel on mobile with drag/swipe SFX */}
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
            return (
              <div key={`${cardId}-${idx}`} className="shrink-0 snap-center">
                <CardView
                  card={card}
                  size="hand"
                  selected={selectedHandIdx === idx}
                  playable={playable}
                  onClick={() => handleHandCardClick(idx)}
                />
              </div>
            );
          })}
          {player.hand.length === 0 && (
            <div className="flex h-[150px] items-center px-6 text-xs text-[#8E96A6]">
              Sua mão está vazia.
            </div>
          )}
        </div>

        {/* Thumb-Zone Turn Action Bar (single primary action — attacks trigger directly or auto-resolve on end turn) */}
        <div className="flex items-stretch lg:flex-col lg:min-w-[160px] shrink-0">
          <button
            type="button"
            disabled={!view.myTurn || view.status !== 'playing' || autoResolving || choreoRunning}
            onClick={handleEndTurn}
            className="w-full min-h-[42px] sm:min-h-[44px] flex items-center justify-center gap-1 rounded-xl lg:rounded-md bg-[#D4A359] px-4 text-sm font-semibold text-[#0B0E14] transition-transform active:scale-[0.98] hover:bg-[#E4B870] disabled:opacity-45 whitespace-nowrap"
          >
            {autoResolving
              ? 'Resolvendo...'
              : view.myTurn
                ? 'Encerrar Turno'
                : isOnline
                  ? 'Turno Oponente'
                  : 'Aguardando Bot'}
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </footer>

      {/* MATCH LOG DRAWER (Bottom sheet on mobile, right drawer on desktop) */}
      {showLog && (
        <div className="fixed inset-0 z-30 flex items-end sm:items-stretch sm:justify-end bg-black/50 sm:bg-transparent">
          <aside className="w-full sm:w-80 max-h-[65dvh] sm:max-h-none sm:mt-[54px] rounded-t-3xl sm:rounded-none border-t sm:border-t-0 sm:border-l border-[#D4A359]/25 bg-[#0D111A]/98 p-4 flex flex-col pb-safe">
            <div className="w-10 h-1.5 rounded-full bg-white/15 mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h3 className="font-display text-sm font-semibold text-[#F3EFE6]">Registro da Partida</h3>
              <button
                type="button"
                onClick={() => setShowLog(false)}
                aria-label="Fechar registro"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9BA3B4] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1 text-xs">
              {view.log.map((ev) => (
                <div key={ev.id} className="border-b border-white/6 pb-2 text-[#D5CEBF]">
                  <span className="font-mono text-[10px] text-[#9BA3B4] mr-1.5">
                    {ev.kind.toUpperCase()}
                  </span>
                  {ev.text}
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* BRANCHING EVOLUTION MODAL (Tactile Bottom Sheet on Mobile) */}
      {evolvingCreature && evolveOptions.length > 0 && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/75 sm:p-4">
          <div className="w-full max-w-3xl max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-xl border-t sm:border border-[#D4A359]/45 bg-[#111622] px-4 pt-3 pb-safe sm:p-6 shadow-2xl">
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
          <div className="w-full max-w-sm rounded-xl border border-[#D4A359]/35 bg-[#121722] p-6 text-center shadow-2xl">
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
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="w-full rounded-md bg-[#D4A359] py-2.5 text-sm font-semibold text-[#0B0E14] hover:bg-[#E4B870]"
              >
                Retomar Partida
              </button>
              <button
                type="button"
                onClick={() => {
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
                  onClick={handleSurrender}
                  className="w-full rounded-md border border-[#F28D85]/45 bg-[#2C1414]/70 py-2.5 text-sm font-medium text-[#F7B1AA] hover:border-[#F28D85]"
                >
                  Render-se (Desistir)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={restartMatch}
                  className="w-full rounded-md border border-white/15 bg-[#1A2130] py-2.5 text-sm font-medium text-[#F3EFE6] hover:border-[#D4A359]/60"
                >
                  Reiniciar Duelo
                </button>
              )}
              <button
                type="button"
                onClick={onExitToTitle}
                className="w-full rounded-md py-2.5 text-sm font-medium text-[#B8B0A0] hover:text-white"
              >
                Voltar ao Portal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / DEFEAT MODAL */}
      {view.status !== 'playing' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#D4A359]/50 bg-[#121722] p-7 text-center shadow-2xl">
            <h2 className="font-display text-3xl font-bold text-[#F6F0E4]">
              {view.status === 'victory' ? 'Vitória' : 'Derrota'}
            </h2>
            <p className="mt-2 text-sm text-[#BEB7AA]">
              {view.endReason === 'surrender'
                ? view.status === 'victory'
                  ? 'Seu oponente se rendeu.'
                  : 'Você se rendeu desta partida.'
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
                  onClick={restartMatch}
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
      {/* CINEMATIC CUT-IN OVERLAY (Widescreen Action Video or Card Zoom — tap to skip) */}
      {cutIn && (
        <button
          key={cutIn.id}
          type="button"
          onClick={finishCutIn}
          aria-label={`Pular animação de ${cutIn.card.name}`}
          className={`fixed inset-0 z-45 flex items-center justify-center bg-black/55 px-4 cursor-pointer transition-opacity duration-100 ${
            cutIn.card.videoPath && !cutInReady ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {cutIn.card.videoPath ? (
            <div className="flex w-full max-w-[380px] sm:max-w-[520px] flex-col items-center gap-2.5">
              <span
                className="font-display text-xs sm:text-sm font-bold tracking-[0.28em] uppercase drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]"
                style={{ color: cutIn.color }}
              >
                {cutIn.label}
              </span>
              <div
                className="relative w-full aspect-[4/3] overflow-hidden rounded-2xl border-2 bg-[#0B0E14]"
                style={{
                  borderColor: `${cutIn.color}B0`,
                  boxShadow: `0 0 48px ${cutIn.color}66, 0 18px 40px rgba(0,0,0,0.75)`
                }}
              >
                <CardArt
                  key={cutIn.id}
                  card={cutIn.card}
                  className="h-full w-full"
                  playVideo
                  videoOnly
                  playbackRate={speedCfg.playbackRate}
                  onVideoReady={handleCutInVideoReady}
                  onVideoEnd={finishCutIn}
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent px-4 py-3 text-center">
                  <span className="font-display text-lg sm:text-xl font-bold text-[#F6F0E4] drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
                    {cutIn.card.name}
                  </span>
                </div>
              </div>
              <span className="pointer-events-none fixed top-4 right-4 rounded-md border border-white/15 bg-black/75 px-2.5 py-1 text-[11px] font-medium text-[#E6DFD2]/90 tracking-wide">
                Toque para pular
              </span>
            </div>
          ) : (
            <div className="animate-cutin-zoom flex flex-col items-center gap-2">
              <span
                className="font-display text-xs sm:text-sm font-bold tracking-[0.28em] uppercase drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]"
                style={{ color: cutIn.color }}
              >
                {cutIn.label}
              </span>
              <div
                className="rounded-xl p-1"
                style={{ boxShadow: `0 0 42px ${cutIn.color}66` }}
              >
                <CardView card={cutIn.card} size="hand" foil asElement="div" />
              </div>
              <span className="font-display text-base sm:text-lg font-bold text-[#F6F0E4] drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
                {cutIn.card.name}
              </span>
            </div>
          )}
        </button>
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
          </div>
        </div>
      )}

      {/* CENTERED HIGH-VISIBILITY ACTION & EFFECT INDICATOR */}
      <ActionCalloutFeed callout={activeCallout} suppressed={cutIn !== null} />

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
            onClose={() => setSpotlight(null)}
          />
        );
      })()}
    </div>
  );
}
