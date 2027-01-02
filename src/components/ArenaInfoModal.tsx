import { useMemo, useState } from 'react';
import { BookOpen, Layers, Trash2, X } from 'lucide-react';
import { CARD_MAP, HERO_ART, type CardDef } from '../data/cards';
import { resolveAssetUrl } from '../utils/assets';
import { ELEMENT_MATRIX, ELEMENT_ORDER, ELEMENTS } from '../data/elements';
import type { FilteredGameView } from '../shared/protocol';

export type ArenaInfoTab = 'deck' | 'discard' | 'rules';

interface ArenaInfoModalProps {
  initialTab: ArenaInfoTab;
  view: FilteredGameView;
  opponentLabel: string;
  onInspectCard: (card: CardDef) => void;
  onClose: () => void;
}

function groupCounts(ids: string[]): Array<{ card: CardDef; count: number }> {
  const counts: Record<string, number> = {};
  for (const id of ids) {
    counts[id] = (counts[id] ?? 0) + 1;
  }
  return Object.keys(counts)
    .map((id) => ({ card: CARD_MAP[id], count: counts[id] }))
    .filter((entry): entry is { card: CardDef; count: number } => Boolean(entry.card))
    .sort((a, b) => a.card.cost - b.card.cost || a.card.name.localeCompare(b.card.name));
}

