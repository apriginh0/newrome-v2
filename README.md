# NewRome v2

## O Problema que o NewRome Resolve

Advogados iniciantes, autônomos e pequenos escritórios perdem horas respondendo dúvidas repetitivas no WhatsApp e por e-mail (_"como está meu processo?"_, _"qual o endereço/horário?"_, _"que documento preciso enviar?"_) ou pagam caro em ERPs jurídicos inchados que prendem seus dados na nuvem.

O **NewRome v2** é um assistente jurídico **simples, econômico e local-first** (Windows e Linux) que:

- **Centraliza WhatsApp e E-mail** em uma Inbox única com fila anti-ban (limites por min/hora/dia e alerta de contato frio) e pausa automática quando o advogado responde pelo celular (_handoff_).
- **Opera sob controle humano (Modo Copiloto):** a IA redige a resposta usando apenas orientações autorizadas do escritório, mascara dados sensíveis (CPF, CNPJ numérico e alfanumérico 2026+, CNJ, telefone, e-mail), suporta identificação como assistente virtual (OAB 001/2024) e aguarda aprovação em 1 clique — com **Botão de Pânico**, **Kill-Switch** (`AI_FEATURES_ENABLED`) e teto diário de gasto (no fuso do escritório, com reserva concorrente).
- **Não prende você a um único fornecedor de IA:** funciona com **API Key (BYOK)** (OpenAI, Gemini, Claude, Groq, OpenRouter), **IA Local Privada calibrada (`Ollama` + `Qwen3 8B` em 1 clique)** com API nativa (`/api/chat`, `think: false`, `keep_alive: "30m"` e JSON garantido, exigindo 16 GB de RAM) ou **Assinatura via CLI oficial** (`agy` / Antigravity CLI, `claude`, `codex` no Desktop Local) sem pagar por token extra.
- **Suíte Jurídica Leve (sem certificado digital A1/A3):**
  - **Casos (CNJ), Prazos e Tradutor de "Juridiquês":** detecta o tribunal pelo número CNJ, sincroniza opcionalmente via API Pública do DataJud (CNJ), traduz o andamento técnico para linguagem clara e envia o rascunho direto para o Copiloto.
  - **Radar DJEN / Comunica PJe (por OAB + UF):** varre publicações oficiais com paginação completa, deduplicação e tradução em 1 clique.
  - **Extensão de Navegador (Manifest V3 — `apps/browser-extension/`):** captura pontual de despachos/andamentos em 1 clique via token dedicado revogável.
  - **Documentos PDF + RAG Local (SQLite FTS5):** leitura real de PDFs forenses (`unpdf` com proteção anti-Zip-Bomb) e busca local no acervo do escritório.
  - **Painel de Triagem, Contratos Prontos e Pasta Local do Cliente:** roteiros de triagem prontos de fábrica (editáveis/bloqueáveis por área), cadastro de contratos prontos do escritório (`.pdf`, `.docx`, `.txt`, `.md`) com explicação sem juridiquês e geração de PDF preenchido no Copiloto, fechamento realista (foto/scan no WhatsApp ou E-mail, PDF digital ou entrega em mãos), cofre físico por cliente (`NEWROME_DATA_DIR/client-files/`) e checklist essencial extensível com cobrança de pendentes em 1 clique.
- **Modo Rede Local (LAN) e Equipe (4 Níveis de Permissão):** funciona sozinho sem senha (_Modo Solo_) ou em equipe na rede do escritório (_Modo Equipe_), com 4 níveis progressivos (`Nível 1` Básico → `Nível 4` Administrador), auditoria nominal (_quem preparou/aprovou/enviou_), expiração dupla de sessão (inatividade + corte diário de madrugada às `04:00`) e `powerSaveBlocker` no Desktop para manter a rede ativa mesmo ao bloquear a tela (`Win+L`).
- **Protege privacidade, LGPD e observabilidade:** tudo salvo localmente em SQLite com chaves criptografadas (`AES-256-GCM` / cofre do SO — recomenda-se BitLocker/LUKS no disco), backup criptografado de até 64 MB (incluindo os arquivos físicos de contratos e pastas de clientes até 35 MB comprimidos), snapshot pré-migração via `VACUUM INTO`, dossiê individual exportável, expurgo sob demanda e telemetria opcional 100% sanitizada (`apps/telemetry-worker/` em Cloudflare Workers + D1, desligada por padrão, com captura de erros de servidor e UI + botão de pulso de teste).

