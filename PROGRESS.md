# NewRome v2 — Progresso de Implementação

## Status Geral

| Fase     | Descrição                                                            | Status    | Testes           |
| -------- | -------------------------------------------------------------------- | --------- | ---------------- |
| Fase 1   | Base, Persistência, Segurança e API Autenticada                      | Concluída | 18/18 passando   |
| Fase 2   | Motor de IA Agnóstico, Segurança de Prompt, Copiloto e Auditoria     | Concluída | 31/31 passando   |
| Fase 3   | Canal E-mail e Gatilhos Seguros                                      | Concluída | 39/39 passando   |
| Fase 4   | Canal WhatsApp via Baileys v7                                        | Concluída | 47/47 passando   |
| Fase 5   | Interface Web Moderna (`@newrome/web`)                               | Concluída | 51/51 passando   |
| Fase 6   | Shell Desktop Electron (`@newrome/desktop`) e Documentação           | Concluída | 55/55 passando   |
| Sprint 1 | Blindagem de Produção (P0 + Segurança P1)                            | Concluída | 59/59 passando   |
| Sprint 2 | UX Completa e Estética de Produto Comercial (P2)                     | Concluída | 65/65 passando   |
| Sprint 3 | Escala (FTS5), Observabilidade, E2E e CI Multiplataforma (P3)        | Concluída | 72/72 passando   |
| v2.0-RC  | Plano Conjunto Engenharia + Design (Frentes A, B e C)                | Concluída | 82/82 passando   |
| v2.0 GA  | Plano GA — Blindagem IA/LGPD, Ativação 2-min e Escala Comercial      | Concluída | 93/93 passando   |
| v2.1     | Estratégia Modular, IA por Assinatura (CLI), Casos/Prazos e Tradutor | Concluída | 100/100 passando |

---

## Resumo de Validação Final

- `npm run check` (`format:check` + `lint` + `typecheck` + `test` + `build`): **exit code 0**
- `npm run test:coverage`: **37 arquivos, 100/100 testes passando**
  - Cobertura global (incluindo `.css`/`.json`/entrypoints Electron): **65.63% Stmts | 54.97% Branch | 57.79% Funcs | 67.28% Lines**
  - `apps/server/src/db`: **100%**
  - `apps/server/src/services/plan-capabilities.ts`: **100%**
  - `apps/server/src/services/settings-service.ts`: **97.77% Stmts**
  - `apps/server/src/ai/pii-masker.ts`: **95.55% Stmts / 100% Lines**
  - `apps/server/src/ai/post-validator.ts`: **95.23% Stmts / 93.33% Branch**
  - `packages/shared/src/schemas`: **92.95% Stmts**
  - `apps/desktop/src/tray-support.ts`: **92.30% Stmts / 100% Funcs**
  - `apps/server/src/services/conversation-service.ts`: **92.18% Stmts**
  - `apps/server/src/logging/log-store.ts`: **90.90% Stmts / 93.33% Lines**
  - `apps/server/src/services/backup-service.ts`: **90.00% Stmts**
  - `apps/server/src/services/guideline-service.ts`: **89.61% Stmts**
  - `apps/server/src/services/client-service.ts`: **89.51% Stmts / 91.85% Lines**
  - `apps/server/src/services/csv-service.ts`: **87.30% Stmts**
  - `apps/server/src/ai/ai-engine.ts`: **83.67% Stmts / 84.21% Lines**
  - `apps/server/src/channels/email-filters.ts`: **83.14% Stmts**
  - `apps/server/src/services/case-service.ts`: **72.67% Stmts / 76.07% Lines**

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

---

## Release Candidate (v2.0-RC) — Plano Conjunto Engenharia + Design

- **Frente A — Correções de Engenharia & Desktop (`da6e585`):**
  - Migração `004_release_candidate`: `conversations.last_subject`, `outbound_queue.is_automated`, `template_dispatches.queue_item_id`.
  - `ConversationService.getMessages()` corrigido para retornar as últimas `N` mensagens reordenadas cronologicamente + paginação `before` (testado com 120 mensagens em `conversation-service.test.ts`).
  - Respostas manuais por e-mail preservam `Re: <Assunto Original>` e omitem `Auto-Submitted` conforme RFC 3834 (enquanto disparos automáticos/templates mantêm `Auto-Submitted: auto-replied`).
  - `EmailAdapter.pollInbox()` libera o lock IMAP antes de acionar a IA (lote máximo de 20/ciclo).
  - `AIEngine` mantém FTS5 top-15 no prompt, mas valida URLs/contatos no guardrail contra todas as orientações ativas (zero falsos positivos entre turnos).
  - `TemplateDispatchService` unificado com `OutboundQueueWorker` (status real `queued` -> `sent`/`failed` em E-mail e WhatsApp).
  - Ícones gerados em `512×512` (`icon.png`, compatível com NSIS Windows e Linux HiDPI) e `24×24` (`tray-icon.png`), e System Tray respeitando `shouldCreateTray` no GNOME com labels localizados (`pt`/`en`) + Pausar/Retomar Pânico.
