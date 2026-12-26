/**
 * Simulador Matemático Determinístico (Monte Carlo) para validar as hipóteses do GDD 0.1:
 * - Deck de 30 vs 36 cartas
 * - Modelo de Energia A (Automática), B (Cartas no Deck), C (Híbrida)
 * - Campo com 2, 3 ou 4 posições
 * - Evolução Direta vs Carta de Evolução na mão
 */

export type EnergyModel = 'auto' | 'cards' | 'hybrid';
export type EvolutionMode = 'direct' | 'hand_card';

export interface SimulationConfig {
  deckSize: 30 | 36;
  energyModel: EnergyModel;
  boardSlots: 2 | 3 | 4;
  evolutionMode: EvolutionMode;
  iterations: number;
  seed?: number;
}

export interface SimulationResult {
  config: SimulationConfig;
  avgTurns: number;
  avgOpeningCreatures: number;
  deadHandRate: number;        // % of games with no playable card on turn 1-2
  energyScrewRate: number;     // % of turns starved of energy relative to curve
  evolutionConsistency: number;// % of games achieving >= 1 Stage II+ evolution by turn 5
  stage3Rate: number;          // % of games achieving Stage III transcendence
  avgDecisionsPerGame: number; // Estimated meaningful branching choices per match
  boardStallRate: number;      // % of games lasting > 12 turns
  openingCurveHistogram: number[]; // avg playable cards turns 1..6
}

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type SimCard = 'base_1' | 'base_2' | 'evo_2' | 'evo_3' | 'spell' | 'relic' | 'energy';

