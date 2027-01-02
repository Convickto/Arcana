# 08 — Decision Log (`/ARCANA_DECISIONS`)

> Histórico rigoroso para impedir contradições. Toda decisão abaixo registra claramente sua origem, status e arquivos impactados.

---

## A. Decisões Aprovadas & Implementadas (`[DECISÃO APROVADA]`)

| ID | Data | Frente | Decisão Aprovada & Executada | Onde Está Aplicado |
| --- | --- | --- | --- | --- |
| `P-01` | 2027-01-01 | `/ARCANA_LORE` | **Direção A (*Os Acordes da Matriz Partida*)** oficializada como cânone: Núcleo = fragmento da Matriz Una (30 Elos); Criaturas = Ecos arquétipos (3 espécies por Acorde); Despertos = sintonizados ao Núcleo; Ameaça = *O Silêncio Cinzento* (derrota por esgotamento total); Conflito = *Convergência do Eclipse*. | `01-world-bible.md`, `TitleScreen.tsx`, `ArenaInfoModal.tsx`, `AnalysisView.tsx`, `cards.ts` |
| `P-02` | 2027-01-01 | `/ARCANA_CARDS` | Flavor texts alinhados às metamorfoses de Acorde (`Nympha` `003/004/008/009`, `Zephyr` `006/008/009`, ápices `*_009`); `terra_005` renomeada para **Golem de Quartzo** e `terra_006` para **Colosso Cristalino**; `evolvesFromIds` adicionado aos 6 Estágios III (`*_009`) listando ambas as rotas `*_002` e `*_004`. | `src/data/cards.ts`, `03-card-creature-bible.md` |
| `P-03` | 2027-01-01 | `/ARCANA_ELEMENTS` | **Onda 1 de Suporte (+6 cartas com artes inéditas 4:3):** `spell_007` (*Muralha de Sílex*, Terra), `spell_008` (*Corte de Rajada*, Ar), `spell_009` (*Seiva Ancestral*, Natureza), `relic_007` (*Núcleo de Quartzo*, Terra), `relic_008` (*Pluma de Tempestade*, Ar), `relic_009` (*Coração de Musgo*, Natureza). Total do catálogo: **72 cartas** (54 criaturas + 9 magias + 9 relíquias). | `src/data/cards.ts`, `public/assets/cards/spell_007..009.jpg`, `public/assets/cards/relic_007..009.jpg`, `02-elemental-codex.md` |
| `P-04a` | 2027-01-01 | `/ARCANA_GAMEPLAY` | **`MAX_RELICS_PER_CREATURE = 2`** ativo no motor (`equipRelic`) e respeitado por todos os níveis de IA e pelo Worker online 1v1. | `src/game/engine.ts`, `src/game/engine.test.ts`, `ArenaInfoModal.tsx` |
| `P-05a` | 2027-01-01 | `/ARCANA_CINEMATICS` | Adicionado `getCanonicalEvolutionTransitions()` em `evolutionVideo.ts` mapeando as **7 evoluções ramificadas reais** por linhagem (`001→002/003/004`, `002→009`, `004→009`, `005→006`, `007→008`) com status `'exact' \| 'legacy_mismatch' \| 'missing'`, **sem quebrar nem remover vídeos legados já enviados**. | `src/game/evolutionVideo.ts`, `src/game/evolutionVideo.test.ts`, `07-cinematic-direction.md` |
| `P-05c` | 2027-01-01 | `/ARCANA_CINEMATICS` | Lote-piloto **Ignis (`7/7` evoluções exatas)** concluído em `4:3 (960×720), 4s`, sem marca d'água e com áudio (`ignis_001_para_ignis_003`, `ignis_001_para_ignis_004`, `ignis_002_para_ignis_009`, `ignis_004_para_ignis_009`). Custo real exibido no painel: **`R$ 7,47 / R$ 150,00`**. | `public/assets/videos/`, `src/data/cards.ts`, `07-cinematic-direction.md` |
| `P-06` | 2027-01-01 | `/ARCANA_AUDIT` | Textos obsoletos atualizados em `AnalysisView.tsx` e `gddAnalysis.ts` (30 HP, 72 cartas, 6 elementos com suporte, limite de 2 relíquias, 29 vídeos de ação + 16 de evolução em expansão). | `src/data/gddAnalysis.ts`, `src/components/AnalysisView.tsx` |
| `G-01` | 2027-01-01 | **Governança / Custo** | **🔒 BLOQUEIO PERMANENTE DA API PAGA:** Proibido executar qualquer chamada que use a API paga do Gemini (`gemini-omni-1.2-flash`, `lyria-*`, `genie-4`, etc.) sem autorização textual explícita **"Quero usar a API paga"**. `scripts/generate-videos.ts` travado por código (`ALLOW_PAID_GEMINI_API=true` + `--confirm-paid-api`). | `00-command-center.md`, `08-decision-log.md`, `scripts/generate-videos.ts` |

