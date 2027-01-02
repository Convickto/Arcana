import type { CardDef } from '../data/cards';
import type { FilteredLogEvent } from '../shared/protocol';
import type { AnimationSpeed } from './persistence';

export type CreatureLineageId = 'ignis' | 'nympha' | 'terra' | 'zephyr' | 'sylva' | 'astris';

export const CREATURE_LINEAGES: readonly CreatureLineageId[] = [
  'ignis',
  'nympha',
  'terra',
  'zephyr',
  'sylva',
  'astris'
];

export interface EvolutionVideoSpec {
  videoPath: string;
  videoCropTop: boolean;
  fromCard: CardDef | undefined;
  toCard: CardDef;
  exactMatch: boolean;
}

export interface EvolutionPlaybackConfig {
  playbackRate: number;
  maxVideoMs: number;
}

export interface AttackAnimationSlot {
  order: number;
  cardId: string;
  name: string;
  stage?: 1 | 2 | 3;
  videoPath?: string;
  videoCropTop: boolean;
  ready: boolean;
}

export interface EvolutionAnimationSlot {
  order: number;
  sequenceKey: string;
  fromCardId: string;
  fromName: string;
  toCardId: string;
  toName: string;
  evolutionVideoPath?: string;
  evolutionVideoFrom?: string;
  evolutionVideoCropTop: boolean;
  variantCount: number;
  ready: boolean;
}

export interface LineageAnimationSequence {
  lineage: CreatureLineageId;
  attacks: AttackAnimationSlot[];
  evolutions: EvolutionAnimationSlot[];
}

export interface AllAnimationSequences {
  lineages: Record<CreatureLineageId, LineageAnimationSequence>;
  spells: AttackAnimationSlot[];
  relics: AttackAnimationSlot[];
}

export function hasCardEvolutionVideo(card: CardDef | undefined): boolean {
  if (!card) return false;
  if (card.evolutionVideoPath) return true;
  return Boolean(card.evolutionVideoVariants && Object.keys(card.evolutionVideoVariants).length > 0);
}

/**
 * Resolves the cinematic evolution transition video for evolving `fromCardId` -> `toCardId`.
 * Checks exact per-source `evolutionVideoVariants` first, then falls back to `evolutionVideoPath`
 * (returning `exactMatch: true` when `evolutionVideoFrom` matches `fromCardId`, or `false` when
 * reusing the target's sequential transition video across a branching evolution path).
 */
export function resolveEvolutionVideo(
  fromCardId: string | undefined,
  toCardId: string,
  cardMap: Record<string, CardDef>
): EvolutionVideoSpec | null {
  const toCard = cardMap[toCardId];
  if (!toCard) return null;

  if (fromCardId && toCard.evolutionVideoVariants?.[fromCardId]?.videoPath) {
    const variant = toCard.evolutionVideoVariants[fromCardId];
    return {
      videoPath: variant.videoPath,
      videoCropTop: Boolean(variant.cropTop),
      fromCard: cardMap[fromCardId],
      toCard,
      exactMatch: true
    };
  }

  if (!toCard.evolutionVideoPath) return null;

  const exactMatch =
    Boolean(fromCardId) &&
    (!toCard.evolutionVideoFrom || toCard.evolutionVideoFrom === fromCardId);

  const depictedFromId = exactMatch ? fromCardId : (toCard.evolutionVideoFrom ?? fromCardId);
  return {
    videoPath: toCard.evolutionVideoPath,
    videoCropTop: Boolean(toCard.evolutionVideoCropTop),
    fromCard: depictedFromId ? cardMap[depictedFromId] : undefined,
    toCard,
    exactMatch
  };
}

/**
 * Returns every ordered evolution transition video belonging to a lineage (e.g. Astris 1->2 .. 8->9),
 * including any optional per-source variants deduplicated by videoPath.
 */