> O projeto legado em Python/CustomTkinter permanece preservado em `../NewRome/`.

---

## Documentação de Referência

- [`AGENTS.md`](AGENTS.md) — constituição permanente de engenharia, segurança, QA e invariantes.
- [`PRODUCT_STRATEGY.md`](PRODUCT_STRATEGY.md) — posicionamento, planos (Desktop Free vs. VPS) e produtos satélites.
- [`CHANGELOG_DECISOES.md`](CHANGELOG_DECISOES.md) — memória técnica das decisões arquiteturais.
- [`ARCHITECTURE.md`](ARCHITECTURE.md) — fluxos internos, segurança e adaptadores de canal.
- [`docs-site/`](docs-site/index.html) — portal web estático de documentação e guia prático para os escritórios participantes do piloto.
- [`.env.example`](.env.example) — contrato completo das variáveis de ambiente.

---

## Setup Rápido

**Pré-requisitos:** Node.js `>= 22.13` (mínimo para `node:sqlite` + FTS5 nativos sem flags) e `npm`.

```bash
npm run dev
```

Inicia o servidor (`http://127.0.0.1:3456`) e a interface Web (`http://localhost:5173`, com proxy automático para `/api`, `/ws` e `/health`). No modo web puro, o servidor gera um token efêmero e imprime no terminal (ou defina `NEWROME_API_TOKEN`).

---

## Modo Desktop (Windows e Linux)

Após `npm run build` (que gera também o bundle isolado `apps/server/bundle/` com os ativos `.wasm`):

```bash
npm run start -w @newrome/desktop
```

Para gerar instaladores (`electron-builder`):

```bash
# Windows (NSIS .exe — preserva dados do usuário na desinstalação)
npm run pack:win -w @newrome/desktop

# Linux (.AppImage e .deb)
npm run pack:linux -w @newrome/desktop
```

> **Aviso da fase piloto (Windows SmartScreen):** os instaladores piloto (`2.4.0-pilot.1`, também geráveis via workflow manual [`.github/workflows/release-pilot.yml`](.github/workflows/release-pilot.yml)) ainda não possuem certificado pago de _Code Signing_. No Windows, ao abrir o instalador pela primeira vez, clique em **"Mais informações" → "Executar assim mesmo"**. O _Code Signing_ e o _auto-update_ assinado serão ativados antes da distribuição comercial aberta.

---

## Modo Headless (VPS / Raspberry Pi / Servidor Local)

Copie `.env.example` para `.env`, ajuste o token e execute:

```bash
npm run build
HOST=127.0.0.1 \
PORT=3456 \
NEWROME_API_TOKEN=troque-por-um-token-longo-aleatorio \
NEWROME_DATA_DIR=/var/lib/newrome \
NEWROME_STATIC_DIR=./apps/web/dist \
node apps/server/bundle/server.mjs
```

> Nunca exponha a porta diretamente na internet sem HTTPS (Caddy/Nginx) e um `NEWROME_API_TOKEN` forte.

---

## Qualidade, CI e Validação Headless

O workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) valida arquivos sensíveis e padrões de credenciais vazadas, auditoria de dependências de produção, `npm run check` e `npm run test:coverage` (com pisos mínimos de cobertura ativos no Vitest) em **Ubuntu + Windows** (Node 24).

```bash
npm run check          # Prettier + ESLint + TypeScript + Vitest (incl. E2E + bundle smoke) + Build
npm run test:coverage  # Vitest com relatório de cobertura V8
npm run format         # Formata todos os arquivos
```
