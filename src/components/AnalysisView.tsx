import { useState } from 'react';
import {
  ELEMENT_MATRIX,
  ELEMENT_ORDER,
  ELEMENTS,
  getElementBalanceStats,
  type ElementId
} from '../data/elements';
import { COMBAT_EXAMPLES, EVOLUTION_FAQ, GDD_CRITIQUES } from '../data/gddAnalysis';

export function AnalysisView() {
  const [selectedCell, setSelectedCell] = useState<{ atk: ElementId; def: ElementId }>({
    atk: 'water',
    def: 'fire'
  });
  const [severityFilter, setSeverityFilter] = useState<'all' | 'alta' | 'media' | 'oportunidade'>('all');

  const filteredCritiques = GDD_CRITIQUES.filter(
    (c) => severityFilter === 'all' || c.severity === severityFilter
  );

  const cellInfo = ELEMENT_MATRIX[selectedCell.atk][selectedCell.def];

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-6 sm:px-6 sm:py-10 space-y-12 sm:space-y-16">
      {/* Intro */}
      <section className="border-b border-white/10 pb-8">
        <p className="text-xs font-medium tracking-wider text-[#D4A359]">Documento Mestre · Revisão Crítica</p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F6F0E4] text-balance">
          Análise Crítica do GDD 0.1
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[#C4BDB0]">
          Cada ponto abaixo distingue decisões provisórias de hipóteses não testadas, estruturado em cinco etapas: problema identificado, risco, alternativas possíveis, solução recomendada e plano de validação experimental.
        </p>
      </section>

      {/* 1. Asymmetric 6-Element Matrix */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#F6F0E4]">
              Matriz Elemental Assimétrica
            </h2>
            <p className="mt-1 text-sm text-[#BEB7AA]">
              Modificadores aditivos (+1 vantagem · 0 neutro · -1 resistência, dano mínimo 1). Clique em qualquer célula para ler a justificativa tática.
            </p>
          </div>
          <div className="text-xs text-[#9BA3B4]">
            Linha = Atacante · Coluna = Defensor
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 overflow-x-auto rounded-lg border border-white/10 bg-[#111622]">
            <table className="w-full min-w-[520px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-[#0D111A]">
                  <th className="p-3 text-left font-medium text-[#9BA3B4]">Atq ↓ / Def →</th>
                  {ELEMENT_ORDER.map((defId) => (
                    <th key={defId} className="p-3 text-center font-semibold" style={{ color: ELEMENTS[defId].color }}>
                      {ELEMENTS[defId].name}
                    </th>
                  ))}
                  <th className="p-3 text-center font-medium text-[#9BA3B4]">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {ELEMENT_ORDER.map((atkId) => {
                  const balance = getElementBalanceStats(atkId);
                  return (
                    <tr key={atkId} className="border-b border-white/6 last:border-b-0">
                      <th className="p-3 text-left font-semibold bg-[#0D111A]/60" style={{ color: ELEMENTS[atkId].color }}>
                        {ELEMENTS[atkId].name}
                      </th>
                      {ELEMENT_ORDER.map((defId) => {
                        const cell = ELEMENT_MATRIX[atkId][defId];
                        const isSelected = selectedCell.atk === atkId && selectedCell.def === defId;
                        const bgClass =
                          cell.modifier > 0
                            ? 'bg-[#132C1E] text-[#7FE0A1]'
                            : cell.modifier < 0
                              ? 'bg-[#2C1514] text-[#F28D85]'
                              : 'bg-transparent text-[#8E96A6]';
                        return (
                          <td key={defId} className="p-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => setSelectedCell({ atk: atkId, def: defId })}
                              className={`w-full rounded py-2 font-mono text-sm font-semibold tabular-nums transition-colors ${bgClass} ${
                                isSelected ? 'ring-2 ring-[#E7B75F]' : 'hover:ring-1 hover:ring-white/25'
                              }`}
                              aria-label={`${ELEMENTS[atkId].name} atacando ${ELEMENTS[defId].name}: ${cell.modifier > 0 ? '+1' : cell.modifier}`}
                            >
                              {cell.modifier > 0 ? '+1' : cell.modifier}
                            </button>
                          </td>
                        );
                      })}
                      <td className="p-3 text-center font-mono font-semibold tabular-nums text-[#E6DFD2]">
                        {balance.netIndex > 0 ? `+${balance.netIndex}` : balance.netIndex}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-4 rounded-lg border border-white/10 bg-[#111622] p-5 space-y-3">
            <div className="text-xs text-[#9BA3B4]">Interação selecionada</div>
            <div className="font-display text-lg font-bold text-[#F6F0E4]">
              <span style={{ color: ELEMENTS[selectedCell.atk].color }}>{ELEMENTS[selectedCell.atk].name}</span>
              {' → '}
              <span style={{ color: ELEMENTS[selectedCell.def].color }}>{ELEMENTS[selectedCell.def].name}</span>
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-[#F4D38B]">
              {cellInfo.modifier > 0 ? '+1 dano' : cellInfo.modifier < 0 ? '-1 dano' : '0 neutro'}
            </div>
            <p className="text-sm leading-relaxed text-[#CFC8BB]">{cellInfo.reason}</p>
            <div className="border-t border-white/10 pt-3 text-xs leading-relaxed text-[#9BA3B4]">
              <strong className="text-[#E6DFD2]">{ELEMENTS[selectedCell.atk].name}:</strong>{' '}
              {ELEMENTS[selectedCell.atk].identity}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Critical Findings (5-Part Rubric) */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#F6F0E4]">
              Diagnóstico de Contradições, Riscos e Soluções
            </h2>
            <p className="mt-1 text-sm text-[#BEB7AA]">
              Oito pontos estruturais avaliados antes de escalar a produção de cartas.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[#141A26] p-1 border border-white/8">
            {([
              { id: 'all', label: 'Todos (8)' },
              { id: 'alta', label: 'Alta' },
              { id: 'media', label: 'Média' },
              { id: 'oportunidade', label: 'Escopo' }
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSeverityFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  severityFilter === tab.id
                    ? 'bg-[#D4A359] text-[#0B0E14]'
                    : 'text-[#B8B0A0] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredCritiques.map((item, idx) => (
            <article
              key={item.id}
              className="rounded-lg border border-white/10 bg-[#111622] p-6 space-y-4"
            >
              <div>
                <div className="text-xs text-[#9BA3B4]">
                  {item.section} · Prioridade {item.severity === 'alta' ? 'Alta' : item.severity === 'media' ? 'Média' : 'Oportunidade'}
                </div>
                <h3 className="mt-1.5 font-display text-lg font-semibold leading-snug text-[#F6F0E4]">
                  0{idx + 1}. {item.title}
                </h3>
              </div>

              <dl className="space-y-3 text-[13px] leading-relaxed">
                <div>
                  <dt className="font-semibold text-[#E7B75F]">1. Problema identificado</dt>
                  <dd className="mt-0.5 text-[#CFC8BB]">{item.problem}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#E7B75F]">2. Por que representa risco</dt>
                  <dd className="mt-0.5 text-[#CFC8BB]">{item.risk}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#E7B75F]">3. Alternativas possíveis</dt>
                  <dd className="mt-0.5 text-[#C4BDB0]">
                    {item.alternatives.map((alt, i) => (
                      <div key={i}>{alt}</div>
                    ))}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#7FE0A1]">4. Solução recomendada</dt>
                  <dd className="mt-0.5 text-[#E6DFD2]">{item.recommendedSolution}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#89CDE2]">5. Validação experimental</dt>
                  <dd className="mt-0.5 text-[#CFC8BB]">{item.validationPlan}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      {/* 3. Mandatory 10 Evolution Questions */}
      <section className="space-y-5">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#F6F0E4]">
            Regras Consistentes de Evolução (§6.5)
          </h2>
          <p className="mt-1 text-sm text-[#BEB7AA]">
            Respostas diretas para todas as 10 perguntas obrigatórias, já codificadas no motor do protótipo.
          </p>
        </div>

        <div className="divide-y divide-white/8 rounded-lg border border-white/10 bg-[#111622]">
          {EVOLUTION_FAQ.map((faq) => (
            <div key={faq.question} className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 sm:px-6">
              <div className="md:col-span-5 text-sm font-medium text-[#F3EFE6]">{faq.question}</div>
              <div className="md:col-span-3 text-sm font-semibold text-[#E7B75F]">{faq.rule}</div>
              <div className="md:col-span-4 text-[13px] leading-relaxed text-[#B4AEA2]">{faq.example}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Combat Examples */}
      <section className="space-y-5">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#F6F0E4]">
            Exemplos Resolvidos de Combate (§11)
          </h2>
          <p className="mt-1 text-sm text-[#BEB7AA]">
            Casos de referência que orientaram os testes automatizados do motor de regras.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {COMBAT_EXAMPLES.map((ex) => (
            <div key={ex.title} className="rounded-lg border border-white/10 bg-[#111622] p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#F6F0E4]">{ex.title}</h3>
              <div className="text-xs text-[#9BA3B4] space-y-1">
                <div>{ex.attacker}</div>
                <div>vs. {ex.defender}</div>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-[13px] text-[#CFC8BB]">
                {ex.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              <div className="border-t border-white/10 pt-2.5 text-[13px] font-medium text-[#89CDE2]">
                {ex.outcome}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. Open Design & Lore Decisions */}
      <section className="space-y-5 border-t border-white/10 pt-10">
        <div>
          <p className="text-xs font-medium tracking-wider text-[#D4A359]">Checklist de Fechamento</p>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#F6F0E4]">
            Pontos em Aberto (Decisões Pendentes)
          </h2>
          <p className="mt-1 text-sm text-[#BEB7AA]">
            O que já está funcionando vs. o que ainda precisa ser definido para a versão final do ARCANA.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div className="rounded-lg border border-[#7FE0A1]/25 bg-[#111622] p-5 space-y-2">
            <h3 className="font-display text-base font-semibold text-[#7FE0A1]">Lore Consolidada · Matriz Partida</h3>
            <p className="text-[13px] leading-relaxed text-[#CFC8BB]">
              Cânone aprovado (<em>Os Acordes da Matriz Partida</em>): o <strong>Núcleo (30 Elos)</strong> é um fragmento da Matriz Una; criaturas são <strong>Ecos</strong> dos 6 Acordes que ascendem de oitava ao evoluir; e a derrota por esgotamento total representa o <strong>Silêncio Cinzento</strong>.
            </p>
          </div>
          <div className="rounded-lg border border-[#7FE0A1]/25 bg-[#111622] p-5 space-y-2">
            <h3 className="font-display text-base font-semibold text-[#7FE0A1]">Todos os 6 Elementos Ativos (72 Cartas)</h3>
            <p className="text-[13px] leading-relaxed text-[#CFC8BB]">
              A matriz 6×6 equilibrada (saldo 0 em todos os elementos) sustenta <strong>54 criaturas</strong>, <strong>9 magias</strong> e <strong>9 relíquias</strong> — agora com suporte dedicado também para Terra, Ar e Natureza.
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#111622] p-5 space-y-2">
            <h3 className="font-display text-base font-semibold text-[#F4D38B]">Regras Avançadas & Competitivo</h3>
            <p className="text-[13px] leading-relaxed text-[#CFC8BB]">
              <strong>Limite de 2 relíquias por criatura</strong> já está ativo no motor e no online 1v1. Próximas etapas planejadas: mulligan parcial no Turno 1, selos reativos automáticos e ranqueada em ciclos de 30 dias.
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#111622] p-5 space-y-2">
            <h3 className="font-display text-base font-semibold text-[#F4D38B]">Vídeos, Áudio & Economia</h3>
            <p className="text-[13px] leading-relaxed text-[#CFC8BB]">
              Catálogo atual conta com <strong>29 vídeos de ação</strong> e <strong>16 de evolução</strong> ativos (com mapeamento preparado para as 7 transições ramificadas reais por linhagem). Os vídeos faltantes e revisões estão em produção.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
