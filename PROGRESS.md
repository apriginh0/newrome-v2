# NewRome v2 — Progresso de Implementação

## Status Geral

| Fase       | Descrição                                                                               | Status    | Testes           |
| ---------- | --------------------------------------------------------------------------------------- | --------- | ---------------- |
| Fase 1     | Base, Persistência, Segurança e API Autenticada                                         | Concluída | 18/18 passando   |
| Fase 2     | Motor de IA Agnóstico, Segurança de Prompt, Copiloto e Auditoria                        | Concluída | 31/31 passando   |
| Fase 3     | Canal E-mail e Gatilhos Seguros                                                         | Concluída | 39/39 passando   |
| Fase 4     | Canal WhatsApp via Baileys v7                                                           | Concluída | 47/47 passando   |
| Fase 5     | Interface Web Moderna (`@newrome/web`)                                                  | Concluída | 51/51 passando   |
| Fase 6     | Shell Desktop Electron (`@newrome/desktop`) e Documentação                              | Concluída | 55/55 passando   |
| Sprint 1   | Blindagem de Produção (P0 + Segurança P1)                                               | Concluída | 59/59 passando   |
| Sprint 2   | UX Completa e Estética de Produto Comercial (P2)                                        | Concluída | 65/65 passando   |
| Sprint 3   | Escala (FTS5), Observabilidade, E2E e CI Multiplataforma (P3)                           | Concluída | 72/72 passando   |
| v2.0-RC    | Plano Conjunto Engenharia + Design (Frentes A, B e C)                                   | Concluída | 82/82 passando   |
| v2.0 GA    | Plano GA — Blindagem IA/LGPD, Ativação 2-min e Escala Comercial                         | Concluída | 93/93 passando   |
| v2.1       | Estratégia Modular, IA por Assinatura (CLI), Casos/Prazos e Tradutor                    | Concluída | 100/100 passando |
| Brownfield | Passo B2 + Ondas P0→P2 (Blindagem Desktop, IA, Prazos, QA e CI)                         | Concluída | 108/108 passando |
| P3 + v2.2  | Modularização Settings + DJEN, Extensão MV3, Docs/RAG FTS5 e CRM                        | Concluída | 115/115 passando |
| v2.2.1     | Blindagem Pós-Auditoria (Ondas 1 e 2 + `unpdf` + Code-Splitting)                        | Concluída | 119/119 passando |
| v2.2.2     | Blindagem Pré-Piloto (P0.1–P0.5, P1/P2, OAB 001/2024 e Autonomia)                       | Concluída | 124/124 passando |
| v2.2.3     | Polimento Pós-Auditoria (CNPJ 2026+, Teto Fuso/Concorrente, CI, 50MB)                   | Concluída | 126/126 passando |
| v2.2.4     | Telemetria Sanitizada do Piloto (Cloudflare Workers + D1, zero PII)                     | Concluída | 129/129 passando |
| v2.3-pilot | Modo LAN, Multiusuário 4 Níveis, Expiração Dupla, Telemetria e Build                    | Concluída | 133/133 passando |
| v2.3-p2    | Revisão Pré-Voo (7 Correções Dia 1/Dia 2: `.deb`, Windows boot, RBAC)                   | Concluída | 133/133 passando |
| Docs Web   | Portal Web Estático de Documentação e Guia do Piloto (`docs-site/`)                     | Concluída | 134/134 passando |
| Piloto D1  | Teste prático Linux + fix `agy --print=<prompt>` (`PILOT_TEST_FEEDBACK.md`)             | Concluída | 134/134 passando |
| Piloto D1+ | 4 Frentes pós-feedback (DataJud, Tokens CLI, UX Processos/DJEN/RAG/CRM, 3 Temas, PT-BR) | Concluída | 134/134 passando |
| Auditoria+ | Ondas 1, 2 e 3 (RBAC, fail-closed, Saúde Backup, fatiamento, docs e identidade visual)  | Concluída | 135/135 passando |
| v2.4       | Triagem Guiada, Contratos Prontos, Pasta do Cliente e Checklist Essencial Extensível    | Concluída | 140/140 passando |
| v2.4.1     | IA Local Privada Calibrada (Ollama Nativo `/api/chat` + `Qwen3 8B` em 1 Clique)         | Concluída | 145/145 passando |
| v2.4-p1    | Blindagem Pós-Auditoria Crítica v2.4 (`2.4.0-pilot.1`: P0.1–P0.4, P1.1–P1.6, P2.1–P2.4) | Concluída | 152/152 passando |

