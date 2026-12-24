# CHANGELOG_DECISOES.md

Memória técnica e arquitetural do **NewRome v2**: registra o _porquê_ das decisões relevantes, alternativas avaliadas/descartadas e bugs sutis corrigidos para evitar regressões entre sessões.

---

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
