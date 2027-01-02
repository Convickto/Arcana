import { CARD_MAP, type CardDef, type RelicEffectId } from '../data/cards';
import { getElementalModifier } from '../data/elements';
import { computeSequentialHitRawDamage, resolvePrimaryTargetSlot } from './combatPreview';
import {
  DEFAULT_HAND_SIZE,
  DISCARD_OFFER_COUNT,
  HIDDEN_CARD_ID,
  normalizeHandSize,
  type BotDifficulty,
  type FilteredBoardCreature,
  type FilteredGameView,
  type FilteredLogEvent,
  type HandSizeOption
} from '../shared/protocol';

export type Side = 'player' | 'ai';
export type TurnPhase = 'preparation' | 'summon' | 'evolution' | 'combat' | 'end';

export interface BoardCreature {
  instanceId: string;
  cardId: string;
  slot: number; // 0, 1, 2
  currentDef: number;
  maxDef: number;
  damageTaken: number;
  baseAttack: number;
  tempAttackBonus: number;
  tempDefBonus: number;
  permanentAttackBonus: number;
  permanentDefBonus: number;
  relics: string[]; // CardDef IDs
  turnsOnBoard: number;
  hasAttackedThisTurn: boolean;
  evolvedThisTurn: boolean;
  shellUsedThisTurn: boolean;
  evolutionHistory: string[];
  revealed: boolean;
}

export interface PlayerState {
  id: Side;
  name: string;
  coreHp: number;
  maxCoreHp: number;
  energy: number;
  maxEnergy: number;
  deck: string[];
  hand: string[];
  discard: string[];
  board: (BoardCreature | null)[]; // length 3
  usedDiscardThisTurn: boolean;
  usedSwapThisTurn: boolean;
  swappedHandIndex: number | null;
  pendingDiscardOptions: string[] | null;
  reservedNextDrawCardId: string | null;
}

export interface CombatEvent {
  id: number;
  kind: 'summon' | 'reveal' | 'evolve' | 'attack' | 'damage' | 'heal' | 'spell' | 'relic' | 'destroy' | 'draw' | 'discard' | 'buff' | 'phase' | 'win';
  side: Side;
  slot?: number;
  targetSide?: Side;
  targetSlot?: number | 'core';
  amount?: number;
  text: string;
  hiddenText?: string;
  cardId?: string;
  fromCardId?: string;
  relicId?: string;
  targetCardId?: string;
  hideCardIdForOpponent?: boolean;
  effectTag?: 'chain' | 'solar_surge' | 'stone_thorns';
  mitigated?: boolean;
}

export interface GameState {
  turn: number;
  targetHandSize: HandSizeOption;
  activeSide: Side;
  phase: TurnPhase;
  status: 'playing' | 'victory' | 'defeat';
  endReason?: 'core_zero' | 'deck_empty' | 'surrender' | 'disconnect_timeout';
  players: Record<Side, PlayerState>;
  log: CombatEvent[];
  nextEventId: number;
  nextInstanceId: number;
  stats: {
    playerEvolutions: number;
    aiEvolutions: number;
    playerDamageDealt: number;
    playerCardsPlayed: number;
    playerCreaturesDefeated: number;
  };
  discoveredInMatch: string[];
}

export const BOARD_SLOTS = 3;
export const STARTING_CORE_HP = 30;
export const MAX_ENERGY_CAP = 10;
export const MAX_HAND_SIZE = 7;
export const MAX_RELICS_PER_CREATURE = 2;
export const STARTING_HAND_SIZE = DEFAULT_HAND_SIZE;

export function shuffleWithRng<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function makeEvent(
  state: GameState,
  event: Omit<CombatEvent, 'id'>
): CombatEvent {
  const created: CombatEvent = { ...event, id: state.nextEventId++ };
  state.log = [created, ...state.log].slice(0, 60);
  return created;
}

function drawCard(state: GameState, side: Side, count: number = 1): number {
  const p = state.players[side];
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    if (state.status !== 'playing') return drawn;
    if (p.deck.length === 0) {
      // Running out of cards in the draw pile simply stops drawing;
      // defeat only triggers via checkVictory/hasNoCardsLeft when deck + hand + board are ALL empty.
      break;
    }
    const cardId = p.deck.shift()!;
    if (p.hand.length < MAX_HAND_SIZE) {
      p.hand.push(cardId);
      if (side === 'player' && !state.discoveredInMatch.includes(cardId)) {
        state.discoveredInMatch.push(cardId);
      }
      drawn += 1;
    } else {
      p.discard.push(cardId);
    }
  }
  return drawn;
}

export function createInitialGameState(
  playerDeckIds: string[],
  aiDeckIds: string[],
  rng: () => number = Math.random,
  handSize: HandSizeOption = DEFAULT_HAND_SIZE
): GameState {
  const safeHandSize = normalizeHandSize(handSize);
  const state: GameState = {
    turn: 1,
    targetHandSize: safeHandSize,
    activeSide: 'player',
    phase: 'summon',
    status: 'playing',
    players: {
      player: {
        id: 'player',
        name: 'Desperto',
        coreHp: STARTING_CORE_HP,
        maxCoreHp: STARTING_CORE_HP,
        energy: 2, // Start at 2 energy so Turn 1 always offers meaningful choices (cost 1 or 2)
        maxEnergy: 2,
        deck: shuffleWithRng(playerDeckIds, rng),
        hand: [],
        discard: [],
        board: [null, null, null],
        usedDiscardThisTurn: false,
        usedSwapThisTurn: false,
        swappedHandIndex: null,
        pendingDiscardOptions: null,
        reservedNextDrawCardId: null
      },
      ai: {
        id: 'ai',
        name: 'Guardião da Maré',
        coreHp: STARTING_CORE_HP,
        maxCoreHp: STARTING_CORE_HP,
        energy: 2,
        maxEnergy: 2,
        deck: shuffleWithRng(aiDeckIds, rng),
        hand: [],
        discard: [],
        board: [null, null, null],
        usedDiscardThisTurn: false,
        usedSwapThisTurn: false,
        swappedHandIndex: null,
        pendingDiscardOptions: null,
        reservedNextDrawCardId: null
      }
    },
    log: [],
    nextEventId: 1,
    nextInstanceId: 1,
    stats: {
      playerEvolutions: 0,
      aiEvolutions: 0,
      playerDamageDealt: 0,
      playerCardsPlayed: 0,
      playerCreaturesDefeated: 0
    },
    discoveredInMatch: []
  };

  drawCard(state, 'player', safeHandSize);
  drawCard(state, 'ai', safeHandSize);

  // Guarantee at least 1 affordable Stage I creature in each opening hand
  ensureOpeningCreature(state.players.player);
  ensureOpeningCreature(state.players.ai);

  // Defending side positions 1 creature on Turn 1 using its Turn-1 energy budget
  // so Turn 1 is never an unopposed Core hit and energy stays symmetric.
  deployOpeningDefender(state, 'ai', 1);

  makeEvent(state, {
    kind: 'phase',
    side: 'player',
    text: 'Turno 1 — Fase de Invocação. Invoque cartas nas posições livres.'
  });

  return state;
}

/**
 * Creates an authoritative 1v1 online match state using validated player decks and display names.
 */
export function createOnlineGameState(
  p1Name: string,
  p1Deck: string[],
  p2Name: string,
  p2Deck: string[],
  rng: () => number = Math.random,
  handSize: HandSizeOption = DEFAULT_HAND_SIZE
): GameState {
  const state = createInitialGameState(p1Deck, p2Deck, rng, handSize);
  state.players.player.name = p1Name.trim().slice(0, 18) || 'Desperto 1';
  state.players.ai.name = p2Name.trim().slice(0, 18) || 'Desperto 2';
  return state;
}

/**
 * Maps internal BoardCreature to a clean plain object for network snapshots.
 */
function toFilteredCreature(c: BoardCreature | null, hideIfUnrevealed: boolean = false): FilteredBoardCreature | null {
  if (!c) return null;
  if (hideIfUnrevealed && !c.revealed) {
    return {
      instanceId: c.instanceId,
      cardId: HIDDEN_CARD_ID,
      slot: c.slot,
      currentDef: 0,
      maxDef: 0,
      damageTaken: 0,
      baseAttack: 0,
      tempAttackBonus: 0,
      tempDefBonus: 0,
      permanentAttackBonus: 0,
      permanentDefBonus: 0,
      relics: [],
      turnsOnBoard: c.turnsOnBoard,
      hasAttackedThisTurn: c.hasAttackedThisTurn,
      evolvedThisTurn: false,
      shellUsedThisTurn: false,
      evolutionHistory: [],
      revealed: false,
      isHidden: true
    };
  }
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
    revealed: c.revealed,
    isHidden: false
  };
}

export function mapEventForSeat(ev: CombatEvent, seat: Side): FilteredLogEvent {
  const hideCardId = ev.side !== seat && Boolean(ev.hideCardIdForOpponent);
  return {
    id: ev.id,
    kind: ev.kind,
    side: ev.side === seat ? 'me' : 'opponent',
    slot: ev.slot,
    targetSide: ev.targetSide ? (ev.targetSide === seat ? 'me' : 'opponent') : undefined,
    targetSlot: ev.targetSlot,
    amount: ev.amount,
    text: ev.side !== seat && ev.hiddenText ? ev.hiddenText : ev.text,
    cardId: hideCardId ? undefined : ev.cardId,
    fromCardId: hideCardId ? undefined : ev.fromCardId,
    relicId: ev.relicId,
    effectTag: ev.effectTag,
    mitigated: ev.mitigated
  };
}

/**
 * Counts remaining cards in a player's deck with deterministically sorted keys
 * so the actual draw order is NEVER exposed.
 */
export function getRemainingDeckCounts(deck: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of deck) {
    counts[id] = (counts[id] ?? 0) + 1;
  }
  const sorted: Record<string, number> = {};
  for (const id of Object.keys(counts).sort()) {
    sorted[id] = counts[id];
  }
  return sorted;
}

/**
 * Builds a Fog-of-War safe snapshot from a single player's perspective.
 * The opponent's hand card IDs and deck order are NEVER included.
 */
export function createPlayerView(
  state: GameState,
  seat: Side,
  meta?: {
    roomCode?: string;
    turnDeadlineMs?: number;
    opponentConnected?: boolean;
    endReason?: 'core_zero' | 'deck_empty' | 'surrender' | 'disconnect_timeout';
  }
): FilteredGameView {
  const other: Side = seat === 'player' ? 'ai' : 'player';
  const me = state.players[seat];
  const opp = state.players[other];

  let relativeStatus: FilteredGameView['status'] = 'playing';
  if (state.status === 'victory') {
    relativeStatus = seat === 'player' ? 'victory' : 'defeat';
  } else if (state.status === 'defeat') {
    relativeStatus = seat === 'ai' ? 'victory' : 'defeat';
  }

  return {
    roomCode: meta?.roomCode,
    turn: state.turn,
    handSize: state.targetHandSize,
    phase: state.phase,
    status: relativeStatus,
    myTurn: state.status === 'playing' && state.activeSide === seat,
    mySeat: seat,
    me: {
      id: seat,
      name: me.name,
      coreHp: me.coreHp,
      maxCoreHp: me.maxCoreHp,
      energy: me.energy,
      maxEnergy: me.maxEnergy,
      deckCount: me.deck.length,
      deckRemaining: getRemainingDeckCounts(me.deck),
      hand: [...me.hand],
      discardCount: me.discard.length,
      discard: [...me.discard],
      board: me.board.map((c) => toFilteredCreature(c, false)),
      usedDiscardThisTurn: me.usedDiscardThisTurn,
      usedSwapThisTurn: me.usedSwapThisTurn,
      swappedHandIndex: me.swappedHandIndex,
      pendingDiscardOptions: me.pendingDiscardOptions ? [...me.pendingDiscardOptions] : null,
      reservedNextDrawCardId: me.reservedNextDrawCardId
    },
    opponent: {
      id: other,
      name: opp.name,
      coreHp: opp.coreHp,
      maxCoreHp: opp.maxCoreHp,
      energy: opp.energy,
      maxEnergy: opp.maxEnergy,
      deckCount: opp.deck.length,
      handCount: opp.hand.length,
      discardCount: opp.discard.length,
      discard: [...opp.discard],
      board: opp.board.map((c) => toFilteredCreature(c, true)),
      hasReservedNextDraw: Boolean(opp.reservedNextDrawCardId),
      hasPendingDiscardPick: Boolean(opp.pendingDiscardOptions && opp.pendingDiscardOptions.length > 0)
    },
    log: state.log.map((ev) => mapEventForSeat(ev, seat)),
    turnDeadlineMs: meta?.turnDeadlineMs,
    opponentConnected: meta?.opponentConnected ?? true,
    myEvolutions: seat === 'player' ? state.stats.playerEvolutions : state.stats.aiEvolutions,
    endReason: meta?.endReason ?? state.endReason
  };
}