---

## Resumo de Validação Final

- `npm run check` (`format:check` + `lint` + `typecheck` + `test` + `build`): **exit code 0**
  - Vite build com `React.lazy()` por rota e bundle standalone `@newrome/server` incluindo `unpdf` aprovado no `bundle-smoke.test.ts` em `/tmp` sem `node_modules`.
- `npm run test:coverage`: **50 arquivos, 152/152 testes passando** (thresholds mínimos ativos no Vitest: `60/50/52/62`)
  - Cobertura global (incluindo `.css`/`.json`/entrypoints Electron): **62.78% Stmts | 53.84% Branch | 54.48% Funcs | 64.72% Lines**
  - `apps/server/src/services/plan-capabilities.ts`: **100%**
  - `apps/server/src/db/driver.ts`: **100%**
  - `apps/server/src/ai/pii-masker.ts`: **97.43% Stmts / 100% Funcs / 100% Lines**
  - `apps/server/src/ai/post-validator.ts`: **96.66% Stmts / 100% Funcs / 96.61% Lines**
  - `apps/server/src/services/settings-service.ts`: **94.44% Stmts / 100% Funcs**
  - `packages/shared/src/schemas/v22.ts`: **95.23% Stmts / 100% Branch**
  - `apps/server/src/services/conversation-service.ts`: **92.42% Stmts**
  - `apps/desktop/src/tray-support.ts`: **92.30% Stmts / 100% Funcs**
  - `apps/server/src/logging/log-store.ts`: **90.90% Stmts / 93.33% Lines**
  - `apps/server/src/services/case-sync-service.ts`: **90.69% Stmts / 100% Funcs**
  - `apps/server/src/services/client-service.ts`: **90.25% Stmts / 100% Funcs / 92.46% Lines**
  - `apps/desktop/src/navigation-policy.ts`: **88.88% Stmts / 100% Branch**
  - `apps/server/src/ai/ai-engine.ts`: **87.00% Stmts / 95.65% Funcs / 87.20% Lines**
  - `apps/desktop/src/secret-bridge.ts`: **79.41% Stmts / 100% Funcs / 81.81% Lines**
  - `apps/server/src/api/auth.ts`: **79.77% Stmts / 100% Funcs**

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

---

## Ciclo Brownfield (Passo B2 + Ondas P0 → P2)

- **Passo B2 — Fundação Documental e Higiene Git (`6c08f0b`):**
  - Criados `AGENTS.md` (constituição permanente anti-regressão + regra de coexistência com legado), `CHANGELOG_DECISOES.md`, `.env.example` (contrato completo das variáveis de ambiente) e `.gitattributes` (LF/CRLF Windows↔Linux); `.gitignore` blindado para `*.key`, `*.pfx`, `*.p12`, `*.pem`, `*.db.bak*` e `backups/`.
- **Onda P0 — Segurança, Integridade de Dados & Anti-Falência IA (`a6fe436`):**
  - Backup automático pré-migração (`backups/pre-migration-v*.db`, permissão `0600`, rotação dos últimos 5 snapshots) em `migrations.ts` antes de aplicar migrações pendentes em arquivos SQLite reais.
  - Escrita atômica (`writeFileAtomic`: arquivo temporário `0600` + `renameSync`) para chaves mestras em `paths.ts`, `secret-store.ts` e `secret-bridge.ts`.
  - Política de navegação estrita por `URL.origin` em `apps/desktop/src/navigation-policy.ts` (bloqueando bypass por prefixo de porta/domínio em `will-navigate` e restringindo abertura externa a `https:`/`mailto:`), testada em `navigation-policy.test.ts`.
  - Travas financeiras de IA em `ai-engine.ts` e `settings-service.ts`: kill-switch global `AI_FEATURES_ENABLED`, `maxOutputTokens` explícito (padrão 1024), teto diário `dailyCostLimitUsd` (padrão `$5`/dia para provedores pagos por token, sem bloquear `ollama`/`cli`) e `aiFeaturesEnabled` exposto em `/api/status`.
