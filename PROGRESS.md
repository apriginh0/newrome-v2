# NewRome v2 — Progresso de Implementação

## Status Geral

| Fase | Descrição | Status | Testes |
| --- | --- | --- | --- |
| Fase 1 | Base, Persistência, Segurança e API Autenticada | Concluída | 18/18 passando |
| Fase 2 | Motor de IA Agnóstico, Segurança de Prompt, Copiloto e Auditoria | Concluída | 31/31 passando |
| Fase 3 | Canal E-mail e Gatilhos Seguros | Concluída | 39/39 passando |
| Fase 4 | Canal WhatsApp via Baileys v7 | Concluída | 47/47 passando |
| Fase 5 | Interface Web Moderna (`@newrome/web`) | Concluída | 51/51 passando |
| Fase 6 | Shell Desktop Electron (`@newrome/desktop`) e Documentação | Em andamento | — |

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

- `src/lib/api.ts`: cliente HTTP + WebSocket autenticado (suporta bridge Electron ou `sessionStorage` via `TokenGate`), incluindo `importBackup` e `exportBackup`.
- `src/i18n/`: `pt.json` e `en.json` completos com troca instantânea sem reiniciar.
- `src/components/`: `Sidebar.tsx`, `Banners.tsx` (`PanicBanner` e `SecurityWarningBanner`), `StatusBadge.tsx`, `TokenGate.tsx`.
- `src/pages/`: `DashboardPage`, `CopilotPage`, `AuditPage`, `ConversationsPage`, `GuidelinesPage`, `TemplatesPage`, `ClientsPage`, `SettingsPage` (com aviso LGPD, `outsideBehavior`, `ownerPhone`, backup export/import, retenção).
- **Testes:** 51/51 passando (incluindo `App.test.tsx` e `pages.test.tsx` em `jsdom`).
- **Pendências / Bloqueios:** Nenhum.
