# NewRome v2

Assistente de atendimento multi-canal (WhatsApp + E-mail) multiplataforma (**Windows e Linux**) com suporte a IA agnóstica (**BYOK** ou **local via Ollama**), **Modo Copiloto / Simulação / Híbrido / Autônomo**, fila anti-ban, handoff humano automático e proteção LGPD.

> O projeto legado em Python/CustomTkinter permanece preservado em `../NewRome/`.

## Pré-requisitos

- **Node.js >= 22** (testado em Node v24.24.0 com `node:sqlite` nativo — também embutido no Electron 45.8.2).
- **npm** (com workspaces).

## Estrutura do Monorepo

- `packages/shared` (`@newrome/shared`): schemas Zod e contratos TypeScript compartilhados.
- `apps/server` (`@newrome/server`): motor local Fastify + WebSocket, `node:sqlite` (WAL), `SecretStore`, motor de IA (Vercel AI SDK), adaptadores E-mail (`ImapFlow`/`Nodemailer`) e WhatsApp (`Baileys v7`).
- `apps/web` (`@newrome/web`): interface React 19 + Tailwind v4 + i18next (`pt` e `en`).
- `apps/desktop` (`@newrome/desktop`): shell Electron 45 com processo isolado (`utilityProcess`), `safeStorage`, System Tray com fallback seguro no Linux/GNOME e configuração `electron-builder`.

## Desenvolvimento

```bash
npm run dev
```

Isso inicia simultaneamente o servidor (`http://127.0.0.1:3456`) e o Vite (`http://localhost:5173`). No modo web puro, o servidor gera um token efêmero e imprime no log (defina `NEWROME_API_TOKEN` se quiser um token fixo).

## Modo Headless (VPS / Raspberry Pi / Servidor Local)

```bash
npm run build
HOST=127.0.0.1 \
PORT=3456 \
NEWROME_API_TOKEN=troque-por-um-token-longo-aleatorio \
NEWROME_DATA_DIR=/var/lib/newrome \
NEWROME_STATIC_DIR=./apps/web/dist \
node apps/server/dist/index.js
```

Variáveis opcionais para proxy reverso / acesso remoto:

- `NEWROME_ALLOWED_HOSTS`: hosts adicionais separados por vírgula (ex.: `assistente.seudominio.com`).
- `NEWROME_ALLOWED_ORIGINS`: origens permitidas separadas por vírgula.

> Nunca exponha a porta diretamente na internet sem HTTPS (ex.: Caddy/Nginx) e um `NEWROME_API_TOKEN` forte.

## Desktop (Windows e Linux)

Após `npm run build`:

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

## Qualidade e Testes

```bash
npm run check          # Prettier + ESLint + TypeScript + Vitest + Build
npm run test:coverage  # Vitest com relatório de cobertura V8
npm run format         # Formata todos os arquivos
```