- **Onda P1 — QA, Fuso Horário, Paginação, Resiliência Electron & UX (`cb36e27`):**
  - Correção definitiva do bug de fuso horário em prazos civis (`formatCivilDate` / `isCivilDateOverdue` em `apps/web/src/lib/format.ts` + `YYYY-MM-DD` sem deslocamento UTC em `CasesPage.tsx` e `case-service.ts`), com testes de regressão em `format.test.ts`.
  - Paginação (`?limit=&offset=`, teto 1000) nas listagens de `clients`, `guidelines`, `templates`, `conversations` e `cases`.
  - Resiliência no boot do Electron: `.catch()` com `dialog.showErrorBox` no `bootstrap()` e backoff exponencial + `onFatalExit` no `ServerProcessManager`.
  - Governança e UX de IA: delimitadores `<<<MENSAGEM_CLIENTE>>>` + corte de histórico (`MAX_HISTORY_TURNS=12`, `MAX_TURN_CHARS=4000`) em `ai-engine.ts`, aviso explícito de revisão humana no Copiloto e no Tradutor de Juridiquês, trava contra duplo clique e estado de erro isolado com retentativa em `CasesPage.tsx` e `ClientsPage.tsx`.
  - Cobertura HTTP de integração adicionada em `apps/server/src/api/cases-routes.test.ts`.
- **Onda P2 — Esteira CI, NSIS Seguro & Documentação:**
  - `deleteAppDataOnUninstall: false` no NSIS (`apps/desktop/electron-builder.yml`).
  - Checagem de segredos rastreados no Git + `npm audit --omit=dev --audit-level=critical` em `.github/workflows/ci.yml`.
  - `README.md` reestruturado começando pelo problema resolvido, links para os documentos fundacionais e aviso transparente do Windows SmartScreen para a fase piloto.
- **Validação Final Brownfield:** `npm run check` e `npm run test:coverage` com **exit code 0** (**40/40 arquivos, 108/108 testes**, **66.64% Stmts / 68.32% Lines**).

---

## P3 + v2.2 — Modularização de Configurações e Suíte Jurídica Sem Certificado Digital

- **P3 — Fatiamento de `SettingsPage.tsx` (`b445693`):**
  - Extraídas 5 abas independentes em `apps/web/src/pages/settings/` (`AiSettingsTab`, `EmailSettingsTab`, `WhatsAppSettingsTab`, `SecuritySettingsTab`, `DiagnosticsTab`), reduzindo `SettingsPage.tsx` de 1.553 para ~350 linhas.
- **Contratos & Persistência (`06f4678`):**
  - Contratos Zod v2.2 em `packages/shared/src/schemas/v22.ts` + campos `oabNumber` e `oabState` em `GeneralSettingsSchema` (`APP_VERSION = "2.2.0"`).
  - Migração `007_v22_legal_suite`: tabelas `djen_publications`, `case_documents`, `case_documents_fts` (FTS5 BM25 com `unicode61 remove_diacritics 2`) e `leads`, todas integradas ao Backup Criptografado (`backup-service.ts`).
- **Captura Inteligente de Tribunais Sem Certificado Digital (`06f4678`):**
  - **DJEN / Comunica PJe por OAB + UF (`djen-service.ts`):** consulta à API pública do Comunica PJe, deduplicação por chave estável, vínculo automático com casos CNJ cadastrados e tradução em 1 clique para rascunho na Fila do Copiloto (`POST /api/djen/publications/:id/translate`).
  - **DataJud em Lote & Web Clipper (`case-sync-service.ts`):** sincronização em lote dos casos ativos (`POST /api/cases/sync-datajud-batch`) e endpoint `POST /api/cases/clip` para captura pontual.
  - **Extensão de Navegador Manifest V3 (`apps/browser-extension/`):** `manifest.json`, `popup.html`, `popup.js` e `README.md` com zero dependências externas, permissões mínimas (`activeTab`, `scripting`, `storage`, `localhost`/`127.0.0.1`) e zero acesso a certificados A1/A3.
- **Documentos Locais & RAG FTS5 (`document-service.ts`):**
  - Upload/importação segura de `.pdf`/`.txt`/`.md`/`.csv`/`.json` (validação contra _path traversal_, bloqueio de executáveis, limite de 5 MB, checagem `%PDF-` e extrator local com suporte a `FlateDecode`), indexação FTS5 e pergunta contextual (`POST /api/documents/ask`) com citações de fontes e respeito total às travas de IA (`AI_FEATURES_ENABLED`, teto diário, PII masking e suporte a `agy`/`claude`/`codex` CLI).
- **CRM Jurídico / Funil Kanban (`lead-service.ts`):**
  - CRUD completo com estágios (`new`, `triage`, `meeting`, `proposal`, `won`, `lost`), urgência, origem, valor estimado e conversão atômica em 1 clique para Cliente + Caso inicial (`POST /api/leads/:id/convert`).
