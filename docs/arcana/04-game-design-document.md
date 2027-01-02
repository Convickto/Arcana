# 04 — Game Design Document (`/ARCANA_GAMEPLAY`)

---

## 1. Regras Consolidadas Hoje no Motor (`[FATO NO CÓDIGO]`)

Fontes: `src/game/engine.ts`, `src/shared/protocol.ts`, `src/components/ArenaInfoModal.tsx`.

- **Núcleo:** `30 HP` iniciais por jogador (`STARTING_CORE_HP = 30`).
- **Energia:** Sobe automaticamente até `10` por turno (`MAX_ENERGY_CAP = 10`). Descartar uma carta na mão devolve seu custo em Energia (até o teto de 10) e abre escolha de 1 entre 3 cartas do deck para próxima compra.
- **Mão:** Tamanho configurável de `3`, `4` ou `5` cartas (`DEFAULT_HAND_SIZE = 4`), reabastecida até o limite no início do turno (teto absoluto `MAX_HAND_SIZE = 7`). Inclui **1 Troca Grátis por turno** + **1 Descarte Energético por turno**.
- **Tabuleiro:** 3 posições frontais por jogador.
- **Turno Alternado Atacante/Defensor & 1º Turno Justo:** O lado que defende no Turno 1 já inicia com 1 criatura posicionada em campo (consumindo energia inicial proporcional) para impedir dano gratuito no Turno 1.
- **Cartas Ocultas:** Toda criatura entra virada para baixo para o oponente até atacar, defender, sofrer magia ou evoluir.
- **Evolução Direta:** Estágios II (`5⚡`) e III (`7⚡`) não ocupam espaço no deck; exigem 1 turno inteiro de sobrevivência em campo, preservam dano absoluto recebido e mantêm todas as relíquias equipadas.
- **Relíquias por Criatura (`P-04a` — `[DECISÃO APROVADA — 2027-01-01]`):** Limite rígido de **`MAX_RELICS_PER_CREATURE = 2`** em `src/game/engine.ts` (aplicado automaticamente também ao modo online 1v1 via `worker/index.ts`, e respeitado pela IA).
- **Condições de Vitória/Derrota:** Núcleo rival a `0 HP`, rendição, desconexão acima de 45s no online, ou **esgotamento total simultâneo** (deck + mão + campo vazios = derrota imediata; sem dano de fadiga).

---

## 2. Sincronização da Documentação Interna (`[DECISÃO APROVADA — 2027-01-01]`)

1. **`src/data/gddAnalysis.ts` atualizado:** Corrigido de `20 HP` para **`30 HP`** e FAQ #5 alinhado ao limite de **2 relíquias por criatura**.
2. **`src/components/AnalysisView.tsx` atualizado:** Atualizado para o cânone aprovado (*Os Acordes da Matriz Partida*), **72 cartas / 6 elementos**, `MAX_RELICS_PER_CREATURE = 2` e inventário real de **29 vídeos de ação / 16 de evolução**.
3. **`src/components/ArenaInfoModal.tsx` e `src/components/TitleScreen.tsx` atualizados:** Textos e regras alinhados ao cânone aprovado e ao catálogo de 72 cartas.

---

## 3. Decisões Avançadas (`[DECISÃO APROVADA]` vs. `[PENDENTE DE EXECUÇÃO]`)

| Tópico | Status | Direção |
| --- | --- | --- |
| **1. Mulligan inicial (`P-04b`)** | `[PENDENTE DE EXECUÇÃO]` | **Mulligan Parcial Guiado** antes do Turno 1 (devolver até 2 cartas, 1 vez). Requer atualização coordenada de protocolo WebSocket no Cloudflare Worker. |
| **2. Limite de Relíquias por Criatura (`P-04a`)** | `[IMPLEMENTADO]` | **`MAX_RELICS_PER_CREATURE = 2`** ativo no motor (`engine.ts`), na IA e no Worker online. |
| **3. Evolução com Troca de Elemento** | `[DIREÇÃO PROPOSTA — PENDENTE]` | Apenas em futuras rotas especiais "Convergentes" (Híbrida/Fusão Elemental) com badge dupla clara. |
| **4. Reações fora do turno (`P-04b`)** | `[PENDENTE DE EXECUÇÃO]` | **Zero interrupções manuais (sem stack).** Apenas **Selos Reativos Pré-Armados** automáticos — pendente de implementação coordenada cliente/Worker. |
| **5. Remoção / Silenciamento de Relíquias** | `[DIREÇÃO PROPOSTA — PENDENTE]` | Cartas futuras de Terra/Ar/Arcano capazes de quebrar 1 Relíquia ou aplicar *Estase* (+1 turno para evoluir). |
