# Publicar ARCANA no GitHub Pages (com Firebase)

O jogo já está preparado para rodar no **GitHub Pages** usando caminhos relativos (`base: './'`) e salvar progresso, deck, cartas descobertas e histórico de partidas no **Firebase Firestore** (via Login com Google).

## Como publicar em 3 passos

1. **Enviar o código para o GitHub**
   Use o botão do **GitHub** no AI Studio para sincronizar este projeto com `Convickto/Arcana` (sem o arquivo dentro de `.github/workflows/`, o push não exige permissão extra de workflows).

2. **Criar o workflow direto no GitHub**
   No seu repositório `Convickto/Arcana`:
   - Vá em **Settings → Pages → Source** e escolha **GitHub Actions**.
   - Clique em **Add file → Create new file**, nomeie como **`.github/workflows/deploy-pages.yml`**, cole o conteúdo abaixo e clique em **Commit changes...**:

```yaml
name: Deploy ARCANA to GitHub Pages

on:
  push:
    branches: ['main']
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm install --legacy-peer-deps
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist

  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

3. **Autorizar o domínio no Firebase Auth**
   Para o login com Google funcionar em `https://convickto.github.io/Arcana/`, abra o [Firebase Console](https://console.firebase.google.com/project/proverbial-spark-jf900/authentication/settings) → **Authentication → Settings → Authorized domains** e adicione:
   `convickto.github.io`
