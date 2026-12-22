# NewRome v2 — Progresso de Implementação

## Status Geral

| Fase | Descrição | Status | Testes |
|---|---|---|---|
| Fase 1 | Base, Persistência, Segurança e API Autenticada | Concluída | 18/18 passando |
| Fase 2 | Motor de IA Agnóstico, Segurança de Prompt, Copiloto e Auditoria | Pendente | — |
| Fase 3 | Canal E-mail e Gatilhos Seguros | Pendente | — |
| Fase 4 | Canal WhatsApp via Baileys v7 | Pendente | — |
| Fase 5 | Interface Web Moderna (`@newrome/web`) | Pendente | — |
| Fase 6 | Shell Desktop Electron (`@newrome/desktop`) e Documentação | Pendente | — |

---

## Fase 1 — Base, Persistência, Segurança e API Autenticada

**O que foi feito:**
- `@newrome/shared`: schemas Zod e tipos completos em `src/schemas/` (`ai.ts`, `entities.ts`, `config.ts`, `events.ts`, `backup.ts`) + testes (`schemas.test.ts`).
- `apps/server/src/paths.ts`: resolução multiplataforma de diretórios via `env-paths("newrome")` com suporte a `NEWROME_DATA_DIR`.
- `apps/server/src/db/`: `DatabaseDriver` abstraindo `node:sqlite` (WAL, `foreign_keys = ON`, `busy_timeout = 5000`) e migração `001_initial` idempotente com todas as 12 tabelas (`clients`, `guidelines`, `templates`, `conversations`, `messages`, `pending_drafts`, `outbound_queue`, `template_dispatches`, `ai_audit_logs`, `guideline_eval_cases`, `message_dedup`, `configs`) + `schema_migrations`.
- `apps/server/src/security/secret-store.ts`: criptografia `AES-256-GCM` (`enc:v1:`), `FileMasterKeyProvider` (`0600`) e `InjectedMasterKeyProvider` (suporte a `safeStorage` do Electron com detecção explícita de `basic_text` / `unknown` no Linux).
- `apps/server/src/services/`: `SettingsService`, `ClientService` (`libphonenumber-js` com DDI padrão configurável), `GuidelineService`, `TemplateService` (extração/renderização de variáveis), `ConversationService` (incluindo handoff humano e dedup) e `BackupService` (backup criptografado `scrypt` + `AES-256-GCM` e limpeza de retenção LGPD).
- `apps/server/src/realtime/ws-hub.ts`: hub WebSocket tipado para eventos em tempo real.
- `apps/server/src/api/auth.ts` e `apps/server/src/api/server.ts`: API Fastify pronta para modo headless com token Bearer (`timingSafeEqual`), validação estrita de `Host`/`Origin` (anti-DNS rebinding e anti-CSRF), CORS fechado, autenticação WS (`/ws`), CRUDs REST, backup/retenção e entrega opcional de estáticos.
- **Testes:** `schemas.test.ts`, `db.test.ts`, `secret-store.test.ts`, `client-service.test.ts`, `backup-retention.test.ts`, `api-security.test.ts`, `smoke.test.ts`, `App.test.tsx`.

**Decisões técnicas:**
- `createApp()` aceita `dbDriver` e `secretStore` injetáveis para testes 100% em memória sem tocar no filesystem do usuário.
- Nenhum segredo (API Key, senha de e-mail, PIN remoto) é retornado em claro pela API; apenas flags booleanas (`hasApiKey`, `hasPassword`, `hasRemoteTriggerPin`).

**Pendências / Bloqueios:** Nenhum.
