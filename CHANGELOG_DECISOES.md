# CHANGELOG_DECISOES.md

Memória técnica e arquitetural do **NewRome v2**: registra o _porquê_ das decisões relevantes, alternativas avaliadas/descartadas e bugs sutis corrigidos para evitar regressões entre sessões.

---

## 2026-12-30 — Auditoria Crítica & Blindagem `v2.4.0-pilot.1` (4 Ondas sobre Contratos/Pasta/Triagem e IA Local Ollama)

- **Onda 1 — Correção dos 4 Bloqueadores Críticos (`P0.1`–`P0.4`):**
  - `P0.1` (`intake-routes.ts`): aplicado `{ bodyLimit: 16 * 1024 * 1024 }` nas 5 rotas de upload Base64 (`/api/contracts`, `PATCH /api/contracts/:id`, `/api/leads/:id/confirm-signed`, `/api/clients/:id/files`, `/api/leads/:id/files`), eliminando o `HTTP 413` padrão de 2 MB do Fastify ao enviar fotos/PDFs de até 10 MB.
  - `P0.2` (`docx-extractor.ts` + `contract-template-service.ts` + `client-file-vault.ts`): extração real de texto de contratos `.docx` (ZIP OOXML `word/document.xml` via `node:zlib.inflateRawSync` com `maxOutputLength: 10 MB`, zero novas dependências) e rejeição explícita de `.doc` binário legado (`0xD0CF11E0`).
  - `P0.3` (`post-validator.ts` + `ai-engine.ts`): adicionado `extraAuthorizedCorpus` em `validateReply` recebendo `extraSystemContext`, autorizando valores `R$`, datas, telefones, e-mails e domínios presentes no resumo do contrato vinculado sem abrir brecha para valores inventados.
  - `P0.4` (`ollama-manager.ts` + `OllamaSetupCard.tsx`): removido o default `https://apriginh0.github.io/newrome-v2/#ia-local` (`404`) em favor de um guia passo a passo Windows + Linux 100% offline embutido no próprio cartão (com link oficial `https://ollama.com/download/windows` compatível com a política `https:` do Electron e cópia em 1 clique do comando Linux, mantendo link externo opcional via `NEWROME_DOCS_URL`).
- **Onda 2 — Segurança, Backup Físico, Estado UI e RBAC (`P1.1`–`P1.6`):**
  - `P1.1` (`CrmPage.tsx` + `LeadIntakeDrawer.tsx`): `key={selectedLead.id}` + `useEffect` resetando qualificação ao alternar entre leads (eliminando vazamento cruzado de CPF/RG/endereço).
  - `P1.2` (`SettingsPage.tsx` + `OllamaSetupCard.tsx` + `api.ts`): preservado `settings.ai.timeoutMs` ao salvar configurações, sincronizado `savedSettings` após calibragem 1-clique do Ollama (`isDirty = false`) e enviado `X-Background-Poll: 1` durante polling de download.
  - `P1.3` (`ollama-provider.ts` + `ai-engine.ts`): `maskPii` só é desabilitado no provedor `ollama` quando `isStrictLoopbackAiUrl(baseUrl)` confirma `127.0.0.1`/`localhost`/`::1`; qualquer URL externa mantém mascaramento LGPD ativo.
  - `P1.4` (`backup-blobs.ts` + `backup-service.ts` + `backup.ts` + `core-routes.ts`): backup criptografado embute e restaura em disco os binários físicos de `contract-templates/` e `client-files/` comprimidos com gzip (teto de 35 MB comprimidos, `bodyLimit: 64 MB` em `/api/backup/import`, verificação SHA-256 e anti-path-traversal).
  - `P1.5` (`client-file-vault.ts` + `ClientFilesChecklistPanel.tsx` + `ContractsAndPlaybooksPanel.tsx` + `LeadIntakeDrawer.tsx` + `CrmPage.tsx` + `ClientsPage.tsx`): validação de propriedade cruzada em `checklistItemId`, adaptação visual aos níveis `level_1..level_4` e `ConfirmModal` antes de excluir contratos, arquivos ou itens do checklist.
  - `P1.6` (`intake-playbook-service.ts` + `factory-intake-playbooks.ts` + `contract-intake-service.ts`): matching por fronteira de palavra (`(?<![a-z0-9])...`), remoção dos gatilhos ambíguos `"empresa"` e `"banco"`, fim da criação espúria de lead ao receber imagem avulsa de desconhecido e listagem dos arquivos já recebidos no prompt de triagem.
