import { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import {
  runBalanceSimulation,
  type EnergyModel,
  type EvolutionMode,
  type SimulationResult
} from '../game/simulator';

interface ComparisonRow {
  label: string;
  tag: string;
  result: SimulationResult;
}

export function SimulatorView() {
  const [deckSize, setDeckSize] = useState<30 | 36>(30);
  const [energyModel, setEnergyModel] = useState<EnergyModel>('auto');
  const [boardSlots, setBoardSlots] = useState<2 | 3 | 4>(3);
  const [evolutionMode, setEvolutionMode] = useState<EvolutionMode>('direct');
  const [iterations, setIterations] = useState<number>(600);
  const [seed, setSeed] = useState<number>(42026);

  const activeResult = useMemo(
    () => runBalanceSimulation({ deckSize, energyModel, boardSlots, evolutionMode, iterations, seed }),
    [deckSize, energyModel, boardSlots, evolutionMode, iterations, seed]
  );

  // Side-by-side preset benchmarks answering GDD §§ 7.5, 8, 9, 10
  const benchmarks: ComparisonRow[] = useMemo(() => [
    {
      label: 'Recomendado: 30 · Auto · 3 slots · Direta',
      tag: 'Base',
      result: runBalanceSimulation({ deckSize: 30, energyModel: 'auto', boardSlots: 3, evolutionMode: 'direct', iterations: 400, seed })
    },
    {
      label: '36 cartas · Auto · 3 slots · Direta',
      tag: 'Deck',
      result: runBalanceSimulation({ deckSize: 36, energyModel: 'auto', boardSlots: 3, evolutionMode: 'direct', iterations: 400, seed })
    },
    {
      label: '30 cartas · Cartas de Energia · 3 slots · Direta',
      tag: 'Energia B',
      result: runBalanceSimulation({ deckSize: 30, energyModel: 'cards', boardSlots: 3, evolutionMode: 'direct', iterations: 400, seed })
    },
    {
      label: '30 cartas · Híbrida · 3 slots · Direta',
      tag: 'Energia C',
      result: runBalanceSimulation({ deckSize: 30, energyModel: 'hybrid', boardSlots: 3, evolutionMode: 'direct', iterations: 400, seed })
    },
    {
      label: '30 cartas · Auto · 3 slots · Carta na mão',
      tag: 'Evolução',
      result: runBalanceSimulation({ deckSize: 30, energyModel: 'auto', boardSlots: 3, evolutionMode: 'hand_card', iterations: 400, seed })
    },
    {
      label: '30 cartas · Auto · 2 slots · Direta',
      tag: 'Mesa',
      result: runBalanceSimulation({ deckSize: 30, energyModel: 'auto', boardSlots: 2, evolutionMode: 'direct', iterations: 400, seed })
    },
    {
      label: '30 cartas · Auto · 4 slots · Direta',
      tag: 'Mesa',
      result: runBalanceSimulation({ deckSize: 30, energyModel: 'auto', boardSlots: 4, evolutionMode: 'direct', iterations: 400, seed })
    }
  ], [seed]);

  const maxCurve = Math.max(1, ...activeResult.openingCurveHistogram);

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-6 sm:px-6 sm:py-10 space-y-8 sm:space-y-12">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-8">
        <div>
          <p className="text-xs font-medium tracking-wider text-[#D4A359]">Simulação Monte Carlo Determinística</p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-[#F6F0E4]">
            Simulador de Balanceamento
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-[#C4BDB0]">
            Teste experimentalmente as hipóteses do GDD 0.1 — tamanho de deck (30 vs. 36), modelos de energia (A/B/C), quantidade de posições (2/3/4) e modo de evolução (Direta vs. Carta na mão).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSeed((s) => s + 17)}
          className="inline-flex items-center gap-2 rounded-md bg-[#D4A359] px-5 py-2.5 text-sm font-semibold text-[#0B0E14] hover:bg-[#E4B870] whitespace-nowrap shrink-0"
        >
          <Play className="h-4 w-4" />
          Executar Nova Amostra
        </button>
      </section>

      {/* Parameter Controls */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 rounded-lg border border-white/10 bg-[#111622] p-5">
        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#B8B0A0]">Tamanho do Deck (§8)</label>
          <div className="grid grid-cols-2 gap-1 rounded-md bg-[#0C1018] p-1 border border-white/8">
            {([30, 36] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setDeckSize(sz)}
                className={`rounded py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                  deckSize === sz ? 'bg-[#D4A359] text-[#0B0E14]' : 'text-[#C4BDB0] hover:text-white'
                }`}
              >
                {sz} cartas
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#B8B0A0]">Modelo de Energia (§9)</label>
          <div className="grid grid-cols-3 gap-1 rounded-md bg-[#0C1018] p-1 border border-white/8">
            {([
              { id: 'auto', label: 'Auto' },
              { id: 'cards', label: 'Cartas' },
              { id: 'hybrid', label: 'Híbrida' }
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setEnergyModel(m.id)}
                className={`rounded py-1.5 text-xs font-semibold transition-colors ${
                  energyModel === m.id ? 'bg-[#D4A359] text-[#0B0E14]' : 'text-[#C4BDB0] hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#B8B0A0]">Posições de Campo (§10)</label>
          <div className="grid grid-cols-3 gap-1 rounded-md bg-[#0C1018] p-1 border border-white/8">
            {([2, 3, 4] as const).map((sl) => (
              <button
                key={sl}
                type="button"
                onClick={() => setBoardSlots(sl)}
                className={`rounded py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                  boardSlots === sl ? 'bg-[#D4A359] text-[#0B0E14]' : 'text-[#C4BDB0] hover:text-white'
                }`}
              >
                {sl} slots
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#B8B0A0]">Evolução (§7.5)</label>
          <div className="grid grid-cols-2 gap-1 rounded-md bg-[#0C1018] p-1 border border-white/8">
            {([
              { id: 'direct', label: 'Direta' },
              { id: 'hand_card', label: 'Na Mão' }
            ] as const).map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => setEvolutionMode(ev.id)}
                className={`rounded py-1.5 text-xs font-semibold transition-colors ${
                  evolutionMode === ev.id ? 'bg-[#D4A359] text-[#0B0E14]' : 'text-[#C4BDB0] hover:text-white'
                }`}
              >
                {ev.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Active KPI Strip */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-lg border border-white/10 bg-[#111622] p-5">
          <div className="text-xs text-[#9BA3B4]">Duração Média</div>
          <div className="mt-1 font-mono text-3xl font-semibold tabular-nums text-[#F6F0E4]">
            {activeResult.avgTurns}
          </div>
          <div className="mt-1 text-xs text-[#8E96A6]">turnos por partida</div>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#111622] p-5">
          <div className="text-xs text-[#9BA3B4]">Consistência Evolutiva</div>
          <div className="mt-1 font-mono text-3xl font-semibold tabular-nums text-[#7FE0A1]">
            {activeResult.evolutionConsistency}%
          </div>
          <div className="mt-1 text-xs text-[#8E96A6]">Est. II+ até o turno 5</div>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#111622] p-5">
          <div className="text-xs text-[#9BA3B4]">Taxa de Mão Travada</div>
          <div className={`mt-1 font-mono text-3xl font-semibold tabular-nums ${
            activeResult.deadHandRate <= 5
              ? 'text-[#7FE0A1]'
              : activeResult.deadHandRate <= 15
                ? 'text-[#F4D38B]'
                : 'text-[#F28D85]'
          }`}>
            {activeResult.deadHandRate}%
          </div>
          <div className="mt-1 text-xs text-[#8E96A6]">sem jogada no turno 1–2</div>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#111622] p-5">
          <div className="text-xs text-[#9BA3B4]">Decisões Relevantes</div>
          <div className="mt-1 font-mono text-3xl font-semibold tabular-nums text-[#F4D38B]">
            {activeResult.avgDecisionsPerGame}
          </div>
          <div className="mt-1 text-xs text-[#8E96A6]">escolhas / partida</div>
        </div>
      </section>

      {/* Playable Curve Chart + Insights */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-lg border border-white/10 bg-[#111622] p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="font-display text-lg font-semibold text-[#F6F0E4]">
              Cartas Jogáveis por Turno (Curva 1–6)
            </h2>
            <select
              value={iterations}
              onChange={(e) => setIterations(Number(e.target.value))}
              aria-label="Número de iterações da simulação"
              className="rounded border border-white/15 bg-[#0C1018] px-2.5 py-1 text-xs font-mono text-[#E6DFD2]"
            >
              <option value={300}>300 jogos</option>
              <option value={600}>600 jogos</option>
              <option value={1200}>1200 jogos</option>
            </select>
          </div>

          <svg viewBox="0 0 420 190" className="w-full h-auto" role="img" aria-label="Gráfico de cartas jogáveis por turno">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = 150 - t * 125;
              return (
                <g key={t}>
                  <line x1="36" y1={y} x2="404" y2={y} stroke="#ffffff" strokeOpacity="0.08" strokeDasharray="3 3" />
                  <text x="28" y={y + 4} textAnchor="end" fill="#8E96A6" fontSize="10" fontFamily="IBM Plex Mono">
                    {(maxCurve * t).toFixed(1)}
                  </text>
                </g>
              );
            })}
            {activeResult.openingCurveHistogram.map((val, i) => {
              const barW = 38;
              const gap = 22;
              const x = 52 + i * (barW + gap);
              const h = (val / maxCurve) * 125;
              const y = 150 - h;
              return (
                <g key={i}>
                  <rect x={x} y={y} width={barW} height={Math.max(4, h)} rx="3" fill="#D4A359" fillOpacity="0.88" />
                  <text x={x + barW / 2} y={y - 6} textAnchor="middle" fill="#F4E2B8" fontSize="11" fontFamily="IBM Plex Mono">
                    {val.toFixed(1)}
                  </text>
                  <text x={x + barW / 2} y="172" textAnchor="middle" fill="#B8B0A0" fontSize="11">
                    T{i + 1}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="lg:col-span-5 rounded-lg border border-white/10 bg-[#111622] p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#F6F0E4]">
              Leitura de Balanceamento
            </h2>
            <p className="text-sm leading-relaxed text-[#CFC8BB]">
              Média de <strong className="text-[#F6F0E4] tabular-nums">{activeResult.avgOpeningCreatures}</strong> criaturas na mão inicial, taxa de falta de energia em <strong className="text-[#F4D38B] tabular-nums">{activeResult.energyScrewRate}%</strong> dos turnos e transcendência (Estágio III) alcançada em <strong className="text-[#7FE0A1] tabular-nums">{activeResult.stage3Rate}%</strong> dos duelos.
            </p>
            <p className="text-sm leading-relaxed text-[#B4AEA2]">
              {evolutionMode === 'hand_card'
                ? 'Atenção: evoluções como carta no deck reduzem drasticamente a consistência de Estágio II/III e aumentam mãos mortas.'
                : energyModel === 'cards'
                  ? 'Atenção: cartas de energia no deck introduzem derrotas por falta de recurso (mana screw).'
                  : deckSize === 36
                    ? '36 cartas diluem levemente a chance de abrir com Estágio I ideal, sem melhorar a profundidade.'
                    : 'Configuração próxima da meta ideal: partidas fluidas, zero falta de energia e alta frequência de evoluções ramificadas.'}
            </p>
          </div>
          <div className="border-t border-white/10 pt-3 text-xs text-[#9BA3B4] tabular-nums">
            Partidas longas (&gt;12 turnos): {activeResult.boardStallRate}% · Semente: {seed}
          </div>
        </div>
      </section>

      {/* Comparative Benchmark Table */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#F6F0E4]">
          Comparativo Direto de Arquitetura (400 jogos por cenário)
        </h2>
        <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#111622]">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-[#0D111A] text-xs text-[#9BA3B4]">
                <th className="p-3.5 text-left font-medium">Cenário</th>
                <th className="p-3.5 text-right font-medium">Turnos</th>
                <th className="p-3.5 text-right font-medium">Mão Travada</th>
                <th className="p-3.5 text-right font-medium">Falta Energia</th>
                <th className="p-3.5 text-right font-medium">Evol. até T5</th>
                <th className="p-3.5 text-right font-medium">Est. III</th>
                <th className="p-3.5 text-right font-medium">Decisões</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {benchmarks.map((row, idx) => (
                <tr key={row.label} className={idx === 0 ? 'bg-[#D4A359]/10' : 'hover:bg-white/[0.02]'}>
                  <td className="p-3.5 text-[#F3EFE6]">
                    <span className="font-medium">{row.label}</span>
                  </td>
                  <td className="p-3.5 text-right font-mono tabular-nums text-[#E6DFD2]">{row.result.avgTurns}</td>
                  <td className="p-3.5 text-right font-mono tabular-nums text-[#F28D85]">{row.result.deadHandRate}%</td>
                  <td className="p-3.5 text-right font-mono tabular-nums text-[#F4D38B]">{row.result.energyScrewRate}%</td>
                  <td className="p-3.5 text-right font-mono tabular-nums text-[#7FE0A1]">{row.result.evolutionConsistency}%</td>
                  <td className="p-3.5 text-right font-mono tabular-nums text-[#89CDE2]">{row.result.stage3Rate}%</td>
                  <td className="p-3.5 text-right font-mono tabular-nums text-[#CFC8BB]">{row.result.avgDecisionsPerGame}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