function ensureOpeningCreature(p: PlayerState): void {
  const hasAffordableCreature = p.hand.some((id) => {
    const c = CARD_MAP[id];
    return c?.category === 'creature' && c.cost <= 2;
  });
  if (hasAffordableCreature) return;

  let idx = p.deck.findIndex((id) => {
    const c = CARD_MAP[id];
    return c?.category === 'creature' && c.cost <= 2;
  });
  if (idx < 0) {
    const hasAnyCreature = p.hand.some((id) => CARD_MAP[id]?.category === 'creature');
    if (hasAnyCreature) return;
    idx = p.deck.findIndex((id) => CARD_MAP[id]?.category === 'creature');
  }
  if (idx >= 0 && p.hand.length > 0) {
    const swapIdx = p.hand.findIndex((id) => CARD_MAP[id]?.category !== 'creature');
    const handPos = swapIdx >= 0 ? swapIdx : 0;
    const swappedOut = p.hand[handPos];
    p.hand[handPos] = p.deck[idx];
    p.deck[idx] = swappedOut;
  }
}

function deployOpeningDefender(state: GameState, side: Side, preferredSlot: number): void {
  const defenderPlayer = state.players[side];
  if (defenderPlayer.board.some((c) => c !== null)) return;

  const candidates = defenderPlayer.hand
    .map((id, idx) => ({ card: CARD_MAP[id], idx }))
    .filter((x): x is { card: CardDef; idx: number } => Boolean(x.card) && x.card.category === 'creature' && x.card.cost <= defenderPlayer.energy)
    .sort((a, b) => {
      const scoreA = (a.card.defense ?? 1) * 2 - a.card.cost * 0.5;
      const scoreB = (b.card.defense ?? 1) * 2 - b.card.cost * 0.5;
      return scoreB - scoreA || a.card.cost - b.card.cost;
    });

  if (candidates.length === 0) return;

  const pick = candidates[0];
  const slot = Math.max(0, Math.min(BOARD_SLOTS - 1, preferredSlot));
  defenderPlayer.energy -= pick.card.cost;
  defenderPlayer.hand.splice(pick.idx, 1);

  defenderPlayer.board[slot] = {
    instanceId: `c_${state.nextInstanceId++}`,
    cardId: pick.card.id,
    slot,
    currentDef: pick.card.defense ?? 1,
    maxDef: pick.card.defense ?? 1,
    damageTaken: 0,
    baseAttack: pick.card.attack ?? 1,
    tempAttackBonus: 0,
    tempDefBonus: 0,
    permanentAttackBonus: 0,
    permanentDefBonus: 0,
    relics: [],
    turnsOnBoard: 0,
    hasAttackedThisTurn: false,
    evolvedThisTurn: false,
    shellUsedThisTurn: false,
    evolutionHistory: [pick.card.id],
    revealed: false
  };

  makeEvent(state, {
    kind: 'summon',
    side,
    slot,
    cardId: pick.card.id,
    hideCardIdForOpponent: true,
    text: `${defenderPlayer.name} posicionou ${pick.card.name} em defesa inicial (Pos. ${slot + 1}).`,
    hiddenText: `${defenderPlayer.name} posicionou uma carta oculta em defesa inicial (Pos. ${slot + 1}).`
  });
}

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    players: {
      player: {
        ...state.players.player,
        deck: [...state.players.player.deck],
        hand: [...state.players.player.hand],
        discard: [...state.players.player.discard],
        board: state.players.player.board.map((c) => (c ? { ...c, relics: [...c.relics], evolutionHistory: [...c.evolutionHistory] } : null)),
        pendingDiscardOptions: state.players.player.pendingDiscardOptions ? [...state.players.player.pendingDiscardOptions] : null
      },
      ai: {
        ...state.players.ai,
        deck: [...state.players.ai.deck],
        hand: [...state.players.ai.hand],
        discard: [...state.players.ai.discard],
        board: state.players.ai.board.map((c) => (c ? { ...c, relics: [...c.relics], evolutionHistory: [...c.evolutionHistory] } : null)),
        pendingDiscardOptions: state.players.ai.pendingDiscardOptions ? [...state.players.ai.pendingDiscardOptions] : null
      }
    },
    log: [...state.log],
    stats: { ...state.stats },
    discoveredInMatch: [...state.discoveredInMatch]
  };
}

function removeHandCard(player: PlayerState, index: number): string {
  const [removed] = player.hand.splice(index, 1);
  if (player.swappedHandIndex !== null) {
    if (player.swappedHandIndex === index) {
      player.swappedHandIndex = null;
    } else if (player.swappedHandIndex > index) {
      player.swappedHandIndex -= 1;
    }
  }
  return removed;
}

export function getCreatureAttack(c: BoardCreature): number {
  return Math.max(0, c.baseAttack + c.permanentAttackBonus + c.tempAttackBonus);
}

export function getCreatureMaxDef(c: BoardCreature): number {
  return Math.max(1, c.maxDef + c.permanentDefBonus + c.tempDefBonus);
}

export function getCreatureCurrentDef(c: BoardCreature): number {
  return Math.max(0, getCreatureMaxDef(c) - c.damageTaken);
}

export function isCreatureDefeated(c: BoardCreature): boolean {
  return c.currentDef <= 0 || getCreatureCurrentDef(c) <= 0;
}

export function hasNoCardsLeft(p: PlayerState): boolean {
  return (
    p.deck.length === 0 &&
    p.hand.length === 0 &&
    (p.pendingDiscardOptions?.length ?? 0) === 0 &&
    !p.reservedNextDrawCardId &&
    p.board.every((c) => c === null)
  );
}

export function canEvolveCreature(state: GameState, side: Side, slot: number): {
  allowed: boolean;
  reason?: string;
  options: CardDef[];
} {
  if (state.status !== 'playing' || state.activeSide !== side) {
    return { allowed: false, reason: 'Não é o seu turno.', options: [] };
  }
  if (state.phase === 'combat' || state.phase === 'end') {
    return { allowed: false, reason: 'Evoluções ocorrem antes do combate.', options: [] };
  }
  const creature = state.players[side].board[slot];
  if (!creature) {
    return { allowed: false, reason: 'Posição vazia.', options: [] };
  }
  if (isCreatureDefeated(creature)) {
    return { allowed: false, reason: 'Criatura abatida (DEF 0) não pode evoluir.', options: [] };
  }
  const def = CARD_MAP[creature.cardId];
  const evolutionIds = def?.evolutions ?? [];
  if (evolutionIds.length === 0) {
    return { allowed: false, reason: 'Forma final alcançada.', options: [] };
  }
  if (creature.turnsOnBoard < 1) {
    return { allowed: false, reason: 'Precisa estar em campo desde o início do turno.', options: [] };
  }
  if (creature.evolvedThisTurn) {
    return { allowed: false, reason: 'Já evoluiu neste turno.', options: [] };
  }
  const options = evolutionIds.map((id) => CARD_MAP[id]).filter(Boolean);
  return { allowed: true, options };
}

export function checkVictory(state: GameState): void {
  if (state.status !== 'playing') return;
  if (state.players.ai.coreHp <= 0) {
    state.players.ai.coreHp = 0;
    state.status = 'victory';
    state.endReason = 'core_zero';
    makeEvent(state, {
      kind: 'win',
      side: 'player',
      text: 'Vitória! O Núcleo adversário foi destruído.'
    });
  } else if (state.players.player.coreHp <= 0) {
    state.players.player.coreHp = 0;
    state.status = 'defeat';
    state.endReason = 'core_zero';
    makeEvent(state, {
      kind: 'win',
      side: 'ai',
      text: 'Derrota. Seu Núcleo chegou a zero.'
    });
  } else if (hasNoCardsLeft(state.players.ai)) {
    state.status = 'victory';
    state.endReason = 'deck_empty';
    makeEvent(state, {
      kind: 'win',
      side: 'player',
      text: `Vitória! ${state.players.ai.name} ficou sem cartas.`
    });
  } else if (hasNoCardsLeft(state.players.player)) {
    state.status = 'defeat';
    state.endReason = 'deck_empty';
    makeEvent(state, {
      kind: 'win',
      side: 'ai',
      text: 'Derrota. Você ficou sem cartas.'
    });
  }
}

export function summonCreature(
  inputState: GameState,
  side: Side,
  handIndex: number,
  slot: number
): { state: GameState; ok: boolean; error?: string } {
  const state = cloneState(inputState);
  if (state.status !== 'playing' || state.activeSide !== side) {
    return { state, ok: false, error: 'Aguarde seu turno.' };
  }
  if (state.phase === 'combat' || state.phase === 'end') {
    return { state, ok: false, error: 'Invocações ocorrem antes do combate.' };
  }
  if (slot < 0 || slot >= BOARD_SLOTS) {
    return { state, ok: false, error: 'Posição inválida.' };
  }
  const player = state.players[side];
  if (player.board[slot] !== null) {
    return { state, ok: false, error: 'Esta posição já está ocupada.' };
  }
  const cardId = player.hand[handIndex];
  const card = cardId ? CARD_MAP[cardId] : undefined;
  if (!card || card.category !== 'creature') {
    return { state, ok: false, error: 'Selecione uma criatura.' };
  }
  if (player.energy < card.cost) {
    return { state, ok: false, error: 'Energia insuficiente.' };
  }

  player.energy -= card.cost;
  removeHandCard(player, handIndex);

  const creature: BoardCreature = {
    instanceId: `c_${state.nextInstanceId++}`,
    cardId: card.id,
    slot,
    currentDef: card.defense ?? 1,
    maxDef: card.defense ?? 1,
    damageTaken: 0,
    baseAttack: card.attack ?? 1,
    tempAttackBonus: 0,
    tempDefBonus: 0,
    permanentAttackBonus: 0,
    permanentDefBonus: 0,
    relics: [],
    turnsOnBoard: 0,
    hasAttackedThisTurn: false,
    evolvedThisTurn: false,
    shellUsedThisTurn: false,
    evolutionHistory: [card.id],
    revealed: false
  };
  player.board[slot] = creature;
  if (side === 'player') {
    state.stats.playerCardsPlayed += 1;
    if (!state.discoveredInMatch.includes(card.id)) state.discoveredInMatch.push(card.id);
  }
  state.phase = 'summon';

  makeEvent(state, {
    kind: 'summon',
    side,
    slot,
    cardId: card.id,
    hideCardIdForOpponent: true,
    text: `${player.name} invocou ${card.name} na posição ${slot + 1}.`,
    hiddenText: `${player.name} posicionou uma carta oculta na posição ${slot + 1}.`
  });

  return { state, ok: true };
}

export function evolveCreature(
  inputState: GameState,
  side: Side,
  slot: number,
  targetCardId: string
): { state: GameState; ok: boolean; error?: string } {
  const state = cloneState(inputState);
  resolveDeaths(state, side);
  const check = canEvolveCreature(state, side, slot);
  if (!check.allowed) {
    return { state, ok: false, error: check.reason };
  }
  const target = check.options.find((o) => o.id === targetCardId);
  if (!target) {
    return { state, ok: false, error: 'Caminho evolutivo inválido.' };
  }
  const player = state.players[side];
  if (player.energy < target.cost) {
    return { state, ok: false, error: `Energia insuficiente (custa ${target.cost}).` };
  }

  const creature = player.board[slot];
  if (!creature || isCreatureDefeated(creature)) {
    return { state, ok: false, error: 'Criatura abatida (DEF 0) não pode evoluir.' };
  }
  const previousCardId = creature.cardId;
  const previousName = CARD_MAP[previousCardId]?.name ?? previousCardId;

  player.energy -= target.cost;
  // Preserve absolute damage taken, relics, temp buffs, permanent relic bonuses, and board position!
  creature.cardId = target.id;
  creature.baseAttack = target.attack ?? creature.baseAttack;
  creature.maxDef = target.defense ?? creature.maxDef;
  const maxAllowedDamage = Math.max(0, getCreatureMaxDef(creature) - 1);
  creature.damageTaken = Math.min(creature.damageTaken, maxAllowedDamage);
  creature.currentDef = getCreatureCurrentDef(creature);
  creature.evolvedThisTurn = true;
  creature.revealed = true;
  creature.evolutionHistory.push(target.id);
  state.phase = 'evolution';

  if (side === 'player') {
    state.stats.playerEvolutions += 1;
    if (!state.discoveredInMatch.includes(target.id)) {
      state.discoveredInMatch.push(target.id);
    }
  } else {
    state.stats.aiEvolutions += 1;
  }

  makeEvent(state, {
    kind: 'evolve',
    side,
    slot,
    cardId: target.id,
    fromCardId: previousCardId,
    text: `${previousName} evoluiu para ${target.name} (dano preservado: ${creature.damageTaken}).`
  });

  // Trigger evolution-entry talents
  if (target.talent === 'spirit_link') {
    const drawn = drawCard(state, side, 1);
    if (state.status === 'playing') {
      makeEvent(state, {
        kind: 'draw',
        side,
        slot,
        text: drawn > 0
          ? `Elo Espiritual: ${player.name} comprou 1 carta.`
          : `Elo Espiritual: não há mais cartas no grimório de ${player.name}.`
      });
    }
  } else if (target.talent === 'mist_veil') {
    player.coreHp = Math.min(player.maxCoreHp, player.coreHp + 2);
    makeEvent(state, {
      kind: 'heal',
      side,
      targetSide: side,
      targetSlot: 'core',
      amount: 2,
      text: `Véu de Névoa: ${player.name} recuperou 2 de vida do Núcleo.`
    });
  }

  return { state, ok: true };
}

