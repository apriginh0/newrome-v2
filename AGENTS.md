# AGENTS.md

Diretrizes permanentes de engenharia, qualidade (QA), operação (SRE), design e segurança para qualquer agente de IA ou pessoa desenvolvedora no repositório **NewRome v2**.

---

## 1. Visão Geral da Arquitetura

Monorepo npm workspaces voltado a advogados iniciantes, autônomos e pequenos escritórios (foco em simplicidade, economia e privacidade _local-first_):

- `packages/shared` (`@newrome/shared`): contratos Zod e tipos TypeScript compartilhados (fonte única de verdade entre servidor, web e desktop).
- `apps/server` (`@newrome/server`): API HTTP Fastify + WebSocket `/ws`, persistência SQLite (`node:sqlite` via camada `DatabaseDriver`), `SecretStore` (AES-256-GCM), `LogStore` rotativo redigido + `TelemetryClient` opcional (zero PII), motor de IA agnóstico (`ai-engine.ts`, `cli-provider.ts`), canais plugáveis (`EmailAdapter`, `BaileysAdapter`), núcleo jurídico (`CaseService`, `DjenService`, `CaseSyncService`, `DocumentService` com `unpdf` + FTS5 RAG, `LeadService`).
- `apps/web` (`@newrome/web`): interface React + Tailwind + i18next (`pt` e `en`). É apenas a camada visual — não armazena dados de negócio localmente (exceto `sessionStorage` para token no modo Web/Headless).
- `apps/desktop` (`@newrome/desktop`): shell Electron multiplataforma (Windows e Linux) que sobe o servidor em processo isolado (`utilityProcess`), integra `safeStorage`, aplica CSP estrita e expõe IPC mínima via `preload`.
- `apps/browser-extension`: extensão leve Manifest V3 (zero dependências, permissões mínimas `activeTab`/`scripting`/`storage`) para enviar andamentos/despachos via `/api/cases/clip` com token dedicado revogável, sem tocar em certificados A1/A3.
- `apps/telemetry-worker`: Worker serverless opcional (Cloudflare Workers + D1) que coleta exclusivamente eventos técnicos sanitizados (erros críticos e pulso diário anônimo), autenticado por `INGEST_TOKEN` (envio) e `ADMIN_TOKEN` (leitura).

### Persistência e Fronteiras de Confiança

- Todos os dados residem fora da pasta do código, em diretório nativo do SO (`env-paths("newrome")` ou `NEWROME_DATA_DIR`): `newrome.db`, `wa_auth.db`, `master.key` / `desktop-master.key`, `contract-templates/`, `client-files/`, `backups/` e `logs/newrome.log`.
- Fronteiras de confiança: toda validação de schema, permissão, mascaramento de PII, guardrail pós-IA e controle de taxa ocorre no `@newrome/server` ou no processo principal do `@newrome/desktop` — nunca apenas na interface.
- Consultar `CHANGELOG_DECISOES.md` e `PRODUCT_STRATEGY.md` antes de alterar decisões estruturais existentes.

---

## 2. Protocolo de Trabalho (Anti-Regressão, Legado e Clean Code para Agentes)

1. **Menor recorte possível:** mapear fluxos afetados antes de editar arquivos compartilhados; nunca misturar refatoração estética global com correções de bug.
2. **Coexistência com legado (Precedência):**
   - O diretório irmão `../NewRome/` (legado Python/CustomTkinter) é **somente leitura** e nunca deve ser modificado por tarefas do `newrome-v2`.
   - Em arquivos antigos dentro do `newrome-v2` que excedam o limite de tamanho (`SettingsPage.tsx`, `CasesPage.tsx`, `case-service.ts`, `orchestrator-service.ts`, `email-adapter.ts`, `server.ts`, etc.), **a regra do menor recorte vence**: aplique o padrão completo apenas no trecho novo/tocado e registre a fatiação do restante como dívida `P3`.
