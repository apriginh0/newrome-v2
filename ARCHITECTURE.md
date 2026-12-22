# NewRome v2 — Arquitetura

## Visão Geral das Camadas

```text
+-----------------------------------------------------------------------+
|  @newrome/desktop (Electron 45)                                       |
|  - SingleInstanceLock + CSP + BrowserWindow (contextIsolation/sandbox)|
|  - System Tray (fallback seguro no Linux/GNOME sem AppIndicator)      |
|  - safeStorage bridge (detecta backend inseguro basic_text no Linux)  |
|  - utilityProcess.fork(resources/server/server.mjs) --->              |
+------------------------------------+----------------------------------+
                                     | token efêmero via IPC/preload
+------------------------------------v----------------------------------+
|  @newrome/server (Fastify 5 + WS)  <--- @newrome/web (React 19 + i18n)|
|  - Auth Bearer + Sec-WebSocket-Protocol + Rate Limiter (429)          |
|  - Host/Origin check (anti-CSRF / anti-DNS rebinding) + CSP           |
|  - SecretStore (AES-256-GCM) + permissões 0700/0600                   |
|  - DatabaseDriver (node:sqlite, WAL, FK, busy_timeout, FTS5)          |
|  - LogStore rotativo (JSONL redigido) + /api/diagnostics/*            |
|  - Orchestrator (simulation | copilot | hybrid | autonomous + Pânico) |
|  - AIEngine (Vercel AI SDK + Zod + PII + FTS5 top-K + Guardrails)     |
|  - EvalService & AuditLogs (tokens, custo estimado, versão do prompt) |
|  - ChannelAdapter:                                                    |
|      * EmailAdapter (ImapFlow UID cursor + Nodemailer + anti-spam)    |
|      * BaileysAdapter (useSqliteAuthState, LID/PN, debounce, handoff) |
|      * Futuro: WhatsApp Cloud API Oficial                             |
+-----------------------------------------------------------------------+
                        ^
                        | contratos Zod + tipos
                @newrome/shared
```

## Empacotamento Standalone para Desktop

- `apps/server/scripts/bundle.mjs` empacota `@newrome/server` e todas as suas dependências puramente JS em `apps/server/bundle/server.mjs` (via `esbuild`) e copia os binários WASM obrigatórios do `baileys-core` (`simd.wasm` e `nosimd.wasm`) para `apps/server/bundle/wasm/`.
- O `electron-builder.yml` embarca essa pasta diretamente em `resources/server`, garantindo execução offline sem `node_modules` em instaladores Windows (NSIS) e Linux (AppImage/`.deb`).
- `apps/server/src/bundle-smoke.test.ts` valida automaticamente o bundle copiando-o para `/tmp` isolado e confirmando boot + `/health` + `/api/status`.

## Modelo de Segurança

1. **API Local Autenticada e Rate-Limited:** todas as rotas `/api/*` exigem `Authorization: Bearer` e o WebSocket `/ws` exige subprotocolo `Sec-WebSocket-Protocol: newrome-token.<token>` (nunca `?token=` em query string, evitando vazamento em logs). Tentativas falhas seguidas sofrem bloqueio temporário (`HTTP 429`).
2. **Anti-DNS Rebinding, Anti-CSRF & CSP:** `onRequest` valida rigorosamente `Host` e `Origin`; respostas estáticas e o shell Electron aplicam `Content-Security-Policy`, `X-Content-Type-Options: nosniff` e `X-Frame-Options: DENY`; `bodyLimit` é explícito (2 MB padrão, 10 MB para importação de backup).
3. **Segredos Criptografados e Permissões de Disco:** diretórios de dados usam `0700` e arquivos sensíveis (`newrome.db`, `master.key`, `wa_auth.db`, `newrome.log`) usam `0600`. Segredos nunca são gravados em texto puro no SQLite (`SecretStore` usa `AES-256-GCM`). No Linux desktop, queda para `basic_text` exibe aviso explícito na UI.
4. **Anti-Prompt-Injection e Guardrails:**
   - Contexto isolado por conversa (nunca expõe dados de outros clientes).
   - Nenhuma ferramenta de ação externa é exposta ao modelo.
   - Saída estruturada obrigatória (`AIDecisionSchema` via Zod).
   - Pós-validador bloqueia respostas longas demais, marcadores internos e URLs/e-mails/telefones fora das orientações autorizadas.
5. **LGPD e Privacidade:** aviso explícito ao configurar IA em nuvem, mascaramento opcional de PII (CPF formatado e 11 dígitos com dígito verificador, CNPJ, CNJ, telefone, e-mail), política de retenção automática, logs com redação automática de credenciais e backup criptografado (`scrypt` + `AES-256-GCM`).
6. **Gatilho Remoto Seguro:** exige correspondência exata do endereço do remetente parseado e PIN validado em tempo constante (`timingSafeEqual`).

## Fluxos de Operação, Escala e Entrega Real

- **Escala com SQLite FTS5 (`003_guidelines_fts`):** bases com até 30 orientações ativas enviam o conjunto completo ao prompt; acima disso, `GuidelineService.searchRelevant()` recupera as top-15 mais relevantes via BM25 (`unicode61 remove_diacritics 2`) com sanitização segura de consulta e fallback automático.
- **Modos da IA:** `simulation`, `copilot`, `hybrid`, `autonomous` + **Botão de Pânico Global** (cancela fila e atualiza status das mensagens para `cancelled`).
- **Entrega Real & Recuperação de Crash:** cada mensagem enviada (IA, Copiloto ou resposta manual via `POST /api/conversations/:id/reply`) grava `delivery_status` (`queued` -> `sending` -> `sent`/`failed`/`cancelled`), emite `message:updated` via WebSocket e recupera itens travados em `sending` no boot (`recoverStuckItems()`).
- **E-mail Robusto:** `EmailAdapter` mantém cursor em `email_sync_state` (`uid_validity` + `last_uid`), usa `{ uid: true }`, inspeciona envelope/headers/tamanho (máx. 5 MB) antes de baixar `{ source: true }`, preserva `Subject`/`In-Reply-To`/`References` no Copiloto e envia `Auto-Submitted: auto-replied` + `X-Auto-Response-Suppress: All` para evitar loops.
- **WhatsApp (`BaileysAdapter`):** usa `useSqliteAuthState` (`node:sqlite`), suporta LID/PN/`remoteJidAlt`, agrupa mensagens curtas (debounce), escala mensagens antigas (>30 min após reconexão) para revisão humana, pausa automação em `fromMe` e aplica fila persistente anti-ban.

## Observabilidade e Diagnóstico

- `LogStore` (`apps/server/src/logging/log-store.ts`) registra eventos estruturados em JSONL rotativo (5 MB, 3 arquivos, permissão `0600`) com redação automática de tokens/senhas/chaves.
- `GET /api/diagnostics/logs` e `GET /api/diagnostics/bundle` alimentam o painel **Diagnóstico e Suporte** em Configurações, permitindo exportar telemetria completa sem expor segredos ou conteúdos de conversas.

## Evolução Comercial Futura (Sem DRM Local Frágil)

Como bloqueios locais em apps distribuídos podem ser contornados, a recomendação para um futuro modelo freemium/pago é manter o núcleo local limpo e monetizar **serviços gerenciados**:

- Créditos de IA integrados (sem exigir que o usuário leigo crie chave de API);
- Backup automático criptografado na nuvem;
- Relay HTTPS gerenciado para WhatsApp Business Cloud API oficial;
- Acesso remoto seguro ao painel sem configurar VPS/túnel.
