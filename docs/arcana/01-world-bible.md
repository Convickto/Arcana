# 01 — World Bible (ARCANA)

> **Comando:** `/ARCANA_LORE` — **FASE 01: FUNDAÇÃO DO UNIVERSO**
> **Status da Fase:** `[DECISÃO APROVADA — 2027-01-01]` — **Direção A (*Os Acordes da Matriz Partida*)** aprovada oficialmente e refletida na interface e descrições das cartas.

---

## PARTE I — DIAGNÓSTICO DO QUE JÁ EXISTE NO PROJETO (`[FATO NO CÓDIGO]`)

1. **Título e Slogan Oficiais** (`index.html`, `src/components/TitleScreen.tsx`):
   - **ARCANA — `DESPERTE · EVOLUA · DOMINE`**
   - O slogan já estabelece um arco dramático em três verbos: **despertar** (início de poder/consciência), **evoluir** (transformação ativa em campo) e **dominar** (maestria sobre os elementos e sobre o duelo).
2. **O Protagonista ("Desperto")** (`src/game/engine.ts`, `src/game/cloudSyncModel.ts`):
   - O nome padrão do jogador no motor local e na conta é **`Desperto`** (`Desperto 1` vs `Desperto 2`).
   - Implicação direta: o jogador **não** é um "mago genérico" nem um "invocador sem rosto" — ele pertence a uma classe ou condição especial chamada **Desperto**.
3. **O Núcleo (30 HP)** (`src/game/engine.ts`, `src/components/ArenaInfoModal.tsx`, `src/data/cards.ts`):
   - Cada duelista protege seu **Núcleo** com `30` de vida inicial (`STARTING_CORE_HP = 30`).
   - Criaturas em campo protegem o Núcleo; golpes diretos só o atingem quando não há defensores em pé (ou por efeitos perfurantes como *Pulso Solar* / *Chuva de Cinzas* / *Lança de Brasa*).
   - Algumas cartas interagem diretamente com ele: *Vigia de Orvalho* ("protegendo o Desperto"), *Oráculo da Cerração* ("Mantém o Núcleo estável"), *Muralha de Maré* (+2 Vida ao Núcleo), *Amuleto de Pérola* (regenera 1 Vida do Núcleo por turno).
4. **Mecânica Única com Alto Potencial Narrativo** (`src/game/engine.ts`, `src/components/ArenaInfoModal.tsx`):
   - **Grimório Evolutivo fora do deck:** Criaturas Estágio II (5⚡) e III (7⚡) não ficam embaralhadas no baralho; ficam latentes na criatura após sobreviver 1 turno em campo.
   - **Véu de Ocultação:** Toda criatura recém-posicionada entra **virada para baixo** (identidade, atributos e passivas ocultas até agir, defender, sofrer magia ou evoluir).
   - **Mão Recarregável + Descarte Energético:** A mão completa até 3/4/5 cartas todo turno; descartar uma carta devolve seu custo em Energia e permite escolher 1 entre 3 cartas do Grimório.
   - **Fim por Esgotamento Total:** Não há dano de fadiga; o jogador perde imediatamente se ficar sem cartas no deck, na mão e na mesa ao mesmo tempo.
   - **Enciclopédia de Descobertas (`discoveredIds`):** O catálogo não se abre inteiro por padrão — as formas evoluídas desconhecidas mostram apenas sua silhueta/existência até serem ativadas em combate.
5. **Simbolismo Visual das 54 Criaturas e da Capa (`TitleScreen.tsx`, `/public/assets/cards/`)**:
   - A arte da tela inicial mostra **Soberano Ignis-Sol** (dragão alado solar) e **Leviatã Nympha-Real** (serpente marinha coroada) enfrentando-se **sob um eclipse cósmico** — um momento claramente ritualístico/apoteótico.
   - Cada uma das 6 "linhagens" (`Ignis`, `Nympha`, `Terra`, `Zephyr`, `Sylva`, `Astris`) contém **3 espécies distintas** (ex.: lagarto + raposa + tartaruga em Ignis; axolote + peixe-espada + garça em Nympha) e, em algumas rotas, mudanças bruscas de forma (axolote → ninfa humanoide → leviatã; coruja → valquíria; raposa alada → arconte guerreiro).

---

## PARTE II — LACUNAS E CONFLITOS NARRATIVOS IDENTIFICADOS (`[LACUNA / CONFLITO]`)

