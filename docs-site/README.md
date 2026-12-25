# NewRome v2 — Portal Web de Documentação (`docs-site/`)

Site estático completo de documentação oficial para os escritórios participantes dos testes do **NewRome v2** (`v2.3.0-pilot.2`).

## Características

- **100% estático e independente:** HTML5 + CSS3 + JavaScript puro, sem dependências externas nem necessidade de servidor Node ou etapa de compilação.
- **Funciona em qualquer lugar:**
  - **Localmente:** basta abrir `docs-site/index.html` direto no navegador (`file://` funciona sem erros de CORS).
  - **Na Web (gratuito):** basta apontar a pasta `docs-site` no **Cloudflare Pages**, **GitHub Pages**, **Netlify** ou **Vercel** (sem comando de build; diretório de saída: `docs-site`).
- **Recursos para os testers:**
  - Busca instantânea em tempo real (atalho `/` no teclado);
  - Filtro rápido por perfil (_Tudo_, _Início Rápido_, _Rotina da Equipe Níveis 1–3_, _Titular / Admin Nível 4_);
  - Tema Claro e Escuro automático ou manual;
  - Sumário lateral com destaque automático de leitura + gaveta responsiva no celular;
  - Botão **Salvar PDF / Imprimir** com folha de estilo limpa para impressão.

## Estrutura Modular

- `index.html` — Estrutura principal da página.
- `styles.css` — Tema claro/escuro, responsividade e estilo de impressão.
- `data/sections-intro.js` — Visão geral, download/instalação (Windows/Linux/Extensão) e roteiro dos primeiros 10 minutos.
- `data/sections-modules.js` — Guia prático de todas as telas (Dashboard, Copiloto, Inbox, Casos/DJEN/DataJud/Tradutor, CRM, Documentos/RAG, Orientações e Templates).
- `data/sections-team-security.js` — Rede Local (LAN), 4 Níveis de Permissão, expiração dupla de sessão, configurações seguras de IA/WhatsApp/E-mail, LGPD/Backup/Telemetria e FAQ completo.
- `app.js` — Motor de busca, filtro por perfil, tema, cópia de comandos e navegação.