export function equipRelic(
  inputState: GameState,
  side: Side,
  handIndex: number,
  slot: number
): { state: GameState; ok: boolean; error?: string } {
  const state = cloneState(inputState);
  resolveDeaths(state, side);
  if (state.status !== 'playing' || state.activeSide !== side) {
    return { state, ok: false, error: 'Aguarde seu turno.' };
  }
  if (state.phase === 'combat' || state.phase === 'end') {
    return { state, ok: false, error: 'Relíquias são equipadas antes do combate.' };
  }
  const player = state.players[side];
  const cardId = player.hand[handIndex];
  const card = cardId ? CARD_MAP[cardId] : undefined;
  if (!card || card.category !== 'relic') {
    return { state, ok: false, error: 'Selecione uma relíquia.' };
  }
  const target = player.board[slot];
  if (!target || isCreatureDefeated(target)) {
    return { state, ok: false, error: 'Escolha uma criatura aliada viva.' };
  }
  if (target.relics.length >= MAX_RELICS_PER_CREATURE) {
    return { state, ok: false, error: `Limite de ${MAX_RELICS_PER_CREATURE} relíquias por criatura.` };
  }
  if (player.energy < card.cost) {
    return { state, ok: false, error: 'Energia insuficiente.' };
  }

  player.energy -= card.cost;
  removeHandCard(player, handIndex);
  target.relics.push(card.id);
  applyRelicEffect(target, card.relicEffect);
  target.currentDef = getCreatureCurrentDef(target);
  if (side === 'player') {
    state.stats.playerCardsPlayed += 1;
    if (!state.discoveredInMatch.includes(card.id)) state.discoveredInMatch.push(card.id);
  }

  makeEvent(state, {
    kind: 'relic',
    side,
    slot,
    relicId: card.id,
    cardId: target.cardId,
    hideCardIdForOpponent: !target.revealed,
    text: `${card.name} equipada em ${CARD_MAP[target.cardId]?.name}.`,
    hiddenText: target.revealed
      ? undefined
      : `${player.name} equipou ${card.name} em carta oculta (Pos. ${slot + 1}).`
  });

  return { state, ok: true };
}

function applyRelicEffect(creature: BoardCreature, effect?: RelicEffectId): void {
  switch (effect) {
    case 'atk_plus_1':
      creature.permanentAttackBonus += 1;
      break;
    case 'ember_blade':
      creature.permanentAttackBonus += 2;
      break;
    case 'def_plus_2':
      creature.permanentDefBonus += 2;
      creature.damageTaken = Math.max(0, creature.damageTaken - 1);
      break;
    case 'basalt_aegis':
      creature.permanentDefBonus += 2;
      creature.damageTaken = Math.max(0, creature.damageTaken - 2);
      break;
    case 'pearl_amulet':
      creature.permanentDefBonus += 1;
      break;
    case 'tidal_lens':
      creature.permanentAttackBonus += 1;
      creature.permanentDefBonus += 1;
      break;
  }
}

export function castSpell(
  inputState: GameState,
  side: Side,
  handIndex: number,
  _targetSide?: Side,
  targetSlot?: number
): { state: GameState; ok: boolean; error?: string } {
  const state = cloneState(inputState);
  purgeDefeatedCreatures(state);
  if (state.status !== 'playing' || state.activeSide !== side) {
    return { state, ok: false, error: 'Aguarde seu turno.' };
  }
  if (state.phase === 'combat' || state.phase === 'end') {
    return { state, ok: false, error: 'Magias são conjuradas antes do combate.' };
  }
  const player = state.players[side];
  const enemySide: Side = side === 'player' ? 'ai' : 'player';
  const enemy = state.players[enemySide];
  const cardId = player.hand[handIndex];
  const card = cardId ? CARD_MAP[cardId] : undefined;
  if (!card || card.category !== 'spell') {
    return { state, ok: false, error: 'Selecione uma magia.' };
  }
  if (player.energy < card.cost) {
    return { state, ok: false, error: 'Energia insuficiente.' };
  }

  switch (card.spellEffect) {
    case 'direct_damage_2': {
      const hasEnemyCreature = enemy.board.some((c) => c !== null);
      if (targetSlot !== undefined) {
        if (targetSlot < 0 || targetSlot >= BOARD_SLOTS || !enemy.board[targetSlot]) {
          if (hasEnemyCreature) {
            return { state, ok: false, error: 'Escolha uma criatura inimiga em campo.' };
          }
        }
      }
      player.energy -= card.cost;
      removeHandCard(player, handIndex);
      player.discard.push(card.id);
      const tSlot = targetSlot !== undefined ? targetSlot : enemy.board.findIndex((c) => c !== null);
      if (tSlot >= 0 && enemy.board[tSlot]) {
        const target = enemy.board[tSlot]!;
        const targetCardName = CARD_MAP[target.cardId]?.name ?? 'criatura';
        if (!target.revealed) {
          target.revealed = true;
          makeEvent(state, {
            kind: 'reveal',
            side: enemySide,
            slot: tSlot,
            targetSide: enemySide,
            targetSlot: tSlot,
            cardId: target.cardId,
            text: `${targetCardName} foi revelada pelo impacto de ${card.name} (Pos. ${tSlot + 1})!`
          });
        }
        const dealt = applyDamageToCreature(state, enemySide, tSlot, 2);
        const mitigatedNote = dealt < 2 ? ' (Casca -1)' : '';
        makeEvent(state, {
          kind: 'spell',
          side,
          targetSide: enemySide,
          targetSlot: tSlot,
          amount: dealt,
          cardId: card.id,
          mitigated: dealt < 2,
          text: `${card.name} causou ${dealt} de dano em ${targetCardName}${mitigatedNote}.`
        });
        resolveDeaths(state, enemySide);
      } else {
        enemy.coreHp = Math.max(0, enemy.coreHp - 2);
        if (side === 'player') state.stats.playerDamageDealt += 2;
        makeEvent(state, {
          kind: 'spell',
          side,
          targetSide: enemySide,
          targetSlot: 'core',
          amount: 2,
          cardId: card.id,
          text: `${card.name} atingiu o Núcleo adversário (-2 HP).`
        });
        checkVictory(state);
      }
      break;
    }
    case 'aoe_ember_1': {
      player.energy -= card.cost;
      removeHandCard(player, handIndex);
      player.discard.push(card.id);
      for (let i = 0; i < BOARD_SLOTS; i++) {
        const enemyCreature = enemy.board[i];
        if (enemyCreature) {
          if (!enemyCreature.revealed) {
            enemyCreature.revealed = true;
            const eName = CARD_MAP[enemyCreature.cardId]?.name ?? 'criatura';
            makeEvent(state, {
              kind: 'reveal',
              side: enemySide,
              slot: i,
              targetSide: enemySide,
              targetSlot: i,
              cardId: enemyCreature.cardId,
              text: `${eName} foi revelada por ${card.name} (Pos. ${i + 1})!`
            });
          }
          applyDamageToCreature(state, enemySide, i, 1);
        }
      }
      makeEvent(state, {
        kind: 'spell',
        side,
        targetSide: enemySide,
        amount: 1,
        cardId: card.id,
        text: `${card.name} atingiu todas as criaturas inimigas (-1 DEF).`
      });
      resolveDeaths(state, enemySide);
      resolveDeaths(state, side);
      break;
    }
    case 'buff_attack_2': {
      const slot = targetSlot ?? player.board.findIndex((c) => c !== null && !isCreatureDefeated(c));
      if (slot < 0 || !player.board[slot] || isCreatureDefeated(player.board[slot]!)) {
        return { state, ok: false, error: 'Precisa de uma criatura aliada viva em campo.' };
      }
      player.energy -= card.cost;
      removeHandCard(player, handIndex);
      player.discard.push(card.id);
      const ally = player.board[slot]!;
      ally.tempAttackBonus += 2;
      makeEvent(state, {
        kind: 'spell',
        side,
        targetSide: side,
        targetSlot: slot,
        amount: 2,
        cardId: card.id,
        text: `${card.name}: +2 ATQ neste turno para ${CARD_MAP[ally.cardId]?.name}.`,
        hiddenText: ally.revealed
          ? undefined
          : `${player.name} usou ${card.name} (+2 ATQ) em uma carta oculta (Pos. ${slot + 1}).`
      });
      break;
    }
    case 'heal_creature_3': {
      const slot = targetSlot ?? player.board.findIndex((c) => c !== null && !isCreatureDefeated(c) && c.damageTaken > 0);
      if (slot < 0 || !player.board[slot] || isCreatureDefeated(player.board[slot]!)) {
        return { state, ok: false, error: 'Escolha uma criatura aliada viva.' };
      }
      player.energy -= card.cost;
      removeHandCard(player, handIndex);
      player.discard.push(card.id);
      const creature = player.board[slot]!;
      const healed = Math.min(3, creature.damageTaken);
      creature.damageTaken -= healed;
      creature.currentDef = getCreatureCurrentDef(creature);
      makeEvent(state, {
        kind: 'heal',
        side,
        targetSide: side,
        targetSlot: slot,
        amount: healed,
        cardId: card.id,
        text: `${card.name} restaurou ${healed} de DEF em ${CARD_MAP[creature.cardId]?.name}.`,
        hiddenText: creature.revealed
          ? undefined
          : `${player.name} usou ${card.name} em uma carta oculta (Pos. ${slot + 1}).`
      });
      break;
    }
    case 'tide_shield_2': {
      player.energy -= card.cost;
      removeHandCard(player, handIndex);
      player.discard.push(card.id);
      player.coreHp = Math.min(player.maxCoreHp, player.coreHp + 2);
      const slot =
        targetSlot !== undefined && player.board[targetSlot] && !isCreatureDefeated(player.board[targetSlot]!)
          ? targetSlot
          : player.board.findIndex((c) => c !== null && !isCreatureDefeated(c));
      const protectedCreature = slot >= 0 ? player.board[slot] : null;
      if (protectedCreature) {
        protectedCreature.tempDefBonus += 1;
        protectedCreature.currentDef = getCreatureCurrentDef(protectedCreature);
      }
      makeEvent(state, {
        kind: 'heal',
        side,
        slot: slot >= 0 ? slot : undefined,
        targetSide: side,
        targetSlot: 'core',
        amount: 2,
        cardId: card.id,
        text: `${card.name}: +2 Vida ao Núcleo e +1 DEF temporária${protectedCreature ? ` em ${CARD_MAP[protectedCreature.cardId]?.name}` : ''}.`,
        hiddenText:
          protectedCreature && !protectedCreature.revealed
            ? `${card.name}: +2 Vida ao Núcleo e +1 DEF temporária em carta oculta (Pos. ${slot + 1}).`
            : undefined
      });
      break;
    }
    case 'cleanse_and_draw': {
      player.energy -= card.cost;
      removeHandCard(player, handIndex);
      player.discard.push(card.id);
      const drawn = drawCard(state, side, 2);
      if (state.status === 'playing') {
        makeEvent(state, {
          kind: 'draw',
          side,
          cardId: card.id,
          text:
            drawn === 0
              ? `${card.name}: não há mais cartas no grimório de ${player.name}.`
              : `${card.name}: ${player.name} comprou ${drawn} ${drawn === 1 ? 'carta' : 'cartas'}.`
        });
      }
      break;
    }
    default:
      return { state, ok: false, error: 'Efeito de magia não encontrado.' };
  }

  if (side === 'player') {
    state.stats.playerCardsPlayed += 1;
    if (!state.discoveredInMatch.includes(card.id)) state.discoveredInMatch.push(card.id);
  }
  checkVictory(state);
  return { state, ok: true };
}

function applyDamageToCreature(
  state: GameState,
  side: Side,
  slot: number,
  rawAmount: number,
  ignoreShield = false
): number {
  const creature = state.players[side].board[slot];
  if (!creature || rawAmount <= 0) return 0;
  const def = CARD_MAP[creature.cardId];
  let amount = rawAmount;
  if (!ignoreShield && def?.talent === 'obsidian_shell' && !creature.shellUsedThisTurn) {
    amount = Math.max(0, amount - 1);
    creature.shellUsedThisTurn = true;
  }
  creature.damageTaken += amount;
  creature.currentDef = getCreatureCurrentDef(creature);
  return amount;
}

