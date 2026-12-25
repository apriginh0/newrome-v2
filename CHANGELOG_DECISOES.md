# CHANGELOG_DECISOES.md

Memória técnica e arquitetural do **NewRome v2**: registra o _porquê_ das decisões relevantes, alternativas avaliadas/descartadas e bugs sutis corrigidos para evitar regressões entre sessões.

---

## 2026-12-24 — Blindagem Pós-Auditoria v2.2 (Ondas 1 e 2 + `unpdf`)

- **Extração real de PDFs forenses (`unpdf` + fallback anti-Zip-Bomb):** substituído o leitor regex artesanal em `document-service.ts` por `unpdf` (`pdf.js` serverless puro JS, 1 único pacote sem dependências nativas, empacotado com sucesso no bundle `server.mjs` isolado em `/tmp`), decodificando CIDFonts/`ToUnicode CMap` comuns no PJe/e-SAJ/Word. Mantido fallback assíncrono com `zlib.inflate` protegido por `maxOutputLength` (10 MB por stream, 20 MB acumulados) contra _Decompression Bombs_, e `bodyLimit: 8 MB` em `POST /api/documents` para suportar PDFs de até 5 MB em Base64.
- **Extensão MV3 funcional em Desktop (porta dinâmica) e Headless:** `isAllowedOriginForPath()` em `auth.ts` libera `chrome-extension://` e `moz-extension://` **exclusivamente** em `/api/cases/clip` (mantendo `403` nas demais rotas), autenticado por **token dedicado revogável** (`extension_clip_token` no `SecretStore`, gerenciado via `GET /api/extension/config` e `POST /api/extension/token/rotate` + card em `Segurança e Backup`).
- **Fechamento do furo de FinOps/Auditoria de IA (`generatePlainText`) e SSRF:** `AIEngine.generatePlainText()` agora registra tokens, custo estimado e tags (`[RAG]`, `[TRANSLATOR]`, `[DJEN]`) em `ai_audit_logs`, bloqueia vazamento de placeholders PII nas traduções e tem controles `maxOutputTokens`/`dailyCostLimitUsd` expostos em `AiSettingsTab.tsx`. Adicionado `validateAiBaseUrl()` bloqueando sempre IPs de metadata cloud (`169.254.169.254`, `fe80::`, `metadata.google.internal`) e rede privada em modo hospedado/VPS.
- **Integridade WAL, LGPD Art. 18 e Backup completos:** backup pré-migração em `migrations.ts` migrado para **`VACUUM INTO`** (snapshot atômico WAL-safe sem pico de RAM); `ClientService.deleteAndPurgeHistory()` e `exportDossier()` agora abrangem `case_documents` (+ `case_documents_fts`), `legal_cases`, `case_reminders` e `leads`; `BackupService` inclui `djen_publications` e reconstrói tags do FTS5 corretamente.
- **UX, Automação Leve & Performance Web:** agendador periódico leve de DJEN (12h quando OAB/UF configurados, `SHA-256` no fallback de `externalId`), filtro/expansão/"Marcar lida" em `DjenSyncPanel.tsx`, botão 1-clique _"Criar Lead no CRM"_ na Inbox + edição e conversão resiliente de telefones informais no CRM, i18n 100% limpo, `prefers-reduced-motion`, navegação por teclado nas abas e `React.lazy()` reduzindo o chunk principal do Vite de `505 kB` para `355 kB` (zero avisos).

## 2026-12-24 — Modularização P3 e Suíte Jurídica v2.2 (DJEN, Extensão MV3, Docs/RAG Local e CRM)

- **Fatiamento do _god file_ `SettingsPage.tsx` (P3):** dividido de 1.553 linhas em 5 subcomponentes focados por domínio (`apps/web/src/pages/settings/{AiSettingsTab,EmailSettingsTab,WhatsAppSettingsTab,SecuritySettingsTab,DiagnosticsTab}.tsx`), mantendo o orquestrador em ~350 linhas e facilitando manutenção sem regressão.
- **RAG Local via SQLite FTS5 BM25 (_Lazy Retrieval_) em vez de banco vetorial:** para manter o app 100% local, leve e sem dependências nativas/GPU pesadas, os documentos do escritório (`case_documents` + `case_documents_fts`, `unicode61 remove_diacritics 2`) são indexados nativamente no SQLite e os trechos mais relevantes entram no prompt apenas quando o advogado faz uma pergunta (`POST /api/documents/ask`), reaproveitando o motor de IA configurado (incluindo `agy`/`claude`/`codex` CLI, mascaramento de PII, `AI_FEATURES_ENABLED` e teto diário).
- **Extração de PDF zero-dependência (`document-service.ts`):** validação estrita de nome (anti path-traversal), bloqueio de executáveis, limite de 5 MB, checagem de _magic bytes_ `%PDF-` e extração local de texto/streams `FlateDecode` via `node:zlib` (sem instalar parsers pesados nem abrir vetores de código nativo).
- **Captura de Tribunais Sem Certificado Digital:** adicionados **DJEN / Comunica PJe por OAB + UF** (`djen-service.ts`), **DataJud em lote** (`case-sync-service.ts`) e **Extensão de Navegador Manifest V3** (`apps/browser-extension/`, zero dependências, permissões mínimas `activeTab`/`scripting`/`storage` + `localhost`/`127.0.0.1`), preservando a regra inegociável de nunca tocar em certificados A1/A3.
- **CRM Jurídico Leve com Conversão Atômica (`lead-service.ts`):** funil Kanban de 6 estágios (`new → triage → meeting → proposal → won / lost`) com conversão em 1 clique (`POST /api/leads/:id/convert`) que cria Cliente (ou reutiliza existente) + Caso CNJ opcional e marca o lead como ganho de forma consistente.