- **Interface Web v2.2 + i18n (`pt`/`en`) + Testes:**
  - Novas telas `CrmPage.tsx`, `DocumentsPage.tsx`, `cases/DjenSyncPanel.tsx` (em `CasesPage.tsx`), campos OAB/UF em `SecuritySettingsTab.tsx`, navegação em `Sidebar.tsx`/`App.tsx`, e suítes `v22-suite.test.ts` (backend + API) e `v22.test.tsx` (UI).
- **Validação Final P3 + v2.2:** `npm run check` e `npm run test:coverage` com **exit code 0** (**42/42 arquivos, 115/115 testes**, **66.01% Stmts / 67.73% Lines**).

---

## v2.2.1 — Blindagem Pós-Auditoria Crítica (Ondas 1 e 2 + `unpdf`)

- **Onda 1 — Segurança, Integridade, `unpdf` e FinOps de IA:**
  - Instalada `unpdf` (`pdf.js` serverless puro JS) em `@newrome/server` para extração real de PDFs forenses (PJe, e-SAJ, Word/LibreOffice com CIDFonts/`ToUnicode CMap`), com fallback assíncrono anti-Zip-Bomb (`maxOutputLength: 10 MB`, teto acumulado `20 MB`) e `bodyLimit: 8 MB` em `POST /api/documents`.
  - Extensão MV3 desbloqueada com segurança: `chrome-extension://` e `moz-extension://` permitidos apenas em `/api/cases/clip`, com **token dedicado revogável** (`GET /api/extension/config`, `POST /api/extension/token/rotate`) e card de cópia em `Segurança e Backup`.
  - Fechado furo no teto financeiro e auditoria: `AIEngine.generatePlainText()` registra tokens/custo/tags (`[RAG]`/`[TRANSLATOR]`/`[DJEN]`) em `ai_audit_logs` e bloqueia placeholders PII vazados; `maxOutputTokens` e `dailyCostLimitUsd` expostos em `AiSettingsTab.tsx`.
  - Adicionado `validateAiBaseUrl()` anti-SSRF (bloqueando `169.254.169.254`, `fe80::`, `metadata.google.internal` sempre e rede privada em modo hospedado/VPS).
  - Backup pré-migração atualizado para `VACUUM INTO` (snapshot WAL-safe sem pico de RAM); LGPD (`deleteAndPurgeHistory` + `exportDossier`) e `BackupService` atualizados para abranger `case_documents` (+ FTS5), `legal_cases`, `case_reminders`, `leads` e `djen_publications`; conversão resiliente de leads com telefone informal.
- **Onda 2 — Produto, UX, i18n, Acessibilidade e Bundle:**
  - Agendador periódico leve de DJEN (`syncIfDue(12h)` em `runtime.ts`), hash `SHA-256` no fallback de `externalId`, e `DjenSyncPanel.tsx` com filtros (_Novas_/_Todas_), expansão completa e botão _"Marcar lida"_.
  - Botão de 1 clique **"Criar Lead no CRM"** na Inbox (`ConversationsPage.tsx`), edição completa de Leads + trava contra duplo clique em `CrmPage.tsx`.
  - Remoção de 100% dos textos fora do i18n (`pt`/`en`), suporte a `prefers-reduced-motion`, WAI-ARIA `role="tabpanel"` + setas de teclado em `SettingsPage.tsx`, `React.lazy()` por página em `App.tsx` (chunk principal `355 kB`), `AGENTS.md` atualizado e suíte ampliada para **119/119 testes** (**66.19% Stmts / 68.09% Lines**).

---

## v2.2.2 — Blindagem Pré-Piloto (Auditoria Externa — P0.1 a P0.5 + P1/P2 + OAB 001/2024)

- **Higiene Git:** `Dossie_de_auditoria*.md` e `Novo_Dossie_de_auditoria*.md` ignorados em `.gitignore` e `.prettierignore`.
- **Fechamento dos 5 P0s:**
  - `P0.1` DJEN com paginação completa (`pagina=1..10`), lookback dinâmico desde o último sync + 2 dias de overlap e `GET /api/djen/status`.
  - `P0.2` Backup padrão (`includeHistory=false`) com leads vinculados à Inbox restaurando com sucesso em banco vazio (resolução defensiva de FKs).
  - `P0.3` Chave mestra Desktop (`secret-bridge.ts`) nunca sobrescrita em falha do chaveiro do SO.
  - `P0.4` Reverificação de Pânico e Handoff Humano após a IA e antes do envio no worker + cancelamento automático de itens `is_automated=1` no `pauseForHuman()`.
  - `P0.5` & `P1 #11` Subprocessos CLI com `env` mínimo sem `NEWROME_*`/chaves de API, `cwd` em diretório temporário vazio, tools desabilitadas (`--tools ""`, `--sandbox`) e resolução de `.cmd` no Windows via `process.execPath` (`shell: false`).
