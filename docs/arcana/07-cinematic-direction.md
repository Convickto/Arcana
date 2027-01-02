# 07 — Cinematic Direction (`/ARCANA_CINEMATICS`)

---

## 1. Inventário Real de Vídeos & Áudio Hoje (`[FATO NO CÓDIGO]`)

Fontes: `src/data/cards.ts`, `src/game/evolutionVideo.ts`, `src/game/audio.ts`, `src/components/EvolutionVideoModal.tsx`.

- **Vídeos de Ação (`videoPath` ativos hoje): `29` de `72` cartas**
  - **Ignis:** `9/9` criaturas com vídeo ativo.
  - **Nympha:** `9/9` criaturas com vídeo ativo.
  - **Astris:** `9/9` criaturas com vídeo ativo.
  - **Terra:** `0/9` ativos (slots comentados aguardando arquivo final).
  - **Zephyr:** `0/9` ativos (slots comentados aguardando arquivo final).
  - **Sylva:** `0/9` ativos (slots comentados aguardando arquivo final).
  - **Magias:** `1/9` ativo (`spell_001` *Lança de Brasa*; `spell_007..009` adicionadas na Onda 1).
  - **Relíquias:** `1/9` ativo (`relic_001` *Garra de Obsidiana*; `relic_007..009` adicionadas na Onda 1).
- **Vídeos de Evolução (`evolutionVideoPath` ativos hoje): `16` transições**
  - **Ignis:** `8/8` slots preenchidos no código.
  - **Astris:** `8/8` slots preenchidos no código.
  - **Nympha / Terra / Zephyr / Sylva:** `0` ativos no código (comentados aguardando arquivos finais).
- **Áudio Atual:**
  - **BGM:** Motor em `src/game/audio.ts` + `src/game/bgmPlaylist.ts` tocando a faixa `/assets/aistudio/Subterranean_Pulse_cd32419a.mp3` em crossfade, com controle de volume persistente na tela inicial e na Arena.
  - **SFX:** Síntese Web Audio básica (marcada pelo criador como ponto futuro de substituição por áudio de alta qualidade após finalizar o BGM).

---

## 2. Alerta Técnico Crítico para os Vídeos em Produção (`[LACUNA / CONFLITO]`)

> **ATENÇÃO — IMPORTANTE ANTES DE PRODUZIR/PLUGAR OS VÍDEOS FALTANTES:**

Hoje há uma **dessincronia entre a árvore real de evolução e o sistema de slots de vídeo** em `src/data/cards.ts` e `src/game/evolutionVideo.ts`:

1. O código comenta e prepara arquivos seguindo sequência numérica linear (`001→002`, `002→003`, `003→004`, `004→005`, `005→006`, `006→007`, `007→008`, `008→009`).
2. **Porém, na regra real do jogo, as evoluções são RAMIFICADAS em 3 espécies:**
   - **Nunca acontecem no jogo:** `002 → 003`, `003 → 004`, `004 → 005`, `006 → 007`, `008 → 009`. *(Produzir vídeos para `004 → 005` ou `006 → 007` desperdiça geração de vídeo em transições que nunca existem na partida!)*
   - **Realmente acontecem no jogo (7 transições reais por família de 9 cartas):**
     1. `001 → 002` *(Base 1 → Rota A)*
     2. `001 → 003` *(Base 1 → Rota B)*
     3. `001 → 004` *(Base 1 → Rota C)*
     4. `002 → 009` *(Rota A → Estágio III)*
     5. `004 → 009` *(Rota C → Estágio III)*
     6. `005 → 006` *(Segunda espécie I → II)*
     7. `007 → 008` *(Terceira espécie I → II)*
     *(São **7 transições reais** por família — contra 8 slots lineares onde 5 nunca disparam na partida!)*

3. **Como `evolutionVideoVariants` já existe no código (`cards.ts` linha 66):** Basta mapear cada transição real com `evolutionVideoVariants` (especialmente em `003` vindo de `001`, `004` vindo de `001`, e `009` vindo tanto de `002` quanto de `004`) para que **100% das evoluções tenham morph exato de criatura correta → criatura correta**!

4. **Status em `2027-01-01` (`P-05a` `[IMPLEMENTADO]` / `P-05b` `[EM ANDAMENTO]`):**
   - Implementada `getCanonicalEvolutionTransitions(lineage, cardMap)` em `src/game/evolutionVideo.ts`, classificando automaticamente as 7 rotas reais de cada família em `'exact' | 'legacy_mismatch' | 'missing'`.
   - **Lote-piloto `Ignis` concluído (`7/7` exatas):** gerados via `gemini-omni-1.2-flash` (4s, 2 keyframes exatos, crop 4:3 `960x720` via `ffmpeg`, sem marca d'água) em `public/assets/videos/`:
     - `ignis_001_para_ignis_003.mp4` (*Ignis → Ignis Bastião*)
     - `ignis_001_para_ignis_004.mp4` (*Ignis → Ignis Solarion*)
     - `ignis_002_para_ignis_009.mp4` (*Ignis Draconar → Soberano Ignis-Sol*)
     - `ignis_004_para_ignis_009.mp4` (*Ignis Solarion → Soberano Ignis-Sol*, via `evolutionVideoVariants`)
   - **Restam:** `4` rotas legadas de *Astris* + `28` evoluções (*Nympha, Terra, Zephyr, Sylva* = 7 cada) = `32` evoluções + `43` vídeos de ação (`27` criaturas + `8` magias + `8` relíquias). Nenhum vídeo MP4 legado foi apagado do disco.

---

## 3. Direção Audiovisual Triple-A (`[DIREÇÃO PROPOSTA — PENDENTE]`)

1. **Duração & Ritmo em Batalha:**
   - **Vídeos de Evolução:** `3.5s – 4.5s` em velocidade normal, sempre com **toque para pular instantâneo** no online/local e controle de velocidade já existente (`EvolutionVideoModal.tsx`).
   - **Vídeos de Ação / Ataque:** Curtos e explosivos (`1.8s – 2.8s`) para não cansar o ritmo do turno em partidas de 8–10 minutos, priorizando **hit-stop**, impacto no Núcleo e clareza do alvo.
2. **Linguagem Visual da Evolução (Coerente com a Lore dos Acordes):**
   - Toda evolução deve transmitir **Ascensão de Oitava**: a criatura se dissolve brevemente em luz/runas do seu elemento (`Véu -> Arquétipo`) e emerge na nova forma — o que torna qualquer transformação (como *Coruja → Valkíria* ou *Nympha → Ninfa*) cinematograficamente crível e épica.
3. **Trilha & Efeitos Sonoros (Próxima Etapa após Vídeos):**
   - Múltiplas variações de BGM por momento (Tela Inicial contemplativa vs. Arena tensa vs. Clímax quando um Núcleo cai abaixo de 10 HP) usando `bgmPlaylist.ts`.
   - Pacote dedicado de SFX orgânicos/elementais substituindo os tons sintéticos atuais (impacto pesado, escudo de pedra, chama, água, brilho arcano, evolução).
