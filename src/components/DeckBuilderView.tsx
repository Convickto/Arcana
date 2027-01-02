import { useMemo, useState } from 'react';
import { Minus, Plus, RotateCcw, Shield, Swords, X, Zap, ZoomIn } from 'lucide-react';
import {
  CARD_CATALOG,
  CARD_MAP,
  DEFAULT_PLAYER_DECK_30,
  type CardCategory,
  type CardDef
} from '../data/cards';
import { ELEMENT_ORDER, ELEMENTS, type ElementId } from '../data/elements';
import { CardSpotlight } from './CardSpotlight';
import { CardView } from './CardView';

interface DeckBuilderViewProps {
  activeDeck: string[];
  deckRuleSize: 30 | 36;
  aiDeckType: 'control' | 'aggro';
  onSaveDeck: (deck: string[], ruleSize: 30 | 36, aiDeckType: 'control' | 'aggro') => void;
  onPlayWithDeck: () => void;
}

const MAX_COPIES = 3;

const RARITY_LABEL: Record<CardDef['rarity'], string> = {
  comum: 'Comum',
  incomum: 'Incomum',
  rara: 'Rara',
  mitica: 'Mítica'
};

export function DeckBuilderView({
  activeDeck,
  deckRuleSize,
  aiDeckType,
  onSaveDeck,
  onPlayWithDeck
}: DeckBuilderViewProps) {
  const [draft, setDraft] = useState<string[]>(activeDeck);
  const [ruleSize, setRuleSize] = useState<30 | 36>(deckRuleSize);
  const [opponent, setOpponent] = useState<'control' | 'aggro'>(aiDeckType);
  const [category, setCategory] = useState<'all' | CardCategory>('all');
  const [element, setElement] = useState<'all' | ElementId>('all');
  const [inspectCard, setInspectCard] = useState<CardDef | null>(null);
  const [spotlightCard, setSpotlightCard] = useState<CardDef | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  // Only Stage I creatures, spells, and relics belong in the draw deck (Direct Evolution architecture)
  const deckableCards = useMemo(
    () => CARD_CATALOG.filter((c) => c.category !== 'creature' || c.stage === 1),
    []
  );

  const filteredCards = useMemo(
    () =>
      deckableCards.filter((c) => {
        if (category !== 'all' && c.category !== category) return false;
        if (element !== 'all' && c.element !== element) return false;
        return true;
      }),
    [deckableCards, category, element]
  );

  const countById = useMemo(() => {
    const map: Record<string, number> = {};
    for (const id of draft) map[id] = (map[id] ?? 0) + 1;
    return map;
  }, [draft]);

  const deckEntries = useMemo(() => {
    const uniqueIds = Object.keys(countById).filter((id) => countById[id] > 0);
    return uniqueIds
      .map((id) => ({ card: CARD_MAP[id], count: countById[id] }))
      .filter((entry): entry is { card: CardDef; count: number } => Boolean(entry.card))
      .sort((a, b) => a.card.cost - b.card.cost || a.card.name.localeCompare(b.card.name));
  }, [countById]);

  const poolCounts = useMemo(
    () => ({
      creature: deckableCards.filter((c) => c.category === 'creature').length,
      spell: deckableCards.filter((c) => c.category === 'spell').length,
      relic: deckableCards.filter((c) => c.category === 'relic').length
    }),
    [deckableCards]
  );

  const curveCounts = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    for (const id of draft) {
      const c = CARD_MAP[id];
      if (!c) continue;
      const bucket = Math.min(7, Math.max(1, c.cost));
      counts[bucket] = (counts[bucket] ?? 0) + 1;
    }
    return counts;
  }, [draft]);

  const creatureCount = draft.filter((id) => CARD_MAP[id]?.category === 'creature').length;
  const spellCount = draft.filter((id) => CARD_MAP[id]?.category === 'spell').length;
  const relicCount = draft.filter((id) => CARD_MAP[id]?.category === 'relic').length;
  const isValid = draft.length === ruleSize && creatureCount >= 8;

  const isEligibleForDeck = (card: CardDef) => card.category !== 'creature' || card.stage === 1;

  const addCopy = (id: string) => {
    const target = CARD_MAP[id];
    if (!target || !isEligibleForDeck(target)) return;
    if ((countById[id] ?? 0) >= MAX_COPIES) return;
    if (draft.length >= ruleSize) return;
    setDraft((prev) => [...prev, id]);
    setStatusMsg('');
  };

  const removeCopy = (id: string) => {
    const idx = draft.indexOf(id);
    if (idx < 0) return;
    setDraft((prev) => {
      const next = [...prev];
      next.splice(idx, 1);
      return next;
    });
    setStatusMsg('');
  };

  const handleSave = () => {
    if (!isValid) {
      setStatusMsg(`Complete exatamente ${ruleSize} cartas (mínimo 8 criaturas Estágio I).`);
      return;
    }
    onSaveDeck(draft, ruleSize, opponent);
    setStatusMsg('Grimório salvo com sucesso e ativo para a Arena.');
  };

  const handleReset = () => {
    setDraft([...DEFAULT_PLAYER_DECK_30]);
    setRuleSize(30);
    setStatusMsg('Deck padrão de 30 cartas restaurado.');
  };

  const maxCurve = Math.max(1, ...Object.values(curveCounts));

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-6 sm:px-6 sm:py-10 space-y-6 sm:space-y-8">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="text-xs font-medium tracking-wider text-[#D4A359]">Arquitetura de Evolução Direta</p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-[#F6F0E4]">
            Deck Builder
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#C4BDB0]">
            Toque em qualquer carta para ver atributos completos, descrição e evoluções. Apenas Estágio I, magias e relíquias ocupam espaço no deck.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 rounded-md bg-[#141A26] p-1 border border-white/8">
            {([30, 36] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  setRuleSize(sz);
                  setStatusMsg('');
                }}
                className={`min-h-[38px] rounded px-3 py-1.5 text-xs font-semibold tabular-nums ${
                  ruleSize === sz ? 'bg-[#D4A359] text-[#0B0E14]' : 'text-[#C4BDB0]'
                }`}
              >
                {sz} cartas
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-white/15 bg-[#141A26] px-3 py-2 text-xs font-medium text-[#D5CEBF] hover:border-[#D4A359]/60"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Padrão
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Card Pool with Illustrated Cards */}
        <section className="lg:col-span-8 space-y-4">
          {/* Category & Element Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="grid grid-cols-4 sm:flex items-center gap-1 rounded-lg bg-[#141A26] p-1 border border-white/8">
              {([
                { id: 'all', short: 'Todas', label: `Todas (${deckableCards.length})` },
                { id: 'creature', short: 'Criaturas', label: `Criaturas (${poolCounts.creature})` },
                { id: 'spell', short: 'Magias', label: `Magias (${poolCounts.spell})` },
                { id: 'relic', short: 'Relíquias', label: `Relíquias (${poolCounts.relic})` }
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`min-h-[40px] rounded-md px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap text-center transition-colors ${
                    category === tab.id ? 'bg-[#D4A359] text-[#0B0E14]' : 'text-[#B8B0A0] hover:text-white'
                  }`}
                >
                  <span className="sm:hidden">{tab.short}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg bg-[#141A26] p-1 border border-white/8">
              {(['all', ...ELEMENT_ORDER] as const).map((elId) => (
                <button
                  key={elId}
                  type="button"
                  onClick={() => setElement(elId)}
                  className={`min-h-[40px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    element === elId ? 'bg-[#283347] text-[#F6F0E4]' : 'text-[#A8B0BE] hover:text-white'
                  }`}
                >
                  {elId === 'all' ? 'Todos' : ELEMENTS[elId].name}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-[#9BA3B4]">
            <span>Catálogo Elegível (máx. {MAX_COPIES} cópias por carta)</span>
            <span className="font-mono tabular-nums text-[#C9C2B4]">
              {filteredCards.length} exibida{filteredCards.length === 1 ? '' : 's'}
            </span>
          </div>

          {filteredCards.length === 0 ? (
            <div className="rounded-lg border border-white/10 bg-[#111622] px-4 py-8 text-center text-sm text-[#9BA3B4]">
              Nenhuma carta elegível encontrada com os filtros atuais.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
              {filteredCards.map((card) => {
                const count = countById[card.id] ?? 0;
                const el = ELEMENTS[card.element];
                const evoCount = card.evolutions?.length ?? 0;
                return (
                  <div
                    key={card.id}
                    className={`flex flex-col rounded-xl border p-1.5 sm:p-2 transition-colors ${
                      count > 0
                        ? 'border-[#D4A359]/55 bg-[#151A24] shadow-[0_6px_18px_rgba(212,163,89,0.12)]'
                        : 'border-white/8 bg-[#101520]'
                    }`}
                  >
                    <CardView
                      card={card}
                      size="grid"
                      onClick={() => setInspectCard(card)}
                      ariaLabel={`Ver detalhes de ${card.name}`}
                    />

                    {/* Key attributes strip */}
                    <div className="mt-1.5 flex items-center justify-between gap-1 px-1 text-[10px] text-[#9BA3B4]">
                      <span className="truncate font-medium" style={{ color: el.color }}>
                        {RARITY_LABEL[card.rarity]}
                      </span>
                      <span className="truncate tabular-nums">
                        {evoCount > 0 ? `${evoCount} evol.` : card.archetypeRole ?? el.name}
                      </span>
                    </div>

                    {/* Add / Remove controls */}
                    <div className="mt-1.5 flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => removeCopy(card.id)}
                        disabled={count === 0}
                        aria-label={`Remover cópia de ${card.name}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/15 bg-[#161D2B] text-[#E6DFD2] disabled:opacity-35 hover:border-[#D4A359] active:scale-95"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <div className="flex-1 text-center font-mono text-xs font-semibold tabular-nums">
                        <span className={count === MAX_COPIES ? 'text-[#7FE0A1]' : count > 0 ? 'text-[#F4D38B]' : 'text-[#8E96A6]'}>
                          {count}
                        </span>
                        <span className="text-[#636C7F]">/{MAX_COPIES}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => addCopy(card.id)}
                        disabled={count >= MAX_COPIES || draft.length >= ruleSize}
                        aria-label={`Adicionar cópia de ${card.name}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/15 bg-[#161D2B] text-[#E6DFD2] disabled:opacity-35 hover:border-[#D4A359] active:scale-95"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Deck Summary, Illustrated Deck List & Mana Curve */}
        <aside className="lg:col-span-4 rounded-xl border border-white/10 bg-[#111622] p-4 sm:p-5 space-y-5 lg:sticky lg:top-20">
          <div className="flex items-baseline justify-between border-b border-white/10 pb-3">
            <h2 className="font-display text-lg font-semibold text-[#F6F0E4]">Resumo do Grimório</h2>
            <span className={`font-mono text-xl font-semibold tabular-nums ${draft.length === ruleSize ? 'text-[#7FE0A1]' : 'text-[#F4D38B]'}`}>
              {draft.length}/{ruleSize}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
            <div className="rounded bg-[#0D111A] p-2.5 border border-white/6">
              <div className="text-lg font-semibold text-[#F3EFE6]">{creatureCount}</div>
              <div className="font-sans text-[11px] text-[#9BA3B4]">Criaturas</div>
            </div>
            <div className="rounded bg-[#0D111A] p-2.5 border border-white/6">
              <div className="text-lg font-semibold text-[#89CDE2]">{spellCount}</div>
              <div className="font-sans text-[11px] text-[#9BA3B4]">Magias</div>
            </div>
            <div className="rounded bg-[#0D111A] p-2.5 border border-white/6">
              <div className="text-lg font-semibold text-[#E7B75F]">{relicCount}</div>
              <div className="font-sans text-[11px] text-[#9BA3B4]">Relíquias</div>
            </div>
          </div>

          {/* Illustrated Mini Deck List */}
          <div className="space-y-2 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between text-xs font-medium text-[#9BA3B4]">
              <span>Cartas no Deck</span>
              <span className="font-mono tabular-nums text-[11px]">{deckEntries.length} únicas</span>
            </div>
            <div className="max-h-[260px] overflow-y-auto space-y-1.5 pr-1">
              {deckEntries.map(({ card, count }) => {
                const el = ELEMENTS[card.element];
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setInspectCard(card)}
                    className="flex w-full items-center gap-2.5 rounded-lg border border-white/8 bg-[#0D111A] p-1.5 text-left hover:border-[#D4A359]/50 transition-colors"
                  >
                    <div className="relative h-10 w-13 shrink-0 overflow-hidden rounded border border-white/10 bg-[#141A26]">
                      {card.imagePath && (
                        <img
                          src={card.imagePath}
                          alt={card.name}
                          className="h-full w-full object-cover object-center"
                        />
                      )}
                      <span className="absolute top-0.5 left-0.5 flex h-4 w-4 items-center justify-center rounded-sm bg-[#E7B75F] font-mono text-[9px] font-bold text-[#0B0E14] tabular-nums">
                        {card.cost}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-xs font-semibold text-[#F3EFE6]">
                        {card.name}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#9BA3B4]">
                        <span style={{ color: el.color }}>{el.name}</span>
                        {card.category === 'creature' ? (
                          <span className="font-mono tabular-nums text-[#CFC8BB]">
                            {card.attack}/{card.defense}
                          </span>
                        ) : (
                          <span>{card.category === 'spell' ? 'Magia' : 'Relíquia'}</span>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 rounded bg-[#1A2232] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#F4D38B] border border-[#D4A359]/35">
                      ×{count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Energy Curve SVG (1–7) */}
          <div className="space-y-2 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between text-xs font-medium text-[#9BA3B4]">
              <span>Curva de Energia</span>
              <span className="font-mono text-[10.5px] text-[#788296]">1–7⚡</span>
            </div>
            <svg viewBox="0 0 280 110" className="w-full h-auto" role="img" aria-label="Curva de energia do deck de custo 1 a 7">
              {[1, 2, 3, 4, 5, 6, 7].map((cost, idx) => {
                const count = curveCounts[cost] ?? 0;
                const h = count > 0 ? Math.max(6, (count / maxCurve) * 56) : 3;
                const x = 10 + idx * 38;
                return (
                  <g key={cost}>
                    <rect
                      x={x}
                      y={80 - h}
                      width={28}
                      height={h}
                      rx="3"
                      fill={count > 0 ? '#D4A359' : 'rgba(255,255,255,0.12)'}
                    />
                    <text
                      x={x + 14}
                      y={73 - h}
                      textAnchor="middle"
                      fill={count > 0 ? '#F4E2B8' : '#636C7F'}
                      fontSize="10.5"
                      fontFamily="IBM Plex Mono"
                    >
                      {count}
                    </text>
                    <text x={x + 14} y="100" textAnchor="middle" fill="#9BA3B4" fontSize="10.5">
                      {cost}⚡
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="space-y-2 border-t border-white/10 pt-4">
            <label className="block text-xs font-medium text-[#9BA3B4]">Adversário Local na Arena</label>
            <div className="grid grid-cols-2 gap-1 rounded-md bg-[#0C1018] p-1 border border-white/8">
              <button
                type="button"
                onClick={() => setOpponent('control')}
                className={`min-h-[38px] rounded py-1.5 text-xs font-medium ${opponent === 'control' ? 'bg-[#283347] text-white' : 'text-[#9BA3B4]'}`}
              >
                Nympha Controle
              </button>
              <button
                type="button"
                onClick={() => setOpponent('aggro')}
                className={`min-h-[38px] rounded py-1.5 text-xs font-medium ${opponent === 'aggro' ? 'bg-[#283347] text-white' : 'text-[#9BA3B4]'}`}
              >
                Ignis Agressivo
              </button>
            </div>
          </div>

          {statusMsg && (
            <p className={`text-xs ${isValid ? 'text-[#7FE0A1]' : 'text-[#F28D85]'}`}>{statusMsg}</p>
          )}

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[44px] w-full rounded-md bg-[#D4A359] py-2.5 text-sm font-semibold text-[#0B0E14] hover:bg-[#E4B870]"
            >
              Salvar Deck
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isValid) {
                  setStatusMsg(`Complete exatamente ${ruleSize} cartas (mínimo 8 criaturas Estágio I) antes de testar na Arena.`);
                  return;
                }
                onSaveDeck(draft, ruleSize, opponent);
                onPlayWithDeck();
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md border border-white/15 bg-[#192130] py-2.5 text-sm font-medium text-[#F3EFE6] hover:border-[#D4A359]/60"
            >
              <Swords className="h-4 w-4" />
              Testar na Arena
            </button>
          </div>
        </aside>
      </div>

      {/* Card Detail Modal with Attributes, Evolution Paths & Deck Controls */}
      {inspectCard && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 sm:p-4 animate-fade-in"
          onClick={() => setInspectCard(null)}
        >
          <div
            className="w-full max-w-2xl rounded-t-3xl sm:rounded-xl border-t sm:border border-[#D4A359]/40 bg-[#111622] px-5 pt-4 pb-safe sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 rounded-full bg-white/15 mx-auto mb-3 sm:hidden" />
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="text-xs text-[#9BA3B4]">
                  <span style={{ color: ELEMENTS[inspectCard.element].color }}>
                    {ELEMENTS[inspectCard.element].name}
                  </span>
                  {' · '}
                  {RARITY_LABEL[inspectCard.rarity].toUpperCase()}
                  {inspectCard.archetypeRole ? ` · ${inspectCard.archetypeRole}` : ''}
                </div>
                <h2 className="mt-1 font-display text-2xl font-bold text-[#F6F0E4]">
                  {inspectCard.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectCard(null)}
                aria-label="Fechar detalhes da carta"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9BA3B4] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-12 gap-6 items-start">
              <div className="sm:col-span-5 flex flex-col items-center gap-3">
                <div key={inspectCard.id} className="perspective-1000 animate-spotlight-flip w-full flex justify-center">
                  <CardView
                    card={inspectCard}
                    size="detail"
                    foil
                    onClick={() => setSpotlightCard(inspectCard)}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSpotlightCard(inspectCard)}
                  className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#D4A359]/45 bg-[#182030] px-4 text-xs font-semibold text-[#F4D38B] hover:border-[#D4A359]"
                >
                  <ZoomIn className="h-4 w-4" />
                  Close-up 3D
                </button>
              </div>

              <div className="sm:col-span-7 space-y-4 text-sm pb-2">
                {/* Explicit Attribute Stats */}
                <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                  <div className="rounded-lg border border-white/10 bg-[#0D111A] p-2.5 text-center">
                    <div className="flex items-center justify-center gap-1 text-base font-semibold text-[#E7B75F]">
                      <Zap className="h-3.5 w-3.5" />
                      {inspectCard.cost}
                    </div>
                    <div className="mt-0.5 font-sans text-[10px] text-[#9BA3B4]">Custo</div>
                  </div>
                  {inspectCard.category === 'creature' ? (
                    <>
                      <div className="rounded-lg border border-white/10 bg-[#0D111A] p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1 text-base font-semibold text-[#F08D69]">
                          <Swords className="h-3.5 w-3.5" />
                          {inspectCard.attack}
                        </div>
                        <div className="mt-0.5 font-sans text-[10px] text-[#9BA3B4]">Ataque</div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-[#0D111A] p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1 text-base font-semibold text-[#89CDE2]">
                          <Shield className="h-3.5 w-3.5" />
                          {inspectCard.defense}
                        </div>
                        <div className="mt-0.5 font-sans text-[10px] text-[#9BA3B4]">Defesa</div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="rounded-lg border border-white/10 bg-[#0D111A] p-2.5 text-center">
                        <div className="font-sans text-xs font-semibold text-[#F3EFE6] pt-1">
                          {inspectCard.category === 'spell' ? 'Magia' : 'Relíquia'}
                        </div>
                        <div className="mt-0.5 font-sans text-[10px] text-[#9BA3B4]">Tipo</div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-[#0D111A] p-2.5 text-center">
                        <div className="font-sans text-xs font-semibold pt-1" style={{ color: ELEMENTS[inspectCard.element].color }}>
                          {ELEMENTS[inspectCard.element].name}
                        </div>
                        <div className="mt-0.5 font-sans text-[10px] text-[#9BA3B4]">Elemento</div>
                      </div>
                    </>
                  )}
                </div>

                <p className="leading-relaxed text-[#CFC8BB]">{inspectCard.description}</p>

                {inspectCard.talentName && (
                  <div className="rounded-lg border border-white/10 bg-[#0D111A] p-3.5">
                    <div className="text-xs font-semibold text-[#E7B75F]">
                      Talento Natural · {inspectCard.talentName}
                    </div>
                    <p className="mt-1 text-[13px] text-[#E6DFD2]">{inspectCard.talentText}</p>
                  </div>
                )}

                {inspectCard.evolutionConditionText && (
                  <div className="text-xs text-[#B4AEA2]">
                    <span className="font-semibold text-[#89CDE2]">Condição Evolutiva:</span>{' '}
                    {inspectCard.evolutionConditionText}
                  </div>
                )}

                {/* Deck Add / Remove inside Modal for eligible cards */}
                {isEligibleForDeck(inspectCard) ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-[#D4A359]/30 bg-[#141A26] p-3">
                    <div className="text-xs text-[#C4BDB0]">
                      Cópias no deck:{' '}
                      <span className="font-mono font-semibold text-[#F4D38B] tabular-nums">
                        {countById[inspectCard.id] ?? 0}/{MAX_COPIES}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => removeCopy(inspectCard.id)}
                        disabled={(countById[inspectCard.id] ?? 0) === 0}
                        className="flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-[#192232] text-[#E6DFD2] disabled:opacity-35 hover:border-[#D4A359]"
                        aria-label={`Remover cópia de ${inspectCard.name}`}
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => addCopy(inspectCard.id)}
                        disabled={(countById[inspectCard.id] ?? 0) >= MAX_COPIES || draft.length >= ruleSize}
                        className="flex h-9 items-center gap-1 rounded-md bg-[#D4A359] px-3 text-xs font-semibold text-[#0B0E14] disabled:opacity-35 hover:bg-[#E4B870]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/10 bg-[#0D111A] p-3 text-xs text-[#9BA3B4]">
                    Forma evoluída — entra automaticamente na árvore evolutiva sem ocupar espaço no deck.
                  </div>
                )}

                {inspectCard.evolutions && inspectCard.evolutions.length > 0 && (
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    <div className="text-xs font-semibold text-[#E7B75F]">Evoluções Vinculadas</div>
                    <div className="grid grid-cols-1 gap-2">
                      {inspectCard.evolutions.map((id) => {
                        const evo = CARD_MAP[id];
                        if (!evo) return null;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setInspectCard(evo)}
                            className="flex items-center gap-2.5 rounded-lg border border-[#D4A359]/30 bg-[#161D2B] p-1.5 text-left hover:border-[#D4A359] transition-colors"
                          >
                            {evo.imagePath && (
                              <img
                                src={evo.imagePath}
                                alt={evo.name}
                                className="h-10 w-14 rounded object-cover object-center shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-display text-xs font-semibold text-[#F3EFE6]">
                                {evo.name}
                              </div>
                              <div className="text-[11px] text-[#9BA3B4] font-mono tabular-nums">
                                Est. {'I'.repeat(evo.stage ?? 2)} · Custo {evo.cost} · {evo.attack}/{evo.defense}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {inspectCard.evolvesFrom && CARD_MAP[inspectCard.evolvesFrom] && (
                  <div className="border-t border-white/10 pt-3">
                    <button
                      type="button"
                      onClick={() => setInspectCard(CARD_MAP[inspectCard.evolvesFrom!])}
                      className="min-h-[40px] text-xs text-[#89CDE2] hover:underline"
                    >
                      ← Voltar para {CARD_MAP[inspectCard.evolvesFrom].name}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {spotlightCard && (
        <CardSpotlight
          card={spotlightCard}
          label={spotlightCard.stage ? `Estágio ${'I'.repeat(spotlightCard.stage)}` : undefined}
          onClose={() => setSpotlightCard(null)}
        />
      )}
    </div>
  );
}