---

## B. Aprovadas — Aguardando Próxima Etapa (`[PENDENTE DE EXECUÇÃO]`)

| ID | Frente | Escopo | Motivo de Aguardar |
| --- | --- | --- | --- |
| `P-04b` | `/ARCANA_GAMEPLAY` | **Mulligan parcial no Turno 1** (trocar até 2 cartas) e **Selos Reativos Pré-Armados** automáticos | Exige evolução coordenada do protocolo WebSocket no Cloudflare Worker (`worker/index.ts` + `shared/protocol.ts`) e atualização de UI de abertura. |
| `P-05b` | `/ARCANA_CINEMATICS` | **Substituição gradual dos vídeos de evolução legados + produção dos `75` vídeos restantes** (`4` Astris + `28` evoluções + `43` ações) | **Em espera / produção externa:** uso da API paga bloqueado (`G-01`). Infraestrutura e rastreador `getCanonicalEvolutionTransitions()` prontos para receber os MP4s manuais quando forem enviados. |

---

## C. Fatos Consolidados no Código (`[FATO NO CÓDIGO]`)

| ID | Área | Fato Verificado | Onde Está |
| --- | --- | --- | --- |
| `F-01` | Identidade | Título/Slogan oficial: `ARCANA — DESPERTE · EVOLUA · DOMINE` | `index.html`, `src/components/TitleScreen.tsx` |
| `F-02` | Identidade | Protagonista padrão chamado `Desperto`; capa mostra *Ignis-Sol* vs *Leviatã Nympha-Real* sob eclipse | `src/game/engine.ts`, `TitleScreen.tsx` |
| `F-03` | Regras | Núcleo `30 HP`; energia até `10`; mão `3/4/5` + 1 Troca + 1 Descarte com escolha `1 de 3`; máx. `2` relíquias/criatura | `src/game/engine.ts`, `src/shared/protocol.ts` |
| `F-04` | Regras | Campo de 3 posições; cartas entram ocultas (*Selo do Véu*); evolução direta fora do deck (5⚡/7⚡) preserva dano absoluto e relíquias | `src/game/engine.ts`, `ArenaInfoModal.tsx` |
| `F-05` | Elementos | Matriz 6×6 assimétrica aditiva (`+1 / 0 / -1`) com `netIndex = 0` para todos os 6 elementos | `src/data/elements.ts` |
| `F-06` | Catálogo | `72` cartas totais: `54` criaturas (`6×9`), `9` magias (todos os 6 elementos), `9` relíquias (todos os 6 elementos) | `src/data/cards.ts` |
| `F-07` | Vídeos | `29` vídeos de ação e `16` de evolução ativos; mapeamento canônico de `7` rotas reais pronto em `evolutionVideo.ts` | `src/data/cards.ts`, `src/game/evolutionVideo.ts` |
| `F-08` | Online & Áudio | Worker Cloudflare 1v1 autoritativo (`45s` timeout + `actionId`); player MP3 BGM ativo com controle de volume | `worker/index.ts`, `src/game/audio.ts` |