function resolveDeaths(state: GameState, side: Side): number {
  const player = state.players[side];
  let killed = 0;
  for (let i = 0; i < BOARD_SLOTS; i++) {
    const c = player.board[i];
    if (c && isCreatureDefeated(c)) {
      player.discard.push(c.cardId, ...c.relics);
      const name = CARD_MAP[c.cardId]?.name ?? c.cardId;
      player.board[i] = null;
      killed += 1;
      if (side === 'ai') state.stats.playerCreaturesDefeated += 1;
      makeEvent(state, {
        kind: 'destroy',
        side,
        slot: i,
        cardId: c.cardId,
        text: `${name} foi derrotada.`
      });
    }
  }
  if (killed > 0) {
    checkVictory(state);
  }
  return killed;
}

function purgeDefeatedCreatures(state: GameState): void {
  resolveDeaths(state, 'player');
  resolveDeaths(state, 'ai');
}

export function discardCardFromHand(
  inputState: GameState,
  side: Side,
  handIndex: number,
  rng: () => number = Math.random
): { state: GameState; ok: boolean; error?: string; discardedCardId?: string; energyGained?: number; offeredCardIds?: string[] } {
  const state = cloneState(inputState);
  if (state.status !== 'playing' || state.activeSide !== side) {
    return { state, ok: false, error: 'Aguarde seu turno.' };
  }
  if (state.phase === 'combat' || state.phase === 'end') {
    return { state, ok: false, error: 'Descartes ocorrem antes do combate.' };
  }
  const player = state.players[side];
  if (player.pendingDiscardOptions && player.pendingDiscardOptions.length > 0) {
    return { state, ok: false, error: 'Escolha primeiro 1 das cartas reveladas do grimório.' };
  }
  if (player.usedDiscardThisTurn) {
    return { state, ok: false, error: 'Você já descartou uma carta neste turno (limite: 1x/turno).' };
  }
  const cardId = player.hand[handIndex];
  const card = cardId ? CARD_MAP[cardId] : undefined;
  if (!card) {
    return { state, ok: false, error: 'Carta inválida.' };
  }
  if (player.swappedHandIndex === handIndex) {
    return { state, ok: false, error: 'A carta recebida na troca não pode ser descartada neste turno.' };
  }

  const prevEnergy = player.energy;
  player.energy = Math.min(MAX_ENERGY_CAP, player.energy + card.cost);
  const energyGained = player.energy - prevEnergy;
  removeHandCard(player, handIndex);
  player.discard.push(card.id);
  player.usedDiscardThisTurn = true;

  const gainLabel =
    energyGained > 0
      ? `+${energyGained} Energia`
      : energyGained === 0 && card.cost > 0
        ? 'energia no máximo'
        : '+0 Energia';

  checkVictory(state);
  if (state.status !== 'playing') {
    makeEvent(state, {
      kind: 'discard',
      side,
      amount: energyGained,
      cardId: card.id,
      text: `${player.name} descartou ${card.name} (${gainLabel}).`
    });
    return { state, ok: true, discardedCardId: card.id, energyGained };
  }

  let offeredCardIds: string[] = [];
  if (player.deck.length > 0) {
    const shuffled = shuffleWithRng(player.deck, rng);
    const takeCount = Math.min(DISCARD_OFFER_COUNT, shuffled.length);
    offeredCardIds = shuffled.slice(0, takeCount);
    player.deck = shuffled.slice(takeCount);
    player.pendingDiscardOptions = offeredCardIds;
    makeEvent(state, {
      kind: 'discard',
      side,
      amount: energyGained,
      cardId: card.id,
      text: `${player.name} descartou ${card.name} (${gainLabel}) — escolha 1 de ${offeredCardIds.length} cartas para a próxima rodada.`,
      hiddenText: `${player.name} descartou ${card.name} (${gainLabel}) e prepara uma escolha no grimório.`
    });
  } else {
    makeEvent(state, {
      kind: 'discard',
      side,
      amount: energyGained,
      cardId: card.id,
      text: `${player.name} descartou ${card.name} (${gainLabel}).`
    });
  }

  return { state, ok: true, discardedCardId: card.id, energyGained, offeredCardIds };
}

export function resolveDiscardPick(
  inputState: GameState,
  side: Side,
  optionIndex: number,
  rng: () => number = Math.random
): { state: GameState; ok: boolean; error?: string; chosenCardId?: string } {
  const state = cloneState(inputState);
  if (state.status !== 'playing' || state.activeSide !== side) {
    return { state, ok: false, error: 'Aguarde seu turno.' };
  }
  const player = state.players[side];
  const options = player.pendingDiscardOptions;
  if (!options || options.length === 0) {
    return { state, ok: false, error: 'Nenhuma escolha de descarte pendente.' };
  }
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= options.length) {
    return { state, ok: false, error: 'Opção de carta inválida.' };
  }

  const chosenCardId = options[optionIndex];
  const returned = options.filter((_, idx) => idx !== optionIndex);
  player.deck = shuffleWithRng([...player.deck, ...returned], rng);
  player.pendingDiscardOptions = null;
  player.reservedNextDrawCardId = chosenCardId;
  if (side === 'player' && !state.discoveredInMatch.includes(chosenCardId)) {
    state.discoveredInMatch.push(chosenCardId);
  }
  const chosenName = CARD_MAP[chosenCardId]?.name ?? chosenCardId;

  makeEvent(state, {
    kind: 'draw',
    side,
    cardId: chosenCardId,
    hideCardIdForOpponent: true,
    text: `${player.name} reservou ${chosenName} para sacar na próxima rodada.`,
    hiddenText: `${player.name} reservou 1 carta oculta para sacar na próxima rodada.`
  });

  return { state, ok: true, chosenCardId };
}

function autoResolvePendingDiscard(state: GameState, side: Side, rng: () => number = Math.random): void {
  const player = state.players[side];
  if (!player.pendingDiscardOptions || player.pendingDiscardOptions.length === 0) return;
  const chosenCardId = player.pendingDiscardOptions[0];
  const returned = player.pendingDiscardOptions.slice(1);
  player.deck = shuffleWithRng([...player.deck, ...returned], rng);
  player.pendingDiscardOptions = null;
  player.reservedNextDrawCardId = chosenCardId;
}

