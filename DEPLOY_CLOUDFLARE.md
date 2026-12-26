# Deploy no Cloudflare (Online 1v1 + Bot Local)

O projeto já está preparado com **Cloudflare Workers + Durable Objects (SQLite, compatível com o plano gratuito) + Static Assets** em `wrangler.toml` e `worker/index.ts`.

## Jeito mais fácil (direto pelo site, sem terminal)

1. Crie uma conta gratuita em **dash.cloudflare.com** (se ainda não tiver).
2. No menu lateral, clique em **Workers & Pages** → **Create** → aba **Continue with GitHub**.
3. Conecte sua conta GitHub e selecione o repositório **`Convickto/Arcana`**.
4. Na tela de configuração:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
   - (Se aparecer aviso de `ERESOLVE` na instalação, adicione a variável de ambiente de build `NPM_CONFIG_LEGACY_PEER_DEPS=true` ou use `npm install --legacy-peer-deps && npm run build` no comando de build.)
5. Clique em **Save and Deploy**. Em cerca de 1 minuto o Cloudflare gera seu endereço `https://arcana-tcg.<seu-subdominio>.workers.dev` com o jogo **e** o Duelo Online 1v1 funcionando no mesmo link.
6. Copie esse domínio (`arcana-tcg.<seu-subdominio>.workers.dev`) e adicione em **Firebase Console → Authentication → Settings → Authorized domains** para o login com Google funcionar lá também.

## Alternativa pelo terminal

1. `npm run build`
2. `npx wrangler login`
3. `npx wrangler deploy`

## O que roda automaticamente no Cloudflare

- **Assets estáticos (`./dist`)**: interface React, cartas, ilustrações e capas.
- **Fila Global (`Matchmaker` Durable Object)**: pareia jogadores por nível em `/api/matchmaker`.
- **Salas 1v1 autoritativas (`MatchRoom` Durable Object)**: valida grimórios, esconde a mão do oponente (Fog of War), aplica timer de 60s por turno via Alarms e suporta reconexão e rendição em `/api/room/:codigo`.
- **Fallback automático**: se ninguém entrar na fila em **12s** (ou em preview local), a partida inicia automaticamente contra o **algoritmo tático interno** escalado ao nível do jogador (`Iniciante`, `Intermediário`, `Avançado` ou `Mestre`).

