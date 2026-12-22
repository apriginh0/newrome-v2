# NewRome v2 — Progresso de Implementação

## Status Geral

| Fase | Descrição | Status | Testes |
| --- | --- | --- | --- |
| Fase 1 | Base, Persistência, Segurança e API Autenticada | Concluída | 18/18 passando |
| Fase 2 | Motor de IA Agnóstico, Segurança de Prompt, Copiloto e Auditoria | Concluída | 31/31 passando |
| Fase 3 | Canal E-mail e Gatilhos Seguros | Concluída | 39/39 passando |
| Fase 4 | Canal WhatsApp via Baileys v7 | Concluída | 47/47 passando |
| Fase 5 | Interface Web Moderna (`@newrome/web`) | Em andamento | — |
| Fase 6 | Shell Desktop Electron (`@newrome/desktop`) e Documentação | Pendente | — |

---

## Fase 1 — Base, Persistência, Segurança e API Autenticada

- `@newrome/shared`, `db/driver.ts`, `db/migrations.ts`, `security/secret-store.ts`, `realtime/ws-hub.ts`, `api/auth.ts`, `api/server.ts`, `SettingsService`, `ClientService`, `GuidelineService`, `TemplateService`, `ConversationService`, `BackupService`.

## Fase 2 — Motor de IA Agnóstico, Segurança de Prompt, Copiloto e Auditoria

- `ai/pii-masker.ts`, `ai/post-validator.ts`, `ai/cost-estimator.ts`, `ai/business-hours.ts`, `ai/provider-factory.ts`, `ai/ai-engine.ts`, `services/orchestrator-service.ts`, `services/eval-service.ts`, `api/phase2-routes.ts`.

## Fase 3 — Canal E-mail e Gatilhos Seguros

- `channels/types.ts`, `channels/email-filters.ts`, `channels/remote-trigger.ts`, `channels/email-adapter.ts`, `services/template-dispatch-service.ts`, `api/phase3-routes.ts`.

## Fase 4 — Canal WhatsApp via Baileys v7

- `channels/whatsapp/`: `jid-utils.ts` (LID/PN/`remoteJidAlt`/filtro grupos/status/broadcast), `message-debouncer.ts`, `outbound-queue-worker.ts` (delay humanizado, `composing`, rate limit min/hora, pânico), `audio-transcriber.ts` (Whisper quando habilitado ou escalação segura), `mobile-approval.ts` (aprovação de rascunhos pelo próprio celular), `baileys-adapter.ts` (QR dataURL, reconexão backoff, handoff humano `fromMe`).
- `runtime.ts`: liga todas as camadas e adaptadores ao Fastify em `index.ts`.
- `api/phase4-routes.ts`: `/api/channels/whatsapp/start|stop|logout`.
- **Testes:** 47/47 passando.
- **Pendências / Bloqueios:** Nenhum.