export function pickBestDiscardOptionForAi(state: GameState, side: Side): number {
  const player = state.players[side];
  const options = player.pendingDiscardOptions;
  if (!options || options.length === 0) return 0;
  const nextTurnBudget = Math.min(MAX_ENERGY_CAP, player.maxEnergy + 1);
  let bestIdx = 0;
  let bestScore = -999;
  for (let i = 0; i < options.length; i++) {
    const c = CARD_MAP[options[i]];
    if (!c) continue;
    let score = 0;
    if (c.category === 'creature') {
      score += 10 + (c.attack ?? 0) * 1.4 + (c.defense ?? 0) * 1.2;
      if (c.cost <= nextTurnBudget) score += 5;
    } else if (c.category === 'spell') {
      score += 6;
      if (c.spellEffect === 'direct_damage_2' || c.spellEffect === 'aoe_ember_1') score += 3;
      if (c.cost <= nextTurnBudget) score += 2;
    } else {
      score += player.board.some(Boolean) ? 5 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function swapCardInHand(
  inputState: GameState,
  side: Side,
  handIndex: number
): { state: GameState; ok: boolean; error?: string; discardedCardId?: string; drawnCardId?: string } {
  const state = cloneState(inputState);
  if (state.status !== 'playing' || state.activeSide !== side) {
    return { state, ok: false, error: 'Aguarde seu turno.' };
  }
  if (state.phase === 'combat' || state.phase === 'end') {
    return { state, ok: false, error: 'Trocas de carta ocorrem antes do combate.' };
  }
  const player = state.players[side];
  if (player.pendingDiscardOptions && player.pendingDiscardOptions.length > 0) {
    return { state, ok: false, error: 'Escolha primeiro 1 das cartas reveladas do grimório.' };
  }
  if (player.usedSwapThisTurn) {
    return { state, ok: false, error: 'Você já trocou uma carta neste turno (limite: 1x/turno).' };
  }
  const cardId = player.hand[handIndex];
  const card = cardId ? CARD_MAP[cardId] : undefined;
  if (!card) {
    return { state, ok: false, error: 'Carta inválida.' };
  }
  if (player.swappedHandIndex === handIndex) {
    return { state, ok: false, error: 'A carta recebida na troca não pode ser trocada novamente neste turno.' };
  }
  if (player.deck.length === 0) {
    return { state, ok: false, error: 'Grimório vazio — use Descartar.' };
  }

  removeHandCard(player, handIndex);
  player.discard.push(card.id);
  player.usedSwapThisTurn = true;

  const beforeLen = player.hand.length;
  drawCard(state, side, 1);
  const drawnCardId = player.hand.length > beforeLen ? player.hand[player.hand.length - 1] : undefined;
  if (drawnCardId !== undefined) {
    player.swappedHandIndex = player.hand.length - 1;
  }
  const drawnName = drawnCardId ? CARD_MAP[drawnCardId]?.name : undefined;

  makeEvent(state, {
    kind: 'discard',
    side,
    amount: 0,
    cardId: card.id,
    text: drawnName
      ? `${player.name} trocou ${card.name} por ${drawnName} (Grátis).`
      : `${player.name} trocou ${card.name} por uma nova carta (Grátis).`,
    hiddenText: `${player.name} trocou ${card.name} por uma carta oculta (Grátis).`
  });

  return { state, ok: true, discardedCardId: card.id, drawnCardId };
}

export function enterCombatPhase(inputState: GameState): GameState {
  const state = cloneState(inputState);
  if (state.status !== 'playing') return state;
  if (state.phase === 'combat') return state;
  autoResolvePendingDiscard(state, state.activeSide);
  state.phase = 'combat';
  makeEvent(state, {
    kind: 'phase',
    side: state.activeSide,
    text: `Fase de Combate — escolha suas criaturas para atacar.`
  });
  return state;
}

export interface ChainHit {
  targetSlot: number | 'core';
  targetName?: string;
  amount: number;
  killed: boolean;
  mitigated: number;
}

export function resolveAttack(
  inputState: GameState,
  side: Side,
  attackerSlot: number,
  explicitTargetSlot?: number
): { state: GameState; ok: boolean; error?: string; damageDealt: number; retaliation: number; mod: number; chainHits: ChainHit[] } {
  const state = cloneState(inputState);
  purgeDefeatedCreatures(state);
  if (state.status !== 'playing' || state.activeSide !== side) {
    return { state, ok: false, error: 'Aguarde seu turno.', damageDealt: 0, retaliation: 0, mod: 0, chainHits: [] };
  }
  const attacker = state.players[side].board[attackerSlot];
  if (!attacker) {
    return { state, ok: false, error: 'Posição vazia ou criatura abatida.', damageDealt: 0, retaliation: 0, mod: 0, chainHits: [] };
  }
  if (isCreatureDefeated(attacker)) {
    resolveDeaths(state, side);
    return { state, ok: false, error: 'Criatura abatida (DEF 0) não pode atacar.', damageDealt: 0, retaliation: 0, mod: 0, chainHits: [] };
  }
  if (attacker.hasAttackedThisTurn) {
    return { state, ok: false, error: 'Esta criatura já atacou neste turno.', damageDealt: 0, retaliation: 0, mod: 0, chainHits: [] };
  }

  state.phase = 'combat';
  attacker.hasAttackedThisTurn = true;
  const attackerDef = CARD_MAP[attacker.cardId]!;
  if (!attacker.revealed) {
    attacker.revealed = true;
    makeEvent(state, {
      kind: 'reveal',
      side,
      slot: attackerSlot,
      cardId: attackerDef.id,
      text: `${attackerDef.name} foi revelada ao atacar (Pos. ${attackerSlot + 1})!`
    });
  }
  const enemySide: Side = side === 'player' ? 'ai' : 'player';
  const enemy = state.players[enemySide];
  const requestedSlot = explicitTargetSlot ?? attackerSlot;
  const resolvedSlot = resolvePrimaryTargetSlot(enemy.board, requestedSlot);
  const targetSlot = resolvedSlot ?? requestedSlot;
  const defender = resolvedSlot !== null ? enemy.board[resolvedSlot] : null;

  let damageDealt = 0;
  let retaliation = 0;
  let mod = 0;
  const chainHits: ChainHit[] = [];

  const hasArcaneResonance =
    attackerDef.talent === 'arcane_resonance' && state.players[side].hand.length >= 4;
  const ignoreShield = attackerDef.talent === 'wind_pierce';

  if (!defender) {
    // Direct attack to Core when lane is open
    let dmg = getCreatureAttack(attacker);
    if (attackerDef.talent === 'blazing_tempo') dmg += 1;
    if (attackerDef.talent === 'solar_surge') dmg += 1;
    if (hasArcaneResonance) dmg += 1;
    dmg = Math.max(1, dmg);
    enemy.coreHp = Math.max(0, enemy.coreHp - dmg);
    damageDealt = dmg;
    if (side === 'player') state.stats.playerDamageDealt += dmg;

    makeEvent(state, {
      kind: 'attack',
      side,
      slot: attackerSlot,
      targetSide: enemySide,
      targetSlot: 'core',
      amount: dmg,
      cardId: attackerDef.id,
      text: `${attackerDef.name} atacou o Núcleo diretamente (${dmg} dano${hasArcaneResonance ? ', Ressonância +1' : ''}).`
    });
    checkVictory(state);
  } else {
    const defenderDef = CARD_MAP[defender.cardId]!;
    if (!defender.revealed) {
      defender.revealed = true;
      makeEvent(state, {
        kind: 'reveal',
        side: enemySide,
        slot: targetSlot,
        targetSide: enemySide,
        targetSlot,
        cardId: defenderDef.id,
        text: `${defenderDef.name} foi revelada ao defender a Pos. ${targetSlot + 1}!`
      });
    }
    mod = getElementalModifier(attackerDef.element, defenderDef.element);
    let rawAtk = getCreatureAttack(attacker) + mod;
    if (attackerDef.talent === 'ember_instinct' && defender.damageTaken > 0) rawAtk += 1;
    if (attackerDef.talent === 'abyssal_strike' && defender.damageTaken === 0) rawAtk += 1;
    if (hasArcaneResonance) rawAtk += 1;
    rawAtk = Math.max(1, rawAtk);

    // Retaliation only triggers against defenders with stone_thorns (bypassed by wind_pierce)
    retaliation = 0;
    const defenderHpBefore = getCreatureCurrentDef(defender);
    const shellWasReady = !ignoreShield && defenderDef.talent === 'obsidian_shell' && !defender.shellUsedThisTurn;
    damageDealt = applyDamageToCreature(state, enemySide, targetSlot, rawAtk, ignoreShield);
    const primaryMitigated = shellWasReady && damageDealt < rawAtk;
    if (side === 'player') {
      state.stats.playerDamageDealt += Math.min(damageDealt, defenderHpBefore);
    }

    const modText = mod > 0 ? ' (+1 vant.)' : mod < 0 ? ' (-1 resist.)' : '';
    const extraNotes = [
      hasArcaneResonance ? 'Ressonância +1' : '',
      ignoreShield && defenderDef.talent === 'obsidian_shell' ? 'Lâmina Eólica ignorou Casca' : ''
    ].filter(Boolean);
    const extraSuffix = extraNotes.length > 0 ? ` [${extraNotes.join(', ')}]` : '';
    makeEvent(state, {
      kind: 'attack',
      side,
      slot: attackerSlot,
      targetSide: enemySide,
      targetSlot,
      amount: damageDealt,
      cardId: attackerDef.id,
      mitigated: primaryMitigated,
      text: `${attackerDef.name} → ${defenderDef.name}: ${damageDealt} dano${modText}${extraSuffix}.`
    });

    if (defenderDef.talent === 'stone_thorns' && !ignoreShield) {
      retaliation = applyDamageToCreature(state, side, attackerSlot, 1);
      if (retaliation > 0) {
        makeEvent(state, {
          kind: 'damage',
          side: enemySide,
          slot: targetSlot,
          targetSide: side,
          targetSlot: attackerSlot,
          amount: retaliation,
          cardId: defenderDef.id,
          effectTag: 'stone_thorns',
          text: `Espinhos de Rocha: ${defenderDef.name} retaliou ${retaliation} de dano em ${attackerDef.name}.`
        });
      }
    }

    // Solar Surge splash to Core (emitted as event for match log & online choreography)
    if (attackerDef.talent === 'solar_surge') {
      enemy.coreHp = Math.max(0, enemy.coreHp - 1);
      if (side === 'player') state.stats.playerDamageDealt += 1;
      makeEvent(state, {
        kind: 'damage',
        side,
        targetSide: enemySide,
        targetSlot: 'core',
        amount: 1,
        cardId: attackerDef.id,
        effectTag: 'solar_surge',
        text: `Pulso Solar: ${attackerDef.name} causou 1 de dano extra ao Núcleo.`
      });
    }

    // Ataque em sequência: Stage I/II deal 50% (min 1) to flanking enemies; Stage III deals 100% full sweep
    for (let offset = 1; offset < BOARD_SLOTS; offset++) {
      const nextSlot = (targetSlot + offset) % BOARD_SLOTS;
      const nextEnemy = enemy.board[nextSlot];
      if (!nextEnemy) continue;
      const nextDef = CARD_MAP[nextEnemy.cardId];
      const nextName = nextDef?.name ?? 'Alvo';
      if (!nextEnemy.revealed) {
        nextEnemy.revealed = true;
        makeEvent(state, {
          kind: 'reveal',
          side: enemySide,
          slot: nextSlot,
          targetSide: enemySide,
          targetSlot: nextSlot,
          cardId: nextEnemy.cardId,
          text: `${nextName} foi revelada na Pos. ${nextSlot + 1}!`
        });
      }
      const nextMod = nextDef ? getElementalModifier(attackerDef.element, nextDef.element) : 0;
      let nextRawAtk = getCreatureAttack(attacker) + nextMod;
      if (attackerDef.talent === 'ember_instinct' && nextEnemy.damageTaken > 0) nextRawAtk += 1;
      if (attackerDef.talent === 'abyssal_strike' && nextEnemy.damageTaken === 0) nextRawAtk += 1;
      if (hasArcaneResonance) nextRawAtk += 1;
      nextRawAtk = computeSequentialHitRawDamage(attackerDef.stage, Math.max(1, nextRawAtk));

      const nextHpBefore = getCreatureCurrentDef(nextEnemy);
      const dealt = applyDamageToCreature(state, enemySide, nextSlot, nextRawAtk, ignoreShield);
      const mitigated = nextRawAtk - dealt;
      const killedNext = dealt >= nextHpBefore;
      const absorbed = Math.min(dealt, nextHpBefore);
      if (side === 'player') state.stats.playerDamageDealt += absorbed;
      chainHits.push({
        targetSlot: nextSlot,
        targetName: nextName,
        amount: absorbed,
        killed: killedNext,
        mitigated
      });
      const nextModText = nextMod > 0 ? ' (+1 vant.)' : nextMod < 0 ? ' (-1 resist.)' : '';
      const shieldNote = mitigated > 0 ? ' (Casca -1)' : '';
      makeEvent(state, {
        kind: 'damage',
        side,
        targetSide: enemySide,
        targetSlot: nextSlot,
        amount: absorbed,
        cardId: attackerDef.id,
        effectTag: 'chain',
        mitigated: mitigated > 0,
        text: `Ataque em sequência: ${attackerDef.name} atingiu ${nextName} (${absorbed} dano${nextModText}${shieldNote}).`
      });
    }

    const killed = resolveDeaths(state, enemySide);
    resolveDeaths(state, side);
    if (killed > 0 && attackerDef.talent === 'cinder_fury' && state.players[side].board[attackerSlot]) {
      state.players[side].board[attackerSlot]!.permanentAttackBonus += 1;
      makeEvent(state, {
        kind: 'buff',
        side,
        slot: attackerSlot,
        cardId: attackerDef.id,
        text: `Fúria Crescente: ${attackerDef.name} ganhou +1 ATQ permanente.`
      });
    }
    checkVictory(state);
  }

  return { state, ok: true, damageDealt, retaliation, mod, chainHits };
}

/**
 * Resolves all remaining ready attacks for `side` in strict left-to-right order (slot 0 -> 1 -> 2).
 * Stops immediately if the match ends mid-volley.
 */
export function resolveAllPendingAttacks(
  inputState: GameState,
  side: Side
): { state: GameState; attacksResolved: number } {
  let state = cloneState(inputState);
  purgeDefeatedCreatures(state);
  let attacksResolved = 0;
  if (state.status !== 'playing' || state.activeSide !== side) {
    return { state, attacksResolved };
  }
  for (let slot = 0; slot < BOARD_SLOTS; slot++) {
    if (state.status !== 'playing') break;
    const creature = state.players[side].board[slot];
    if (!creature || creature.hasAttackedThisTurn || isCreatureDefeated(creature)) continue;
    const res = resolveAttack(state, side, slot);
    if (res.ok) {
      state = res.state;
      attacksResolved += 1;
    }
  }
  return { state, attacksResolved };
}

export function endTurn(inputState: GameState): GameState {
  const state = cloneState(inputState);
  if (state.status !== 'playing') return state;

  const endingSide = state.activeSide;
  const endingPlayer = state.players[endingSide];
  autoResolvePendingDiscard(state, endingSide);

  // End-of-turn relics & clear temporary bonuses
  for (let i = 0; i < BOARD_SLOTS; i++) {
    const c = endingPlayer.board[i];
    if (!c) continue;
    const pearlRelicId = c.relics.find((rid) => CARD_MAP[rid]?.relicEffect === 'pearl_amulet');
    if (pearlRelicId && endingPlayer.coreHp < endingPlayer.maxCoreHp) {
      endingPlayer.coreHp = Math.min(endingPlayer.maxCoreHp, endingPlayer.coreHp + 1);
      makeEvent(state, {
        kind: 'heal',
        side: endingSide,
        slot: i,
        targetSide: endingSide,
        targetSlot: 'core',
        amount: 1,
        relicId: pearlRelicId,
        cardId: c.cardId,
        hideCardIdForOpponent: !c.revealed,
        text: `Amuleto de Pérola (${CARD_MAP[c.cardId]?.name ?? 'Criatura'}): +1 Vida no Núcleo.`,
        hiddenText: c.revealed ? undefined : `Amuleto de Pérola (carta oculta Pos. ${i + 1}): +1 Vida no Núcleo.`
      });
    }
    c.tempAttackBonus = 0;
    c.tempDefBonus = 0;
    c.currentDef = getCreatureCurrentDef(c);
  }
  resolveDeaths(state, endingSide);
  const nextSidePreview: Side = endingSide === 'player' ? 'ai' : 'player';
  resolveDeaths(state, nextSidePreview);
  if (state.status !== 'playing') return state;

  // Switch active side & increment turn when returning to player
  const nextSide: Side = endingSide === 'player' ? 'ai' : 'player';
  state.activeSide = nextSide;
  if (nextSide === 'player') {
    state.turn += 1;
  }

  // Preparation Phase for next side
  // Turn 1 defending side already received its Turn-1 maxEnergy=2 budget to deploy opening defense;
  // it keeps its remaining Turn-1 energy without extra accumulated energy.
  const nextPlayer = state.players[nextSide];
  nextPlayer.usedDiscardThisTurn = false;
  nextPlayer.usedSwapThisTurn = false;
  nextPlayer.swappedHandIndex = null;
  const isTurn1DefendingSide = state.turn === 1 && nextSide === 'ai';
  if (!isTurn1DefendingSide) {
    nextPlayer.maxEnergy = Math.min(MAX_ENERGY_CAP, nextPlayer.maxEnergy + 1);
    nextPlayer.energy = nextPlayer.maxEnergy;
  }

  resolveDeaths(state, nextSide);
  if (state.status !== 'playing') return state;

  for (let i = 0; i < BOARD_SLOTS; i++) {
    const c = nextPlayer.board[i];
    if (!c) continue;
    c.turnsOnBoard += 1;
    c.hasAttackedThisTurn = false;
    c.evolvedThisTurn = false;
    c.shellUsedThisTurn = false;
    const def = CARD_MAP[c.cardId];
    if (def?.talent === 'tide_recovery' && c.damageTaken > 0) {
      c.damageTaken = Math.max(0, c.damageTaken - 1);
      c.currentDef = getCreatureCurrentDef(c);
      makeEvent(state, {
        kind: 'heal',
        side: nextSide,
        slot: i,
        targetSide: nextSide,
        targetSlot: i,
        amount: 1,
        cardId: c.cardId,
        hideCardIdForOpponent: !c.revealed,
        text: `Maré Serena (${def.name}): recuperou +1 de DEF.`,
        hiddenText: c.revealed ? undefined : `Carta oculta (Pos. ${i + 1}): recuperou +1 de DEF.`
      });
    }
    if (def?.talent === 'grove_mend') {
      let mostWoundedSlot: number | null = null;
      let highestDamage = 0;
      for (let j = 0; j < BOARD_SLOTS; j++) {
        const ally = nextPlayer.board[j];
        if (!ally || getCreatureCurrentDef(ally) <= 0) continue;
        if (ally.damageTaken > highestDamage) {
          highestDamage = ally.damageTaken;
          mostWoundedSlot = j;
        }
      }
      if (mostWoundedSlot !== null) {
        const ally = nextPlayer.board[mostWoundedSlot]!;
        const allyName = CARD_MAP[ally.cardId]?.name ?? `Pos. ${mostWoundedSlot + 1}`;
        ally.damageTaken = Math.max(0, ally.damageTaken - 1);
        ally.currentDef = getCreatureCurrentDef(ally);
        makeEvent(state, {
          kind: 'heal',
          side: nextSide,
          slot: i,
          targetSide: nextSide,
          targetSlot: mostWoundedSlot,
          amount: 1,
          cardId: c.cardId,
          hideCardIdForOpponent: !(c.revealed && ally.revealed),
          text: `Seiva Viva (${def.name}): curou +1 de DEF em ${allyName}.`,
          hiddenText:
            c.revealed && ally.revealed
              ? undefined
              : `Carta oculta (Pos. ${mostWoundedSlot + 1}): recuperou +1 de DEF.`
        });
      }
    }
  }

  // Deliver any card reserved via previous turn's Discard Discover before drawing remaining cards
  let reservedDelivered = false;
  let reservedName: string | undefined;
  if (nextPlayer.reservedNextDrawCardId) {
    const reservedId = nextPlayer.reservedNextDrawCardId;
    nextPlayer.reservedNextDrawCardId = null;
    if (nextPlayer.hand.length < MAX_HAND_SIZE) {
      nextPlayer.hand.push(reservedId);
      if (nextSide === 'player' && !state.discoveredInMatch.includes(reservedId)) {
        state.discoveredInMatch.push(reservedId);
      }
      reservedDelivered = true;
      reservedName = CARD_MAP[reservedId]?.name ?? reservedId;
      makeEvent(state, {
        kind: 'draw',
        side: nextSide,
        amount: 1,
        cardId: reservedId,
        hideCardIdForOpponent: true,
        text: `Carta reservada recebida: ${reservedName}.`,
        hiddenText: `${nextPlayer.name} recebeu sua carta reservada.`
      });
    } else {
      nextPlayer.deck.unshift(reservedId);
    }
  }

  // Always complete player hand up to configured handSize (3, 4, or 5) each turn
  const refillCount = Math.max(0, state.targetHandSize - nextPlayer.hand.length);
  if (refillCount > 0) {
    const drawn = drawCard(state, nextSide, refillCount);
    checkVictory(state);
    if (state.status !== 'playing') return state;
    if (drawn > 0 || reservedDelivered) {
      makeEvent(state, {
        kind: 'draw',
        side: nextSide,
        amount: drawn + (reservedDelivered ? 1 : 0),
        text: reservedDelivered
          ? drawn > 0
            ? `${nextPlayer.name} completou a mão (reservada + ${drawn} ${drawn === 1 ? 'carta' : 'cartas'}, ${nextPlayer.hand.length}/${state.targetHandSize}).`
            : `${nextPlayer.name} recebeu a carta reservada (${nextPlayer.hand.length}/${state.targetHandSize}).`
          : `${nextPlayer.name} completou a mão (+${drawn} ${drawn === 1 ? 'carta' : 'cartas'}, ${nextPlayer.hand.length}/${state.targetHandSize}).`
      });
    }
  }

  state.phase = 'summon';
  makeEvent(state, {
    kind: 'phase',
    side: nextSide,
    text: `Turno ${state.turn} — ${nextPlayer.name} (${nextPlayer.energy}/${nextPlayer.maxEnergy} Energia).`
  });

  return state;
}

function estimateAttackDamage(
  attacker: BoardCreature,
  defender: BoardCreature | null,
  attackerHandCount = 0
): number {
  const atkDef = CARD_MAP[attacker.cardId];
  if (!atkDef) return getCreatureAttack(attacker);
  const arcaneBonus = atkDef.talent === 'arcane_resonance' && attackerHandCount >= 4 ? 1 : 0;
  if (!defender) {
    let dmg = getCreatureAttack(attacker) + arcaneBonus;
    if (atkDef.talent === 'blazing_tempo') dmg += 1;
    if (atkDef.talent === 'solar_surge') dmg += 1;
    return Math.max(1, dmg);
  }
  // Fair Fog-of-War: AI cannot read stats, element, or shell of a face-down player card
  if (!defender.revealed) {
    return Math.max(1, getCreatureAttack(attacker) + arcaneBonus);
  }
  const defDef = CARD_MAP[defender.cardId];
  if (!defDef) return getCreatureAttack(attacker) + arcaneBonus;
  const mod = getElementalModifier(atkDef.element, defDef.element);
  let dmg = getCreatureAttack(attacker) + mod + arcaneBonus;
  if (atkDef.talent === 'ember_instinct' && defender.damageTaken > 0) dmg += 1;
  if (atkDef.talent === 'abyssal_strike' && defender.damageTaken === 0) dmg += 1;
  dmg = Math.max(1, dmg);
  if (
    atkDef.talent !== 'wind_pierce' &&
    defDef.talent === 'obsidian_shell' &&
    !defender.shellUsedThisTurn
  ) {
    dmg = Math.max(0, dmg - 1);
  }
  return dmg;
}

function scoreEvolutionChoice(
  option: CardDef,
  ai: PlayerState,
  player: PlayerState,
  slot: number
): number {
  let score = (option.attack ?? 0) * 2.2 + (option.defense ?? 0) * 1.6;
  const opposing = player.board[slot];

  if (opposing && opposing.revealed) {
    const oppDef = CARD_MAP[opposing.cardId];
    if (oppDef) {
      const mod = getElementalModifier(option.element, oppDef.element);
      score += mod * 2.5;
      if (option.talent === 'ember_instinct' && opposing.damageTaken > 0) score += 2.2;
      if (option.talent === 'abyssal_strike' && opposing.damageTaken === 0) score += 2.0;
      if (option.talent === 'wind_pierce' && (oppDef.talent === 'obsidian_shell' || oppDef.talent === 'stone_thorns')) {
        score += 3.0;
      }
    }
  } else if (!opposing) {
    if (option.talent === 'solar_surge' || option.talent === 'blazing_tempo') score += 3.0;
  }

  if (ai.coreHp <= 12) {
    score += (option.defense ?? 0) * 1.4;
    if (
      option.talent === 'mist_veil' ||
      option.talent === 'tide_recovery' ||
      option.talent === 'obsidian_shell' ||
      option.talent === 'stone_thorns' ||
      option.talent === 'grove_mend'
    ) {
      score += 4.0;
    }
  }
  if (player.coreHp <= 10) {
    score += (option.attack ?? 0) * 1.6;
    if (option.talent === 'solar_surge' || option.talent === 'blazing_tempo' || option.talent === 'wind_pierce') {
      score += 3.5;
    }
  }
  if (ai.hand.length <= 3 && option.talent === 'spirit_link') {
    score += 4.0;
  }
  if (ai.hand.length >= 4 && option.talent === 'arcane_resonance') {
    score += 3.2;
  }
  if (option.talent === 'cinder_fury') score += 1.4;
  return score;
}

function computeInicianteAction(state: GameState): AiActionStep {
  const ai = state.players.ai;
  const player = state.players.player;

  if (state.phase !== 'combat') {
    // Beginner summons the first/cheapest affordable creature into the first empty slot
    const emptySlots = [0, 1, 2].filter((s) => ai.board[s] === null);
    if (emptySlots.length > 0) {
      const creatureIndices = ai.hand
        .map((id, idx) => ({ card: CARD_MAP[id], idx }))
        .filter((x) => x.card?.category === 'creature' && x.card.cost <= ai.energy)
        .sort((a, b) => a.card.cost - b.card.cost);
      if (creatureIndices.length > 0) {
        return { type: 'summon', handIndex: creatureIndices[0].idx, slot: emptySlots[0] };
      }
    }

    // Gentle evolution: evolves straightforwardly when holding at least 1 extra energy
    for (let slot = 0; slot < BOARD_SLOTS; slot++) {
      const check = canEvolveCreature(state, 'ai', slot);
      if (!check.allowed) continue;
      const affordable = check.options.filter((o) => o.cost + 1 <= ai.energy);
      if (affordable.length > 0) {
        return { type: 'evolve', slot, targetId: affordable[0].id };
      }
    }

    // Equip affordable relics onto the first available ally below the relic cap
    const occupiedSlots = [0, 1, 2].filter(
      (s) => ai.board[s] !== null && ai.board[s]!.relics.length < MAX_RELICS_PER_CREATURE
    );
    if (occupiedSlots.length > 0) {
      const relicIdx = ai.hand.findIndex((id) => {
        const c = CARD_MAP[id];
        return c?.category === 'relic' && c.cost <= ai.energy;
      });
      if (relicIdx >= 0) {
        return { type: 'relic', handIndex: relicIdx, slot: occupiedSlots[0] };
      }
    }

    // Basic spell casting (simple heuristics, no optimal target scoring)
    for (let i = 0; i < ai.hand.length; i++) {
      const c = CARD_MAP[ai.hand[i]];
      if (!c || c.category !== 'spell' || c.cost > ai.energy) continue;
      if (c.spellEffect === 'heal_creature_3') {
        const wounded = ai.board.findIndex((b) => b !== null && b.damageTaken >= 2);
        if (wounded >= 0) return { type: 'spell', handIndex: i, targetSlot: wounded };
      }
      if (c.spellEffect === 'tide_shield_2' && ai.coreHp <= 18) {
        return { type: 'spell', handIndex: i };
      }
      if (c.spellEffect === 'aoe_ember_1' && player.board.filter(Boolean).length >= 2) {
        return { type: 'spell', handIndex: i };
      }
      if (c.spellEffect === 'direct_damage_2') {
        const target = player.board.findIndex((b) => b !== null);
        if (target >= 0 || player.coreHp < player.maxCoreHp || ai.energy >= c.cost) {
          return { type: 'spell', handIndex: i, targetSlot: target >= 0 ? target : undefined };
        }
      }
      if (c.spellEffect === 'cleanse_and_draw' && ai.hand.length <= 3) {
        return { type: 'spell', handIndex: i };
      }
    }

    // Never freeze on an empty board with only spells/relics in hand
    const cycle = pickStuckHandCycleAction(ai);
    if (cycle) return cycle;
  }

  // Always attack with ready creatures: there is zero retaliation damage on your own turn
  for (let slot = 0; slot < BOARD_SLOTS; slot++) {
    const c = ai.board[slot];
    if (!c || c.hasAttackedThisTurn || isCreatureDefeated(c)) continue;
    const resolvedTarget = resolvePrimaryTargetSlot(player.board, slot);
    return { type: 'attack', slot, targetSlot: resolvedTarget ?? slot };
  }
  return { type: 'end' };
}

function computeIntermediarioAction(state: GameState): AiActionStep {
  const ai = state.players.ai;
  const player = state.players.player;

  if (state.phase !== 'combat') {
    for (let slot = 0; slot < BOARD_SLOTS; slot++) {
      const check = canEvolveCreature(state, 'ai', slot);
      if (!check.allowed) continue;
      const affordable = check.options.filter((o) => o.cost <= ai.energy);
      if (affordable.length === 0) continue;
      const pick =
        ai.coreHp <= 10
          ? [...affordable].sort((a, b) => (b.defense ?? 0) - (a.defense ?? 0))[0]
          : [...affordable].sort((a, b) => ((b.attack ?? 0) + (b.defense ?? 0)) - ((a.attack ?? 0) + (a.defense ?? 0)))[0];
      return { type: 'evolve', slot, targetId: pick.id };
    }

    const emptySlots = [0, 1, 2].filter((s) => ai.board[s] === null);
    if (emptySlots.length > 0) {
      const creatureIndices = ai.hand
        .map((id, idx) => ({ card: CARD_MAP[id], idx }))
        .filter((x) => x.card?.category === 'creature' && x.card.cost <= ai.energy)
        .sort((a, b) => b.card.cost - a.card.cost);
      if (creatureIndices.length > 0) {
        const threatSlot = emptySlots.find((s) => player.board[s] !== null);
        return {
          type: 'summon',
          handIndex: creatureIndices[0].idx,
          slot: threatSlot ?? emptySlots[0]
        };
      }
    }

    const occupiedSlots = [0, 1, 2].filter((s) => ai.board[s] !== null);
    const relicTargetSlots = occupiedSlots.filter(
      (s) => ai.board[s]!.relics.length < MAX_RELICS_PER_CREATURE
    );
    if (relicTargetSlots.length > 0) {
      const relicIdx = ai.hand.findIndex((id) => {
        const c = CARD_MAP[id];
        return c?.category === 'relic' && c.cost <= ai.energy;
      });
      if (relicIdx >= 0) {
        const strongestSlot = relicTargetSlots.sort(
          (a, b) => getCreatureAttack(ai.board[b]!) - getCreatureAttack(ai.board[a]!)
        )[0];
        return { type: 'relic', handIndex: relicIdx, slot: strongestSlot };
      }
    }

    for (let i = 0; i < ai.hand.length; i++) {
      const c = CARD_MAP[ai.hand[i]];
      if (!c || c.category !== 'spell' || c.cost > ai.energy) continue;
      if (c.spellEffect === 'direct_damage_2') {
        const killable = player.board.findIndex((b) => b !== null && b.revealed && getCreatureCurrentDef(b) <= 2);
        const target = killable >= 0 ? killable : player.board.findIndex((b) => b !== null);
        return { type: 'spell', handIndex: i, targetSlot: target >= 0 ? target : undefined };
      }
      if (c.spellEffect === 'aoe_ember_1' && player.board.filter(Boolean).length >= 2) {
        return { type: 'spell', handIndex: i };
      }
      if (c.spellEffect === 'heal_creature_3') {
        const wounded = ai.board.findIndex((b) => b !== null && b.damageTaken >= 2);
        if (wounded >= 0) return { type: 'spell', handIndex: i, targetSlot: wounded };
      }
      if (c.spellEffect === 'tide_shield_2' && ai.coreHp < ai.maxCoreHp) {
        return { type: 'spell', handIndex: i };
      }
      if (c.spellEffect === 'cleanse_and_draw' && ai.hand.length <= 4) {
        return { type: 'spell', handIndex: i };
      }
      if (c.spellEffect === 'buff_attack_2' && occupiedSlots.length > 0) {
        const readySlot =
          occupiedSlots.find((s) => !ai.board[s]!.hasAttackedThisTurn && player.board[s] === null) ??
          occupiedSlots.find((s) => !ai.board[s]!.hasAttackedThisTurn);
        if (readySlot !== undefined) {
          return { type: 'spell', handIndex: i, targetSlot: readySlot };
        }
      }
    }

    const cycle = pickStuckHandCycleAction(ai);
    if (cycle) return cycle;
  }

  for (let slot = 0; slot < BOARD_SLOTS; slot++) {
    const c = ai.board[slot];
    if (!c || c.hasAttackedThisTurn || isCreatureDefeated(c)) continue;
    const resolvedTarget = resolvePrimaryTargetSlot(player.board, slot);
    return { type: 'attack', slot, targetSlot: resolvedTarget ?? slot };
  }

  return { type: 'end' };
}

function pickStuckHandCycleAction(ai: PlayerState): AiActionStep | null {
  const hasAnyBoardCreature = ai.board.some((c) => c !== null);
  const hasPlayableCreature = ai.hand.some((id) => {
    const c = CARD_MAP[id];
    return c?.category === 'creature' && c.cost <= ai.energy;
  });
  if (hasAnyBoardCreature || hasPlayableCreature || ai.hand.length === 0) {
    return null;
  }

  // Board is empty and AI has no affordable creature — try free swap first, then energy-refunding discard
  const deadIdx = ai.hand.findIndex((id, idx) => {
    if (ai.swappedHandIndex === idx) return false;
    const c = CARD_MAP[id];
    return c?.category === 'relic' || (c?.category === 'spell' && (c.spellEffect === 'heal_creature_3' || c.spellEffect === 'buff_attack_2'));
  });
  const fallbackIdx = ai.hand.findIndex((_, idx) => ai.swappedHandIndex !== idx);
  const targetIdx = deadIdx >= 0 ? deadIdx : fallbackIdx;
  if (targetIdx < 0) return null;
  if (!ai.usedSwapThisTurn && ai.deck.length > 0) {
    return { type: 'swap', handIndex: targetIdx };
  }
  if (!ai.usedDiscardThisTurn && ai.swappedHandIndex !== targetIdx && !ai.pendingDiscardOptions) {
    return { type: 'discard', handIndex: targetIdx };
  }
  return null;
}

function findImmediateLethalAction(state: GameState): AiActionStep | null {
  const ai = state.players.ai;
  const player = state.players.player;
  const enemyBoardEmpty = player.board.every((b) => b === null);
  const openReadySlots = enemyBoardEmpty
    ? [0, 1, 2].filter((s) => ai.board[s] !== null && !ai.board[s]!.hasAttackedThisTurn && !isCreatureDefeated(ai.board[s]!))
    : [];

  let boardCoreDmg = 0;
  for (const s of openReadySlots) {
    boardCoreDmg += estimateAttackDamage(ai.board[s]!, null);
  }
  // Solar surge splash even on blocked lanes
  if (!enemyBoardEmpty) {
    for (let s = 0; s < BOARD_SLOTS; s++) {
      const c = ai.board[s];
      if (c && !c.hasAttackedThisTurn && CARD_MAP[c.cardId]?.talent === 'solar_surge') {
        boardCoreDmg += 1;
      }
    }
  }

  if (boardCoreDmg >= player.coreHp) {
    if (openReadySlots.length > 0) {
      return { type: 'attack', slot: openReadySlots[0], targetSlot: openReadySlots[0] };
    }
    const splashSlot = [0, 1, 2].find(
      (s) => ai.board[s] !== null && !ai.board[s]!.hasAttackedThisTurn && CARD_MAP[ai.board[s]!.cardId]?.talent === 'solar_surge'
    );
    if (splashSlot !== undefined) {
      return { type: 'attack', slot: splashSlot, targetSlot: splashSlot };
    }
  }

  if (state.phase !== 'combat') {
    // Check buff_attack_2 + open lane lethal
    if (openReadySlots.length > 0 && boardCoreDmg + 2 >= player.coreHp) {
      const buffIdx = ai.hand.findIndex((id) => {
        const c = CARD_MAP[id];
        return c?.category === 'spell' && c.spellEffect === 'buff_attack_2' && c.cost <= ai.energy;
      });
      if (buffIdx >= 0) {
        return { type: 'spell', handIndex: buffIdx, targetSlot: openReadySlots[0] };
      }
    }
    // Check direct_damage_2 to core if opponent board is empty
    const noEnemyBoard = player.board.every((b) => b === null);
    if (noEnemyBoard && boardCoreDmg + 2 >= player.coreHp) {
      const burnIdx = ai.hand.findIndex((id) => {
        const c = CARD_MAP[id];
        return c?.category === 'spell' && c.spellEffect === 'direct_damage_2' && c.cost <= ai.energy;
      });
      if (burnIdx >= 0) {
        return { type: 'spell', handIndex: burnIdx };
      }
    }
    // Check direct_damage_2 to clear a single revealed lethal blocker so all ready allies hit Core
    const burnIdx = ai.hand.findIndex((id) => {
      const c = CARD_MAP[id];
      return c?.category === 'spell' && c.spellEffect === 'direct_damage_2' && c.cost <= ai.energy;
    });
    if (burnIdx >= 0) {
      const enemySlots = [0, 1, 2].filter((s) => player.board[s] !== null);
      if (enemySlots.length === 1) {
        const blockerSlot = enemySlots[0];
        const enemy = player.board[blockerSlot]!;
        if (enemy.revealed && getCreatureCurrentDef(enemy) <= 2) {
          let totalReadyCoreDmg = 0;
          for (let s = 0; s < BOARD_SLOTS; s++) {
            const ally = ai.board[s];
            if (ally && !ally.hasAttackedThisTurn) {
              totalReadyCoreDmg += estimateAttackDamage(ally, null);
            }
          }
          if (totalReadyCoreDmg >= player.coreHp) {
            return { type: 'spell', handIndex: burnIdx, targetSlot: blockerSlot };
          }
        }
      }
    }
  }

  return null;
}

function computeAvancadoAction(state: GameState): AiActionStep {
  const ai = state.players.ai;
  const player = state.players.player;

  const lethal = findImmediateLethalAction(state);
  if (lethal) return lethal;

  if (state.phase !== 'combat') {
    // 1. Cast AoE ember first when it hits >= 2 targets or enables ember_instinct/revealed lethal kills
    const aoeIdx = ai.hand.findIndex((id) => {
      const c = CARD_MAP[id];
      return c?.category === 'spell' && c.spellEffect === 'aoe_ember_1' && c.cost <= ai.energy;
    });
    if (aoeIdx >= 0) {
      const enemies = player.board.filter((b): b is BoardCreature => b !== null);
      const hasInstinct = ai.board.some((b) => b && CARD_MAP[b.cardId]?.talent === 'ember_instinct');
      const killsAny = enemies.some((e) => e.revealed && getCreatureCurrentDef(e) === 1);
      if (enemies.length >= 2 || killsAny || (hasInstinct && enemies.some((e) => !e.revealed || e.damageTaken === 0))) {
        return { type: 'spell', handIndex: aoeIdx };
      }
    }

    // 2. Branching evolution scored by HP, matchup, hand size & talent synergies
    let bestEvo: { slot: number; targetId: string; score: number } | null = null;
    for (let slot = 0; slot < BOARD_SLOTS; slot++) {
      const check = canEvolveCreature(state, 'ai', slot);
      if (!check.allowed) continue;
      for (const opt of check.options) {
        if (opt.cost > ai.energy) continue;
        const score = scoreEvolutionChoice(opt, ai, player, slot);
        if (!bestEvo || score > bestEvo.score) {
          bestEvo = { slot, targetId: opt.id, score };
        }
      }
    }
    if (bestEvo) {
      return { type: 'evolve', slot: bestEvo.slot, targetId: bestEvo.targetId };
    }

    // 3. Draw when hand is running dry before committing everything
    if (ai.hand.length <= 2) {
      const drawIdx = ai.hand.findIndex((id) => {
        const c = CARD_MAP[id];
        return c?.category === 'spell' && c.spellEffect === 'cleanse_and_draw' && c.cost <= ai.energy;
      });
      if (drawIdx >= 0) return { type: 'spell', handIndex: drawIdx };
    }

    // 4. Smart creature placement: match elemental advantage or block highest threat
    const emptySlots = [0, 1, 2].filter((s) => ai.board[s] === null);
    if (emptySlots.length > 0) {
      const creatures = ai.hand
        .map((id, idx) => ({ card: CARD_MAP[id], idx }))
        .filter((x) => x.card?.category === 'creature' && x.card.cost <= ai.energy)
        .sort((a, b) => (b.card.cost - a.card.cost) || ((b.card.defense ?? 0) - (a.card.defense ?? 0)));
      if (creatures.length > 0) {
        const pick = creatures[0];
        let bestSlot = emptySlots[0];
        let bestSlotScore = -999;
        for (const s of emptySlots) {
          const opp = player.board[s];
          let sScore = 0;
          if (opp && opp.revealed) {
            const oppDef = CARD_MAP[opp.cardId];
            sScore += 3 + getCreatureAttack(opp) * 1.4;
            if (oppDef) {
              sScore += getElementalModifier(pick.card.element, oppDef.element) * 3;
            }
          } else if (opp) {
            // Unrevealed opponent card: AI only sees occupied slot, never its element or ATK
            sScore += 4.5;
          } else {
            sScore += 1.5;
          }
          if (sScore > bestSlotScore) {
            bestSlotScore = sScore;
            bestSlot = s;
          }
        }
        return { type: 'summon', handIndex: pick.idx, slot: bestSlot };
      }
    }

    // 5. Direct damage spell to finish a revealed threat or probe a face-down card
    const burnIdx = ai.hand.findIndex((id) => {
      const c = CARD_MAP[id];
      return c?.category === 'spell' && c.spellEffect === 'direct_damage_2' && c.cost <= ai.energy;
    });
    if (burnIdx >= 0) {
      let bestTarget = -1;
      let bestScore = -1;
      for (let s = 0; s < BOARD_SLOTS; s++) {
        const opp = player.board[s];
        if (!opp) continue;
        const sc = opp.revealed
          ? (getCreatureCurrentDef(opp) <= 2 ? 6 : 0) + getCreatureAttack(opp) * 1.5
          : 4.0;
        if (sc > bestScore) {
          bestScore = sc;
          bestTarget = s;
        }
      }
      if (bestTarget >= 0) return { type: 'spell', handIndex: burnIdx, targetSlot: bestTarget };
      return { type: 'spell', handIndex: burnIdx };
    }

    // 6. Equip relics onto highest-value evolved / durable carry
    const occupiedSlots = [0, 1, 2].filter((s) => ai.board[s] !== null);
    const relicTargetSlots = occupiedSlots.filter(
      (s) => ai.board[s]!.relics.length < MAX_RELICS_PER_CREATURE
    );
    if (relicTargetSlots.length > 0) {
      const relicIdx = ai.hand.findIndex((id) => {
        const c = CARD_MAP[id];
        return c?.category === 'relic' && c.cost <= ai.energy;
      });
      if (relicIdx >= 0) {
        const carrySlot = relicTargetSlots.sort((a, b) => {
          const ca = ai.board[a]!;
          const cb = ai.board[b]!;
          const sa = (CARD_MAP[ca.cardId]?.stage ?? 1) * 3 + getCreatureCurrentDef(ca) + getCreatureAttack(ca);
          const sb = (CARD_MAP[cb.cardId]?.stage ?? 1) * 3 + getCreatureCurrentDef(cb) + getCreatureAttack(cb);
          return sb - sa;
        })[0];
        return { type: 'relic', handIndex: relicIdx, slot: carrySlot };
      }
    }

    // 7. Heal / Shield / Buff spells
    for (let i = 0; i < ai.hand.length; i++) {
      const c = CARD_MAP[ai.hand[i]];
      if (!c || c.category !== 'spell' || c.cost > ai.energy) continue;
      if (c.spellEffect === 'heal_creature_3') {
        const wounded = [0, 1, 2]
          .filter((s) => ai.board[s] !== null && ai.board[s]!.damageTaken >= 2)
          .sort((a, b) => ai.board[b]!.damageTaken - ai.board[a]!.damageTaken);
        if (wounded.length > 0) return { type: 'spell', handIndex: i, targetSlot: wounded[0] };
      }
      if (c.spellEffect === 'tide_shield_2' && ai.coreHp < ai.maxCoreHp) {
        return { type: 'spell', handIndex: i };
      }
      if (c.spellEffect === 'cleanse_and_draw' && ai.hand.length <= 5) {
        return { type: 'spell', handIndex: i };
      }
      if (c.spellEffect === 'buff_attack_2' && occupiedSlots.length > 0) {
        const bestBuffSlot =
          occupiedSlots.find((s) => !ai.board[s]!.hasAttackedThisTurn && player.board[s] === null) ??
          occupiedSlots.find((s) => !ai.board[s]!.hasAttackedThisTurn && player.board[s] !== null);
        if (bestBuffSlot !== undefined) return { type: 'spell', handIndex: i, targetSlot: bestBuffSlot };
      }
    }

    const cycle = pickStuckHandCycleAction(ai);
    if (cycle) return cycle;
  }

  // 8. Combat: open lanes first, then favorable/killing trades
  const ready = [0, 1, 2].filter((s) => ai.board[s] !== null && !ai.board[s]!.hasAttackedThisTurn && !isCreatureDefeated(ai.board[s]!));
  const openLane = ready.find((s) => player.board[s] === null);
  if (openLane !== undefined) {
    const resolved = resolvePrimaryTargetSlot(player.board, openLane);
    return { type: 'attack', slot: openLane, targetSlot: resolved ?? openLane };
  }
  for (const s of ready) {
    const resolved = resolvePrimaryTargetSlot(player.board, s);
    return { type: 'attack', slot: s, targetSlot: resolved ?? s };
  }

  return { type: 'end' };
}

function computeMestreAction(state: GameState): AiActionStep {
  const lethal = findImmediateLethalAction(state);
  if (lethal) return lethal;

  const ai = state.players.ai;
  const player = state.players.player;

  // Master scores every legal candidate action and picks the highest net board + tempo value
  const candidates: Array<{ action: AiActionStep; score: number }> = [];

  if (state.phase !== 'combat') {
    // Summon candidates
    const emptySlots = [0, 1, 2].filter((s) => ai.board[s] === null);
    for (let handIndex = 0; handIndex < ai.hand.length; handIndex++) {
      const card = CARD_MAP[ai.hand[handIndex]];
      if (!card || card.cost > ai.energy) continue;

      if (card.category === 'creature') {
        for (const slot of emptySlots) {
          let score = 4 + (card.attack ?? 0) * 1.4 + (card.defense ?? 0) * 1.3 + card.cost * 0.6;
          const opp = player.board[slot];
          if (opp && opp.revealed) {
            const oppDef = CARD_MAP[opp.cardId];
            score += 3 + getCreatureAttack(opp) * 1.2;
            if (oppDef) {
              score += getElementalModifier(card.element, oppDef.element) * 3.2;
            }
          } else if (opp) {
            score += 4.2;
          } else {
            score += 1.2;
          }
          candidates.push({ action: { type: 'summon', handIndex, slot }, score });
        }
      } else if (card.category === 'relic') {
        for (let slot = 0; slot < BOARD_SLOTS; slot++) {
          const ally = ai.board[slot];
          if (!ally || ally.relics.length >= MAX_RELICS_PER_CREATURE) continue;
          const allyDef = CARD_MAP[ally.cardId];
          let score = 3.5 + (allyDef?.stage ?? 1) * 2.8 + getCreatureCurrentDef(ally) * 0.9;
          if (ally.relics.length >= 1) score += 1.2; // Reward stacking on protected carry
          if (card.relicEffect === 'basalt_aegis' || card.relicEffect === 'def_plus_2') {
            score += ally.damageTaken * 1.6;
          }
          candidates.push({ action: { type: 'relic', handIndex, slot }, score });
        }
      } else if (card.category === 'spell') {
        if (card.spellEffect === 'aoe_ember_1') {
          let enemyCount = 0;
          let kills = 0;
          let instinctEnablers = 0;
          for (let s = 0; s < BOARD_SLOTS; s++) {
            const e = player.board[s];
            if (!e) continue;
            enemyCount += 1;
            if (e.revealed && getCreatureCurrentDef(e) <= 1) kills += 1;
            if ((!e.revealed || e.damageTaken === 0) && ai.board[s] && CARD_MAP[ai.board[s]!.cardId]?.talent === 'ember_instinct') {
              instinctEnablers += 1;
            }
          }
          if (enemyCount > 0) {
            const score = enemyCount * 3.2 + kills * 5.5 + instinctEnablers * 2.8;
            candidates.push({ action: { type: 'spell', handIndex }, score });
          }
        } else if (card.spellEffect === 'direct_damage_2') {
          for (let s = 0; s < BOARD_SLOTS; s++) {
            const opp = player.board[s];
            if (!opp) continue;
            const kills = opp.revealed && getCreatureCurrentDef(opp) <= 2;
            const score = opp.revealed
              ? (kills ? 9.5 + getCreatureAttack(opp) * 2.0 : 3.2) +
                (ai.board[s] && CARD_MAP[ai.board[s]!.cardId]?.talent === 'ember_instinct' && opp.damageTaken === 0 ? 2.5 : 0)
              : 4.5;
            candidates.push({ action: { type: 'spell', handIndex, targetSlot: s }, score });
          }
          if (player.board.every((b) => b === null)) {
            candidates.push({ action: { type: 'spell', handIndex }, score: player.coreHp <= 6 ? 12 : 4.5 });
          }
        } else if (card.spellEffect === 'cleanse_and_draw' && ai.hand.length <= 5) {
          candidates.push({ action: { type: 'spell', handIndex }, score: ai.hand.length <= 2 ? 10.5 : 6.0 });
        } else if (card.spellEffect === 'heal_creature_3') {
          for (let s = 0; s < BOARD_SLOTS; s++) {
            const ally = ai.board[s];
            if (!ally || ally.damageTaken < 2) continue;
            const healed = Math.min(3, ally.damageTaken);
            const score = healed * 2.4 + (CARD_MAP[ally.cardId]?.stage ?? 1) * 1.5;
            candidates.push({ action: { type: 'spell', handIndex, targetSlot: s }, score });
          }
        } else if (card.spellEffect === 'tide_shield_2' && ai.coreHp < ai.maxCoreHp) {
          const urgency = ai.coreHp <= 10 ? 4.5 : 1.0;
          candidates.push({ action: { type: 'spell', handIndex }, score: 4.5 + urgency });
        } else if (card.spellEffect === 'buff_attack_2') {
          for (let s = 0; s < BOARD_SLOTS; s++) {
            const ally = ai.board[s];
            if (!ally || ally.hasAttackedThisTurn) continue;
            const opp = player.board[s];
            if (!opp) {
              candidates.push({ action: { type: 'spell', handIndex, targetSlot: s }, score: 6.2 });
            } else if (opp.revealed) {
              const dmgNow = estimateAttackDamage(ally, opp);
              const hpOpp = getCreatureCurrentDef(opp);
              if (dmgNow < hpOpp && dmgNow + 2 >= hpOpp) {
                candidates.push({ action: { type: 'spell', handIndex, targetSlot: s }, score: 8.8 });
              }
            } else {
              candidates.push({ action: { type: 'spell', handIndex, targetSlot: s }, score: 4.8 });
            }
          }
        }
      }
    }

    // Evolution candidates
    for (let slot = 0; slot < BOARD_SLOTS; slot++) {
      const check = canEvolveCreature(state, 'ai', slot);
      if (!check.allowed) continue;
      for (const opt of check.options) {
        if (opt.cost > ai.energy) continue;
        const score = scoreEvolutionChoice(opt, ai, player, slot) + 2.5;
        candidates.push({ action: { type: 'evolve', slot, targetId: opt.id }, score });
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      if (candidates[0].score > 3.0) {
        return candidates[0].action;
      }
    }

    const cycle = pickStuckHandCycleAction(ai);
    if (cycle) return cycle;
  }

  // Master combat selection: score every attack strictly (respecting Fog of War on unrevealed cards)
  const attackCandidates: Array<{ action: AiActionStep; score: number }> = [];
  for (let slot = 0; slot < BOARD_SLOTS; slot++) {
    const c = ai.board[slot];
    if (!c || c.hasAttackedThisTurn || isCreatureDefeated(c)) continue;
    const resolvedTarget = resolvePrimaryTargetSlot(player.board, slot);
    const opp = resolvedTarget !== null ? player.board[resolvedTarget] : null;
    if (!opp || resolvedTarget === null) {
      const dmg = estimateAttackDamage(c, null, ai.hand.length);
      attackCandidates.push({ action: { type: 'attack', slot, targetSlot: slot }, score: 10 + dmg * 2 });
      continue;
    }
    const dmg = estimateAttackDamage(c, opp, ai.hand.length);
    const oppKnown = opp.revealed;
    const oppHp = oppKnown ? getCreatureCurrentDef(opp) : 3;
    const kills = oppKnown && dmg >= oppHp;
    const oppStage = oppKnown ? (CARD_MAP[opp.cardId]?.stage ?? 1) : 1;

    // Total sequential pressure across all occupied enemy creatures
    let totalDmg = dmg;
    let totalKills = kills ? 1 : 0;
    const atkDef = CARD_MAP[c.cardId];
    const ignoreShield = atkDef?.talent === 'wind_pierce';
    const arcaneBonus = atkDef?.talent === 'arcane_resonance' && ai.hand.length >= 4 ? 1 : 0;
    for (let offset = 1; offset < BOARD_SLOTS; offset++) {
      const next = player.board[(resolvedTarget + offset) % BOARD_SLOTS];
      if (!next) continue;
      if (!next.revealed) {
        totalDmg += computeSequentialHitRawDamage(atkDef?.stage, Math.max(1, getCreatureAttack(c) + arcaneBonus));
        continue;
      }
      const nextDef = CARD_MAP[next.cardId];
      const nextMod = atkDef && nextDef ? getElementalModifier(atkDef.element, nextDef.element) : 0;
      let nextRaw = getCreatureAttack(c) + nextMod + arcaneBonus;
      if (atkDef?.talent === 'ember_instinct' && next.damageTaken > 0) nextRaw += 1;
      if (atkDef?.talent === 'abyssal_strike' && next.damageTaken === 0) nextRaw += 1;
      let nd = computeSequentialHitRawDamage(atkDef?.stage, Math.max(1, nextRaw));
      if (!ignoreShield && nextDef?.talent === 'obsidian_shell' && !next.shellUsedThisTurn) {
        nd = Math.max(0, nd - 1);
      }
      totalDmg += nd;
      if (nd >= getCreatureCurrentDef(next)) totalKills += 1;
    }

    let score = 6 + totalDmg * 1.4 + totalKills * 5 + (kills ? oppStage * 2 : 0);
    if (atkDef?.talent === 'solar_surge') score += 2.2;
    if (totalKills > 0 && atkDef?.talent === 'cinder_fury') score += 3.0;
    if (oppKnown && CARD_MAP[opp.cardId]?.talent === 'stone_thorns' && !ignoreShield) score -= 1.5;
    if (ai.coreHp <= 6 && oppKnown && getCreatureAttack(opp) >= 3) score += 5;

    attackCandidates.push({ action: { type: 'attack', slot, targetSlot: resolvedTarget }, score });
  }

  if (attackCandidates.length > 0) {
    attackCandidates.sort((a, b) => b.score - a.score);
    return attackCandidates[0].action;
  }

  return { type: 'end' };
}

/**
 * Pure in-game tactical opponent algorithm (zero external AI/LLM calls).
 * Scales cleanly across 4 deterministic/heuristic difficulty tiers tied to player level.
 */
export type AiActionStep =
  | { type: 'summon'; handIndex: number; slot: number }
  | { type: 'evolve'; slot: number; targetId: string }
  | { type: 'relic'; handIndex: number; slot: number }
  | { type: 'spell'; handIndex: number; targetSlot?: number }
  | { type: 'discard'; handIndex: number }
  | { type: 'swap'; handIndex: number }
  | { type: 'attack'; slot: number; targetSlot?: number }
  | { type: 'end' };

export function computeNextAiAction(
  state: GameState,
  difficulty: BotDifficulty = 'intermediario'
): AiActionStep {
  if (state.status !== 'playing' || state.activeSide !== 'ai') return { type: 'end' };
  switch (difficulty) {
    case 'iniciante':
      return computeInicianteAction(state);
    case 'avancado':
      return computeAvancadoAction(state);
    case 'mestre':
      return computeMestreAction(state);
    case 'intermediario':
    default:
      return computeIntermediarioAction(state);
  }
}
