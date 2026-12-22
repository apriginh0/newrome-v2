# NewRome v2 — Arquitetura

## Visão Geral das Camadas

```text
+-----------------------------------------------------------------------+
|  @newrome/desktop (Electron 45)                                       |
|  - BrowserWindow (contextIsolation, sandbox, nodeIntegration=false)   |
|  - System Tray (fallback seguro no Linux/GNOME sem AppIndicator)      |
|  - safeStorage bridge (detecta backend inseguro basic_text no Linux)  |
|  - utilityProcess.fork() --->                                         |
+------------------------------------+----------------------------------+
                                     | token efêmero via IPC/preload
+------------------------------------v----------------------------------+
|  @newrome/server (Fastify 5 + WS)  <--- @newrome/web (React 19 + i18n)|
|  - Auth Bearer + Host/Origin check (anti-CSRF / anti-DNS rebinding)   |
|  - SecretStore (AES-256-GCM)                                          |
|  - DatabaseDriver (node:sqlite, WAL, FK, busy_timeout, migrações)     |
|  - Orchestrator (simulation | copilot | hybrid | autonomous + Pânico) |
|  - AIEngine (Vercel AI SDK + Zod Output.object + PII + Guardrails)    |
|  - EvalService & AuditLogs (tokens, custo estimado, versão do prompt) |
|  - ChannelAdapter:                                                    |
|      * EmailAdapter (ImapFlow IDLE + Nodemailer + anti-spam + PIN)    |
|      * BaileysAdapter (LID/PN, debounce, fromMe handoff, fila)        |
|      * Futuro: WhatsApp Cloud API Oficial                             |
+-----------------------------------------------------------------------+
                        ^
                        | contratos Zod + tipos
                @newrome/shared
```

## Modelo de Segurança

1. **API Local Autenticada:** todas as rotas `/api/*` e o WebSocket `/ws` exigem token aleatório de 32 bytes (`timingSafeEqual`). Apenas `/health` é público (sem dados sensíveis).
2. **Anti-DNS Rebinding & Anti-CSRF:** o hook `onRequest` valida rigorosamente `Host` e `Origin` (inclusive no handshake do WebSocket). CORS é fechado.
3. **Segredos Criptografados:** API Keys, senhas IMAP/SMTP e PIN do gatilho remoto nunca são gravados em texto puro no SQLite (`SecretStore` usa `AES-256-GCM` com prefixo `enc:v1:`). No desktop Linux, se o Electron cair para `basic_text` (sem `libsecret`/`KWallet`), a UI exibe um alerta explícito.
4. **Anti-Prompt-Injection e Guardrails:**
   - Contexto isolado por conversa (nunca expõe dados de outros clientes).
   - Nenhuma ferramenta de ação externa é exposta ao modelo.
   - Saída estruturada obrigatória (`AIDecisionSchema` via Zod).
   - Pós-validador bloqueia respostas longas demais, marcadores internos (`[IGNORAR]`, `SYSTEM:`) e URLs/e-mails/telefones que não constem nas orientações autorizadas.
5. **LGPD e Privacidade:** aviso explícito ao configurar IA em nuvem, mascaramento opcional de PII (CPF, CNPJ, número CNJ, telefone, e-mail), política de retenção automática e backup exportável/importável criptografado (`scrypt` + `AES-256-GCM`).
6. **Gatilho Remoto Seguro:** exige correspondência **exata** do endereço do remetente parseado (nunca substring) e PIN secreto validado em tempo constante (`timingSafeEqual`), devolvendo confirmação/erro ao dono.

## Fluxos de Operação da IA

- **`simulation`:** decide e audita tudo (incluindo resposta simulada) sem enviar nenhuma mensagem.
- **`copilot`:** coloca cada resposta sugerida em `pending_drafts` com código curto de 4 caracteres para aprovação na UI ou opcionalmente via WhatsApp do próprio dono.
- **`hybrid`:** responde automaticamente apenas acima de `autoReplyMinConfidence`; faixa intermediária vai para o Copiloto; abaixo disso escala/ignora.
- **`autonomous`:** responde automaticamente se `action === "reply"`, confiança >= limiar e aprovado pelo pós-validador.
- **Botão de Pânico Global:** pausa imediatamente novos envios e cancela itens pendentes na `outbound_queue`.

## WhatsApp e Interface `ChannelAdapter`

- `BaileysAdapter` implementa `ChannelAdapter` com suporte a LID (`@lid`), PN (`@s.whatsapp.net`) e `remoteJidAlt`, debounce de mensagens consecutivas, filtro de grupos/status/newsletters, handoff humano automático quando o dono responde pelo celular (`fromMe`), fila persistente anti-ban e fallback humano seguro para áudio (ou transcrição Whisper opcional).
- A abstração `ChannelAdapter` permite adicionar no futuro um conector **WhatsApp Business Cloud API Oficial** sem reescrever o orquestrador ou a interface.

## Evolução Comercial Futura (Sem DRM Local Frágil)

Como bloqueios locais em apps distribuídos podem ser contornados, a recomendação para um futuro modelo freemium/pago é manter o núcleo local limpo e monetizar **serviços gerenciados**:

- Créditos de IA integrados (sem exigir que o usuário leigo crie chave de API);
- Backup automático criptografado na nuvem;
- Relay HTTPS gerenciado para WhatsApp Business Cloud API oficial;
- Acesso remoto seguro ao painel sem configurar VPS/túnel.
