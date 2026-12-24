# NewRome v2

Assistente de atendimento multi-canal (WhatsApp + E-mail) multiplataforma (**Windows e Linux**) com suporte a IA agnóstica (**BYOK** com presets de 1 clique ou **local via Ollama**), **Modo Copiloto / Simulação / Híbrido / Autônomo**, Inbox bidirecional, fila anti-ban com limite diário persistente e alerta de contato frio, handoff humano automático, busca FTS5 para bases grandes, importação/exportação CSV, ROI operacional, diagnóstico redigido e proteção LGPD (dossiê individual, expurgo de histórico e backup criptografado).

> O projeto legado em Python/CustomTkinter permanece preservado em `../NewRome/`.
> A visão de produto, estratégia freemium/VPS e ecossistema de produtos satélites está documentada em [`PRODUCT_STRATEGY.md`](PRODUCT_STRATEGY.md).

## Pré-requisitos

- **Node.js >= 22** (testado em Node v24.24.0 com `node:sqlite` + FTS5 nativos — também embutido no Electron 45.8.2).
- **npm** (com workspaces).

## Estrutura do Monorepo

- `packages/shared` (`@newrome/shared`): schemas Zod e contratos TypeScript compartilhados.
- `apps/server` (`@newrome/server`): motor local Fastify + WebSocket (auth via `Sec-WebSocket-Protocol`), `node:sqlite` (WAL + FTS5), `SecretStore`, `LogStore` rotativo, motor de IA (Vercel AI SDK), adaptadores E-mail (`ImapFlow` com cursor UID + `Nodemailer` com headers `Auto-Submitted`) e WhatsApp (`Baileys v7` com `useSqliteAuthState`). Inclui empacotamento standalone (`apps/server/bundle/server.mjs` + WASM) para o instalador Electron.
- `apps/web` (`@newrome/web`): interface React 19 + Tailwind v4 + i18next (`pt` e `en`) com proxy Vite em dev, wizard de onboarding, toasts, modais de confirmação, Inbox bidirecional com status de entrega em tempo real e exportador de diagnóstico.
- `apps/desktop` (`@newrome/desktop`): shell Electron 45 com `requestSingleInstanceLock`, CSP, processo isolado (`utilityProcess`), `safeStorage`, System Tray com fallback seguro no Linux/GNOME e configuração `electron-builder`.

## Desenvolvimento

```bash
npm run dev
```

Isso inicia simultaneamente o servidor (`http://127.0.0.1:3456`) e o Vite (`http://localhost:5173`, com proxy automático para `/api`, `/ws` e `/health`). No modo web puro, o servidor gera um token efêmero e imprime no log (defina `NEWROME_API_TOKEN` se quiser um token fixo).

## Modo Headless (VPS / Raspberry Pi / Servidor Local)

```bash
npm run build
HOST=127.0.0.1 \
PORT=3456 \
NEWROME_API_TOKEN=troque-por-um-token-longo-aleatorio \
NEWROME_DATA_DIR=/var/lib/newrome \
NEWROME_STATIC_DIR=./apps/web/dist \
node apps/server/bundle/server.mjs
```

Variáveis opcionais para proxy reverso / acesso remoto:

- `NEWROME_ALLOWED_HOSTS`: hosts adicionais separados por vírgula (ex.: `assistente.seudominio.com`).
- `NEWROME_ALLOWED_ORIGINS`: origens permitidas separadas por vírgula.

> Nunca exponha a porta diretamente na internet sem HTTPS (ex.: Caddy/Nginx) e um `NEWROME_API_TOKEN` forte.

## Desktop (Windows e Linux)

Após `npm run build` (que gera também o bundle isolado `apps/server/bundle/` com os arquivos `.wasm` do Baileys):

```bash
npm run start -w @newrome/desktop
```

Para gerar instaladores (`electron-builder`):

```bash
# Windows (NSIS .exe)
npm run pack:win -w @newrome/desktop

# Linux (.AppImage e .deb)
npm run pack:linux -w @newrome/desktop
```

## Qualidade, CI e Testes

O workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) executa `npm run check` e `npm run test:coverage` em matriz **Ubuntu + Windows** (Node 24).

```bash
npm run check          # Prettier + ESLint + TypeScript + Vitest (incl. E2E + bundle smoke) + Build
npm run test:coverage  # Vitest com relatório de cobertura V8
npm run format         # Formata todos os arquivos
```
