# Deploy no Cloudflare (Online 1v1 + Bot Local)

O projeto já está preparado com **Cloudflare Workers + Durable Objects + Static Assets** em `wrangler.toml` e `worker/index.ts`.

## Como publicar em 3 passos

1. **Gerar o build de produção**
   ```bash
   npm run build
   ```

2. **Entrar na sua conta Cloudflare**
   ```bash
   npx wrangler login
   ```

3. **Publicar o jogo + servidor 1v1 em tempo real**
   ```bash
   npx wrangler deploy
   ```

## O que roda automaticamente no Cloudflare

- **Assets estáticos (`./dist`)**: interface React, cartas, ilustrações e capas.
- **Fila Global (`Matchmaker` Durable Object)**: pareia jogadores por nível em `/api/matchmaker`.
- **Salas 1v1 autoritativas (`MatchRoom` Durable Object)**: valida grimórios, esconde a mão do oponente (Fog of War), aplica timer de 60s por turno via Alarms e suporta reconexão e rendição em `/api/room/:codigo`.
- **Fallback automático**: se ninguém entrar na fila em **12s** (ou em preview local), a partida inicia automaticamente contra o **algoritmo tático interno** escalado ao nível do jogador (`Iniciante`, `Intermediário`, `Avançado` ou `Mestre`), sem nenhuma IA externa conectada.