- **Onda 3 & Onda 4 — Fatiamento `< 500` Linhas, UX de Assinatura, PDF/Disco e Unificação `2.4.0-pilot.1` (`P2.1`–`P2.4`):**
  - Fatiados todos os arquivos novos acima de 500 linhas (`contract-intake-service.ts` → `contract-template-service.ts` + `intake-playbook-service.ts`; `client-file-vault.ts` → `client-checklist-repo.ts`; `CrmPage.tsx` → `crm/LeadFormSection.tsx`).
  - Seletor de arquivo assinado (pré-selecionando `"Possível Contrato Assinado"`) + upload inline no fechamento, campo opcional `officeCity` e normalização Unicode `NFC` + ligaduras em `simple-pdf.ts`.
  - `resolveOllamaStorageProbePath()` verificando espaço livre no volume real do Ollama (`OLLAMA_MODELS` / `/usr/share/ollama/.ollama` / `~/.ollama`) + fallback `modelfile` em `POST /api/create`.
  - Versão unificada para `2.4.0-pilot.1` e Capítulo 7 do `docs-site/` atualizado com o fluxo completo da `v2.4`.

## 2026-12-27 — Fechamento dos 3 Passos Complementares (Fatiamento <500L, TLS LAN, Fontes OFL Offline, SVGs por Tema e Sync `docs-site/`)

- **Passo 1 — Arquitetura Limpa, TLS Opcional na LAN e Clareza no Expurgo LGPD:**
  - `CasesPage.tsx` reduzido de 593 para **490 linhas** (extraindo `CaseFormCard.tsx` e `UpcomingDeadlinesStrip.tsx`) + selo visual _"Sem cliente vinculado"_ em processos sem `client_id`.
  - `server.ts` reduzido de 832 para **466 linhas** (extraindo `core-routes.ts` com 408 linhas) + suporte opcional a HTTPS/TLS na LAN via `NEWROME_LAN_TLS_CERT` e `NEWROME_LAN_TLS_KEY` documentados em `.env.example`.
  - `ai-engine.ts` reduzido de 801 para **560 linhas** (extraindo `ai-prompts.ts` e `ai-audit-repo.ts`) e `orchestrator-service.ts` reduzido de 752 para **624 linhas** (extraindo `draft-repository.ts`).
  - Modal de exclusão de Clientes e toast de expurgo LGPD atualizados para listar explicitamente conversas, processos, documentos e triagem removidos.
- **Passo 2 — Tipografia SIL OFL Empacotada Localmente + Tokens Semânticos + Ilustrações SVG por Tema:**
  - Empacotadas localmente em `apps/web/public/fonts/` (100% offline, CSP `font-src 'self' data:`, com inventário em `FONTS_LICENSE.md`) as famílias **SIL Open Font License 1.1**: `Inter`, `JetBrains Mono`, `Gelasio` (_Sol de Olinda_), `Space Grotesk` (_Manguebeat_) e `Rye` (_Cordel & Xilogravura_, Latin Extended com acentos em português).
  - Tokens semânticos (`--nr-font-display`, `--nr-pattern-bg`, `--nr-card-shadow`) em `index.css`, prévia com tipografia real em `ThemePicker.tsx` e ilustrações SVG originais distintas por tema em `ThemeArtwork.tsx` (aplicadas em `Sidebar`, `EmptyState` e tela de login `TokenGate`).
- **Passo 3 — Sincronização do Portal `docs-site/`:**
  - Capítulos 4–7 de `docs-site/data/sections-modules.js` sincronizados com os novos nomes em português (_Painel Geral_, _Caixa de Entrada_, _Processos e Prazos_, _Painel de Triagem_, _Acervo e Pesquisa_, _Modelos de Mensagem_), filtros de etiquetas/arquivos, opção _Ambos_ no Tradutor, _Último Backup_ no Saúde Hoje e os novos temas offline.

## 2026-12-27 — Execução das Ondas 1, 2 e 3 (Auditoria Cruzada ChatGPT + Claude)