1. **Vazio Mitológico Central:** `AnalysisView.tsx` reconhece explicitamente que hoje há apenas fragmentos sem explicação do que é o Núcleo, por que existem criaturas/evoluções, quem ameaça o mundo e por que dois Despertos lutam.
2. **Contradição "Linhagem vs. Espécie":** O jogo chama os 6 grupos de "linhagens" (`ignis`, `nympha` etc.), mas coloca animais biologicamente sem relação dentro da mesma família e evolui anfíbios/aves em humanoides guerreiros ou ninfas. Sem uma explicação ontológica de *o que são as criaturas*, isso parece erro de catálogo em vez de traço do universo.
3. **Relação Nublada entre Cartas, Grimório e Campo:** Não está definido na ficção por que evoluções de Estágio II/III não estão no deck, por que o oponente não vê a criatura ao entrar (carta oculta), nem por que uma relíquia continua intacta quando uma criatura evolui.
4. **Falta de Antagonista / Urgência:** Sem uma ameaça maior ou propósito claro para o duelo 1v1, as partidas parecem apenas "rinha abstrata de monstros" sem peso dramático.
5. **Conflitos Textuais de Protótipo:** `gddAnalysis.ts` ainda cita "Núcleo de 20 HP" (no motor já é 30 HP) e `AnalysisView.tsx` afirma que apenas Fogo e Água têm criaturas (todos os 6 elementos já têm 54 criaturas ativas).

---

## PARTE III — TRÊS DIREÇÕES MITOLÓGICAS PARA ARCANA (`[DIREÇÃO PROPOSTA — PENDENTE]`)

Abaixo estão **três propostas genuinamente distintas** respondendo às 10 perguntas fundamentais do universo.

---

### DIREÇÃO A (RECOMENDADA) — *Os Acordes da Matriz Partida* (Fantasia Cósmico-Simbólica)

* **O que é o Núcleo:** No princípio, o mundo se sustentava sobre **A Matriz Una**, um coração cristalino que mantinha os 6 Princípios Elementais em equilíbrio. Quando ocorreu **A Fratura Silenciosa**, a Matriz se estilhaçou em milhares de **Núcleos** — sementes vivas de realidade e memória elemental. Cada Núcleo possui **30 Elos de Ressonância** (seus 30 HP): se os 30 Elos se rompem, o Núcleo adormece e perde sua voz no conflito.
* **Como surgiu o sistema de criaturas:** As criaturas de ARCANA **não são animais biológicos comuns** — são **Ecos Primordiais**, memórias vivas do mundo antigo que se condensam quando um Núcleo projeta Energia sobre os **Três Altares de Batalha** (os 3 slots da mesa).
* **Por que existem 3 espécies na mesma "linhagem" e por que mudam de forma ao evoluir:** As 6 famílias (`Ignis`, `Nympha`, `Terra`, `Zephyr`, `Sylva`, `Astris`) são **6 Acordes Elementais**, não espécies zoológicas. Um Acorde se manifesta em múltiplos símbolos (ex.: em *Ignis*, o lagarto é a faísca persistente, a raposa é a chama veloz, o jabuti é a brasa sólida). **Evoluir não é crescer biologicamente — é Desdobrar o Acorde:** ao sobreviver ancorado ao Núcleo, o Eco absorve o pulso de um ciclo inteiro e ascende para uma **forma arquetípica mais elevada** daquele Elemento. É por isso que um *Axolote* pode ascender em *Serpente/Leviatã* ou despertar uma forma espiritual (*Ninfa Ancestral*), e uma *Coruja de Brisa* pode encarnar a própria *Valkíria dos Ventos*.
* **O que são os Despertos:** Mortais comuns vivem na superfície fragmentada sem ouvir os Acordes. Um **Desperto** é alguém cujo espírito entrou em sintonia irreversível com um Núcleo — herdando o dever e o poder de conduzir Ecos, lançar *Incisões de Vontade* (Magias) e ancorar *Relíquias* (objetos de memória que sobrevivem às mudanças de forma do Eco porque se fundem à essência do Altar, não ao corpo temporário).
* **Por que as cartas entram ocultas:** O Núcleo projeta primeiro um **Selo do Véu** — a forma só se revela ao mundo físico no instante em que age, bloqueia ou ascende.
* **Qual é a ameaça e o conflito central:**
  1. **A Ameaça Profunda — *O Silêncio Cinzento*:** Nas frestas da Fratura cresce uma entropia sem forma nem elemento que apaga a memória dos Núcleos e transforma regiões inteiras em deserto mudo. *(Na regra do jogo: se você fica sem cartas no Grimório, na mão e na mesa, o Silêncio venceu por esgotamento total!)*
  2. **O Conflito dos Despertos — *A Convergência do Eclipse*:** Núcleos dispersos não bastam para deter o Silêncio; a Matriz exige um **Núcleo Soberano** capaz de reescrever a harmonia dos 6 Acordes. Sob cada **Eclipse** (arte da tela inicial), Despertos duelam não por crueldade, mas por **Prova de Ressonância**: vencer fortalece seu Núcleo e desperta páginas perdidas do **Grimório de Arcanos** (`Enciclopédia`).