export function getLineageEvolutionVideos(
  lineage: NonNullable<CardDef['lineage']>,
  cardMap: Record<string, CardDef>
): EvolutionVideoSpec[] {
  const orderedCards = Object.values(cardMap)
    .filter((c) => c.lineage === lineage)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));

  const specs: EvolutionVideoSpec[] = [];
  const seenPaths = new Set<string>();

  for (const toCard of orderedCards) {
    if (toCard.evolutionVideoPath && !seenPaths.has(toCard.evolutionVideoPath)) {
      seenPaths.add(toCard.evolutionVideoPath);
      specs.push({
        videoPath: toCard.evolutionVideoPath,
        videoCropTop: Boolean(toCard.evolutionVideoCropTop),
        fromCard: toCard.evolutionVideoFrom ? cardMap[toCard.evolutionVideoFrom] : undefined,
        toCard,
        exactMatch: true
      });
    }
    if (toCard.evolutionVideoVariants) {
      const variantEntries = Object.entries(toCard.evolutionVideoVariants).sort(([a], [b]) =>
        a.localeCompare(b, undefined, { numeric: true })
      );
      for (const [fromId, variant] of variantEntries) {
        if (variant.videoPath && !seenPaths.has(variant.videoPath)) {
          seenPaths.add(variant.videoPath);
          specs.push({
            videoPath: variant.videoPath,
            videoCropTop: Boolean(variant.cropTop),
            fromCard: cardMap[fromId],
            toCard,
            exactMatch: true
          });
        }
      }
    }
  }

  return specs;
}

/**
 * Returns the complete Astris-style ordered animation sequence (9 attacks + 8 sequential evolutions)
 * for any of the 6 creature lineages, indicating which slots already have MP4s and which are ready to receive them.
 */
export function getLineageAnimationSequence(
  lineage: CreatureLineageId,
  cardMap: Record<string, CardDef>
): LineageAnimationSequence {
  const orderedCards = Object.values(cardMap)
    .filter((c) => c.lineage === lineage)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));

  const attacks: AttackAnimationSlot[] = orderedCards.map((card, idx) => ({
    order: idx + 1,
    cardId: card.id,
    name: card.name,
    stage: card.stage,
    videoPath: card.videoPath,
    videoCropTop: Boolean(card.videoCropTop),
    ready: Boolean(card.videoPath)
  }));

  const evolutions: EvolutionAnimationSlot[] = [];
  for (let i = 1; i < orderedCards.length; i += 1) {
    const prevCard = orderedCards[i - 1];
    const toCard = orderedCards[i];
    const fromCardId = toCard.evolutionVideoFrom ?? prevCard.id;
    const fromCard = cardMap[fromCardId] ?? prevCard;
    evolutions.push({
      order: i,
      sequenceKey: `${fromCard.id}_para_${toCard.id}`,
      fromCardId: fromCard.id,
      fromName: fromCard.name,
      toCardId: toCard.id,
      toName: toCard.name,
      evolutionVideoPath: toCard.evolutionVideoPath,
      evolutionVideoFrom: toCard.evolutionVideoFrom,
      evolutionVideoCropTop: Boolean(toCard.evolutionVideoCropTop),
      variantCount: toCard.evolutionVideoVariants ? Object.keys(toCard.evolutionVideoVariants).length : 0,
      ready: hasCardEvolutionVideo(toCard)
    });
  }

  return { lineage, attacks, evolutions };
}

/**
 * Returns the complete ordered animation slot inventory across all 6 creature lineages,
 * 6 spells, and 6 relics.
 */
export function getAllAnimationSequences(cardMap: Record<string, CardDef>): AllAnimationSequences {
  const lineages = Object.fromEntries(
    CREATURE_LINEAGES.map((lineage) => [lineage, getLineageAnimationSequence(lineage, cardMap)])
  ) as Record<CreatureLineageId, LineageAnimationSequence>;

  const mapUtility = (category: 'spell' | 'relic'): AttackAnimationSlot[] =>
    Object.values(cardMap)
      .filter((c) => c.category === category)
      .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
      .map((card, idx) => ({
        order: idx + 1,
        cardId: card.id,
        name: card.name,
        videoPath: card.videoPath,
        videoCropTop: Boolean(card.videoCropTop),
        ready: Boolean(card.videoPath)
      }));

  return {
    lineages,
    spells: mapUtility('spell'),
    relics: mapUtility('relic')
  };
}

export type CanonicalEvolutionVideoStatus = 'exact' | 'legacy_mismatch' | 'missing';

export interface CanonicalEvolutionSlot {
  lineage: CreatureLineageId;
  sequenceKey: string;
  fromCardId: string;
  fromName: string;
  toCardId: string;
  toName: string;
  videoPath?: string;
  status: CanonicalEvolutionVideoStatus;
}

/**
 * Returns the 7 real branching evolution transitions that can actually happen during gameplay
 * for a creature lineage (001->002/003/004, 002->009, 004->009, 005->006, 007->008), reporting
 * whether each transition already has an exact MP4, reuses a legacy clip, or is still missing.
 * Keeps existing sequential videos intact while new branching clips are produced.
 */