## 2026-12-24 — Alinhamento Brownfield (Auditoria B1 + Ondas P0→P2)

- **Contexto:** Auditoria somente leitura sobre o repositório `newrome-v2` segundo o Guia Universal (`orientacao_final.md` — Trilho Brownfield + Núcleo Base + Módulos D, B e A).
- **Decisões alinhadas com o proprietário:**
  1. **Licenciamento comercial / enforcement de planos (Módulo A):** adiado intencionalmente para quando o produto abrir para terceiros; o sistema hoje está em fase 100% de testes/uso próprio. Quando comercializado no Desktop, não usar `NEWROME_PLAN_TIER` nem lógica hardcoded no `.asar` — adotar licença assinada criptograficamente (chave pública no app + _grace period_ offline) e registro de aceite contratual (`terms_version`, `accepted_at`).
  2. **Auto-Update e Code Signing pago (Módulo D.4):** adiados para antes do lançamento comercial. Na fase piloto, distribuir instaladores com documentação transparente sobre o aviso do Windows SmartScreen e garantir `deleteAppDataOnUninstall: false` no NSIS para nunca apagar dados do advogado na desinstalação.
  3. **Prioridade imediata:** blindar fundação documental (`AGENTS.md`, `CHANGELOG_DECISOES.md`, `.env.example`, `.gitattributes`, `.gitignore`) e executar as ondas `P0 → P1 → P2` antes de iniciar as funcionalidades da `v2.2` (DJEN por OAB, PDFs/RAG local, Kanban).
- **Bug sutil descoberto na auditoria (P1):** `<input type="date">` em `CasesPage.tsx` fazia `new Date("YYYY-MM-DD").toISOString()`, deslocando datas civis para o dia anterior em fusos negativos (`America/Sao_Paulo`, UTC-3). Decisão: persistir e formatar datas civis de prazos em `YYYY-MM-DD` sem conversão para UTC.

## 2026-12-24 — Provedor de IA por Assinatura via CLI Oficial (`agy` / `claude` / `codex`)

- **Problema:** Usuários que já pagam assinaturas mensais (Google AI Pro, Claude Pro, ChatGPT Plus) querem reutilizar sua assinatura sem pagar por token em API Keys.
- **Alternativas descartadas:** scraping de sessão/cookies web ou OAuth não oficial (viola Termos de Uso e quebra com frequência).
- **Decisão:** Adicionar provedor `"cli"` acionando exclusivamente binários oficiais em whitelist (`agy` do Antigravity CLI, `claude` do Claude Code, `codex` do Codex CLI) com `shell: false`, prompt via `stdin` e validação Zod da saída JSON. O antigo `gemini` CLI foi substituído por `agy` (Antigravity CLI), incluindo fallback de busca em `~/.local/bin` no Linux.

## 2026-12-24 — Estratégia Modular e Acesso a Tribunais Sem Certificado Digital

- **Decisão:** Manter o núcleo NewRome enxuto e econômico para advogados iniciantes e pequenos escritórios. Ferramentas pesadas ou com alto custo de base externa (_Jurisprudência Nacional_ e versão avançada de _Minutas + Voz Jurídica_) devem nascer ou evoluir como **produtos satélites fora do monorepo**, acopláveis via API com campanhas/descontos periódicos para clientes NewRome (`PRODUCT_STRATEGY.md`).
- **Acesso a tribunais:** **Nunca** armazenar Certificado Digital A1 (`.pfx`/senha) nem manter robôs de login contra CAPTCHAs de tribunais. Usar a trinca segura: API Pública DataJud (CNJ) + DJEN/Comunica PJe por OAB (`v2.2`) + extensão leve de navegador de 1 clique para casos já abertos pelo advogado (segredo de justiça / PDFs).

## 2026-12-22 — Decisões Arquiteturais da Fundação v2.0 (Fases 1–6 + Sprints 1–3 + RC + GA)

- **Persistência SQLite nativo (`node:sqlite` + FTS5):** escolhido para eliminar dependências C++ nativas problemáticas entre Windows e Linux (`better-sqlite3`), mantendo modo `WAL`, `foreign_keys = ON` e busca BM25 via `guidelines_fts` para bases acima de 30 orientações. Isolado atrás de `DatabaseDriver` para facilitar futura migração para PostgreSQL em plano SaaS/VPS.
- **Autenticação WebSocket sem `?token=`:** removida a autenticação via query string para evitar vazamento de tokens em logs de proxy/HTTP; usada exclusivamente `Sec-WebSocket-Protocol: newrome-token.<token>` ou `Authorization: Bearer`.
- **Bundle standalone do servidor para Electron (`apps/server/bundle/server.mjs`):** empacotamento via `esbuild` com cópia dos ativos `.wasm` do Baileys e smoke test em `/tmp` sem `node_modules`, evitando falhas de resolução de workspaces dentro do instalador empacotado.
- **Sessão WhatsApp em SQLite (`useSqliteAuthState`):** substituiu múltiplos arquivos JSON em pasta (que sofrem corrupção e problemas de lock no Windows) por banco SQLite com permissão `0600`.
- **Conformidade RFC 3834 no E-mail:** respostas automáticas e templates incluem `Auto-Submitted: auto-replied` + `X-Auto-Response-Suppress: All`; respostas manuais enviadas pelo humano na Inbox omitem `Auto-Submitted` e preservam `Re: <Assunto Original>`.
- **Isolamento do legado:** o projeto original Python/CustomTkinter permanece preservado em `../NewRome/` sem modificações.