- **Onda 1 — Blindagem P0 (`69c3b76`):**
  - `apps/server/src/api/rbac.ts`: corrigidos os nomes reais das rotas do Tradutor (`/api/cases/:id/translate-update` e `/api/djen/publications/:id/translate`) liberando `level_1+` (coberto por teste HTTP real em `team-lan-telemetry.test.ts`).
  - `apps/server/src/services/orchestrator-service.ts`: `areMatchedGuidelinesAutoAllowed()` agora exige **fail-closed** (`matchedGuidelineIds.length > 0` e 100% dos IDs existentes, `enabled = 1` e `allow_auto_reply = 1`); respostas sem orientação válida vão automaticamente para o Copiloto (coberto em `orchestrator.test.ts` e `e2e-pipeline.test.ts`).
  - `TeamSettingsTab.tsx`: aviso explícito sobre uso apenas em rede Wi-Fi/cabo privada (WPA2/WPA3) devido ao HTTP local sem TLS.
- **Onda 2 — Saúde de Backup, Fatiamento e Fonte Única de Verdade (`76365a4`):**
  - `server.ts` / `DashboardPage.tsx`: grava `last_backup_exported_at` em `configs` e exibe no painel _"Saúde Hoje"_ (alerta âmbar se nunca exportado ou `> 7 dias`).
  - `CasesPage.tsx` fatiado (975 → 593 linhas) extraindo `CaseTranslatorCard.tsx` (135 linhas) e `CaseRemindersCard.tsx` (293 linhas).
  - Reconciliados `PRODUCT_STRATEGY.md` (Modo Equipe em 4 níveis + LAN já entregues), `PILOT_TEST_FEEDBACK.md` (tabela de rastreamento por status) e `docs-site/` (Combinados do Piloto: PC desligado = sem monitoramento, limites do mascaramento LGPD para nomes/fatos na IA e roteiro de backup/atualização/rollback).
- **Onda 3 — Identidade Visual dos Temas Offline:**
  - `ThemePicker.tsx`: seletor visual em grade com miniaturas ao vivo (`role="radiogroup"`) e pré-visualização imediata em `SecuritySettingsTab.tsx`.
  - `ThemeArtwork.tsx`: emblemas SVG originais na `Sidebar` e ornamento geométrico nos `EmptyState`s (100% local, zero CDN, zero risco de licença de fonte proprietária como _Xilosa_), somados a texturas sutis e serifas editoriais em `index.css` para **Sol de Olinda**, **Manguebeat** e **Cordel & Xilogravura**.

## 2026-12-26 — Melhorias Pós-Feedback Piloto Dia 1 (4 Frentes: IA/DataJud, Processos/DJEN, Filtros RAG/Triagem, 3 Temas + Português Limpo)

- **Frente 1 — IA, Tokens CLI, Tradutor e Diagnóstico DataJud (`OnboardingCard.tsx`, `cli-provider.ts`, `ai-engine.ts`, `case-service.ts`, `DjenSyncPanel.tsx`):**
  - `OnboardingCard` agora reconhece `provider === "cli"` como IA configurada.
  - `extractCliUsage()` captura `usage.input_tokens`/`output_tokens` reais do JSON do `agy` e `claude` (com estimativa por caracteres quando ausente), gravando tokens reais em `ai_audit_logs` com custo `$0.00`.
  - `CaseService.translateMovement()` deixou de enviar o número CNJ cru no prompt da IA (evitando que `[PROCESSO_CNJ]` acionasse falsamente o guardrail `leaked_pii_placeholder` e caísse na frase neutra genérica), reforçou a instrução de tradução prática e a UI passou a exibir aviso explícito se algum dia ocorrer fallback.
  - `CaseService.syncWithDatajud()` normaliza chaves coladas com prefixo `Authorization:` / `APIKey ` da Wiki do CNJ, retorna diagnósticos claros de HTTP (`401/403/404/429/5xx` + trecho da resposta) e de erro de rede (`error.cause`), e `DjenSyncPanel` exibe painel detalhado de erros por processo em vez de omitir falhas no toast.
