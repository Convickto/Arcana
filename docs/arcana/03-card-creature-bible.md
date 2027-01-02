# 03 — Card & Creature Bible (`/ARCANA_CARDS`)

---

## 1. Inventário Real do Catálogo (`[FATO NO CÓDIGO]`)

Fonte: `src/data/cards.ts`.

- **Total de cartas no catálogo:** **72 cartas únicas** (`[DECISÃO APROVADA — 2027-01-01]`)
  - **54 Criaturas:** 6 linhagens/acordes × 9 criaturas cada (18 Bases Est. I, 30 Estágio II, 6 Estágio III com `evolvesFromIds`).
  - **9 Magias:** 3 Fogo, 2 Água, 1 Terra (*Muralha de Sílex*), 1 Ar (*Corte de Rajada*), 1 Natureza (*Seiva Ancestral*), 1 Arcano.
  - **9 Relíquias:** 2 Fogo, 2 Terra (*Égide de Basalto*, *Núcleo de Quartzo*), 2 Água, 1 Ar (*Pluma de Tempestade*), 1 Natureza (*Coração de Musgo*), 1 Arcano.
  - *Atualizações aplicadas:* `terra_005` renomeada para **Golem de Quartzo** e `terra_006` para **Colosso Cristalino**; flavor texts de metamorfose alinhados ao cânone dos Acordes em `Nympha`, `Zephyr` e nos 6 Ápices Estágio III.

### Arquitetura Padrão de Cada Família (9 Criaturas = 3 Sub-espécies / Ecos):

| Ramo | Cartas | Estrutura Evolutiva no Jogo (`evolutions`) |
| --- | --- | --- |
| **Eco Principal (5 cartas)** | `*_001` → `*_002` / `*_003` / `*_004` → `*_009` | Base I escolhe 3 rotas no Estágio II; Rotas `002` e `004` ascendem ao Estágio III (`009`). Rota `003` para no Estágio II. |
| **Segundo Eco (2 cartas)** | `*_005` → `*_006` | Base I independente com 1 evolução Estágio II. |
| **Terceiro Eco (2 cartas)** | `*_007` → `*_008` | Base I independente com 1 evolução Estágio II. |

---

## 2. Auditoria Visual e Evolutiva das 54 Criaturas (Artes Inspecionadas)

### A. IGNIS (Fogo)
- **Eco 1 (Répteis/Dragões):** `ignis_001` *Ignis* (lagarto de basalto) → `ignis_002` *Ignis Draconar* (draconiano bípede) / `ignis_003` *Ignis Bastião* (besta quadrúpede couraçada) / `ignis_004` *Ignis Solarion* (dragão solar ereto sem asas) → `ignis_009` *Soberano Ignis-Sol* (dragão alado solar).
  - *Parecer:* Coerente. Visualmente `009` casa perfeitamente com `004` (mesmo núcleo solar no peito) e aceitavelmente com `002`.
- **Eco 2 (Raposas):** `ignis_005` *Brasa-Pálida* (raposa branca espectral) → `ignis_006` *Raposa de Enxofre* (raposa maior em chamas). *100% coerente entre si.*
- **Eco 3 (Quelônios):** `ignis_007` *Carapaça de Magma* (jabuti vulcânico) → `ignis_008` *Colosso de Basalto* (tartaruga gigante com vulcão). *100% coerente entre si.*

