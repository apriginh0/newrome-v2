# NewRome Clipper — Extensão de Navegador (Manifest V3)

Atalho leve de 1 clique para enviar andamentos ou despachos diretamente da aba aberta no **PJe, e-SAJ, eproc ou Projudi** para o seu **NewRome v2** local (`http://127.0.0.1:3456`).

- **Zero acesso ao certificado digital (A1/A3):** você faz login normalmente no portal do tribunal; a extensão só lê o texto selecionado/visível da aba quando você clica no botão.
- **Permissões mínimas:** `activeTab`, `scripting`, `storage` e apenas `localhost`/`127.0.0.1`.

## Como carregar no Chrome / Edge / Brave

1. Abra `chrome://extensions` (ou `edge://extensions`).
2. Ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione a pasta `apps/browser-extension`.
4. No NewRome v2, abra **Configurações → Segurança e Backup → Extensão de Navegador (1 clique)** para copiar a **URL do servidor** (porta atual, inclusive no modo Desktop) e o **Token dedicado da extensão** (revogável).
5. Ao abrir um processo no tribunal, clique no ícone da extensão, cole a URL e o token dedicado uma única vez e clique em **Enviar para o NewRome**.