- **Frente 2 — UX de Processos, Prazos e DJEN (`CasesPage.tsx`, `DjenSyncPanel.tsx`, `TeamSettingsTab.tsx`):**
  - Separação visual explícita entre lista _"Processos cadastrados"_ e _"Processo em foco"_ (mesa de trabalho destacada).
  - Seletor interativo de janela de prazos (**7 / 15 / 30 dias**), edição/remarcação inline de lembretes e separação entre **Pendentes** e seção recolhível **Concluídos**.
  - Publicações do DJEN agora possuem botão **"Ver íntegra"** (texto completo + CNJ copiável + link direto para conferência no Portal Oficial `comunica.pje.jus.br`).
  - Seletor de nível travado visualmente em **Nível 4** ao cadastrar o 1º usuário em Modo Equipe.
- **Frente 3 — Filtros do Acervo Local e Clareza na Triagem (`v22.ts`, `document-service.ts`, `DocumentsPage.tsx`, `CrmPage.tsx`):**
  - `POST /api/documents/ask` e `DocumentsPage` suportam filtros combináveis por **Processo**, **Etiquetas/Subáreas** (chips clicáveis) e **Arquivos específicos** marcados na lista.
  - `CrmPage` recebeu rótulos explícitos (**Canal de Origem**, **Prioridade**, **Área jurídica**), terminologia **Painel de Triagem / Novo Cliente** e setas rápidas `←`/`→` para movimentação entre etapas.
- **Frente 4 — 3 Temas Permanentes e Faxina 100% Português (`config.ts`, `index.css`, `App.tsx`, `SecuritySettingsTab.tsx`, `pt.json`, `en.json`):**
  - Adicionados os temas permanentes **Sol de Olinda** (`olinda`), **Manguebeat** (`manguebeat`) e **Cordel & Xilogravura** (`cordel`) com contraste validado via CSS variables sobre Tailwind v4.
  - Faxina de termos em inglês na UI `pt.json` (_Painel Geral_, _Caixa de Entrada_, _Painel de Triagem_, _Novo Cliente_, _Acervo e Pesquisa_, _Modelos de Mensagem_, _Travas de Segurança_, _Ocultar dados pessoais_, _Atalhos (1 clique)_).
  - Temas sazonais (liberados apenas no período festivo com aviso na interface) e Camada 2 (_"Modo Arretado"_ Pernambucano) registrados no backlog pós-testes de E-mail/WhatsApp em `PRODUCT_STRATEGY.md`.

## 2026-12-26 — Correção do Antigravity CLI (`agy --print=<prompt>`) no Teste Piloto

- **Bug encontrado no 1º teste real no Linux:** o parser de flags do `agy` trata `-p`/`--print` como flag de valor obrigatório (diferente do `claude -p`, que lê `stdin`), consumindo `--output-format` como texto do prompt (`exit code 2`).
- **Correção (`apps/server/src/ai/cli-provider.ts`, `ai-engine.ts`):** `CliToolSpec` evoluído para `buildInvocation(model, prompt)` passando `--print=<prompt>` no `agy` (evitando ambiguidade mesmo se o prompt começar com `-`), mantendo `stdin` no `claude` e `codex`, tratando `status: "ERROR"` no JSON do `agy` e ajustando o timeout de teste de conexão CLI para `30s..60s`.

## 2026-12-25 — Portal Web Estático de Documentação do Piloto (`docs-site/`)

- **Contexto:** Necessidade de uma página web de documentação organizada, rápida e didática para auxiliar advogados, secretárias e estagiárias durante os testes do piloto (`v2.3.0-pilot.2`), pronta para ser hospedada em qualquer serviço estático (Cloudflare Pages, GitHub Pages, Netlify, Vercel) sem acoplar build adicional ao app Desktop.
- **Arquitetura zero-dependência e compatível com `file://` + Web (`docs-site/`):**
  - Portal estático puro em HTML5 + CSS3 + JS modularizado (< 410 linhas por arquivo, respeitando `AGENTS.md`), usando `<script src="./data/...">` clássicos em vez de `fetch()` JSON para funcionar identicamente tanto publicado em `https://` quanto aberto offline via duplo clique (`file://`, sem bloqueio de CORS).
  - Recursos interativos: busca instantânea sem acentos (atalho `/`), filtro por perfil (_Tudo_, _Primeiros Passos_, _Titular Nível 4_, _Equipe Níveis 1–3_), tema claro/escuro sincronizado com o sistema, impressão/PDF limpa (`@media print`), índice lateral com _scroll-spy_, cópia em 1 clique e FAQ expansível.
  - Coberto por teste automatizado de DOM em `apps/web/src/docs-site.test.ts` (usando imports `?raw` do Vite sem poluir `apps/web` com `@types/node`).