export function getCanonicalEvolutionTransitions(
  lineage: CreatureLineageId,
  cardMap: Record<string, CardDef>
): CanonicalEvolutionSlot[] {
  const lineageCards = Object.values(cardMap)
    .filter((c) => c.lineage === lineage)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));

  const slots: CanonicalEvolutionSlot[] = [];
  for (const fromCard of lineageCards) {
    for (const toCardId of fromCard.evolutions ?? []) {
      const toCard = cardMap[toCardId];
      if (!toCard) continue;
      const variant = toCard.evolutionVideoVariants?.[fromCard.id];
      if (variant?.videoPath) {
        slots.push({
          lineage,
          sequenceKey: `${fromCard.id}_para_${toCard.id}`,
          fromCardId: fromCard.id,
          fromName: fromCard.name,
          toCardId: toCard.id,
          toName: toCard.name,
          videoPath: variant.videoPath,
          status: 'exact'
        });
        continue;
      }
      if (toCard.evolutionVideoPath) {
        const expectedPathMatch = toCard.evolutionVideoPath.includes(
          `${fromCard.id}para_${toCard.id}`
        ) || toCard.evolutionVideoPath.includes(`${fromCard.id}_para_${toCard.id}`);
        const exactFrom =
          (!toCard.evolutionVideoFrom || toCard.evolutionVideoFrom === fromCard.id) &&
          expectedPathMatch;
        slots.push({
          lineage,
          sequenceKey: `${fromCard.id}_para_${toCard.id}`,
          fromCardId: fromCard.id,
          fromName: fromCard.name,
          toCardId: toCard.id,
          toName: toCard.name,
          videoPath: toCard.evolutionVideoPath,
          status: exactFrom ? 'exact' : 'legacy_mismatch'
        });
        continue;
      }
      slots.push({
        lineage,
        sequenceKey: `${fromCard.id}_para_${toCard.id}`,
        fromCardId: fromCard.id,
        fromName: fromCard.name,
        toCardId: toCard.id,
        toName: toCard.name,
        status: 'missing'
      });
    }
  }
  return slots;
}

/**
 * Parses an evolution log line generated by the authoritative engine:
 * "<previousName> evoluiu para <targetName> (dano preservado: X)."
 */
export function parseEvolutionEventCards(
  text: string,
  cardMap: Record<string, CardDef>
): { fromCard: CardDef | undefined; toCard: CardDef } | null {
  const match = text.match(/^(.+?)\s+evoluiu para\s+(.+?)(?:\s*\(|$)/i);
  if (!match) return null;
  const fromName = match[1].trim().toLowerCase();
  const toName = match[2].trim().toLowerCase();
  const cards = Object.values(cardMap);
  const toCard = cards.find((c) => c.name.toLowerCase() === toName);
  if (!toCard) return null;
  const fromCard = cards.find((c) => c.name.toLowerCase() === fromName);
  return { fromCard, toCard };
}

/**
 * Resolves evolution video participants directly from structured event IDs (`cardId`, `fromCardId`),
 * falling back to log text parsing only when structured IDs are unavailable.
 */
export function resolveEvolutionFromEvent(
  ev: Pick<FilteredLogEvent, 'kind' | 'text' | 'cardId' | 'fromCardId'>,
  cardMap: Record<string, CardDef>
): { fromCard: CardDef | undefined; toCard: CardDef } | null {
  if (ev.kind !== 'evolve') return null;
  if (ev.cardId && cardMap[ev.cardId]) {
    return {
      fromCard: ev.fromCardId ? cardMap[ev.fromCardId] : undefined,
      toCard: cardMap[ev.cardId]
    };
  }
  return parseEvolutionEventCards(ev.text, cardMap);
}

/**
 * Pacing tailored for ~4.0-4.5s cinematic morph transitions so players enjoy the full
 * transformation without feeling rushed (still skippable on tap/Escape and bypassed on instantaneo).
 */
export function getEvolutionPlaybackConfig(speed: AnimationSpeed): EvolutionPlaybackConfig {
  switch (speed) {
    case 'instantaneo':
      return { playbackRate: 4.0, maxVideoMs: 0 };
    case 'rapido':
      return { playbackRate: 1.45, maxVideoMs: 3600 };
    case 'normal':
    default:
      return { playbackRate: 1.0, maxVideoMs: 5200 };
  }
}
