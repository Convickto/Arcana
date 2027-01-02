# 06 — Collection & Economy (`/ARCANA_COLLECTION`)

---

## 1. Estado Atual da Coleção (`[FATO NO CÓDIGO]`)

Fontes: `src/game/persistence.ts`, `src/game/cloudSyncModel.ts`, `src/components/EncyclopediaView.tsx`.

- **Modelo atual:** Todas as 66 cartas existem no catálogo e decks de `DeckBuilderView` não são bloqueados por posse paga; o jogador possui um registro de **`discoveredIds`** (até `128` IDs no Firestore) que marca quais cartas ele já presenciou/ativou em combate, exibindo silhuetas na Enciclopédia até serem descobertas (com botão auxiliar `"Revelar Catálogo Completo"`).
- **Progressão atual:** `matchesWon`, `playerLevel` e XP básico salvos localmente + sincronizados no Firestore via Google Sign-In.

---

## 2. Lacunas de Retenção e Economia (`[LACUNA / CONFLITO]`)

1. **Zero ciclo de recompensa D0–D30:** Não há missões diárias/semanais, maestria por elemento nem metas além de "subir nível genérico" e descobrir as 66 cartas.
2. **Botão "Revelar Catálogo Completo" encerra cedo o senso de descoberta:** Bom para protótipo/debug, mas mata a graça da coleta se ficar visível como botão comum na versão final.
3. **Sem perseguição cosmética (Cosmetic Chase):** Não existem versos de carta alternativos, molduras de Núcleo por elemento ou estilos brilhantes/prismáticos por maestria.

---

## 3. Economia Ética & Motor de Retenção (`[DIREÇÃO PROPOSTA — PENDENTE]`)

*(Princípio inegociável: **Zero Pay-to-Win**. Habilidade tática e acesso justo a cartas vêm primeiro; desejo e status vêm da Maestria e dos Cosméticos.)*

1. **Aquisição & Desbloqueio (Para o Jogo Completo):**
   - Manter **Decks Iniciais de todos os 6 Acordes** acessíveis desde o Dia 1 (para o jogador testar seu estilo sem parede de grind).
   - Cartas avançadas e próximas expansões são conquistadas com **Fragmentos de Eco** (ganhos jogando qualquer modo — vitória dá bônus, derrota ainda dá progresso!) + **Pity Timer garantido** (se abrir baús/selos de coleção, nunca passar mais de X aberturas sem carta inédita e zero frustração com duplicatas inúteis — duplicatas viram Fragmentos para forjar a carta exata desejada).
2. **Três Trilhas de Retenção Saudável:**
   - **Missões Diárias/Semanais Não Punitivas:** Máximo 3 ativas acumuláveis (ex.: *"Evolua 3 criaturas em duelos"*, *"Cause 15 de dano com Ar ou Terra"*, *"Vença ou jogue 2 duelos online"*).
   - **Maestria por Acorde (Ignis, Nympha, Terra, Zephyr, Sylva, Astris):** Subir um elemento de Nv. 1 → Nv. 10 desbloqueia títulos (*Desperto das Cinzas*, *Arquiteto Astral*), molduras temáticas e variantes visuais.
   - **Grimório de Descobertas (Narrativa Integrada):** Cada nova forma Estágio II/III descoberta pela 1ª vez na Arena dispara um selo de celebração e libera um fragmento curto de **Crônica do Mundo** na Enciclopédia!
3. **Monetização Saudável (Opcional / Longo Prazo):**
   - Exclusivamente **Cosmética**: Versos animados do Núcleo, artes alternativas Estágio III, bordas Prismáticas/Eclipse, pacotes de música BGM e passes temáticos de temporada.