## 2026-12-25 — v2.3.0-pilot.2 (Revisão Pré-Voo — 7 Correções de Dia 1/Dia 2)

- **Empacotamento Windows/Linux (`apps/desktop/package.json`, `electron-builder.yml`, `release-pilot.yml`):** adicionados `description`, `author` com e-mail e `homepage` obrigatórios pelo empacotador Linux `.deb` (`FpmTarget`), além de `CSC_IDENTITY_AUTO_DISCOVERY: "false"` nos builds piloto sem certificado pago.
- **Boot seguro no Windows (`apps/server/src/index.ts`):** `isSameEntryFile()` normaliza com `path.resolve()` e compara case-insensitive em `win32`, evitando falha de inicialização por diferença `C:\` vs `c:\` ao rodar via `utilityProcess.fork`.
- **Transição suave Solo → Equipe (`TeamSettingsTab.tsx`, `SettingsPage.tsx`, `App.tsx`):** ao criar o 1º usuário Administrador (`level_4`), realiza login automático transparente com as credenciais recém-criadas para evitar erro `401` imediato na mesma tela.
- **Nível 1 (Estagiária) no Copiloto (`CopilotPage.tsx`):** adicionado botão **"Salvar Rascunho"** (`PATCH /api/drafts/:id`), ocultando _"Aprovar e Enviar"_ / _"Descartar"_ para `level_1` e preservando `draft.editedReply` ao reabrir edição.
- **Dia 2 no Electron (`main.ts`, `team-routes.ts`, `server.ts`):** `/api/auth/bootstrap-status` retorna `lanAccessEnabled` para que `powerSaveBlocker` ligue no boot mesmo em Modo Equipe; `win.on("hide")` dispara bloqueio também ao clicar no ícone da bandeja; e o Botão de Pânico da bandeja física (`127.0.0.1` + token do processo pai) continua funcional em Modo Equipe.
- **Inatividade real + Filtragem por nível (`App.tsx`, `ws-hub.ts`, `DashboardPage.tsx`, `Banners.tsx`):** `refreshStatus()` automático usa `X-Background-Poll: 1` (mensagens novas via WS não anulam o timeout de almoço), timer proativo de inatividade humana (`pointerdown`/`keydown`) na UI, eventos `whatsapp:qr`/`security:warning` restritos a sessões `level_4`/Solo no `WsHub`, `language`/`theme` incluídos em `/api/status` e controles restritos ocultos por nível no Dashboard e `PanicBanner`.

## 2026-12-25 — v2.3.0-pilot.1 (Modo Rede Local LAN + Multiusuário em 4 Níveis + Expiração Dupla + Telemetria Fim-a-Fim + Build Piloto)

- **Modo Rede Local Segura (LAN) e Prevenção de Suspensão (`auth.ts`, `server.ts`, `index.ts`, `server-process.ts`, `main.ts`):**
  - Interruptor `security.lanAccessEnabled` (padrão `false`) permite que secretária/estagiária acessem o servidor do PC principal pelo navegador na rede do escritório (`0.0.0.0:3456`).
  - `getLocalLanAddresses()` libera **apenas** os IPv4 privados RFC1918 ativos da própria máquina em `Host`/`Origin` (mantendo bloqueio total contra _DNS Rebinding_ externo) e atualiza a CSP (`connect-src 'self' ws: wss:`) para WebSocket em tempo real na LAN.
  - No Desktop Electron, `powerSaveBlocker.start("prevent-app-suspension")` é ativado junto com o Modo LAN (liberado ao desligar/sair), permitindo bloquear a tela (`Win+L`) e apagar o monitor sem suspender a CPU nem derrubar a equipe na rede.
- **Multiusuário Enxuto por Níveis (`level_1..level_4`) + Expiração Dupla (`migrations.ts` v9, `user-service.ts`, `rbac.ts`, `team-routes.ts`, `TeamSettingsTab.tsx`):**
  - Compatibilidade total com o **Modo Solo**: enquanto não houver usuários cadastrados, o app abre direto como antes.
  - Ao criar o primeiro Administrador (`level_4`), ativa-se o **Modo Equipe**: login obrigatório com usuário + senha (`crypto.scrypt` + salt 16 bytes + `timingSafeEqual`) tanto nos navegadores da LAN quanto na janela Desktop do Electron; trava impedindo remover/desativar/rebaixar o último `level_4` ativo.
  - **4 níveis progressivos** independentes de cargo (`level_1` Preparação/Consulta, `level_2` Atendimento/Copiloto/Pânico ON, `level_3` Coordenação/Orientações/Templates/Pânico OFF, `level_4` Admin/Cofre/Backup/Equipe), aplicados no backend (`HTTP 403`) com autoria nominal (`prepared_by_name`, `reviewed_by_name`, `actor_name`) e suporte a backup/restauração de `users`.
  - **Expiração dupla de sessão:** (1) corte rígido diário na madrugada (`sessionDailyCutoffHour`, padrão `04:00` no fuso IANA do escritório) e (2) bloqueio por inatividade (`sessionIdleMinutes`, padrão `30 min`), **não** renovado por polling em background (`X-Background-Poll: 1`), com desconexão imediata de sockets `/ws` (código `1008`) e limpeza automática ao fechar/esconder a janela no Electron.
- **Telemetria Fim-a-Fim + Empacotamento Piloto (`telemetry-client.ts`, `bundle.mjs`, `ErrorBoundary.tsx`, `release-pilot.yml`):**
  - Configuração dinâmica via `SecretStore` na aba _Diagnóstico_ + fallback opcional de build via `esbuild define` (`__BUILD_TELEMETRY_URL__` / `__BUILD_TELEMETRY_INGEST_TOKEN__` — **nunca** `ADMIN_TOKEN`), captura de `unhandledRejection`/`uncaughtException` no servidor, `ErrorBoundary` + `window.onerror` na UI (`POST /api/diagnostics/client-error` sanitizado) e botão **"Enviar Pulso de Teste"** (`POST /api/diagnostics/telemetry-test`).
  - Versão atualizada para **`2.3.0-pilot.1`** e adicionado workflow manual [`.github/workflows/release-pilot.yml`](.github/workflows/release-pilot.yml) para gerar instaladores Windows (`.exe` NSIS) e Linux (`.AppImage`/`.deb`).

## 2026-12-25 — Telemetria Sanitizada do Piloto (`apps/telemetry-worker` + `TelemetryClient`)

- **Problema:** Durante o piloto com advogados reais, depender apenas de relatos manuais esconde falhas silenciosas de rede, WhatsApp, IMAP ou DJEN.
- **Decisão:** Criar um coletor serverless mínimo em **Cloudflare Workers + D1** (`apps/telemetry-worker/`) e o cliente `TelemetryClient` no `@newrome/server`, seguindo estritamente **Privacy-by-Whitelist**:
  - 100% desligado quando `NEWROME_TELEMETRY_URL` não está configurada;
  - Separação estrita de credenciais (`INGEST_TOKEN` apenas gravação, `ADMIN_TOKEN` apenas leitura/limpeza, nunca presente no app);
  - Erros críticos enviados automaticamente com `maskPii` + `redactString` + deduplicação de 60s, e pulso diário anônimo (`installId` aleatório salvo em `configs`), jamais transmitindo mensagens, nomes de clientes, processos ou segredos.

## 2026-12-25 — Polimento Pós-Auditoria v2.2.3 (CNPJ 2026+, FinOps Concorrente/Fuso, Backup 50 MB, CI e Fronteira CLI vs. VPS)

- **Contexto:** Segunda auditoria externa independente (`Dossie_de_ChatGPT—NewRomev2.md`, agora ignorado automaticamente por `*Dossie*.md` em `.gitignore` e `.prettierignore`) trouxe 6 refinamentos cirúrgicos antes do piloto em produção.
- **CNPJ Alfanumérico 2026+ (`pii-masker.ts`):** suporte ao novo formato da Receita Federal (IN RFB nº 2.229/2024, 12 caracteres `[0-9A-Z]` + 2 dígitos verificadores) com validação oficial Módulo 11 (`charCodeAt(0) - 48`), mascarando tanto CNPJs formatados quanto compactos de 14 caracteres sem falsos positivos.
- **Teto diário de IA por fuso do escritório + reserva concorrente (`ai-engine.ts`):** `getStartOfOfficeDayIso()` calcula a meia-noite civil no fuso configurado do escritório (evitando o corte em UTC às 21h BRT), e `reserveAiBudget()` / `releaseAiBudget()` reservam em memória o custo estimado de chamadas em andamento (`inFlightReservedUsd`), impedindo que múltiplas mensagens simultâneas ultrapassem `dailyCostLimitUsd`.
- **Requisitos de Runtime (`package.json`):** `engines.node` ajustado para `>=22.13.0` (mínimo real para `node:sqlite` sem flag experimental).
- **Backup de 50 MB + Proteção de Disco (`server.ts`, `SecuritySettingsTab.tsx`):** `bodyLimit` de `POST /api/backup/import` ampliado de `10 MB` para `50 MB` (suportando históricos extensos em Base64) + aviso transparente na UI sobre portabilidade do backup (fila pendente e sessão QR excluídas por segurança) e recomendação de criptografia nativa de disco (BitLocker/LUKS) em vez de SQLCipher C++.
- **CI e Regressão (`ci.yml`, `vitest.config.ts`, `PRODUCT_STRATEGY.md`):** varredura de conteúdo por padrões de credenciais vazadas (`sk-proj-`, `sk-ant-`, `AIza`, `ghp_`, chaves privadas) no CI; pisos mínimos de cobertura no Vitest (`60% Stmts / 50% Branch / 52% Funcs / 62% Lines`); e registro formal da fronteira contratual (**Assinaturas via CLI = uso pessoal no Desktop Local; VPS Gerenciada comercial = API comercial BYOK / cota inclusa / Ollama**).

## 2026-12-25 — Blindagem Pré-Piloto v2.2.2 (Auditoria Externa — P0.1 a P0.5 + P1/P2 + OAB 001/2024)

- **Contexto:** Após auditoria externa independente do commit `c8adeed` (`Novo_Dossie_de_auditoria—NewRomev2.md`, ignorado no Git junto com `orientacao_final.md`), foram fechados todos os bloqueadores antes de entregar o piloto a um advogado autônomo.
- **P0.3 — Nunca sobrescrever chave mestra existente (`secret-bridge.ts`):** quando `desktop-master.key` já existe mas o chaveiro do SO (GNOME Keyring/KWallet/DPAPI) falha ao decifrar, o boot é interrompido com mensagem acionável preservando 100% intactos os bytes do arquivo no disco.
- **P0.2 — Restauração de backup em banco limpo (`backup-service.ts`):** validação defensiva de FKs na importação (anulando `leads.conversation_id` quando o backup padrão omite o histórico de conversas), eliminando `FOREIGN KEY constraint failed` em trocas de computador.
- **P0.1 — DJEN contínuo com paginação completa (`djen-service.ts`):** paginação `pagina=1..10` (até 500 itens), janela dinâmica desde a última sincronização bem-sucedida + 2 dias de sobreposição (evitando perda em feriados/recessos) e endpoint `GET /api/djen/status` exibido no `DjenSyncPanel.tsx` e no painel _"Saúde Hoje"_ do Dashboard.
- **P0.4 — Fechamento da corrida Pânico/Handoff (`orchestrator-service.ts`, `conversation-service.ts`, `outbound-queue-worker.ts`):** reverificação de `panicPaused` e `isHumanPaused` logo após o `await` da IA e imediatamente antes do envio (para WhatsApp e E-mail), além de cancelamento automático de itens `is_automated = 1` da fila quando um humano assume a conversa.
- **P0.5 & P1 #11 — Isolamento estrito de subprocessos CLI (`cli-provider.ts`):** `buildSafeCliEnv()` remove todas as variáveis `NEWROME_*` e chaves de API; cada chamada roda em diretório temporário vazio (`cwd`), com ferramentas de agente desligadas (`--tools "" --strict-mcp-config` no `claude`, `--sandbox read-only --skip-git-repo-check` no `codex`, `--sandbox --no-server` no `agy`) e resolução segura de shims `.cmd` no Windows via `process.execPath` mantendo `shell: false`.
- **Confiabilidade P1/P2 + Ressalvas Técnicas:** fila sem _Head-of-Line Blocking_ (WhatsApp em limite não trava E-mail); _at-most-once_ cirúrgico (`status = 'sending'` gravado somente logo antes da chamada de rede, recuperado como `failed` em crash sem reenvio duplicado); cursor IMAP avançado por mensagem processada mantendo `seen: false` apenas no marco zero (`lastUid === 0`); datas civis `YYYY-MM-DD` estritas + fuso do escritório no Web Clipper; porta local preferencial fixa (`3456` com fallback) no Desktop para estabilizar a extensão MV3; `DataJud` agregando múltiplos graus (`size: 10`); fallback neutro LGPD no Tradutor; CSV paginado integralmente com neutralização contra Formula Injection; e remoção do token efêmero dos logs estruturados Pino.
- **Autonomia Gradual & Recomendação OAB 001/2024:** migração `008_pre_pilot_hardening` adicionando `guidelines.allow_auto_reply` (orientações restritas sempre vão ao Copiloto) + identificação configurável de assistente virtual (`botDisclosureEnabled`/`botDisclosureText`) em envios automáticos.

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

---

### Ciclo v2.4 — Contratos Prontos, Roteiros de Fábrica, Pasta do Cliente e Checklist Extensível

- **Decisão — Contratos fechados do escritório (zero tabela/cálculo inventado pela IA):** em vez de a IA calcular preços, o advogado cadastra seus contratos prontos (`.pdf`/`.txt`/`.md`), que já trazem todas as cláusulas fechadas (ex.: percentuais, mínimos por tipo de benefício, despesas, acesso Meu INSS). A IA utiliza exclusivamente o resumo validado ancorado no contrato para explicar em linguagem simples e encaminhar a proposta preenchida ao Copiloto com trava humana de 10 segundos.
- **Decisão — Roteiros de Triagem prontos de fábrica (editáveis/bloqueáveis):** para apoiar advogados iniciantes sem confiança comercial, o sistema entrega 4 pacotes prontos (_Previdenciário/INSS_, _Trabalhista_, _Família_, _Consumidor/Cível_) em 3 camadas naturais (_Abertura_, _Triagem_, _Dados para Contrato_), permitindo desmarcar/bloquear qualquer pergunta e adicionar novas.
- **Decisão — Assinatura realista (foto/scan, digital ou em mãos):** sem dependência obrigatória de assinador SaaS pago; o fechamento (`Proposta → Fechado`) aceita foto/scan enviado no WhatsApp/E-mail, PDF assinado digitalmente (ex.: Gov.br) ou entrega física em mãos registrada pela equipe, consolidando automaticamente o cadastro de Cliente e migrando pasta e checklist.
- **Decisão — Checklist essencial enxuto + extensível sob demanda:** inicia apenas com os 4 documentos essenciais (`Contrato Assinado`, `RG / CNH`, `CPF`, `Comprovante de Residência`) para evitar poluição visual, permitindo adicionar qualquer documento específico como `pendente` após o fechamento, marcar entrega em mãos/anexo e gerar cobrança em 1 clique listando somente os pendentes.
- **Segurança, Backup & LGPD:** migração aditiva idempotente `010_intake_contracts_and_client_files`; anexos recebidos/gerados armazenados fora do código em `NEWROME_DATA_DIR/client-files/` (`0700`/`0600`, anti-_path-traversal_, bloqueio de executáveis, deduplicação SHA-256); inclusão completa na matriz RBAC (4 níveis), no Backup Criptografado, no Dossiê de Portabilidade e no Expurgo LGPD físico+banco.
- **Decisão — IA Local Privada Calibrada (`Ollama` + `Qwen3 8B` — piso seguro de 16 GB RAM):** após testes empíricos comparando `qwen3:8b` (`2,06s` aquecido, entendimento jurídico preciso em PT-BR), `qwen3:4b` (`33,7s`, vazamento de `<think>` e erro jurídico) e `gemma3:4b` (`1,19s`, inversão grave do conceito de honorários), definiu-se `qwen3:8b` (perfil calibrado `newrome-juridico:8b` via `POST /api/create` sem duplicar disco) como piso seguro mínimo para IA Local. Máquinas com `< 13,5 GB` RAM visíveis exibem aviso educativo de segurança jurídica e direcionam para Assinatura CLI ou API econômica; quando o Ollama não é detectado, o app direciona em 1 clique para o guia Windows/Linux em `docs-site/#ia-local`. Conector migrado para API nativa `/api/chat` com `think: false`, `keep_alive: "30m"` e JSON Schema (`format`).