- **Confiabilidade P1/P2 & OAB 001/2024:**
  - Fila sem _Head-of-Line Blocking_ (WhatsApp em limite não trava E-mail), _at-most-once_ cirúrgico (`sending` gravado somente antes da chamada de rede), cursor IMAP avançado por mensagem processada (`uid` sem `seen: false` após marco zero), bloqueio de 5 tentativas erradas no PIN remoto, `pii-masker` expandido (CNJ compacto, CPF com espaços, DDDs BR reais, todos os turnos + neutralização de delimitadores), `post-validator` bloqueando domínios sem `http`, valores `R$` e datas inventadas, datas civis `YYYY-MM-DD` estritas + fuso do escritório no clipper, DataJud `size: 10` multi-grau, fallback neutro LGPD no Tradutor, porta local preferencial `3456` no Desktop, CSV paginado sem corte em 500 + anti-Formula Injection, preço conservador de fallback IA (`$3/$15`), remoção de `apiToken` dos logs Pino, retenção LGPD agendada (24h), `guidelines.allow_auto_reply` (`008_pre_pilot_hardening`) + identificação OAB 001/2024 configurável, `ConfirmModal` na exclusão de lembretes, painel _"Saúde Hoje"_ no Dashboard e regras permanentes adicionadas ao `AGENTS.md`.
- **Validação Final v2.2.2:** `npm run check` e `npm run test:coverage` com **exit code 0** (**42/42 arquivos, 124/124 testes**, **66.01% Stmts / 67.87% Lines**).

---

## v2.4 — Triagem Guiada, Contratos Prontos e Pasta Local do Cliente

- **Persistência & Contratos (`packages/shared/src/schemas/intake.ts` + migração `010_intake_contracts_and_client_files`):**
  - Novas tabelas `contract_templates`, `intake_playbooks`, `client_files`, `client_checklist_items` e colunas aditivas em `leads`, `pending_drafts` e `outbound_queue` (`attachment_file_id`).
- **Cofre Local de Documentos do Cliente & Checklist Essencial Extensível (`client-file-vault.ts` + `simple-pdf.ts`):**
  - Armazenamento físico seguro em `NEWROME_DATA_DIR/client-files/` com captura automática de fotos/PDFs recebidos via WhatsApp (`BaileysAdapter`) e E-mail (`EmailAdapter`), envio real de anexos PDF aprovados no Copiloto via `OutboundQueueWorker`, gerador PDF 1.4 puro TypeScript (`simple-pdf.ts`) com acentuação PT-BR, checklist limpo de 4 itens essenciais + adição ilimitada de documentos específicos como pendentes e botão de 1 clique para cobrança de pendentes.
- **Biblioteca de Contratos & Roteiros de Fábrica (`contract-intake-service.ts` + `factory-intake-playbooks.ts` + `intake-routes.ts`):**
  - 4 roteiros pré-curados de fábrica (_Previdenciário/INSS_, _Trabalhista_, _Família_, _Consumidor/Cível_) em 3 fases naturais, com bloqueio/adição de perguntas e vínculo ao contrato pronto do escritório; avanço automático `Novo → Triagem`, preparo de proposta com PDF preenchido na Fila do Copiloto (`Triagem → Proposta`) e fechamento realista (`Proposta → Fechado` por foto/scan, digital ou em mãos) com consolidação automática da pasta do Cliente.
- **UI, RBAC, Backup & LGPD:**
  - Novos componentes `ClientFilesChecklistPanel.tsx`, `ContractsAndPlaybooksPanel.tsx`, `LeadIntakeDrawer.tsx`, integrados em `CrmPage.tsx`, `ClientsPage.tsx` e `CopilotPage.tsx` com tradução completa `pt`/`en`, matriz RBAC 4 níveis, Backup Criptografado, Dossiê LGPD e expurgo físico+banco.
- **Validação Final v2.4:** `npm run check` com **exit code 0** (**47/47 arquivos, 140/140 testes**).

---