* **Papel do jogador:** Você é um **Desperto Recém-Eclodido** reconstruindo seu Grimório duelo a duelo, aprendendo a combinar os 6 Acordes para dominar o Eclipse antes que o Silêncio apague os últimos Núcleos.

---

### DIREÇÃO B — *A Liga dos Forjadores de Núcleos* (Alquimia Industrial & Guerra de Cidadelas)

* **O que é o Núcleo:** Um **Reator Alquímico Vivo** forjado em fornalhas arcanas por seis Cidadelas elementais para alimentar energia mágica em um mundo sem sol.
* **Criaturas & Evolução:** Homúnculos e quimeras bio-alquímicas sintetizadas em laboratório; evoluir significa injetar catalisadores (5⚡ e 7⚡) para transmutação forçada de chassi (explica mudanças de forma como laboratório artificial).
* **Despertos & Conflito:** Duelistas-engenheiros contratados pelas Cidadelas disputando monopólio energético em arenas sancionadas. Ameaça: colapso energético global e guerras entre guildas.
* **Fraqueza:** Esfria a poesia do título *"Desperto"*, do *"Eclipse"* da capa e destoa da espiritualidade natural de *Sylva* e *Astris*.

---

### DIREÇÃO C — *Os Sonhos do Arquiteto* (Plano Onírico & Psicologia Elemental)

* **O que é o Núcleo:** O foco de **lucidez psíquica** da mente do Desperto dentro de um oceano coletivo de sonhos compartilhados.
* **Criaturas & Evolução:** Totens e arquétipos do inconsciente humano; evoluir é aprofundar o sonho (explica perfeitamente metamorfoses surreais como coruja → valquíria).
* **Despertos & Conflito:** Pessoas que acordaram dentro do Sonho Coletivo (*Despertos*) tentando impedir um Pesadelo primordial de acordar o Sonhador.
* **Fraqueza:** Quando "tudo é sonho", o impacto tático de destruir um Núcleo, equipar uma armadura física (*Égide de Basalto*) ou perder criaturas perde peso material e risco percebido.

---

## PARTE IV — AVALIAÇÃO CRÍTICA COMPARATIVA

| Critério (0–10) | Direção A: *Acordes da Matriz* | Direção B: *Forjadores de Núcleos* | Direção C: *Sonhos do Arquiteto* |
| --- | :---: | :---: | :---: |
| Originalidade de identidade | **9.5** | 7.0 | 8.0 |
| Conexão com as mecânicas atuais | **10.0** | 8.0 | 7.5 |
| Explicação natural das artes & 3 espécies | **9.5** | 8.0 | 9.0 |
| Adesão ao título *"Desperto"* e slogan | **10.0** | 6.0 | 8.5 |
| Facilidade de compreensão pelo jogador | **9.0** | 8.5 | 6.5 |
| Potencial de expansão (PvE, modos, cosméticos) | **10.0** | 8.5 | 8.0 |

---

## PARTE V — DECISÃO DO DIRETOR CRIATIVO: CÂNONE RECOMENDADO (`DIREÇÃO A`)

Como Diretor Criativo, **adoto a Direção A (*Os Acordes da Matriz Partida*) como espinha dorsal oficial proposta para ARCANA**, sujeita ao seu OK final para aplicação nos textos da UI.

### Respostas Consolidadas às 10 Perguntas Fundamentais

1. **O que é o Núcleo?** Um fragmento vivo e consciente da **Matriz Una** despedaçada, composto por **30 Elos de Ressonância** que mantêm um Desperto conectado aos Acordes do mundo.
2. **Origem, natureza e propósito:** Nasceu da *Fratura Silenciosa*. Cada Núcleo guarda a memória latente de como reconstruir a harmonia dos 6 elementos — mas precisa acumular ressonância suficiente antes que o *Silêncio Cinzento* o apague.
3. **Por que existem criaturas e por que evoluem?** Criaturas são **Ecos Elementais** condensados pelo Núcleo a partir do Grimório. Elas evoluem porque, ao sobreviverem ancoradas em campo, absorvem Energia suficiente para **ascender de arquétipo** dentro do seu Acorde (de instinto bruto → forma de guerra/guardião/espírito → encarnação soberana).
4. **O que significa ser um Desperto?** É quem sobreviveu ao despertar de um Núcleo adormecido, ganhando a capacidade de ouvir os 6 Acordes, conjurar Ecos ocultos sob o Véu e disputar a Convergência.
5. **Relação entre criaturas, elementos, relíquias e cartas Arcanas:**
   - **Elementos (6 Acordes):** São as 6 frequências fundamentais da Matriz.
   - **Criaturas (Ecos):** Formas vivas ancoradas nos 3 Altares do Núcleo.
   - **Magias (Incisões):** Golpes diretos de vontade que dispensam forma física.
   - **Relíquias (Âncoras de Memória):** Artefatos de antigos Despertos que se fundem ao *Altar/essência* do Eco — por isso permanecem quando ele evolui.
