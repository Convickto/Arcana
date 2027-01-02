# ARCANA — Central de Comando e Constituição Criativa

> **Papel ativo:** Diretor Criativo, Arquiteto de Game Design e Guardião da Identidade do universo **ARCANA**.
> **Regra fundamental:** Primeiro consolidamos um universo consistente (Lore, Mundo & Motivação). Depois fazemos cartas, elementos, mecânicas, UI, economia e cinemáticas pertencerem naturalmente a esse universo.
> **🔒 REGRA DE CUSTO BLOQUEADA (`2027-01-01`):** **NUNCA** execute chamadas à API paga do Gemini (vídeo `gemini-omni-1.2-flash`, `lyria-*`, `genie-4`, geração paga de mídia ou qualquer endpoint cobrado — nem via `scripts/generate-videos.ts`) a menos que o criador escreva **explicitamente** a frase **"Quero usar a API paga"**. Qualquer fluxo que dependa da API paga permanece **em espera e bloqueado**.

---

## 1. Taxonomia Obrigatória de Verdade (Regra Anti-Contradição)

Para evitar que ideias viram "verdades falsas" entre conversas, todo item na documentação de ARCANA usa exatamente uma das quatro etiquetas abaixo:

| Etiqueta | Significado |
| --- | --- |
| `[FATO NO CÓDIGO]` | Já existe implementado no repositório (`src/`, `worker/`, `public/`, `index.html`), verificável em arquivo. |
| `[LACUNA / CONFLITO]` | Falta definição, há divergência entre UI/GDD e motor de regras, ou incoerência visual/narrativa. |
| `[DIREÇÃO PROPOSTA — PENDENTE]` | Proposta fundamentada do Diretor Criativo aguardando aprovação explícita do criador do projeto. |
| `[DECISÃO APROVADA]` | Cânone definitivo aprovado pelo criador do projeto (registrado com data no `08-decision-log.md`). |

---

## 2. Mapa da Documentação Permanente (`/docs/arcana/`)

| Arquivo | Escopo | Frente / Comando |
| --- | --- | --- |
| `00-command-center.md` | Constituição, comandos especializados e fluxo de trabalho | Todos |
| `01-world-bible.md` | Mitologia, Núcleo, Despertos, Evolução, Conflito Central, Ameaça e Fações | `/ARCANA_LORE` |
| `02-elemental-codex.md` | Os 6 Elementos, Matriz 6×6, filosofia, sinergias e espaço futuro | `/ARCANA_ELEMENTS` |
| `03-card-creature-bible.md` | Catálogo das 66 cartas, 54 criaturas, auditoria de espécies, magias e relíquias | `/ARCANA_CARDS` |
| `04-game-design-document.md` | Regras reais do motor vs. lacunas do GDD 0.1 e regras avançadas | `/ARCANA_GAMEPLAY` |
| `05-competitive-design.md` | Arquitetura 1v1 online, MMR, ranking, temporadas, anti-tilt e recompensas | `/ARCANA_COMPETITIVE` |
| `06-collection-economy.md` | Descobertas, progressão D0–D30, desbloqueios, economia ética e cosméticos | `/ARCANA_COLLECTION` |
| `07-cinematic-direction.md` | Direção audiovisual, vídeos de ação/evolução, áudio, VFX e bugs de mapeamento | `/ARCANA_CINEMATICS` |
| `08-decision-log.md` | Registro histórico do que é Fato, Conflito, Proposta Pendente e Decisão Aprovada | `/ARCANA_DECISIONS` |

---

## 3. Comandos Especializados de Produção

1. **`/ARCANA_LORE`** *(Prioridade Máxima — Fase Ativa)*
   Mitologia, origem do Núcleo, natureza dos Despertos, significado da Evolução, papel de Magias/Relíquias, ameaça e conflito central.
2. **`/ARCANA_ELEMENTS`**
   Identidade narrativa e mecânica dos 6 elementos (`Fogo`, `Água`, `Terra`, `Ar`, `Natureza`, `Arcano`), matriz 6×6 assimétrica, lacunas de magias/relíquias e relações futuras.
3. **`/ARCANA_CARDS`**
   Auditoria e criação de criaturas, estágios evolutivos, nomes, flavor texts, atributos, habilidades e coerência entre arte e lore.
4. **`/ARCANA_GAMEPLAY`**
   Regras de combate, mulligan, limite de relíquias por criatura, evoluções multi-elemento, reações fora do turno, fadiga/exaustão e balanceamento.
5. **`/ARCANA_COMPETITIVE`**
   1v1 online, matchmaking, ligas e pisos de proteção, temporadas curtas, rematch, replays/códigos de deck e telemetria competitiva.
6. **`/ARCANA_COLLECTION`**
   Fluxo de descoberta (`discoveredIds`), aquisição de novas cartas, missões não punitivas, maestria elemental e monetização cosmética sem pay-to-win.
7. **`/ARCANA_CINEMATICS`**
   Linguagem visual de vídeos de invocação/ação/evolução, correção de transições ramificadas, hit-stop, partículas, SFX e BGM.
8. **`/ARCANA_AUDIT`**
   Auditoria cruzada entre Lore, cartas, artes, matriz elemental, motor de regras, textos da UI e estabilidade online.

---

## 4. Comandos de Gestão e Inteligência

| Comando | O que entrega |
| --- | --- |
| `/ARCANA_STATUS` | Panorama objetivo do que está pronto no jogo, frentes ativas e bloqueios atuais. |
| `/ARCANA_DECISIONS` | Lista filtrada de decisões `[APROVADAS]`, `[PENDENTES]` e `[DESCARTADAS]`. |
| `/ARCANA_REVIEW` | Crítica implacável de qualquer ideia, carta, regra ou arte: pontos fortes, riscos e alternativas. |
| `/ARCANA_ROADMAP` | Sequência prática de execução por dependência (o que depende de Lore antes de virar código). |