### B. NYMPHA (Água)
- **Eco 1:** `nympha_001` *Nympha* (axolote bioluminescente) → `nympha_002` *Nympha Abissal* (serpente/drake marinho) / `nympha_003` *Nympha das Marés* (ninfa humanoide em esfera d'água) / `nympha_004` *Nympha Ancestral* (espírito feminino de água) → `nympha_009` *Leviatã Nympha-Real* (leviatã/serpente marinha coroada).
  - *Alerta (`[LACUNA / CONFLITO]`):* `001 → 002 → 009` é impecável, mas `001 → 003` e `001 → 004 → 009` dão salto de anfíbio para mulher humanoide e depois de volta para serpente. Só faz sentido sob a **Lore dos Acordes/Arquétipos (`Direção A`)** com ajuste de flavor text.
- **Eco 2:** `nympha_005` *Seta de Coral* (peixe-espada) → `nympha_006` *Lança-Maremoto* (peixe-espada blindado com broca d'água). *100% coerente.*
- **Eco 3:** `nympha_007` *Vigia de Orvalho* (garça de água) → `nympha_008` *Oráculo da Cerração* (entidade humanoide de névoa com ombreiras metálicas e pérola).
  - *Alerta (`[LACUNA / CONFLITO]`):* Quebra forte (ave → humanoide). Exige justificativa explícita na descrição de metamorfose espiritual.

### C. TERRA (Terra)
- **Eco 1 (Golens de Terracota):** `terra_001` *Terracota* (pequeno golem rúnico) → `terra_002` *Terracota Ariete* (golem de chifres espiralados) / `terra_003` *Terracota Cidadela* (golem fortaleza com escudos e torres) / `terra_004` *Terracota Sísmica* (golem de magma rachado) → `terra_009` *Titã Terracota-Ancestral* (titã colossal com machado). *Altíssima coerência visual.*
- **Eco 2 (Golens de Cristal):** `terra_005` *Golem-Bruma* (golem de pedra com cristais brancos) → `terra_006` *Colosso de Espinhos* (mesmo golem maior com cristais e raízes).
  - *Alerta (`[LACUNA / CONFLITO]`):* Visualmente 100% coerente entre si, mas **os nomes ("Bruma" e "Espinhos") não batem com a arte de quartzo/cristais**. Sugestão: renomear no futuro para algo como *Golem de Quartzo* / *Colosso Cristalino* (ou justificar na descrição).
- **Eco 3 (Besouros):** `terra_007` *Escudo de Musgo* (besouro rochoso) → `terra_008` *Guardião Monolito* (mesmo besouro com monolitos rúnicos nas costas). *100% coerente.*

### D. ZEPHYR (Ar)
- **Eco 1:** `zephyr_001` *Zephyr* (raposa branca alada) → `zephyr_002` *Zephyr Tempestade* (lobo/raposa alado entre raios) / `zephyr_003` *Zephyr Ciclone* (raposa alada de múltiplas caudas) / `zephyr_004` *Zephyr Celeste* (raposa alada com armadura prateada) → `zephyr_009` *Arconte Zephyr-Supremo* (cavaleiro/anjo humanoide elétrico).
  - *Alerta (`[LACUNA / CONFLITO]`):* `001 → 002/003/004` são perfeitos; `002/004 → 009` transforma uma raposa em anjo humanoide de espada.
- **Eco 2:** `zephyr_005` *Garça de Vendaval* (garça) → `zephyr_006` *Falcão-Trovão* (falcão/águia). *Mudança de espécie aviária; aceitável como ascensão de rapina na tempestade, mas convém citar no texto.*
- **Eco 3:** `zephyr_007` *Coruja de Brisa* (coruja espectral na torre) → `zephyr_008` *Valkíria dos Ventos* (guerreira alada com elmo de coruja na mesma torre). *Quebra de animal para humana; mitigada pela semelhança de asas/elmo/cenário se explicada pela Lore.*

### E. SYLVA (Natureza) — *Padrão Ouro de Coerência Visual*
- **Eco 1 (Cervos):** `sylva_001` *Sylva* → `sylva_002` *Sylva Selvagem* / `sylva_003` *Sylva Copa-Viva* / `sylva_004` *Sylva Raiz-Sábia* → `sylva_009` *Soberana Sylva-Eterna*. *Todos os 5 são cervos vegetais em escala crescente — 100% coerente.* (Detalhe menor: visualmente `009` é continuação mais direta de `004` que de `002`).
- **Eco 2 (Linces):** `sylva_005` *Lince de Espora* → `sylva_006` *Fera do Pântano*. *Mesmo lince fúngico mutado — 100% coerente.*
- **Eco 3 (Entes):** `sylva_007` *Broto-Ancião* → `sylva_008` *Ente Florido*. *Mesmo ente jovem envelhecendo — 100% coerente.*

### F. ASTRIS (Arcano)
- **Eco 1 (Seres Cósmicos):** `astris_001` *Astris* (sprite cósmica) → `astris_002` *Astris Astrólogo* (entidade de 6 olhos e 4 asas) / `astris_003` *Astris Éter* (ser em meditação no portal) / `astris_004` *Astris Cronomante* (mago encapuzado com ampulhetas) → `astris_009` *Arquiteto Astris-Infinito* (entidade encapuzada de 4 braços no espaço). *Coerente como entidades etéreas; `009` casa mais com `004` do que com `002`.*
- **Eco 2 (Construto → Esfinge):** `astris_005` *Ídolo de Runa* (armadura flutuante sem pernas) → `astris_006` *Esfinge de Cristal* (mesma armadura ganhando cabeça de faraó/leão, patas felinas e asas de cristal). *Aceitável como construto desperto.*
- **Eco 3 (Astrolábios):** `astris_007` *Wisp Prismático* → `astris_008` *Orbe Soberano*. *Mesmo astrolábio cósmico evoluindo — 100% coerente.*

---

## 3. Inconsistência Estrutural de Dados (`[LACUNA / CONFLITO]`)

1. **`evolvesFrom` único em cartas `*_009`:** Nas 6 cartas Estágio III (`ignis_009`, `nympha_009`, `terra_009`, `zephyr_009`, `sylva_009`, `astris_009`), a propriedade `evolvesFrom` lista apenas `*_002`, enquanto `*_004` também tem `evolutions: ['*_009']`. É importante alinhar a documentação/UI para não esconder que `*_004` também chega ao Estágio III (e até combina mais visualmente com `*_009` em 4 das 6 famílias!).
2. **`evolutionVideoFrom` sequencial:** Ainda aponta `004 → 005`, `006 → 007`, `008 → 009` fora de `ignis` (detalhado em `07-cinematic-direction.md`).

---

## 4. Diretrizes de Criação para Futuras Expansões (`[DIREÇÃO PROPOSTA — PENDENTE]`)

1. **Regra do "Acorde Respeitado":** Cada nova criatura Estágio I já nasce definida como um **Eco** com identidade própria e 1–3 rotas visuais coerentes até seu ápice.
2. **Proibição de salto animal → humanoide sem ponte narrativa:** Se uma criatura evoluir para forma humanoide/arconte, o texto de *lore* da carta deve nomear explicitamente a **Ascensão de Arquétipo** (como o Eco veste a armadura/forma mítica do Acorde).
3. **Prioridade de próximas cartas:** Antes de criar o segundo ciclo de 54 criaturas, preencher a **onda 1 de Magias e Relíquias para Terra, Ar e Natureza** (mínimo +6 cartas para fechar paridade dos 6 elementos).