function buildDeck(config: SimulationConfig): SimCard[] {
  const deck: SimCard[] = [];
  const scale = config.deckSize / 30;

  let energyCount = 0;
  if (config.energyModel === 'cards') energyCount = Math.round(11 * scale);
  if (config.energyModel === 'hybrid') energyCount = Math.round(4 * scale);

  let evo2Count = config.evolutionMode === 'hand_card' ? Math.round(6 * scale) : 0;
  let evo3Count = config.evolutionMode === 'hand_card' ? Math.round(2 * scale) : 0;

  const base1Count = Math.round(8 * scale);
  const base2Count = Math.round(6 * scale);
  const remaining = Math.max(0, config.deckSize - energyCount - evo2Count - evo3Count - base1Count - base2Count);
  const spellCount = Math.ceil(remaining * 0.6);
  const relicCount = remaining - spellCount;

  for (let i = 0; i < base1Count; i++) deck.push('base_1');
  for (let i = 0; i < base2Count; i++) deck.push('base_2');
  for (let i = 0; i < evo2Count; i++) deck.push('evo_2');
  for (let i = 0; i < evo3Count; i++) deck.push('evo_3');
  for (let i = 0; i < spellCount; i++) deck.push('spell');
  for (let i = 0; i < relicCount; i++) deck.push('relic');
  for (let i = 0; i < energyCount; i++) deck.push('energy');

  while (deck.length > config.deckSize) deck.pop();
  while (deck.length < config.deckSize) deck.push('spell');
  return deck;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function runBalanceSimulation(config: SimulationConfig): SimulationResult {
  const rng = makeSeededRng(config.seed ?? 42026);
  const baseDeck = buildDeck(config);

  let totalTurns = 0;
  let totalOpeningCreatures = 0;
  let deadHandGames = 0;
  let totalTurnChecks = 0;
  let energyScrewTurns = 0;
  let evoByTurn5Games = 0;
  let stage3Games = 0;
  let totalDecisions = 0;
  let stallGames = 0;
  const playableCurveSum = [0, 0, 0, 0, 0, 0];

  for (let g = 0; g < config.iterations; g++) {
    const deck = shuffle(baseDeck, rng);
    const hand: SimCard[] = deck.splice(0, 4);
    const openCreatures = hand.filter((c) => c === 'base_1' || c === 'base_2').length;
    totalOpeningCreatures += openCreatures;

    let energyMax = config.energyModel === 'auto' ? 1 : config.energyModel === 'hybrid' ? 1 : 0;
    let boardStage1 = 0;
    let boardStage2 = 0;
    let boardStage3 = 0;
    let coreHp = 20;
    let gameDeadHand = false;
    let gameEvoBy5 = false;
    let gameReached3 = false;
    let gameDecisions = 0;
    let turn = 0;

    while (coreHp > 0 && turn < 16) {
      turn++;
      if (deck.length > 0 && hand.length < 7) hand.push(deck.shift()!);

      if (config.energyModel === 'auto') {
        energyMax = Math.min(10, energyMax + (turn === 1 ? 1 : 1));
      } else if (config.energyModel === 'hybrid') {
        if (turn <= 5) energyMax = Math.min(10, energyMax + 1);
        const eIdx = hand.indexOf('energy');
        if (eIdx >= 0) {
          hand.splice(eIdx, 1);
          energyMax = Math.min(10, energyMax + 1);
        }
      } else {
        const eIdx = hand.indexOf('energy');
        if (eIdx >= 0) {
          hand.splice(eIdx, 1);
          energyMax = Math.min(10, energyMax + 1);
        }
      }

      const targetCurve = Math.min(turn + 1, 6);
      totalTurnChecks++;
      if (energyMax < targetCurve - 1 && config.energyModel !== 'auto') {
        energyScrewTurns++;
      }

      let energy = energyMax;
      const occupied = boardStage1 + boardStage2 + boardStage3;
      const playableThisTurn = hand.filter((c) => {
        if (c === 'base_1') return energy >= 1 && occupied < config.boardSlots;
        if (c === 'base_2') return energy >= 2 && occupied < config.boardSlots;
        if (c === 'spell' || c === 'relic') return energy >= 2;
        if (c === 'evo_2') return energy >= 3 && boardStage1 > 0 && turn >= 2;
        if (c === 'evo_3') return energy >= 4 && boardStage2 > 0 && turn >= 3;
        return false;
      }).length;

      if (turn <= 6) playableCurveSum[turn - 1] += playableThisTurn;
      if (turn === 1 && playableThisTurn === 0) gameDeadHand = true;
      if (turn === 2 && occupied === 0 && playableThisTurn === 0) gameDeadHand = true;

      // Evolve first (Direct or hand card)
      if (config.evolutionMode === 'direct') {
        if (turn >= 3 && boardStage2 > 0 && energy >= 4) {
          boardStage2--;
          boardStage3++;
          energy -= 4;
          gameReached3 = true;
          gameDecisions += 2;
        } else if (turn >= 2 && boardStage1 > 0 && energy >= 3) {
          boardStage1--;
          boardStage2++;
          energy -= 3;
          if (turn <= 5) gameEvoBy5 = true;
          gameDecisions += 3; // branching A/B/C!
        }
      } else {
        const e3 = hand.indexOf('evo_3');
        const e2 = hand.indexOf('evo_2');
        if (turn >= 3 && boardStage2 > 0 && e3 >= 0 && energy >= 4) {
          hand.splice(e3, 1);
          boardStage2--;
          boardStage3++;
          energy -= 4;
          gameReached3 = true;
          gameDecisions += 1;
        } else if (turn >= 2 && boardStage1 > 0 && e2 >= 0 && energy >= 3) {
          hand.splice(e2, 1);
          boardStage1--;
          boardStage2++;
          energy -= 3;
          if (turn <= 5) gameEvoBy5 = true;
          gameDecisions += 1;
        }
      }

      // Summon creatures
      for (const target of ['base_2', 'base_1'] as SimCard[]) {
        const cost = target === 'base_1' ? 1 : 2;
        while (boardStage1 + boardStage2 + boardStage3 < config.boardSlots && energy >= cost) {
          const idx = hand.indexOf(target);
          if (idx < 0) break;
          hand.splice(idx, 1);
          boardStage1++;
          energy -= cost;
          gameDecisions += config.boardSlots > 2 ? 2 : 1;
        }
      }

      // Spend remaining energy on spells/relics
      for (const target of ['spell', 'relic'] as SimCard[]) {
        if (energy >= 2) {
          const idx = hand.indexOf(target);
          if (idx >= 0) {
            hand.splice(idx, 1);
            energy -= 2;
            gameDecisions += 1;
            if (target === 'spell') coreHp -= 1.0;
          }
        }
      }

      // Net chip damage per turn scaled by slots and evolved threat minus opponent mitigation
      const slotTempoFactor = config.boardSlots === 2 ? 0.72 : config.boardSlots === 3 ? 1.0 : 1.24;
      const power = (boardStage1 * 1.1 + boardStage2 * 2.25 + boardStage3 * 3.4) * slotTempoFactor;
      const mitigation = 0.9 + turn * 0.22 + (config.boardSlots === 4 ? 0.3 : 0);
      const netDamage = Math.max(0.45, power - mitigation) + (rng() * 1.4 - 0.3);
      coreHp -= netDamage;

      // Occasional attrition from combat
      if (turn >= 3 && rng() < 0.34 && boardStage1 > 0) boardStage1--;
      else if (turn >= 5 && rng() < 0.16 && boardStage2 > 0) boardStage2--;
    }

    totalTurns += turn;
    if (gameDeadHand) deadHandGames++;
    if (gameEvoBy5) evoByTurn5Games++;
    if (gameReached3) stage3Games++;
    if (turn > 12) stallGames++;
    totalDecisions += gameDecisions;
  }

  const n = config.iterations;
  return {
    config,
    avgTurns: Number((totalTurns / n).toFixed(2)),
    avgOpeningCreatures: Number((totalOpeningCreatures / n).toFixed(2)),
    deadHandRate: Number(((deadHandGames / n) * 100).toFixed(1)),
    energyScrewRate: Number(((energyScrewTurns / Math.max(1, totalTurnChecks)) * 100).toFixed(1)),
    evolutionConsistency: Number(((evoByTurn5Games / n) * 100).toFixed(1)),
    stage3Rate: Number(((stage3Games / n) * 100).toFixed(1)),
    avgDecisionsPerGame: Number((totalDecisions / n).toFixed(1)),
    boardStallRate: Number(((stallGames / n) * 100).toFixed(1)),
    openingCurveHistogram: playableCurveSum.map((sum) => Number((sum / n).toFixed(2)))
  };
}
