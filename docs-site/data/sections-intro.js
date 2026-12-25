window.NEWROME_DOCS_SECTIONS = window.NEWROME_DOCS_SECTIONS || [];

window.NEWROME_DOCS_SECTIONS.push(
  {
    id: "visao-geral",
    tocTitle: "1. O que é o NewRome v2",
    kicker: "Fundamentos",
    title: "1. O que é o NewRome v2 e como funciona o Piloto",
    roles: ["all", "quickstart", "team", "admin"],
    badges: ["Visão Geral", "Todos os Perfis"],
    intro:
      "Uma ferramenta enxuta, privada e acessível para tirar o peso do atendimento repetitivo e da comunicação processual em escritórios pequenos e advogados autônomos.",
    html: `
      <p>
        Grande parte do dia em um escritório de advocacia é consumida respondendo perguntas recorrentes no
        WhatsApp e no E-mail (<em>"Como está meu processo?"</em>, <em>"Qual o horário e endereço?"</em>,
        <em>"Quais documentos preciso levar?"</em>) ou traduzindo despachos técnicos para que o cliente entenda
        o que realmente aconteceu.
      </p>
      <p>
        Diferente de ERPs jurídicos pesados e caros, o <strong>NewRome v2</strong> foi desenhado com foco em
        <strong>simplicidade, economia e privacidade local</strong>:
      </p>
      <div class="grid-2">
        <div class="mini-card">
          <h4>Privacidade Local-First</h4>
          <p>
            Seus clientes, conversas, documentos e orientações ficam gravados em um banco de dados local no
            computador principal do escritório — não em um servidor compartilhado com terceiros.
          </p>
        </div>
        <div class="mini-card">
          <h4>Modo Copiloto (Controle Humano)</h4>
          <p>
            A IA não "inventa Direito" nem sai respondendo temas delicados sozinha: ela prepara o rascunho com
            base apenas nas orientações autorizadas do escritório, e um humano aprova em 1 clique.
          </p>
        </div>
        <div class="mini-card">
          <h4>Liberdade de Inteligência Artificial</h4>
          <p>
            Funciona com Chave de API (OpenAI, Gemini, Claude, Groq), modelos 100% locais gratuitos (Ollama) ou
            com a assinatura mensal já autenticada via CLI oficial na máquina principal.
          </p>
        </div>
        <div class="mini-card">
          <h4>Sem Certificado Digital A1/A3</h4>
          <p>
            O NewRome <strong>jamais</strong> pede nem armazena seu token/certificado digital ou senha de tribunal.
            As consultas usam bases públicas oficiais (DJEN por OAB e DataJud CNJ) ou captura pontual em 1 clique.
          </p>
        </div>
      </div>

      <div class="callout callout-info">
        <strong>Sobre esta Fase Piloto (Em Desenvolvimento)</strong>
        Você está utilizando uma versão piloto controlada (<code>v2.3.0-pilot.2</code>). Tanto o software quanto
        esta documentação estão em evolução ativa. Sempre que encontrar uma dúvida, sugestão de melhoria ou
        comportamento inesperado, anote o horário aproximado e avise o responsável técnico — sua experiência real
        no escritório molda diretamente os próximos ajustes.
      </div>
    `,
  },
  {
    id: "download-instalacao",
    tocTitle: "2. Download e Instalação",
    kicker: "Instalação no Computador Principal",
    title: "2. Como Baixar e Instalar (Windows, Linux e Extensão)",
    roles: ["all", "quickstart", "admin"],
    badges: ["Nível 4 — Titular/Admin", "Windows & Linux"],
    intro:
      "O aplicativo Desktop é instalado apenas no computador principal do escritório. Os demais membros da equipe acessam pelo navegador (Chrome ou Edge), sem precisar instalar nada.",
    html: `
      <div class="callout callout-warn">
        <strong>Onde baixar o instalador na Fase Piloto?</strong>
        O canal público de download ainda está sendo definido. Durante os testes fechados, utilize
        <strong>exclusivamente o arquivo instalador oficial entregue diretamente pelo responsável do projeto</strong>:
        <ul>
          <li><strong>Windows 10 / 11 (64 bits):</strong> instalador <code>NewRome-Setup-2.3.0-pilot.2.exe</code></li>
          <li><strong>Linux (Ubuntu / Zorin / Debian):</strong> pacote <code>newrome_2.3.0-pilot.2_amd64.deb</code> ou portátil <code>NewRome-2.3.0-pilot.2.AppImage</code></li>
        </ul>
      </div>

      <h3>Passo a passo no Windows (.exe) e aviso do SmartScreen</h3>
      <ol>
        <li>Execute o arquivo <code>.exe</code> recebido.</li>
        <li>
          <strong>Tela azul do Windows SmartScreen:</strong> como o projeto ainda está em fase piloto de testes (antes
          da emissão do certificado comercial pago de assinatura digital), o Windows exibirá a mensagem
          <em>"O Windows protegeu o computador"</em>. Isso é esperado nesta etapa: clique em
          <strong>Mais informações</strong> e, em seguida, em <strong>Executar assim mesmo</strong>.
        </li>
        <li>Escolha a pasta de instalação (ou mantenha a padrão) e conclua.</li>
        <li>
          <strong>Seus dados estão protegidos em atualizações:</strong> o instalador está configurado para
          <strong>nunca apagar</strong> seu banco de dados local ao atualizar ou reinstalar uma nova versão do piloto.
        </li>
      </ol>

      <h3>Passo a passo no Linux (.deb ou .AppImage)</h3>
      <ul>
        <li>
          <strong>Arquivo <code>.deb</code> (recomendado para Ubuntu, Zorin OS, Mint e Debian):</strong> dê dois cliques
          para abrir na loja de aplicativos ou instale pelo terminal com <code>sudo apt install ./newrome_*.deb</code>.
        </li>
        <li>
          <strong>Arquivo <code>.AppImage</code>:</strong> clique com o botão direito → <em>Propriedades → Permissões</em> →
          marque <em>Permitir execução como programa</em> e dê dois cliques.
        </li>
        <li>
          <strong>Cofre de senhas no Linux:</strong> mantenha o chaveiro padrão do sistema ativo (<em>GNOME Keyring</em>
          ou <em>KWallet</em>). Caso o sistema não tenha chaveiro ativo, o NewRome exibirá um banner amarelo de aviso no
          topo informando que usa proteção local alternativa.
        </li>
      </ul>

      <h3>Opcional: Extensão de Navegador (Clipper 1 Clique)</h3>
      <p>
        Se você desejar enviar despachos ou andamentos de páginas já abertas no navegador (como processos em segredo de
        justiça no PJe, e-SAJ ou eproc) direto para o NewRome em 1 clique:
      </p>
      <ol>
        <li>Extraia a pasta <code>browser-extension</code> fornecida junto com o kit do piloto.</li>
        <li>No Chrome ou Edge, acesse <code>chrome://extensions</code> e ative o <strong>Modo do desenvolvedor</strong> (canto superior direito).</li>
        <li>Clique em <strong>Carregar sem compactação</strong> e selecione a pasta extraída.</li>
        <li>No NewRome, vá em <strong>Configurações → Segurança e Backup → Extensão de Navegador</strong>, copie a URL e o Token dedicado e cole no ícone da extensão.</li>
      </ol>
    `,
  },
  {
    id: "primeiros-passos",
    tocTitle: "3. Primeiros Passos (10 min)",
    kicker: "Dia 1 no Escritório",
    title: "3. Roteiro Seguro dos Primeiros 10 Minutos",
    roles: ["all", "quickstart", "admin"],
    badges: ["Recomendado no Dia 1", "Nível 4 — Titular/Admin"],
    intro:
      "Siga esta ordem na primeira abertura para validar tudo com calma antes que qualquer mensagem real seja enviada a um cliente.",
    html: `
      <div class="callout callout-tip">
        <strong>Regra de Ouro da Primeira Semana</strong>
        Mantenha o sistema em <strong>Modo Simulação</strong> (apenas registra o que faria, sem enviar nada) nas primeiras
        horas e depois passe para o <strong>Modo Copiloto</strong> (tudo passa pela sua aprovação). Só use modos
        automáticos quando estiver 100% confortável com as suas Orientações.
      </div>

      <ol>
        <li>
          <strong>Conecte e teste sua IA (Configurações → IA e Operação):</strong> escolha um preset rápido (OpenAI,
          Google Gemini, Claude, Ollama local ou Assinatura via CLI oficial), salve e clique em
          <strong>Testar IA</strong> até receber confirmação verde.
        </li>
        <li>
          <strong>Cadastre 3 a 5 Orientações básicas (menu Orientações):</strong> comece pelo simples — horário de
          atendimento, endereço/estacionamento, documentos básicos para triagem e política de agendamento de consulta.
          <em>(Você também pode carregar os exemplos prontos no cartão de boas-vindas do Dashboard.)</em>
        </li>
        <li>
          <strong>Converse com o Simulador no Dashboard:</strong> role até o final do Dashboard, digite perguntas como se
          fosse um cliente real e veja qual ação a IA escolhe (<code>reply</code>, <code>draft</code>,
          <code>escalate</code> ou <code>ignore</code>) e o grau de confiança.
        </li>
        <li>
          <strong>Cadastre sua OAB e UF (Configurações → Segurança e Backup):</strong> preencha número da OAB e estado
          (ex.: <code>SP</code>, <code>PE</code>, <code>RJ</code>) para habilitar o <strong>Radar DJEN</strong> na tela
          de Casos.
        </li>
        <li>
          <strong>Conecte seus canais com calma:</strong> configure o E-mail (usando Senha de App) e/ou pareie o QR Code
          de um <strong>número de WhatsApp dedicado ao atendimento do escritório</strong>.
        </li>
        <li>
          <strong>Se trabalhar com equipe (Secretária / Estagiária):</strong> acesse
          <strong>Configurações → Equipe e Rede Local</strong>, crie primeiro o seu usuário <strong>Nível 4
          (Administrador)</strong>, depois crie os usuários da equipe com o nível adequado e ative o acesso na rede local.
        </li>
      </ol>
    `,
  },
);
