import { useMemo, useState } from 'react';
import { Play, Sparkles, X, ZoomIn } from 'lucide-react';
import { CARD_CATALOG, CARD_MAP, type CardCategory, type CardDef } from '../data/cards';
import { ELEMENT_ORDER, ELEMENTS, type ElementId } from '../data/elements';
import { getLineageEvolutionVideos } from '../game/evolutionVideo';
import { CardSpotlight } from './CardSpotlight';
import { CardView } from './CardView';
import { EvolutionVideoModal } from './EvolutionVideoModal';

interface EncyclopediaViewProps {
  discoveredIds: string[];
  onUnlockAll: () => void;
}

export function EncyclopediaView({ discoveredIds, onUnlockAll }: EncyclopediaViewProps) {
  const [category, setCategory] = useState<'all' | CardCategory>('all');
  const [element, setElement] = useState<'all' | ElementId>('all');
  const [selected, setSelected] = useState<CardDef | null>(null);
  const [spotlight, setSpotlight] = useState<CardDef | null>(null);
  const [evoModalIdx, setEvoModalIdx] = useState<number | null>(null);

  const selectedLineageEvoVideos = useMemo(
    () => (selected?.lineage ? getLineageEvolutionVideos(selected.lineage, CARD_MAP) : []),
    [selected]
  );

  const selectedEvoIndex = useMemo(() => {
    if (!selected || selectedLineageEvoVideos.length === 0) return -1;
    return selectedLineageEvoVideos.findIndex((spec) => spec.toCard.id === selected.id);
  }, [selected, selectedLineageEvoVideos]);

  const filtered = useMemo(
    () =>
      CARD_CATALOG.filter((c) => {
        if (category !== 'all' && c.category !== category) return false;
        if (element !== 'all' && c.element !== element) return false;
        return true;
      }),
    [category, element]
  );

  const discoveredSet = useMemo(() => new Set(discoveredIds), [discoveredIds]);

  const totalCards = CARD_CATALOG.length;
  const totalCreatures = useMemo(() => CARD_CATALOG.filter((c) => c.category === 'creature').length, []);
  const totalSpells = useMemo(() => CARD_CATALOG.filter((c) => c.category === 'spell').length, []);
  const totalRelics = useMemo(() => CARD_CATALOG.filter((c) => c.category === 'relic').length, []);

  return (
    <div className="mx-auto max-w-[1160px] px-4 sm:px-6 py-8 sm:py-10 space-y-6 sm:space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="text-xs font-medium tracking-wider text-[#D4A359]">Coleção Completa · {totalCards} Cartas · 6 Elementos</p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-[#F6F0E4]">
            Enciclopédia de Arcanos
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#C4BDB0]">
            Descobertas registradas durante seus duelos na Arena:{' '}
            <span className="font-mono text-[#F4D38B] tabular-nums">{discoveredIds.length}/{totalCards}</span>.
            {' '}As evoluções desconhecidas mostram apenas sua existência até serem ativadas em combate.
          </p>
        </div>
        {discoveredIds.length < totalCards && (
          <button
            type="button"
            onClick={onUnlockAll}
            className="min-h-[40px] rounded-md border border-[#D4A359]/45 bg-[#161C28] px-4 py-2 text-xs font-semibold text-[#F4D38B] hover:border-[#D4A359] whitespace-nowrap shrink-0"
          >
            Revelar Catálogo Completo
          </button>
        )}
      </section>

      {/* Filters */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-4 sm:flex items-center gap-1 rounded-lg bg-[#141A26] p-1 border border-white/8">
          {([
            { id: 'all', short: 'Todas', label: `Todas (${totalCards})` },
            { id: 'creature', short: 'Criaturas', label: `Criaturas (${totalCreatures})` },
            { id: 'spell', short: 'Magias', label: `Magias (${totalSpells})` },
            { id: 'relic', short: 'Relíquias', label: `Relíquias (${totalRelics})` }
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
      </section>

      {/* Card Grid */}
      <section className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-5">
        {filtered.map((card) => {
          const isDiscovered = discoveredSet.has(card.id);
          return (
            <div key={card.id} className="flex flex-col items-stretch gap-1.5 min-w-0">
              <div className={isDiscovered ? '' : 'saturate-[0.35] opacity-80'}>
                <CardView card={card} size="grid" onClick={() => setSelected(card)} />
              </div>
              <div className="text-[11px] text-[#9BA3B4] text-center truncate">
                {card.stage ? `Estágio ${'I'.repeat(card.stage)}` : card.category === 'spell' ? 'Magia' : 'Relíquia'}
                {' · '}
                {isDiscovered ? (
                  <span className="text-[#7FE0A1]">Descoberta</span>
                ) : (
                  <span className="text-[#8E96A6]">Registrada</span>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Detail Modal with Evolution Tree & 3D Flip Preview */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 sm:p-4 animate-fade-in"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-2xl rounded-t-3xl sm:rounded-xl border-t sm:border border-[#D4A359]/40 bg-[#111622] px-5 pt-4 pb-safe sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 rounded-full bg-white/15 mx-auto mb-3 sm:hidden" />
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="text-xs text-[#9BA3B4]">
                  {ELEMENTS[selected.element].name} · {selected.rarity.toUpperCase()}
                  {selected.archetypeRole ? ` · ${selected.archetypeRole}` : ''}
                </div>
                <h2 className="mt-1 font-display text-2xl font-bold text-[#F6F0E4]">{selected.name}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Fechar ficha da carta"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9BA3B4] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-12 gap-6 items-start">
              <div className="sm:col-span-5 flex flex-col items-center gap-3">
                <div key={selected.id} className="perspective-1000 animate-spotlight-flip w-full flex justify-center">
                  <CardView card={selected} size="detail" foil onClick={() => setSpotlight(selected)} />
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSpotlight(selected)}
                    className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#D4A359]/45 bg-[#182030] px-4 text-xs font-semibold text-[#F4D38B] hover:border-[#D4A359]"
                  >
                    <ZoomIn className="h-4 w-4" />
                    Close-up 3D
                  </button>
                  {selectedLineageEvoVideos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setEvoModalIdx(selectedEvoIndex >= 0 ? selectedEvoIndex : 0)}
                      className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#9B78E8]/60 bg-[#201836] px-4 text-xs font-semibold text-[#DECFFF] hover:border-[#C2A8FF]"
                    >
                      <Sparkles className="h-4 w-4 text-[#F4C86A]" />
                      {selectedEvoIndex >= 0
                        ? 'Ver Evolução'
                        : `Evoluções (${selectedLineageEvoVideos.length})`}
                    </button>
                  )}
                </div>
              </div>
              <div className="sm:col-span-7 space-y-4 text-sm pb-2">
                <p className="leading-relaxed text-[#CFC8BB]">{selected.description}</p>

                {selected.talentName && (
                  <div className="rounded-lg border border-white/10 bg-[#0D111A] p-4">
                    <div className="text-xs font-semibold text-[#E7B75F]">Talento Natural · {selected.talentName}</div>
                    <p className="mt-1 text-[13px] text-[#E6DFD2]">{selected.talentText}</p>
                  </div>
                )}

                {selected.evolutionConditionText && (
                  <div className="text-xs text-[#B4AEA2]">
                    <span className="font-semibold text-[#89CDE2]">Condição Evolutiva:</span>{' '}
                    {selected.evolutionConditionText}
                  </div>
                )}

                {selected.evolutions && selected.evolutions.length > 0 && (
                  <div className="space-y-2 border-t border-white/10 pt-4">
                    <div className="text-xs font-semibold text-[#E7B75F]">Caminhos Evolutivos Disponíveis</div>
                    <div className="flex flex-wrap gap-2">
                      {selected.evolutions.map((id) => {
                        const evo = CARD_MAP[id];
                        if (!evo) return null;
                        let evoVideoIdx = selectedLineageEvoVideos.findIndex(
                          (s) => s.toCard.id === evo.id && s.fromCard?.id === selected.id
                        );
                        if (evoVideoIdx < 0) {
                          evoVideoIdx = selectedLineageEvoVideos.findIndex((s) => s.toCard.id === evo.id);
                        }
                        return (
                          <div key={id} className="inline-flex items-stretch overflow-hidden rounded-md border border-[#D4A359]/35 bg-[#161D2B]">
                            <button
                              type="button"
                              onClick={() => setSelected(evo)}
                              className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-[#F3EFE6] hover:bg-white/5"
                            >
                              {evo.name} (Est. {'I'.repeat(evo.stage ?? 2)} · Custo {evo.cost})
                            </button>
                            {evoVideoIdx >= 0 && (
                              <button
                                type="button"
                                onClick={() => setEvoModalIdx(evoVideoIdx)}
                                aria-label={`Assistir evolução para ${evo.name}`}
                                title="Assistir animação de evolução"
                                className="flex items-center justify-center border-l border-[#D4A359]/30 bg-[#241B0D] px-2.5 text-[#F4D38B] hover:bg-[#332612]"
                              >
                                <Play className="h-3.5 w-3.5 fill-current" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selected.evolvesFrom && CARD_MAP[selected.evolvesFrom] && (
                  <div className="border-t border-white/10 pt-3">
                    <button
                      type="button"
                      onClick={() => setSelected(CARD_MAP[selected.evolvesFrom!])}
                      className="min-h-[40px] text-xs text-[#89CDE2] hover:underline"
                    >
                      ← Ver forma anterior: {CARD_MAP[selected.evolvesFrom].name}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {spotlight && (
        <CardSpotlight
          card={spotlight}
          label={spotlight.stage ? `Estágio ${'I'.repeat(spotlight.stage)}` : undefined}
          onClose={() => setSpotlight(null)}
        />
      )}

      {evoModalIdx !== null && selectedLineageEvoVideos.length > 0 && (
        <EvolutionVideoModal
          specs={selectedLineageEvoVideos}
          initialIndex={evoModalIdx}
          onClose={() => setEvoModalIdx(null)}
        />
      )}
    </div>
  );
}
