# NewRome v2 — Progresso de Implementação

## Status Geral

| Fase     | Descrição                                                        | Status    | Testes         |
| -------- | ---------------------------------------------------------------- | --------- | -------------- |
| Fase 1   | Base, Persistência, Segurança e API Autenticada                  | Concluída | 18/18 passando |
| Fase 2   | Motor de IA Agnóstico, Segurança de Prompt, Copiloto e Auditoria | Concluída | 31/31 passando |
| Fase 3   | Canal E-mail e Gatilhos Seguros                                  | Concluída | 39/39 passando |
| Fase 4   | Canal WhatsApp via Baileys v7                                    | Concluída | 47/47 passando |
| Fase 5   | Interface Web Moderna (`@newrome/web`)                           | Concluída | 51/51 passando |
| Fase 6   | Shell Desktop Electron (`@newrome/desktop`) e Documentação       | Concluída | 55/55 passando |
| Sprint 1 | Blindagem de Produção (P0 + Segurança P1)                        | Concluída | 59/59 passando |
| Sprint 2 | UX Completa e Estética de Produto Comercial (P2)                 | Concluída | 65/65 passando |
| Sprint 3 | Escala (FTS5), Observabilidade, E2E e CI Multiplataforma (P3)    | Concluída | 72/72 passando |

---

## Resumo de Validação Final

- `npm run check` (`format:check` + `lint` + `typecheck` + `test` + `build`): **exit code 0**
- `npm run test:coverage`: **30 arquivos, 72/72 testes passando**
  - Cobertura global (incluindo `.css`/`.json`/entrypoints Electron): **66.02% Stmts | 54.26% Branch | 56.99% Funcs | 67.67% Lines**
  - `apps/server/src/db`: **100%**
  - `packages/shared/src/schemas`: **94.33% Stmts**
  - `apps/server/src/ai/pii-masker.ts`: **95.55% Stmts / 100% Lines**
  - `apps/server/src/services/settings-service.ts`: **95.23% Stmts**
  - `apps/server/src/ai/post-validator.ts`: **94.73% Stmts**
  - `apps/server/src/services/conversation-service.ts`: **91.66% Stmts**
  - `apps/server/src/services/backup-service.ts`: **91.52% Stmts**
  - `apps/server/src/logging/log-store.ts`: **90.90% Stmts / 93.33% Lines**
  - `apps/server/src/services/guideline-service.ts`: **89.61% Stmts**
  - `apps/web/src/pages/ConversationsPage.tsx`: **83.60% Stmts / 85.71% Lines**

---

## Fase 1 — Base, Persistência, Segurança e API Autenticada

- `@newrome/shared`, `db/driver.ts`, `db/migrations.ts`, `security/secret-store.ts`, `realtime/ws-hub.ts`, `api/auth.ts`, `api/server.ts`, `SettingsService`, `ClientService`, `GuidelineService`, `TemplateService`, `ConversationService`, `BackupService`.

## Fase 2 — Motor de IA Agnóstico, Segurança de Prompt, Copiloto e Auditoria

- `ai/pii-masker.ts`, `ai/post-validator.ts`, `ai/cost-estimator.ts`, `ai/business-hours.ts`, `ai/provider-factory.ts`, `ai/ai-engine.ts`, `services/orchestrator-service.ts`, `services/eval-service.ts`, `api/phase2-routes.ts`.

## Fase 3 — Canal E-mail e Gatilhos Seguros

- `channels/types.ts`, `channels/email-filters.ts`, `channels/remote-trigger.ts`, `channels/email-adapter.ts`, `services/template-dispatch-service.ts`, `api/phase3-routes.ts`.

## Fase 4 — Canal WhatsApp via Baileys v7

- `channels/whatsapp/`: `jid-utils.ts`, `message-debouncer.ts`, `outbound-queue-worker.ts`, `audio-transcriber.ts`, `mobile-approval.ts`, `baileys-adapter.ts`.
- `runtime.ts`, `api/phase4-routes.ts`.

## Fase 5 — Interface Web Moderna (`@newrome/web`)

- `lib/api.ts`, `i18n/` (`pt.json` e `en.json`), `components/` (`Sidebar`, `Banners`, `StatusBadge`, `TokenGate`), 8 telas (`Dashboard`, `Copilot`, `Audit`, `Conversations`, `Guidelines`, `Templates`, `Clients`, `Settings`), `App.test.tsx` e `pages.test.tsx`.