- **Frente B — Experiência de Atendimento (`1762171`):**
  - `ConversationsPage`: layout travado no viewport + auto-scroll, carregamento de mensagens antigas, busca de conversas, telefones/JIDs formatados (`+55 (11) 99999-8888`), horários, badges de autoria (`IA`, `Copiloto`, `Manual`), `<textarea>` multi-linha com `Ctrl+Enter` e alternância Lista ↔ Chat no mobile.
  - `CopilotPage`: badges semânticos de confiança, contexto expansível das últimas mensagens na própria fila e link direto **"Abrir na Inbox"**.
  - `DashboardPage`: cards estruturados no Chat de Simulação (chip de ação, confiança, alerta de guardrail e justificativa).
  - `GuidelinesPage`: barra de busca conectada à API.
  - `TemplatesPage`: detecção automática de variáveis `{VAR}` com inputs dinâmicos, filtro + _"Selecionar todos"_ para clientes e `ConfirmModal` antes de disparos em lote.
- **Frente C — Configurações, Coesão Visual & Acessibilidade:**
  - `SettingsPage` reorganizada em 5 abas (`IA e Operação`, `E-mail`, `WhatsApp`, `Segurança e Backup`, `Diagnóstico`) + seletor rápido de idioma no cabeçalho, opções técnicas recolhidas em _"Opções avançadas"_, 100% dos `<select>` em linguagem humana (`pt`/`en`) e barra flutuante de alterações não salvas (_Descartar_ / _Salvar_).
  - `TokenGate` alinhado ao design system Indigo, `PanicBanner` evoluído para Topbar Operacional compacta (modo atual + status ao vivo dos canais + Pânico) e `ConfirmModal` com foco inicial seguro em _Cancelar_, focus-trap por `Tab`/`Shift+Tab` e restauração de foco ao fechar.
- **Validação Final v2.0-RC:** `npm run check` e `npm run test:coverage` com **exit code 0** (**32/32 arquivos, 82/82 testes**, **67.54% Stmts / 69.31% Lines**).

---

## Plano v2.0 GA (General Availability) — 3 Frentes

- **Frente 1 — Blindagem IA, Anti-Ban & Dados (`32303d2`):**
  - Bloqueio de vazamento de placeholders de PII (`[CPF]`, `[CNPJ]`, `[PROCESSO_CNJ]`, `[TELEFONE]`, `[EMAIL]`) em `post-validator.ts` (evitando respostas robóticas ao cliente).
  - Matching flexível do 9º dígito brasileiro (`buildBrazilPhoneVariants`) para JIDs WhatsApp legados de 12 dígitos vs 13 dígitos + bloqueio de contatos duplicados (`409`).
  - `stripQuotedEmailReply()` em `email-filters.ts` removendo threads citadas (`On ... wrote:`, `Em ... escreveu:`, `-----Original Message-----`, linhas `>`) antes de enviar ao modelo de IA.
  - Migração `005_ga_hardening` com índice `idx_outbound_queue_channel_sent_at` para rate limit persistente em SQLite (sobrevive a reinícios) + teto diário `maxMessagesPerDay` (padrão 250).
  - Compliance LGPD Art. 18: expurgo opcional de histórico ao excluir cliente (`DELETE /api/clients/:id?purgeHistory=true`), dossiê individual exportável (`GET /api/clients/:id/dossier`) e backup criptografado com opção `includeHistory` (padrão `false`, metadados + mensagens opcionais).
  - Detecção de contatos WhatsApp frios (`POST /api/templates/check-cold`) sem interação prévia para alerta anti-ban.
  - Importação/exportação CSV RFC 4180 (detecção automática de `,` vs `;` do Excel BR e remoção de BOM UTF-8) para Clientes, Orientações e Auditoria (`csv-service.ts`).
  - Contadores de ROI operacional em `AIEngine.getAuditSummary()` (`autoRepliedCount`, `draftedCount`, `estimatedMinutesSaved`) e arquitetura de licenciamento/planos (`plan-capabilities.ts` com perfis `self_hosted`, `free` e `pro`).
