# Especificação de Segurança Firestore — ARCANA

## 1. Invariantes de Dados

1. **Isolamento total por usuário (sem leitura pública / sem PII exposta):**
   - `/users/{userId}` e `/users/{userId}/matches/{matchId}` só podem ser lidos e criados pelo próprio usuário autenticado (`request.auth.uid == userId`).
   - Nenhuma coleção armazena e-mail, telefone ou endereço.
2. **Integridade de identidade e verificação:**
   - Todas as escritas exigem `request.auth != null`, `request.auth.uid == userId`, `request.resource.data.ownerId == request.auth.uid` e `request.auth.token.email_verified == true`.
3. **Integridade referencial (Master Gate):**
   - Nenhum registro em `/users/{userId}/matches/{matchId}` pode ser criado se o documento pai `/users/{userId}` não existir.
4. **Imutabilidade de histórico e campos imortais:**
   - `ownerId` e `createdAt` nunca mudam após criação.
   - Registros de partida (`matches`) são imutáveis (`update` e `delete` negados).
   - Todos os timestamps devem usar `serverTimestamp()` (`== request.time`).
5. **Limites estritos e listas finitas:**
   - `discoveredIds` limitado a `<= 30` itens; `activeDeck` entre `20` e `36` itens.
   - `matchesWon <= matchesPlayed` sempre garantido.
   - Todas as chaves permitidas e obrigatórias são validadas (`hasAll` + `hasOnly`).

## 2. "Dirty Dozen" Payloads (Tentativas de Ataque)

1. **Identity Spoofing (Create Profile):** Usuário `u1` tenta criar `/users/u1` com `ownerId: "u2"` -> `PERMISSION_DENIED`.
2. **Cross-User Read (GET Profile):** Usuário `u1` tenta ler `/users/u2` -> `PERMISSION_DENIED`.
3. **Cross-User Match Read (LIST Matches):** Usuário `u1` tenta listar `/users/u2/matches` -> `PERMISSION_DENIED`.
4. **Unverified Email Spoofing:** Usuário com `email_verified: false` tenta atualizar `/users/u1` -> `PERMISSION_DENIED`.
5. **Shadow Ghost Field:** Criar ou atualizar `/users/u1` incluindo `{ isAdmin: true }` -> `PERMISSION_DENIED`.
6. **Value Poisoning (Nickname):** Atualizar `nickname` para string vazia `""` ou string com 500 caracteres -> `PERMISSION_DENIED`.
7. **Array Bombing (discoveredIds):** Atualizar `discoveredIds` com 31 elementos ou tipo `int` no índice `0` -> `PERMISSION_DENIED`.
8. **Logical Inconsistency:** Atualizar `matchesWon: 10` com `matchesPlayed: 3` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery:** Criar `MatchRecord` com `createdAt` no futuro/passado (não `request.time`) -> `PERMISSION_DENIED`.
10. **Orphan Match Injection:** Criar `/users/u1/matches/m1` antes de existir `/users/u1` -> `PERMISSION_DENIED`.
11. **History Tampering (Update/Delete Match):** Tentar alterar `result: "defeat"` para `"victory"` ou apagar `/users/u1/matches/m1` -> `PERMISSION_DENIED`.
12. **ID Poisoning:** Tentar criar `/users/u1/matches/<150-char-invalid-id$!>` -> `PERMISSION_DENIED`.