## Fase 6 — Shell Desktop Electron (`@newrome/desktop`) e Documentação

- `src/tray-support.ts` (fallback seguro no Linux/GNOME sem AppIndicator).
- `src/secret-bridge.ts` (integração `safeStorage` detectando `basic_text` no Linux).
- `src/server-process.ts` (servidor em processo isolado `utilityProcess` com porta dinâmica, token aleatório e restart controlado).
- `src/main.ts` e `src/preload.ts` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, Tray com Botão de Pânico, bloqueio de navegação externa).
- `assets/icon.png` (gerado localmente via `node:zlib`) e `electron-builder.yml` (Windows NSIS + Linux AppImage/deb).
- `README.md` e `ARCHITECTURE.md`.
- Testes: `tray-support.test.ts` e `secret-bridge.test.ts`.
- **Pendências para testar com ambiente real (fora do sandbox):**
  1. Testar conexão real com provedores de IA (BYOK/Ollama), IMAP/SMTP e pareamento QR do Baileys (usando número dedicado).
  2. Rodar `electron-builder` em Windows/Linux para gerar os binários finais em `release/`.

---

## Sprint 1 — Blindagem de Produção (P0 + Segurança P1)

- **Empacotamento autossuficiente para Electron (`apps/server/scripts/bundle.mjs` + `apps/desktop/electron-builder.yml`):**
  - Bundle ESM único `apps/server/bundle/server.mjs` gerado via `esbuild` com cópia automática dos ativos WASM (`baileys-core/dist/wasm/*.wasm`) e smoke test isolado em `/tmp` sem `node_modules` (`apps/server/src/bundle-smoke.test.ts`).
- **Correção completa do canal E-mail (`apps/server/src/channels/email-adapter.ts`):**
  - Mutex em `pollInbox()`, cursor persistido em `email_sync_state` (`uid_validity` + `last_uid`, migração `002_production_hardening`), `search(..., { uid: true })`, pré-validação leve de envelope/headers/tamanho (limite 5 MB) antes de baixar `{ source: true }`, e cabeçalhos `Auto-Submitted: auto-replied` + `X-Auto-Response-Suppress: All` no SMTP.
- **Copiloto, entrega real e resposta manual (`orchestrator-service.ts`, `conversation-service.ts`, `outbound-queue-worker.ts`):**
  - Preservação de `subject`, `inReplyTo` e `referencesHeader` nos rascunhos (`pending_drafts`) até o envio.
  - Status real de entrega nas mensagens (`delivery_status`: `queued`/`sending`/`sent`/`failed`/`cancelled`), recuperação de crash (`recoverStuckItems()`), evento WS `message:updated` e endpoint `POST /api/conversations/:id/reply`.
- **Baileys v7 & canais:**
  - Migração para `useSqliteAuthState` (`node:sqlite` + permissão `0600`), escalação de mensagens antigas (>30 min) após reconexão, auto-start persistido (`email.enabled`/`whatsapp.enabled`) no boot e suporte a `openai-compatible`/Groq na transcrição de áudio.
- **Segurança & DX:**
  - Remoção de `?token=` na URL do WebSocket (autenticação exclusiva via `Sec-WebSocket-Protocol`), `AuthRateLimiter` (HTTP 429), `redact` no Pino, `bodyLimit` explícito, permissões `0700`/`0600` no diretório de dados/DB/chaves, máscara de CPF sem pontuação com validação de dígitos verificadores (`pii-masker.ts`), `app.requestSingleInstanceLock()` + CSP no Electron e proxy Vite (`/api`, `/ws`, `/health`) em dev.
- **Validação Sprint 1:** `npm run check` exit code 0 (**26/26 arquivos, 59/59 testes**).

---

## Sprint 2 — UX Completa e Estética de Produto Comercial (P2)

- **Design System & Componentes Comerciais (`apps/web/src/index.css`, `components/`):**
  - Tokens `@theme` refinados (paleta índigo NewRome, foco acessível, tipografia tabular/monospace), `ToastProvider` global com animações, `ConfirmModal` acessível (`Escape`/backdrop) em todas as ações destrutivas (excluir cliente, orientação, eval, template e logout do WhatsApp), `EmptyState` e `Skeleton`/`CardSkeleton`.