3. **Clean Code para código novo:** arquivos < 500 linhas (ideal 200–300), funções curtas (4–20 linhas), máx. 2 níveis de indentação (_early returns_), nomes únicos/_greppáveis_, tipagem estrita (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`) e injeção de dependências externas (I/O, relógio, `fetch`, runners CLI, factories IMAP/SMTP/Baileys) para testes 100% isolados.
4. **Comentários de proveniência:** preserve comentários que explicam o _porquê_ de decisões, workarounds ou regras jurídicas/anti-ban; não escreva comentários óbvios sobre o _quê_ o código faz.
5. **Erros com contexto:** inclua o valor inválido recebido e o formato esperado nas exceções de validação; nunca exponha stack traces ou segredos para a UI.
6. **Não reinventar infraestrutura:** use recursos nativos (`node:crypto`, `node:sqlite`, `AbortSignal.timeout`) e bibliotecas já presentes no monorepo; não instale novas dependências sem justificativa, checagem de segurança e aprovação humana.
7. **Regra "Pare e Pergunte":** se a mudança exigir quebrar contrato HTTP/WS/IPC, alterar schema de banco de forma destrutiva ou sair do escopo solicitado, pare e alinhe antes.
8. **QA obrigatório:** cobrir caminho feliz e casos tristes (entradas sujas, fuso horário, limites, duplo clique); todo bug corrigido exige teste de regressão _headless_.
9. **Validação obrigatória:** rodar `npm run check` antes de encerrar; jamais desabilitar regras de lint, tipos ou testes para forçar verde.

---

## 3. Invariantes Obrigatórias (Nunca Quebrar)

### Segurança, Privacidade (LGPD) e Resiliência (SRE)

- **Fail-closed, Modo Equipe (4 Níveis) e Rede Local Segura:** toda rota `/api/*` (exceto `/health`, `/api/auth/bootstrap-status` e `/api/auth/login`) exige autenticação; no Modo Equipe (`users` ativos > 0), exige sessão individual em `user_sessions` (token opaco salvo como `SHA-256`, corte diário às `04:00` no fuso do escritório + inatividade não renovada por `X-Background-Poll: 1`) e aplica a matriz `level_1..level_4` em `rbac.ts` (`HTTP 403`). `/ws` autentica exclusivamente via header ou `Sec-WebSocket-Protocol` (**nunca** `?token=` na query string — **Não reverter**) e encerra sockets (`1008`) na expiração/revogação da sessão. Quando `lanAccessEnabled === true`, apenas os IPv4 privados RFC1918 ativos da própria máquina são autorizados em `Host`/`Origin` (anti-DNS-rebinding).
- Validação estrita de `Host` e `Origin` (inclusive no handshake WS) + rate limiter contra força bruta (`HTTP 429`).
- **Segredos e arquivos:** nunca gravar senhas, API keys ou tokens em texto puro no SQLite ou em logs; usar `SecretStore` (AES-256-GCM) com escrita atômica (`temp` + `0600` + `rename`) e permissões `0700`/`0600`. **Nunca sobrescrever arquivo de chave mestra existente** em falha de decifragem do cofre do SO (**Não reverter**).
- **Banco íntegro e Portabilidade:** manter SQLite em modo `WAL`, `PRAGMA foreign_keys = ON`, `busy_timeout = 5000`, migrações idempotentes e **backup automático pré-migração via `VACUUM INTO`** sempre que houver migração pendente em arquivo real. **Todo dado novo deve entrar no backup criptografado (incluindo blobs físicos comprimidos de `contract-templates/` e `client-files/` até 35 MB comprimidos / `bodyLimit: 64 MB` com validação SHA-256 e anti-path-traversal), no expurgo LGPD e no dossiê de portabilidade com teste de restauração em banco limpo.**
- **Telemetria (Privacy-by-Whitelist):** fica 100% desligada quando `NEWROME_TELEMETRY_URL` não está definida; quando ativa, envia apenas metadados técnicos sanitizados (`maskPii` + `redactString`) com `installId` aleatório — **nunca** mensagens, nomes de clientes, processos ou senhas. `ADMIN_TOKEN` nunca deve existir no app nem no `.env` de clientes.
- **Electron (Módulo D):** manter `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, CSP estrita, comparação exata de `URL.origin` em `will-navigate`, abertura externa restrita a `https:`/`mailto:`, `requestSingleInstanceLock()` e `deleteAppDataOnUninstall: false` no NSIS.

### Governança de IA (Módulo B)

- Respeitar `AI_FEATURES_ENABLED` (kill-switch global), `maxOutputTokens` explícito, `timeoutMs`, teto financeiro diário configurável (`dailyCostLimitUsd`, calculado no fuso horário IANA do escritório com reserva concorrente `inFlightReservedUsd`) e Botão de Pânico global.
- O LLM nunca executa ações externas (sem tool-calling de ação); todo texto vindo de cliente/e-mail/documento é entrada não confiável delimitada no prompt.
- Manter mascaramento de PII (incluindo CPF, CNPJ numérico e alfanumérico 2026+ IN RFB nº 2.229/2024, CNJ, telefone e e-mail) antes de provedores em nuvem/CLI (e também em `ollama` sempre que `baseUrl` **não** for loopback estrito `127.0.0.1`/`localhost`/`::1` via `isStrictLoopbackAiUrl`), validador pós-IA (bloqueando placeholders vazados `[CPF]`/`[CNPJ]` e URLs/telefones/e-mails/valores não autorizados em orientações, conversa ou resumo do contrato vinculado `extraAuthorizedCorpus`) e aviso explícito de revisão humana no Copiloto e no Tradutor de Juridiquês.
- No provedor `cli`, manter whitelist estrita (`agy`, `claude`, `codex`), `shell: false`, entrada via `stdin`, **ambiente mínimo sem variáveis `NEWROME_*`/chaves de API**, diretório temporário vazio (`cwd`) e **ferramentas de agente desabilitadas** (`--tools ""` / `--sandbox`) (**Não reverter**). Uso exclusivo no **Desktop Local** — nunca embutir/revender sessões CLI em VPS gerenciada comercial.
- **IA Local Privada (`ollama-provider.ts` + `ollama-manager.ts`):** usar a API nativa `/api/chat` com `think: false`, `keep_alive: "30m"` e JSON Schema (`format`) para decisões estruturadas; manter piso mínimo de hardware (`>= 13.5 GB` RAM / `>= 8 GB` disco) bloqueando modelos locais < 8B por risco de distorção jurídica; restringir rotas `/api/ai/ollama/*` a `level_4` e loopback estrito `127.0.0.1:11434` (anti-SSRF).
- **Identificação OAB 001/2024 e autonomia gradual:** toda resposta automática do robô deve suportar identificação como assistente virtual (`botDisclosureEnabled`), e orientações restritas (`allowAutoReply = false`) devem sempre ir para aprovação no Copiloto.

### Canais, Anti-Ban & QA

- **E-mail:** `uid: true` + cursor persistido (`email_sync_state`) avançado apenas após concluir cada mensagem, liberação de lock IMAP antes da IA, bloqueio de `Auto-Submitted`/`Precedence: bulk`/`List-Unsubscribe`/`noreply@`, `Auto-Submitted: auto-replied` apenas em respostas automáticas/templates (nunca em resposta manual humana — RFC 3834).
- **WhatsApp (Exceção registrada para piloto):** Baileys é mantido conscientemente para evitar custos da API oficial no piloto, restrito a chip dedicado e a responder quem iniciou a conversa; usar `useSqliteAuthState`, suporte a LID/PN/`remoteJidAlt`, matching flexível do 9º dígito brasileiro, `fromMe` handoff humano, fila persistente anti-ban _at-most-once_ (sem bloquear e-mails) e **reverificação de Pânico e Pausa Humana imediatamente após a IA e antes do envio**.
- **Fontes oficiais (DJEN / DataJud):** sincronização de fonte oficial nunca avança sem cobrir todo o intervalo desde a última consulta bem-sucedida (com paginação completa e alerta em caso de falha ou truncamento).
- **Datas civis de prazos (`case_reminders`):** exigir e armazenar datas civis válidas (`YYYY-MM-DD`) **sem deslocamento de fuso horário UTC** (evitar bug de prazo aparecer 1 dia antes no Brasil `UTC-3`).
- **Listagens:** impor limites máximos seguros (`LIMIT`/`OFFSET`) no backend.

### Design, UX Writing e Acessibilidade

- Manter tradução completa em `pt` e `en` (`apps/web/src/i18n/locales/{pt,en}.json`) e usar os tokens de tema (`apps/web/src/index.css`).
- Toda tela assíncrona deve cobrir os 5 estados: _loading_, _empty state_ orientativo, _error state_ isolado com botão de retentativa, trava contra duplo clique em envios/salvamentos e feedback imediato via Toast/Modal acessível (`ConfirmModal` com foco inicial seguro e focus-trap).

---

## 4. Áreas Sensíveis

- **Servidor (`apps/server`):** `api/auth.ts`, `api/rbac.ts`, `api/team-routes.ts`, `api/server.ts`, `api/v22-routes.ts`, `api/intake-routes.ts`, `db/driver.ts`, `db/migrations.ts`, `security/secret-store.ts`, `logging/log-store.ts`, `logging/telemetry-client.ts`, `services/user-service.ts`, `ai/ai-engine.ts`, `ai/provider-factory.ts`, `ai/cli-provider.ts`, `ai/ollama-provider.ts`, `ai/ollama-manager.ts`, `ai/pii-masker.ts`, `ai/post-validator.ts`, `services/document-service.ts`, `services/docx-extractor.ts`, `services/client-file-vault.ts`, `services/client-checklist-repo.ts`, `services/contract-intake-service.ts`, `services/contract-template-service.ts`, `services/intake-playbook-service.ts`, `services/backup-blobs.ts`, `services/djen-service.ts`, `services/client-service.ts`, `services/backup-service.ts`, `channels/email-adapter.ts`, `channels/whatsapp/baileys-adapter.ts`, `channels/whatsapp/outbound-queue-worker.ts`.
- **Telemetria (`apps/telemetry-worker`):** `src/index.js`, `schema.sql`, `wrangler.toml`.
- **Desktop (`apps/desktop`):** `src/main.ts`, `src/preload.ts`, `src/navigation-policy.ts`, `src/secret-bridge.ts`, `src/server-process.ts`, `electron-builder.yml`.
- **Extensão (`apps/browser-extension`):** `manifest.json`, `popup.js`.
- **Web (`apps/web`):** `src/lib/api.ts`, `src/App.tsx`, `src/components/ConfirmModal.tsx`, `src/pages/SettingsPage.tsx`, `src/pages/CasesPage.tsx`.

---

## 5. Ações que Exigem Confirmação Humana Explícita

- Migrações ou alterações destrutivas em bancos de dados reais de usuários.
- Alterações em política de CSP, CORS, canais IPC do Electron, permissões de arquivos ou regras de segurança/PII.
- Instalação de novas dependências npm ou troca de bibliotecas principais.
- Comandos Git remotos (`git push`, tags/releases) ou remoção de funcionalidades existentes.

---

## 6. Comandos Headless de Validação

- **Checagem completa (formatação + lint + tipos + testes + build + bundle):** `npm run check`
- **Formatar código:** `npm run format`
- **Cobertura de testes (V8):** `npm run test:coverage`
- **Auditoria de dependências de produção:** `npm audit --omit=dev --audit-level=critical`
- **Desenvolvimento local (server + web):** `npm run dev`
- **Desktop local (após `npm run build`):** `npm run start -w @newrome/desktop`
