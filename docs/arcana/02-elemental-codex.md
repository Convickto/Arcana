# 02 — Elemental Codex (`/ARCANA_ELEMENTS`)

---

## 1. Realidade Matemática Atual (`[FATO NO CÓDIGO]`)

Fonte: `src/data/elements.ts`.

ARCANA utiliza **6 Elementos** numa **Matriz Assimétrica 6×6** com **modificador aditivo (`+1` vantagem, `0` neutro, `-1` resistência, dano mínimo `1`)** em vez de multiplicadores percentuais (que quebrariam um Núcleo de 30 HP e criaturas de 2–8 DEF).

### Índices de Equilíbrio Calculados Diretamente da Matriz:

| Elemento | Cor | Soma Ofensiva | Resistência Defensiva | Saldo Líquido (`netIndex`) | Vantagens (`+1` ao atacar) | Sofre Mitigação (`-1` ao atacar) |
| --- | --- | :---: | :---: | :---: | --- | --- |
| **Fogo** (`fire`) | `#E05230` | `-1` | `+1` | **`0`** | Natureza | Água, Terra |
| **Água** (`water`) | `#3A9BBF` | `0` | `0` | **`0`** | Fogo, Terra | Natureza, Arcano |
| **Terra** (`earth`) | `#B58B4C` | `0` | `0` | **`0`** | Natureza, Arcano | Água, Ar |
| **Ar** (`air`) | `#7FB2C2` | `0` | `0` | **`0`** | Terra | Fogo |
| **Natureza** (`nature`) | `#57A06E` | `0` | `0` | **`0`** | Água | Fogo |
| **Arcano** (`arcane`) | `#9A7CCF` | `0` | `0` | **`0`** | Água, Ar | Terra, Natureza |

> **Observação de Design:** A matriz atual é **matematicamente impecável no saldo líquido (`0` para todos os 6)** e já foge do clichê pedra-papel-tesoura linear. Por exemplo, Terra resiste a Fogo no ataque do Fogo (`fire → earth = -1`), mas ao atacar Fogo é neutra (`earth → fire = 0`).

---

## 2. Identidade Narrativa & Arquétipos dos 6 Acordes

*(Combina `[FATO NO CÓDIGO]` de `elements.ts` com `[DIREÇÃO PROPOSTA — PENDENTE]` da World Bible)*

### 1. FOGO — *O Acorde do Impulso (`Ignis`)*
* **Mecânica atual:** Pressão ofensiva, dano direto ao Núcleo (*Ímpeto de Cinza*, *Pulso Solar*), bônus contra feridos (*Instinto Predador*).
* **Papel na Lore:** A primeira faísca após a Fratura — representa a vontade bruta de agir antes que o Silêncio congele o mundo.
* **Lacuna:** Possui **3 Magias e 2 Relíquias** (elemento mais bem servido do catálogo).

### 2. ÁGUA — *O Acorde da Memória Fluida (`Nympha`)*
* **Mecânica atual:** Regeneração (*Maré Serena*), recuperação de vida do Núcleo (*Vigia/Oráculo/Amuleto/Muralha*), compra de cartas (*Elo Espiritual*), punição contra DEF cheia (*Farpas Abissais*).
* **Papel na Lore:** A corrente que carrega lembranças submersas e preserva os Elos do Núcleo sob pressão constante.
* **Lacuna:** Possui **2 Magias e 2 Relíquias**, mas nenhuma magia ofensiva direta própria.

### 3. TERRA — *O Acorde do Selo Imóvel (`Terra`)*
* **Mecânica atual:** Mitigação de dano (*Casca Ancestral*), retaliação frontal (*Espinhos de Rocha*) e pressão estrutural no Núcleo (*Pulso Solar* em *Terracota Sísmica*).
* **Papel na Lore:** A fundação física que ancora os altares de batalha contra a erosão e o avanço do Silêncio.
* **Lacuna Crítica (`[LACUNA / CONFLITO]`):** **ZERO Magias** e apenas **1 Relíquia** (`Égide de Basalto`).

### 4. AR — *O Acorde do Voo Súbito (`Zephyr`)*
* **Mecânica atual:** Perfuração de defesas (*Lâmina Eólica* — único contador direto de *Casca Ancestral* e *Espinhos de Rocha*), primeiro golpe (*Farpas Abissais*), ataque direto ao Núcleo.
* **Papel na Lore:** O mensageiro que corta distâncias entre Núcleos isolados e atravessa barreiras rígidas.
* **Lacuna Crítica (`[LACUNA / CONFLITO]`):** **ZERO Magias** e **ZERO Relíquias**.

### 5. NATUREZA — *O Acorde do Ciclo Vivo (`Sylva`)*
* **Mecânica atual:** Cura de aliados feridos (*Seiva Viva*), crescimento permanente por abate (*Fúria Crescente*), regeneração própria (*Maré Serena*).
* **Papel na Lore:** A força orgânica que transforma ruínas antigas em solo fértil para novos Núcleos brotarem.
* **Lacuna Crítica (`[LACUNA / CONFLITO]`):** **ZERO Magias** e **ZERO Relíquias**.

### 6. ARCANO — *O Sexto Elemento: O Acorde do Paradoxo (`Astris`)*
* **Mecânica atual:** Recompensa gestão de mão cheia (*Ressonância Arcana*: `+1 ATQ` com 4+ cartas na mão), manipulação de compra (*Elo Espiritual*), proteção rúnica (*Casca Ancestral*).
* **Papel na Lore:** A própria linguagem geométrica da **Matriz Una** antes de se partir — observa tempo, espaço e regras. Enquanto os outros 5 elementos representam matéria e fluxo do mundo, **Arcano manipula as leis da própria invocação** (energia, ordem do grimório, mão cheia, evolução).
* **Lacuna (`[LACUNA / CONFLITO]`):** Tem 1 Magia (`Correntes de Sabedoria`) e 1 Relíquia (`Lente Arcana`), mas ainda não explora sua assinatura exclusiva prometida no GDD (`AnalysisView.tsx`): *efeitos ligados a Selo Evolutivo, troca de posição ou manipulação temporal*.

---

## 3. Onda 1 de Suporte Elemental (`[DECISÃO APROVADA — 2027-01-01]`)

1. **Paridade Básica Concluída (+6 cartas inéditas com arte 4:3 em `public/assets/cards/`):**
   - **Terra (`earth`):** `spell_007` *Muralha de Sílex* + `relic_007` *Núcleo de Quartzo* *(agora 1 Magia, 2 Relíquias)*.
   - **Ar (`air`):** `spell_008` *Corte de Rajada* + `relic_008` *Pluma de Tempestade* *(agora 1 Magia, 1 Relíquia)*.
   - **Natureza (`nature`):** `spell_009` *Seiva Ancestral* + `relic_009` *Coração de Musgo* *(agora 1 Magia, 1 Relíquia)*.
   - Todos os **6 elementos** agora possuem **1 linhagem completa (9 criaturas) + pelo menos 1 Magia e 1 Relíquia**.
2. **Preservar os arquétipos de `ELEMENT_MATRIX`:** Nunca reintroduzir multiplicadores `2x` nem quebrar o `netIndex = 0`.
3. **Evoluções futuras com troca de elemento (espaço reservado):** Apenas formas Estágio II/III justificadas pela Lore (ex.: *Terra + Fogo = Magma*; *Água + Ar = Tempestade*; *qualquer Acorde + Arcano = Ascensão Astral*) devem cruzar elementos.