- **Onboarding & Navegação Responsiva (`OnboardingCard.tsx`, `Sidebar.tsx`, `App.tsx`):**
  - Checklist de 4 passos no Dashboard com botão de 1 clique **"Carregar 3 orientações de exemplo"** (em `pt` e `en`).
  - Drawer mobile responsivo (`< md`) + indicador de conexão WebSocket ao vivo (`Tempo real ativo` / `Reconectando...`).
  - Atualização em tempo real nas telas abertas via eventos WS (`draft:created`/`updated`, `message:received`/`updated`, `audit:logged`, `dispatch:completed`) + notificação nativa do SO quando chega rascunho em segundo plano.
- **Fluxos Completos nas Telas:**
  - `ConversationsPage`: compositor de resposta manual (`POST /api/conversations/:id/reply`) com badges de entrega real (`queued`, `sending`, `sent`, `failed`, `cancelled`) e pausa automática de handoff.
  - `GuidelinesPage` e `TemplatesPage`: modo completo de edição (`PATCH`) + toggle de orientação ativa + confirmação em modal.
  - `CopilotPage`: atalho `Ctrl+Enter` / `Cmd+Enter` para aprovar e enviar durante edição.
  - `SettingsPage`: cobertura integral dos parâmetros do backend — grade de horários de atendimento por dia (dom–sáb) + fuso + mensagem fora do expediente, portas/TLS/polling/blocklist de E-mail, filtro/delays/rate-limits/newsletters/blocklist do WhatsApp e DDI padrão (`defaultCountryCode`).
- **Validação Sprint 2:** `npm run check` exit code 0 (**27/27 arquivos, 65/65 testes** incluindo `apps/web/src/pages/sprint2.test.tsx`).

---

## Sprint 3 — Escala (FTS5), Observabilidade, E2E e CI Multiplataforma (P3)

- **Escala com SQLite FTS5 (`003_guidelines_fts`, `guideline-service.ts`, `backup-service.ts`, `ai-engine.ts`):**
  - Tabela virtual `guidelines_fts` (`unicode61 remove_diacritics 2`) sincronizada automaticamente em `create`, `update`, `delete` e `importEncrypted`.
  - `GuidelineService.searchRelevant()` usa busca direta para bases <= 30 orientações e ranking BM25 top-15 para bases maiores, com sanitização segura contra operadores FTS5 malformados (`buildSafeFtsQuery`) e fallback automático.
  - Coberto por `apps/server/src/services/guideline-fts.test.ts` (base com 60 orientações, diacritics pt-BR, update/delete e queries malformadas).
- **Observabilidade e Diagnóstico (`logging/log-store.ts`, `api/server.ts`, `SettingsPage.tsx`):**
  - `LogStore` com gravação JSONL rotativa (5 MB, 3 arquivos, `0600`), ring buffer em memória e redação automática de tokens/senhas/chaves (`Bearer`, `sk-`, `newrome-token.`, `apiKey`, `password`, `remoteTriggerPin`).
  - Endpoints autenticados `GET /api/diagnostics/logs` e `GET /api/diagnostics/bundle` + painel **Diagnóstico e Suporte** em Configurações (visualizador ao vivo + botão de exportação `.json`).
  - Coberto por `apps/server/src/logging/log-store.test.ts`.
- **Testes E2E do Pipeline Completo (`apps/server/src/e2e-pipeline.test.ts`):**
  - Valida de ponta a ponta via `createFullServer` (com mocks de fronteira): E-mail IMAP (`{ uid: true }`) -> Copiloto (preservando `Re: Subject` e `In-Reply-To`) -> `POST /api/drafts/:id/approve` -> fila -> SMTP (`Auto-Submitted: auto-replied`) -> status `sent`; WhatsApp debounce 3 mensagens -> Híbrido -> `fromMe` handoff -> `POST /api/conversations/:id/reply` -> fila -> `resume`; e redação de segredos em `/api/diagnostics/*`.
  - Durante a execução, o E2E detectou e corrigiu um mismatch real de contrato entre `POST /api/conversations/:id/reply` e `ApiClient.replyConversation` / `ConversationsPage`.
- **CI Multiplataforma & Documentação:**
  - Adicionado `.github/workflows/ci.yml` com matriz `ubuntu-latest` + `windows-latest` em Node 24 (`npm ci`, `npm run check`, `npm run test:coverage`).
  - `README.md` e `ARCHITECTURE.md` atualizados com a arquitetura final pronta para produção.
- **Validação Sprint 3:** `npm run check` e `npm run test:coverage` com **exit code 0** (**30/30 arquivos, 72/72 testes**).
