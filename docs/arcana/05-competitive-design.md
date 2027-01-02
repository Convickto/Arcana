# 05 — Competitive Design (`/ARCANA_COMPETITIVE`)

---

## 1. Infraestrutura Online Atual (`[FATO NO CÓDIGO]`)

Fontes: `worker/index.ts`, `src/game/onlineClient.ts`, `src/components/MatchLobbyModal.tsx`, `src/components/MatchHistoryModal.tsx`.

- **Transporte e Autoridade:** Cloudflare Workers + Durable Objects (`MatchmakerDO` e `MatchRoomDO`) via WebSocket com servidor autoritativo (o cliente recebe `FilteredGameView`, mantendo cartas ocultas e ordem do deck inimigo protegidas).
- **Blindagens já ativas:**
  - Idempotência por `actionId` contra ações duplicadas.
  - Timeout real de desconexão (`45s` via `disconnect_timeout`) e encerramento limpo se ambos desconectarem.
  - Reconexão automática com backoff exponencial no cliente.
  - Fila pública, sala privada por código e consenso de tamanho de mão (`3`, `4` ou `5` cartas).
  - Histórico persistido no Firestore (para contas Google logadas).

---

## 2. Lacunas Competitivas Atuais (`[LACUNA / CONFLITO]`)

1. **Sem sistema de Ligas, MMR ou Temporadas:** Hoje toda partida online é avulsa (só incrementa `matchesWon` e nível por XP local/Firestore).
2. **Sem botão de Revanche Rápida ("Rematch")** pós-partida em salas públicas/privadas.
3. **Sem compartilhamento de Código de Deck** (`Deck Code` copiável) para comunidade e torneios.
4. **Sem Telemetria de Balanceamento:** Não há registro agregado de *winrate* por Acorde/elemento, taxa de rendição por turno ou cartas mais/menos usadas.

---

## 3. Arquitetura Competitiva Recomendada (`[DIREÇÃO PROPOSTA — PENDENTE]`)

*(Integrada à Lore dos Despertos e Convergência do Eclipse)*

1. **Dois Pilares de Duelo 1v1:**
   - **Duelo Livre (Casuais / Amistosos / Código Privado):** Livre escolha de tamanho de mão (`3/4/5`) e testes de deck sem risco de ponto.
   - **Convergência Ranqueada (Temporadas de 30 dias — "Ciclos do Eclipse"):** Regra padrão competitiva unificada (mão de `4` cartas, deck de `30` cartas).
2. **Escada de Ligas com Pisos de Proteção (Anti-Frustração):**
   - *Bronze (Iniciado)* → *Prata (Sintonia)* → *Ouro (Adepto)* → *Platina (Guardião)* → *Obsidiana (Arauto)* → **Eclipse Soberano** (Top Ranking com MMR visível).
   - **Pisos de Proteção:** O jogador **nunca cai de liga inteira** durante a temporada (ex.: quem chegou a Ouro não cai para Prata por uma sequência de derrotas — só oscila entre sub-divisões III–I).
3. **Recompensa Justa por Participação + Vitória:**
   - Nunca punir derrotas com perda de progresso de coleção/XP. Recompensar marcos da temporada por partidas jogadas e subidas de liga com **cosméticos exclusivos da temporada** (versos de carta e molduras de Núcleo), nunca cartas exclusivas pagas/restritas.
4. **UX Competitiva de Alta Retenção:**
   - **Revanche em 1 toque** na tela de vitória/derrota (para salas privadas e casuais).
   - **Compartilhar / Importar Código de Deck** no `DeckBuilderView`.
   - **Telemetria anônima mínima** no backend (winrate por elemento, turno médio de vitória, taxa de evolução para Estágio II/III por rota).