- **Frente 2 — Ativação em 2 Minutos & UX Final (`d53d62f`):**
  - Presets de 1 clique em `SettingsPage` para IA (OpenAI, Google Gemini, Anthropic Claude, Groq, OpenRouter, Ollama + `<datalist>` de modelos recomendados) e E-mail (Gmail, Outlook/365, Zoho, iCloud + dicas contextuais de Senha de App).
  - Controles de `maxMessagesPerDay` (teto diário anti-ban) e `includeHistoryBackup` (backup completo com histórico) em Configurações.
  - Guardião de alterações não salvas (`hasUnsavedSettings`) interceptando troca de página via `ConfirmModal` e fechamento de aba via `beforeunload`.
  - Botão de bloqueio/saída de sessão na `Sidebar` para modo Web/Headless.
  - `AuditPage` evoluída com carimbo de data/hora, filtro por ação, filtro "Somente bloqueios de guardrail", expansão da resposta simulada/original (`simulatedReply`) e exportação CSV.
  - `CopilotPage` exibindo títulos reais das orientações correspondentes como chips, barra de busca e contador ao vivo de caracteres vs `maxReplyChars`.
- **Frente 3 — Escala Comercial & Produto:**
  - `ClientsPage`: importação/exportação CSV, botão de exportação de dossiê LGPD por cliente e checkbox de expurgo completo do histórico LGPD dentro do `ConfirmModal` de exclusão.
  - `GuidelinesPage`: importação e exportação CSV de orientações.
  - `DashboardPage`: cards de ROI operacional (_Resolvidos pela IA_ e _Tempo economizado_).
  - `TemplatesPage`: consulta automática `checkColdWhatsAppContacts()` exibindo aviso âmbar anti-ban no `ConfirmModal` antes de disparos em lote para contatos frios no WhatsApp.
  - Cobertura de testes UI adicionada em `apps/web/src/pages/ga.test.tsx` (6 novos cenários cobrindo presets 1-clique, auditoria, copiloto, LGPD, anti-ban frio e ROI).
- **Validação Final v2.0 GA:** `npm run check` e `npm run test:coverage` com **exit code 0** (**34/34 arquivos, 93/93 testes**, **67.65% Stmts / 69.24% Lines**).

---

## v2.1 — Orientação Estratégica, IA por Assinatura (CLI Oficial) e Núcleo Jurídico Leve

- **Estratégia de Produto (`PRODUCT_STRATEGY.md` + `README.md`):**
  - Formalizada a orientação para advogados iniciantes e pequenos escritórios (simplicidade, economia e local-first), arquitetura Free Desktop vs Plano VPS 24h, horizonte de multiusuário/RBAC (fora do MVP) e estratégia de produtos satélites independentes (_Jurisprudência Nacional_ e _Minutas Pro_) com descontos/campanhas periódicas para clientes da base NewRome.
- **IA por Assinatura via CLI Oficial (`apps/server/src/ai/cli-provider.ts` + `SettingsPage.tsx`):**
  - Novo provedor `"cli"` permitindo reutilizar o login de assinaturas autenticadas localmente (`agy` / Antigravity CLI, `claude`, `codex`) sem API Key e sem cobrança por token (`estimatedCostUsd = 0`), mantendo mascaramento de PII ativo.
  - Whitelist estrita de executáveis (sem `shell: true`), leitura via `stdin`, extração robusta de JSON/envelope Claude e endpoint `GET /api/ai/cli-status` para detecção automática das CLIs instaladas na máquina + presets de 1 clique em Configurações.
  - Coberto por `apps/server/src/ai/cli-provider.test.ts` e `apps/web/src/pages/v21.test.tsx`.
- **Casos (CNJ), Prazos Informados, DataJud e Tradutor de "Juridiquês" (`006_legal_cases`, `case-service.ts`, `cases-routes.ts`, `CasesPage.tsx`):**
  - Migração `006_legal_cases` (`legal_cases` + `case_reminders`), integrada também ao Backup Criptografado e ao Dossiê LGPD do cliente.
  - Normalização de número CNJ de 20 dígitos + detecção automática de tribunal e alias oficial da API pública do DataJud (`TJ*`, `TRF1–6`, `TRT1–24`, `STJ`, `STF`).
  - Sincronização opcional de última movimentação via DataJud (CNJ) (`POST /api/cases/:id/sync-datajud`) com chave pública opcional salva no `SecretStore`.
  - Tradutor de "Juridiquês" (`POST /api/cases/:id/translate-update`) convertendo movimentações técnicas em mensagem humana e enviando direto como rascunho na **Fila do Copiloto** (`WhatsApp` ou `E-mail`) pronto para aprovação em 1 clique.
  - Agenda de prazos/lembretes informados manualmente com faixa de próximos vencimentos e destaque para atrasados.
  - Coberto por `apps/server/src/services/case-service.test.ts` e `apps/web/src/pages/v21.test.tsx`.
- **Validação Final v2.1:** `npm run check` e `npm run test:coverage` com **exit code 0** (**37/37 arquivos, 100/100 testes**, **65.63% Stmts / 67.28% Lines**).