## v2.4.1 — IA Local Privada Calibrada (Ollama Nativo `/api/chat` + `Qwen3 8B` em 1 Clique)

- **Conector Nativo Ollama (`apps/server/src/ai/ollama-provider.ts` + `ai-engine.ts`):**
  - Comunicação direta com `POST /api/chat` enviando `think: false`, limpeza defensiva de `<think>`, `keep_alive: "30m"`, JSON Schema nativo (`format`) para decisões estruturadas, suporte a `generatePlainText` (Tradutor, DJEN, RAG) e contagem real de tokens na Auditoria.
- **Gerenciador de Hardware e Calibragem em 1 Clique (`apps/server/src/ai/ollama-manager.ts` + `/api/ai/ollama/*`):**
  - Checagem de RAM (`>= 13.5 GB` para cobrir PCs de 16 GB com GPU integrada) e espaço em SSD (`>= 8 GB`), bloqueio educativo em máquinas < 16 GB (modelos 3B/4B rejeitados por risco jurídico em testes reais), download assíncrono com progresso via WebSocket `ollama:progress` e criação do perfil `newrome-juridico:8b` (`temperature: 0.2`, `num_ctx: 4096`, `repeat_penalty: 1.1`) compartilhando camadas sem duplicar disco; rotas restritas a `level_4` e loopback `127.0.0.1:11434`.
- **UI Guiada & Documentação (`OllamaSetupCard.tsx` + `docs-site/data/sections-intro.js`):**
  - Painel integrado em `AiSettingsTab.tsx` com semáforo de RAM/Disco/Ollama, link de 1 clique para o guia ilustrado Windows/Linux (`docs-site/#ia-local`) quando o Ollama não está instalado, atalhos para Assinatura CLI / API Gemini em PCs fracos e calibragem instantânea quando `qwen3:8b` já está no SSD.
- **Validação Final v2.4.1:** `npm run check` com **exit code 0** (**49/49 arquivos, 145/145 testes**).

---

## v2.4.0-pilot.1 — Blindagem Pós-Auditoria Crítica (4 Ondas: P0.1–P0.4, P1.1–P1.6, P2.1–P2.4 e Documentação)

- **Onda 1 (`P0.1`–`P0.4`):** `{ bodyLimit: 16 MB }` nas 5 rotas de upload Base64 (`intake-routes.ts`), extrator `.docx` OOXML nativo via `node:zlib` (`docx-extractor.ts`) com rejeição clara de `.doc` binário, autorização do resumo do contrato vinculado (`extraAuthorizedCorpus`) em `validateReply` (`post-validator.ts` + `ai-engine.ts`) e guia passo a passo Windows/Linux 100% offline embutido em `OllamaSetupCard.tsx` (eliminando o link `404` padrão).
- **Onda 2 (`P1.1`–`P1.6`):** reset anti-vazamento de dados entre leads (`LeadIntakeDrawer.tsx`), preservação de `timeoutMs` + sincronização limpa pós-calibragem + `X-Background-Poll: 1` (`SettingsPage.tsx` + `OllamaSetupCard.tsx`), `isStrictLoopbackAiUrl` mantendo `maskPii` ativo caso `ollama` aponte para URL externa, inclusão e restauração física dos binários comprimidos de contratos e pastas no Backup Criptografado até 35 MB comprimidos / `bodyLimit: 64 MB` (`backup-blobs.ts`), validação de propriedade cruzada em `checklistItemId` + adaptação visual RBAC + `ConfirmModal`s de exclusão, e matching por fronteira de palavra sem gatilhos ambíguos nem criação espúria de lead por imagem avulsa.
- **Onda 3 & Onda 4 (`P2.1`–`P2.4` + Docs):** todos os novos módulos fatiados abaixo de 500 linhas (`contract-template-service.ts`, `intake-playbook-service.ts`, `client-checklist-repo.ts`, `IntakePlaybooksTab.tsx`, `crm/LeadFormSection.tsx`), vínculo/upload do contrato assinado + `officeCity` no fechamento, normalização Unicode `NFC`/ligaduras em `simple-pdf.ts`, sonda do volume real do Ollama + fallback `modelfile`, unificação da versão `2.4.0-pilot.1` e atualização completa do Capítulo 7 de `docs-site/`.
- **Validação Final v2.4.0-pilot.1:** `npm run check` e `npm run test:coverage` com **exit code 0** (**50/50 arquivos, 152/152 testes**, **62.78% Stmts / 64.72% Lines**).