export function ArenaInfoModal({
  initialTab,
  view,
  opponentLabel,
  onInspectCard,
  onClose
}: ArenaInfoModalProps) {
  const [tab, setTab] = useState<ArenaInfoTab>(initialTab);

  const deckEntries = useMemo(() => {
    const counts = view.me.deckRemaining ?? {};
    return Object.keys(counts)
      .map((id) => ({ card: CARD_MAP[id], count: counts[id] }))
      .filter((entry): entry is { card: CardDef; count: number } => Boolean(entry.card) && entry.count > 0)
      .sort((a, b) => a.card.cost - b.card.cost || a.card.name.localeCompare(b.card.name));
  }, [view.me.deckRemaining]);

  const myDiscard = useMemo(() => groupCounts(view.me.discard ?? []), [view.me.discard]);
  const oppDiscard = useMemo(() => groupCounts(view.opponent.discard ?? []), [view.opponent.discard]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/78 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Consulta da partida"
        className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border-t sm:border border-[#D4A359]/40 bg-[#101520] text-[#F3EFE6] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-3 pb-3 border-b border-white/10 shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-white/15 mx-auto mb-3 sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#F6F0E4]">
                Grimório & Regras
              </h2>
              <p className="mt-0.5 text-xs text-[#9BA3B4]">
                Informação da partida sem revelar a ordem de compra nem a mão inimiga.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar consulta"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9BA3B4] hover:text-white shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-[#0B0F18] p-1 border border-white/8">
            <button
              type="button"
              onClick={() => setTab('deck')}
              className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'deck' ? 'bg-[#253044] text-[#F4D38B]' : 'text-[#9BA3B4] hover:text-[#F3EFE6]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Deck ({view.me.deckCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('discard')}
              className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'discard' ? 'bg-[#253044] text-[#F4D38B]' : 'text-[#9BA3B4] hover:text-[#F3EFE6]'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Descarte ({view.me.discardCount + view.opponent.discardCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('rules')}
              className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'rules' ? 'bg-[#253044] text-[#F4D38B]' : 'text-[#9BA3B4] hover:text-[#F3EFE6]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Regras</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 pb-safe space-y-4">
          {tab === 'deck' && (
            <>
              <div className="rounded-lg border border-white/8 bg-[#0B0F18] px-3 py-2 text-xs text-[#BEB7AA]">
                Cartas ainda no seu grimório (ordenadas por custo, <strong className="text-[#F4D38B]">sem revelar a ordem de compra</strong>). As evoluções II e III ficam vinculadas fora do deck.
              </div>
              {deckEntries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-[#0C1018] py-10 px-4 text-center text-xs text-[#9BA3B4]">
                  Seu grimório está vazio. Não há dano de fadiga, mas você perderá imediatamente se ficar sem cartas no baralho, na mão e na mesa ao mesmo tempo.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {deckEntries.map(({ card, count }) => {
                    const el = ELEMENTS[card.element];
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => onInspectCard(card)}
                        className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#141A26] p-2 text-left hover:border-[#D4A359]/55 transition-colors"
                      >
                        <div className="relative h-11 w-14 shrink-0 overflow-hidden rounded border border-white/10 bg-[#0B0E14]">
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
                          <div className="truncate font-display text-xs font-semibold text-[#F6F0E4]">
                            {card.name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#9BA3B4]">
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
                        <span className="shrink-0 rounded bg-[#1E2636] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#F4D38B] border border-[#D4A359]/35">
                          ×{count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'discard' && (
            <div className="space-y-5">
              <section className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-[#E7B75F]">
                  <span>Seu Descarte</span>
                  <span className="font-mono tabular-nums text-[#9BA3B4]">{view.me.discardCount} carta{view.me.discardCount === 1 ? '' : 's'}</span>
                </div>
                {myDiscard.length === 0 ? (
                  <p className="rounded-lg border border-white/8 bg-[#0C1018] px-3 py-4 text-xs text-[#8E96A6]">
                    Nenhuma carta descartada ainda.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {myDiscard.map(({ card, count }) => (
                      <button
                        key={`me-${card.id}`}
                        type="button"
                        onClick={() => onInspectCard(card)}
                        className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#141A26] p-2 text-left hover:border-[#D4A359]/55"
                      >
                        <div className="h-10 w-12 shrink-0 overflow-hidden rounded border border-white/10 bg-[#0B0E14]">
                          {card.imagePath && (
                            <img src={card.imagePath} alt={card.name} className="h-full w-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-display text-xs font-semibold text-[#F3EFE6]">{card.name}</div>
                          <div className="text-[10.5px] text-[#9BA3B4]" style={{ color: ELEMENTS[card.element].color }}>
                            {ELEMENTS[card.element].name}
                          </div>
                        </div>
                        <span className="font-mono text-xs font-semibold text-[#CFC8BB]">×{count}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-2 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between text-xs font-semibold text-[#89CDE2]">
                  <span>Descarte de {opponentLabel}</span>
                  <span className="font-mono tabular-nums text-[#9BA3B4]">{view.opponent.discardCount} carta{view.opponent.discardCount === 1 ? '' : 's'}</span>
                </div>
                {oppDiscard.length === 0 ? (
                  <p className="rounded-lg border border-white/8 bg-[#0C1018] px-3 py-4 text-xs text-[#8E96A6]">
                    Nenhuma carta inimiga descartada ainda.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {oppDiscard.map(({ card, count }) => (
                      <button
                        key={`opp-${card.id}`}
                        type="button"
                        onClick={() => onInspectCard(card)}
                        className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#141A26] p-2 text-left hover:border-[#89CDE2]/55"
                      >
                        <div className="h-10 w-12 shrink-0 overflow-hidden rounded border border-white/10 bg-[#0B0E14]">
                          {card.imagePath && (
                            <img src={card.imagePath} alt={card.name} className="h-full w-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-display text-xs font-semibold text-[#F3EFE6]">{card.name}</div>
                          <div className="text-[10.5px] text-[#9BA3B4]" style={{ color: ELEMENTS[card.element].color }}>
                            {ELEMENTS[card.element].name}
                          </div>
                        </div>
                        <span className="font-mono text-xs font-semibold text-[#CFC8BB]">×{count}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === 'rules' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-white/10 bg-[#141A26] p-3 space-y-1">
                  <div className="font-semibold text-[#F4D38B]">Ataque, Defesa & Núcleo</div>
                  <p className="text-[#CFC8BB] leading-relaxed">
                    Cada turno alterna <strong>quem ataca</strong> e <strong>quem defende</strong>: no seu turno de ataque você não sofre dano das defensoras, e vice-versa. Defensoras em campo protegem o Núcleo — o golpe só atinge a <strong>Vida do Núcleo (30 HP)</strong> quando não houver inimigas em pé.
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#141A26] p-3 space-y-1">
                  <div className="font-semibold text-[#F4D38B]">1º Turno & Energia</div>
                  <p className="text-[#CFC8BB] leading-relaxed">
                    O lado defensor inicia o 1º turno já com 1 criatura posicionada para defesa (usando parte da energia inicial), garantindo duelo justo sem dano gratuito ao Núcleo nem energia acumulada. Energia sobe até 10 por turno.
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#141A26] p-3 space-y-1">
                  <div className="font-semibold text-[#F4D38B]">Mão de {view.handSize} Cartas & Descarte/Troca</div>
                  <p className="text-[#CFC8BB] leading-relaxed">
                    No início de cada turno sua mão é completada até <strong>{view.handSize} cartas</strong>. Uma vez por turno você pode <strong>Trocar (Grátis)</strong> por 1 carta aleatória na hora (sem poder descartá-la neste turno), ou <strong>Descartar (+custo⚡)</strong> para recuperar o custo em energia e escolher 1 entre 3 cartas do grimório para sacar na próxima rodada.
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#141A26] p-3 space-y-1">
                  <div className="font-semibold text-[#F4D38B]">Evolução Direta, Relíquias & Silêncio</div>
                  <p className="text-[#CFC8BB] leading-relaxed">
                    Estágios II (5⚡) e III (7⚡) ficam fora do deck e evoluem após 1 turno em campo, preservando dano e até <strong>2 relíquias por criatura</strong> (Âncoras de Memória). Se um Desperto ficar sem cartas no grimório, na mão e na mesa ao mesmo tempo, o Silêncio vence imediatamente.
                  </p>
                </div>
                <div className="sm:col-span-2 flex items-center gap-3 rounded-xl border border-[#D4A359]/30 bg-[#141A26] p-3">
                  <img
                    src={resolveAssetUrl(HERO_ART.cardBack)}
                    alt="Verso das cartas ARCANA"
                    className="h-14 w-20 shrink-0 rounded-md border border-[#D4A359]/50 object-cover object-center"
                  />
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold text-[#F4D38B]">Cartas Ocultas (Efeito Surpresa)</div>
                    <p className="text-[#CFC8BB] leading-relaxed">
                      Toda criatura recém-posicionada entra virada para baixo para o oponente, mantendo identidade, atributos e passivas ocultos. Ela só é revelada no exato momento em que ataca, defende um golpe, sofre magia ou evolui.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#E6DFD2]">Matriz Elemental (+1 / 0 / -1)</span>
                  <span className="text-[10.5px] text-[#9BA3B4]">Linha ataca · Coluna defende</span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#0B0F18]">
                  <table className="w-full min-w-[400px] border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-white/10">
                        <th className="p-2 text-left text-[#8E96A6]">Atq / Def</th>
                        {ELEMENT_ORDER.map((defId) => (
                          <th key={defId} className="p-2 text-center font-semibold" style={{ color: ELEMENTS[defId].color }}>
                            {ELEMENTS[defId].name.slice(0, 3)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ELEMENT_ORDER.map((atkId) => (
                        <tr key={atkId} className="border-b border-white/6 last:border-b-0">
                          <th className="p-2 text-left font-semibold" style={{ color: ELEMENTS[atkId].color }}>
                            {ELEMENTS[atkId].name}
                          </th>
                          {ELEMENT_ORDER.map((defId) => {
                            const mod = ELEMENT_MATRIX[atkId][defId].modifier;
                            return (
                              <td
                                key={defId}
                                className={`p-2 text-center font-mono font-semibold tabular-nums ${
                                  mod > 0
                                    ? 'text-[#7FE0A1] bg-[#132C1E]/60'
                                    : mod < 0
                                      ? 'text-[#F28D85] bg-[#2C1514]/60'
                                      : 'text-[#6E778B]'
                                }`}
                              >
                                {mod > 0 ? '+1' : mod}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-[#9BA3B4]">
                  Todos os 6 Acordes estão ativos (72 cartas: 54 criaturas, 9 magias e 9 relíquias): <span className="text-[#E05230]">Fogo</span>, <span className="text-[#3A9BBF]">Água</span>, <span className="text-[#C8B08A]">Terra</span>, <span className="text-[#9BE3FF]">Ar</span>, <span className="text-[#7CE88F]">Natureza</span> e <span className="text-[#C99BFF]">Arcano</span>.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