6. **O que conecta todas essas entidades?** Todas nascem da mesma **Energia da Matriz**: quanto mais íntegro um Núcleo e mais rico o Grimório de Descobertas, mais formas do mundo antigo voltam a existir.
7. **Qual é o conflito central?** A **Convergência do Eclipse**: apenas os Núcleos mais harmonizados e resistentes conseguirão unificar os 6 Acordes para refundar a Matriz; quando dois Despertos se encontram na Arena dos Selos, seus Núcleos duelam por supremacia de ressonância.
8. **Quem ou o que representa a ameaça?** Em nível pessoal, o **Desperto rival** tentando impor seu próprio Acorde. Em nível cósmico, **O Silêncio Cinzento** — a entropia que corrói Núcleos inativos e apaga cartas/memórias até o vazio absoluto (representado mecanicamente pela derrota por esgotamento total de deck + mão + campo).
9. **Por que o jogador participa desse conflito?** Porque seu Núcleo acabou de despertar com o Grimório quase apagado. Cada vitória e cada evolução testemunhada em duelo restaura páginas perdidas na Enciclopédia e aproxima seu Núcleo do grau Soberano.
10. **Qual é o significado narrativo da evolução?** É **transcendência sob pressão**: não basta nascer forte — o Eco precisa sobreviver a um turno exposto ao inimigo para merecer sua próxima oitava de poder, escolhendo *como* responder ao duelo (agressão, muralha ou maestria arcana/espiritual).

---

## PARTE VI — GLOSSÁRIO CANÔNICO PROPOSTO (PARA FUTURA ADOÇÃO NA UI)

| Termo na Interface Atual | Significado na Lore (Direção A) |
| --- | --- |
| **Desperto** | O jogador sincronizado a um Núcleo. |
| **Núcleo (30 HP)** | Os 30 Elos de Ressonância do fragmento da Matriz. |
| **Grimório / Baralho** | Memórias base que o Desperto já consegue invocar de imediato. |
| **Linhagem** *(ajuste recomendado → **Acorde** ou **Clã**)* | Família elemental composta por até 3 espécies simbólicas (Ecos) que compartilham o mesmo princípio elemental. |
| **Carta Oculta** | *Selo do Véu*: o Eco ainda está envolto em éter antes de se revelar em ação. |
| **Evolução Direta (5⚡ / 7⚡)** | *Ascensão de Oitava*: o Eco desperta formas superiores latentes fora do baralho. |
| **Descobertas (`Enciclopédia`)** | Memória do mundo recuperada cada vez que você testemunha ou ativa um Eco em duelo. |
| **Derrota por Grimório + Mão + Mesa vazios** | *Triunfo do Silêncio*: ausência total de Ecos para sustentar o Núcleo. |

---

## PARTE VII — PLANO DE POLIMENTO DE LORE NAS CARTAS EXISTENTES (SEM DESCARTAR ARTES)

Mesmo com a Lore dos *Acordes* justificando espécies diferentes no mesmo clã, três ajustes cirúrgicos nos dados das cartas elevam o nível de coerência para padrão Triple-A:

1. **Corrigir `evolutionVideoFrom` e lógica sequencial** em `nympha`, `terra`, `zephyr`, `sylva` e `astris` (já detalhado em `07-cinematic-direction.md`).
2. **Revisar textos de 5 cartas com salto visual extremo** para que a própria descrição celebre a metamorfose de Acorde (ex.: explicar na descrição de *Nympha das Marés* e *Nympha Ancestral* que o axolote primordial desperta uma forma espiritual das marés antes de convergir no Leviatã; explicar em *Valkíria dos Ventos* que a *Coruja de Brisa* assume a armadura da vigília eterna).
3. **Ajustar nomes discordantes da arte** (se aprovado): em `Terra`, *Golem-Bruma* (`terra_005`) e *Colosso de Espinhos* (`terra_006`) retratam claramente **golens de quartzo/cristal**, não bruma ou espinhos vegetais.
