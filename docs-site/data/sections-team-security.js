window.NEWROME_DOCS_SECTIONS = window.NEWROME_DOCS_SECTIONS || [];

window.NEWROME_DOCS_SECTIONS.push(
  {
    id: "equipe-rede",
    tocTitle: "8. Equipe, Rede Local e 4 Níveis",
    kicker: "Trabalho Colaborativo",
    title: "8. Trabalho em Equipe, Rede Local (LAN), Permissões e Sessões",
    roles: ["all", "team", "admin"],
    badges: ["Modo Solo vs. Equipe", "Níveis 1 a 4", "Segurança no Almoço"],
    intro:
      "Como conectar secretária, estagiários e advogados associados na rede do escritório com níveis sob medida, rastreabilidade nominal e bloqueio automático de tela.",
    html: `
      <h3>Modo Solo vs. Modo Equipe</h3>
      <ul>
        <li>
          <strong>Modo Solo (padrão inicial):</strong> enquanto nenhum usuário for criado, o aplicativo abre direto no
          computador principal sem pedir senha.
        </li>
        <li>
          <strong>Modo Equipe:</strong> assim que o titular cria o primeiro usuário (obrigatoriamente
          <strong>Nível 4 — Administrador</strong>) em <strong>Configurações → Equipe e Rede Local</strong>, o sistema
          passa a exigir <strong>usuário e senha individuais para todos</strong> — tanto nos navegadores da rede quanto
          no próprio computador principal.
        </li>
      </ul>

      <h3>Como conectar a equipe pelo navegador na Rede Local (Wi-Fi / Cabo)</h3>
      <ol>
        <li>No computador principal (logado como Nível 4), acesse <strong>Configurações → Equipe e Rede Local</strong>.</li>
        <li>Marque <strong>Permitir acesso da equipe na rede local</strong> e clique em <strong>Salvar</strong>.</li>
        <li>
          Na primeira vez no Windows, se aparecer um aviso do <em>Firewall do Windows Defender</em>, marque a opção
          <strong>Redes privadas</strong> e clique em <em>Permitir acesso</em>.
        </li>
        <li>
          Copie o link exibido na tela (ex.: <code>http://192.168.1.50:3456</code>) e envie para a equipe abrir no
          Google Chrome ou Microsoft Edge (estando conectados ao mesmo Wi-Fi/rede do escritório).
        </li>
      </ol>

      <div class="callout callout-info">
        <strong>Posso bloquear meu computador ao sair da sala sem derrubar a equipe? (Modo de Descanso)</strong>
        <strong>Sim!</strong> Enquanto o Modo Rede Local estiver ativo, o NewRome impede automaticamente que o Windows
        suspenda o processador e a placa de rede por inatividade. Você pode <strong>bloquear sua tela com senha
        (<code>Win + L</code>)</strong> e deixar o monitor apagar normalmente que a equipe continuará trabalhando sem
        interrupção.<br />
        <em>Atenção apenas se o computador principal for um <strong>notebook</strong>:</em> não desligue, não clique em
        "Suspender/Hibernar" e não feche a tampa física a menos que tenha configurado nas Opções de Energia do Windows:
        <strong>"Ao fechar a tampa → Nada a fazer (conectado à tomada)"</strong>.
      </div>

      <h3>Tabela Oficial dos 4 Níveis de Permissão</h3>
      <p>
        As permissões não ficam presas ao nome do cargo: você escolhe livremente um rótulo informativo (ex.:
        <em>Secretária</em>, <em>Estagiária</em>, <em>Associado</em>) e define o <strong>Nível de 1 a 4</strong> de
        acordo com a confiança e a função real da pessoa no escritório:
      </p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Atividade no NewRome</th>
              <th>Nível 1<br /><small>Básico</small></th>
              <th>Nível 2<br /><small>Operacional</small></th>
              <th>Nível 3<br /><small>Avançado</small></th>
              <th>Nível 4<br /><small>Admin</small></th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Consultar Inbox, Clientes, Casos, Prazos, DJEN, CRM e Acervo PDF</td>
              <td>Sim</td>
              <td>Sim</td>
              <td>Sim</td>
              <td>Sim</td>
            </tr>
            <tr>
              <td>Subir PDFs/arquivos na Pasta, marcar checklist, preparar Proposta PDF e <strong>Salvar Rascunho</strong> no Copiloto</td>
              <td>Sim</td>
              <td>Sim</td>
              <td>Sim</td>
              <td>Sim</td>
            </tr>
            <tr>
              <td><strong>Enviar respostas</strong> (Inbox / Aprovar Copiloto) + Cobrar pendentes + Confirmar Contrato Assinado / Converter Lead</td>
              <td>—</td>
              <td>Sim</td>
              <td>Sim</td>
              <td>Sim</td>
            </tr>
            <tr>
              <td><strong>Ativar</strong> Botão de Pânico em emergência</td>
              <td>—</td>
              <td>Sim</td>
              <td>Sim</td>
              <td>Sim</td>
            </tr>
            <tr>
              <td><strong>Desativar</strong> Pânico + Contratos/Roteiros + Orientações/Templates + Excluir arquivos/itens operacionais</td>
              <td>—</td>
              <td>—</td>
              <td>Sim</td>
              <td>Sim</td>
            </tr>
            <tr>
              <td>Configurações, Chaves de IA/E-mail, Parear QR WhatsApp, Rede, Backup, Expurgo LGPD e Usuários</td>
              <td>—</td>
              <td>—</td>
              <td>—</td>
              <td><strong>Exclusivo</strong></td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Proteção Automática de Sessão (Hora do Almoço e Virada do Dia)</h3>
      <ul>
        <li>
          <strong>Ao fechar o navegador ou esconder para a bandeja:</strong> a sessão não fica salva no disco. Fechou o
          navegador ao sair para o almoço (ou clicou no cadeado/sair na barra lateral) → exige senha ao voltar.
        </li>
        <li>
          <strong>Bloqueio por inatividade (padrão: 30 min, ajustável):</strong> mesmo que alguém esqueça a aba aberta ao
          sair da mesa, se não houver nenhum clique ou digitação real pelo tempo configurado, a tela tranca sozinha
          (mensagens novas chegando no WhatsApp não anulam esse relógio).
        </li>
        <li>
          <strong>Corte diário de madrugada (padrão: 04:00):</strong> toda sessão expira obrigatoriamente às 4h da manhã
          no fuso do escritório — se alguém esquecer o computador ligado ao ir embora, pela manhã o sistema estará na tela
          de login antes de qualquer pessoa chegar.
        </li>
      </ul>
    `,
  },
  {
    id: "uso-seguro",
    tocTitle: "9. IA, WhatsApp Seguro, E-mail e OAB",
    kicker: "Configuração Correta e Segura",
    title: "9. Configurações de IA, Regras Anti-Ban do WhatsApp, E-mail e Ética OAB",
    roles: ["all", "admin"],
    badges: ["Nível 4 — Titular/Admin", "Anti-Ban & Ética OAB"],
    intro:
      "Como configurar cada canal e provedor de Inteligência Artificial evitando bloqueios de chip no WhatsApp, gastos inesperados e infrações éticas.",
    html: `
      <h3>As 3 formas de conectar a Inteligência Artificial</h3>
      <div class="grid-2">
        <div class="mini-card">
          <h4>1. Chave de API (BYOK)</h4>
          <p>
            Conecte OpenAI, Google Gemini, Anthropic Claude, Groq ou OpenRouter. Configure sempre o
            <strong>Teto Diário de Gasto (USD)</strong> (padrão US$ 5/dia, calculado no fuso do escritório) para proteção
            financeira total.
          </p>
        </div>
        <div class="mini-card">
          <h4>2. Assinatura via CLI Oficial (Desktop Local)</h4>
          <p>
            Aproveita o login já autenticado no terminal da própria máquina (<code>agy</code> Antigravity,
            <code>claude</code> ou <code>codex</code>), sem cobrança extra por token. <em>Uso exclusivo pessoal no
            computador local.</em>
          </p>
        </div>
        <div class="mini-card">
          <h4>3. Ollama / LM Studio (100% Local Offline)</h4>
          <p>
            Roda modelos abertos direto no hardware do seu computador, sem custo por mensagem e sem enviar nenhum texto
            para fora da máquina.
          </p>
        </div>
        <div class="mini-card">
          <h4>4. Modos de Operação &amp; Ética OAB</h4>
          <p>
            Mantenha a opção <strong>Identificar respostas automáticas como assistente virtual (Recomendação OAB
            001/2024)</strong> ativa caso use modos automáticos, e respeite sempre o <strong>Provimento OAB
            205/2021</strong> (sem captação mercantil/spam).
          </p>
        </div>
      </div>

      <div class="callout callout-warn">
        <strong>Boas Práticas Anti-Ban no WhatsApp (Leitura Obrigatória)</strong>
        O NewRome utiliza conexão via QR Code local (sem tarifas por mensagem da API oficial da Meta). Para proteger seu
        número contra restrições do WhatsApp:
        <ol>
          <li><strong>Use um chip/número dedicado ao atendimento do escritório</strong> (evite usar seu número pessoal antigo de família).</li>
          <li><strong>Responda quem procurou o escritório:</strong> nunca use o sistema para fazer disparo frio em massa para listas compradas ou desconhecidos.</li>
          <li><strong>Mantenha os delays humanizados e limites ativos:</strong> não zere o tempo de espera entre mensagens nem o agrupamento (<em>debounce</em> de 4 segundos, que espera o cliente terminar de digitar várias frases curtas antes de acionar a IA).</li>
          <li><strong>Áudios de clientes:</strong> se a transcrição automática não estiver ativa, o sistema jamais "chuta" uma resposta — ele encaminha com segurança para revisão humana no Copiloto.</li>
        </ol>
      </div>

      <h3>Como conectar o E-mail (Gmail, Outlook, Zoho, iCloud)</h3>
      <p>
        Provedores modernos com verificação em duas etapas (2FA) <strong>não aceitam a senha normal do seu e-mail</strong>
        em programas externos — eles exigem uma <strong>Senha de Aplicativo</strong> exclusiva:
      </p>
      <ul>
        <li>
          <strong>No Gmail:</strong> ative a Verificação em 2 Etapas na sua Conta Google → acesse
          <code>myaccount.google.com/apppasswords</code> → gere uma senha para "NewRome" → cole as 16 letras no campo
          <em>Senha de App</em> em <strong>Configurações → E-mail</strong>, clique no preset <em>Gmail</em>, salve e
          clique em <strong>Testar E-mail</strong>.
        </li>
        <li>
          <strong>Proteção anti-loop integrada:</strong> o NewRome ignora automaticamente newsletters, boletins de
          tribunais com cabeçalho automático e endereços <code>noreply@</code> para nunca responder robôs em loop.
        </li>
      </ul>
    `,
  },
  {
    id: "lgpd-backup-telemetria",
    tocTitle: "10. LGPD, Backup e Diagnóstico",
    kicker: "Segurança de Dados",
    title: "10. Privacidade LGPD, Backup Criptografado e Diagnóstico do Piloto",
    roles: ["all", "admin"],
    badges: ["Nível 4 — Titular/Admin", "LGPD & Sigilo"],
    intro:
      "Como seus segredos são guardados, como fazer cópias de segurança para troca de computador e exatamente o que a telemetria técnica do piloto envia (e o que ela jamais envia).",
    html: `
      <h3>Proteção de Dados e Conformidade LGPD</h3>
      <ul>
        <li>
          <strong>Mascaramento automático de PII antes da IA em nuvem:</strong> com a opção ativa, CPFs, CNPJs (numéricos
          e o novo formato alfanumérico 2026+), números CNJ de processo, telefones e e-mails são substituídos por
          marcadores (<code>[CPF]</code>, <code>[CNPJ]</code>, <code>[PROCESSO_CNJ]</code>) antes do envio ao modelo
          externo.
        </li>
        <li>
          <strong>Cofre do Sistema Operacional + Criptografia de Disco:</strong> suas chaves e senhas nunca ficam em texto
          puro no banco SQLite — são cifradas com <code>AES-256-GCM</code> protegidas pelo cofre nativo do Windows
          (DPAPI) ou chaveiro do Linux. Recomendamos manter a criptografia nativa de disco ativa (<strong>BitLocker</strong>
          no Windows ou <strong>LUKS</strong> no Linux) para proteção total em caso de perda ou furto físico do computador.
        </li>
        <li>
          <strong>Direitos do Titular (Art. 18 LGPD):</strong> na tela de <strong>Clientes</strong>, o administrador pode
          gerar o <strong>Dossiê LGPD</strong> individual ou realizar o <strong>Expurgo Completo</strong> de um cliente e
          de todo o seu histórico, além da limpeza periódica automática conforme os dias de retenção configurados.
        </li>
      </ul>

      <h3>Backup Criptografado (até 64 MB) e Troca de Computador</h3>
      <p>
        Em <strong>Configurações → Segurança e Backup</strong>, defina uma senha forte (mínimo 8 caracteres —
        <strong>guarde-a em seu gerenciador de senhas, pois sem ela é matematicamente impossível abrir o backup</strong>)
        e clique em <strong>Exportar Backup Criptografado</strong>.
      </p>
      <ul>
        <li>
          <strong>O que o backup restaura:</strong> clientes, orientações, templates, casos, prazos, documentos/RAG,
          leads, contratos do escritório, roteiros de triagem, checklist e arquivos físicos da pasta de clientes (até
          35 MB comprimidos diretamente no backup; acima disso, os registros vão completos e basta copiar a pasta
          <code>client-files/</code>), publicações DJEN, usuários da equipe, configurações e (se marcado) histórico de
          conversas.
        </li>
        <li>
          <strong>O que fica de fora por segurança:</strong> a fila de mensagens pendentes e a sessão QR do WhatsApp — ao
          migrar para um computador novo, basta importar o backup e escanear o QR Code novamente.
        </li>
      </ul>

      <div class="callout callout-tip">
        <strong>Transparência Total: Telemetria Técnica do Piloto (Configurações → Diagnóstico)</strong>
        Para agilizar a correção de eventuais falhas durante os testes sem depender apenas de relatos manuais, a versão
        piloto conta com envio opcional de diagnóstico técnico:
        <ul>
          <li><strong>O que pode ser enviado:</strong> apenas versão do app, sistema operacional (Windows/Linux), código técnico de erro sanitizado e um pulso diário anônimo de saúde dos módulos.</li>
          <li><strong>O que JAMAIS é enviado:</strong> mensagens, nomes de clientes, CPFs/CNPJs, números de processos, conteúdo de PDFs, e-mails ou senhas/chaves.</li>
          <li><strong>Controle é seu:</strong> você pode testar a entrega clicando em <em>Enviar Pulso de Teste</em> ou <strong>desmarcar a caixa a qualquer momento</strong> para desligar 100% os envios em tempo real.</li>
        </ul>
      </div>

      <h3>Combinados do Piloto e Roteiro Seguro de Atualização</h3>
      <div class="callout callout-warn">
        <strong>Regra de Ouro: Computador Desligado = Sem Monitoramento</strong>
        No aplicativo Desktop local, nada é respondido nem consultado enquanto o computador principal estiver desligado,
        sem internet ou suspenso. Durante todo o período de piloto, <strong>mantenha 100% da sua rotina oficial de
        conferência de prazos e intimações nos portais dos tribunais</strong>.
      </div>
      <ul>
        <li>
          <strong>Sigilo e limites do mascaramento na IA:</strong> o filtro automático oculta CPFs, CNPJs, números CNJ,
          telefones e e-mails antes de chamar provedores em nuvem, mas <em>nomes e narrativa livre dos fatos ainda
          seguem no texto</em>. Para dados sensíveis reais, prefira <strong>Ollama local</strong> ou provedores de API
          com política comercial clara de não-treinamento.
        </li>
        <li>
          <strong>Como atualizar para uma nova versão piloto sem susto:</strong>
          (1) Antes de instalar a nova versão, vá em <strong>Configurações → Segurança e Backup</strong> e exporte um
          backup criptografado (com histórico, se desejar); (2) Feche o NewRome completamente; (3) Instale o novo
          pacote por cima (seus dados locais são preservados); (4) Abra o app e confira Clientes, Processos e o painel
          <em>Saúde Hoje</em>; (5) Se precisar voltar para a versão anterior, reinstale o pacote antigo e restaure o
          backup exportado no passo 1 caso o banco já tenha sido atualizado.
        </li>
      </ul>
    `,
  },
);

window.NEWROME_DOCS_FAQS = [
  {
    q: "A secretária ou estagiária tentou abrir o link na rede local e deu 'Não é possível acessar esse site'. O que verificar?",
    a: "Confira 4 pontos rápidos: (1) o aplicativo NewRome está aberto no computador principal do advogado; (2) os computadores estão conectados ao mesmo Wi-Fi/rede do escritório (evite redes 'Visitante' que isolam aparelhos); (3) em Configurações → Equipe e Rede Local, a caixa 'Permitir acesso na rede local' foi marcada E o botão Salvar foi clicado; (4) no Firewall do Windows do computador principal, a permissão para 'Redes privadas' foi aceita.",
  },
  {
    q: "Saí para almoçar (ou virei o dia) e o sistema pediu usuário e senha novamente. Isso é um defeito?",
    a: "Não — é uma proteção intencional para que ninguém mexa no sistema em seu nome! A sessão encerra automaticamente em três situações: ao fechar o navegador/esconder a janela, após ficar sem uso pelo tempo limite configurado (padrão: 30 minutos) e todos os dias de madrugada (padrão: 04:00).",
  },
  {
    q: "A estagiária (Nível 1) revisou uma resposta na Fila do Copiloto, mas para ela não aparece o botão 'Aprovar e Enviar'. Por quê?",
    a: "Por segurança jurídica! Usuários de Nível 1 preparam e clicam em 'Salvar Rascunho' (registrando o nome de quem preparou), mas o disparo externo para o cliente final só é liberado a partir do Nível 2. Se o titular confiar que ela já pode enviar diretamente, basta alterar o nível dela para Nível 2 em Configurações → Equipe e Rede Local.",
  },
  {
    q: "Respondi um cliente direto pelo meu celular no WhatsApp e percebi que a IA parou de responder aquela conversa. É normal?",
    a: "Sim! Esse é o Handoff Humano automático: sempre que você envia uma mensagem manual pelo celular ou pela Inbox, o NewRome pausa a automação naquela conversa (padrão: 30 minutos) para nunca atropelar sua conversa. Se quiser reativar antes, abra a conversa na Inbox e clique em 'Retomar Automação'.",
  },
  {
    q: "O Gmail recusou minha senha na aba de E-mail. Como resolver?",
    a: "O Gmail bloqueia a senha normal da conta em aplicativos externos. Você precisa ativar a Verificação em Duas Etapas na sua Conta Google, acessar myaccount.google.com/apppasswords, gerar uma 'Senha de app' de 16 letras e colar essa senha específica no NewRome.",
  },
  {
    q: "Um colaborador saiu do escritório ou esqueceu a tela aberta em outra máquina. Como cortar o acesso na hora?",
    a: "Acesse Configurações → Equipe e Rede Local (como Nível 4) e clique em 'Encerrar sessões' (desconecta na mesma hora, inclusive o tempo real) ou em 'Desativar' ao lado do usuário.",
  },
  {
    q: "Preciso cadastrar meu Certificado Digital (Token A3 ou arquivo A1 .pfx) no NewRome para usar o DJEN ou o DataJud?",
    a: "Não — e o NewRome nunca pedirá seu certificado digital. O Radar DJEN consulta as publicações oficiais apenas pelo seu número da OAB + UF, o DataJud consulta metadados públicos pelo número CNJ, e para processos em segredo de justiça você pode usar a extensão opcional de navegador quando já estiver logado.",
  },
  {
    q: "Se o computador principal for um notebook e eu fechar a tampa para ir a uma audiência, a equipe continua acessando?",
    a: "Por padrão no Windows, fechar a tampa física corta a energia da placa Wi-Fi (suspensão física de hardware). Para manter a equipe trabalhando enquanto você sai, ou apenas bloqueie a tela com Win + L deixando a tampa aberta, ou configure nas Opções de Energia do Windows: 'Escolher a função do fechamento da tampa → Nada a fazer (Conectado)'.",
  },
  {
    q: "A IA pode inventar um link de pagamento, valor de honorários ou telefone que não existe?",
    a: "O NewRome possui um validador pós-IA (Guardrail): toda resposta gerada passa por uma checagem automática antes do envio. Se a IA incluir qualquer link, e-mail, telefone ou valor monetário que não conste expressamente nas suas Orientações ativas (ou na própria conversa), a resposta é bloqueada e escalada para revisão humana.",
  },
  {
    q: "Como faço se quiser testar tudo primeiro sem nenhum risco de mandar mensagem real para clientes?",
    a: "Em Configurações → IA e Operação, selecione o modo 'Simulação (dry-run)' e salve. Nesse modo, o NewRome lê as mensagens, processa com a IA e mostra na tela de Auditoria exatamente o que teria feito, mas não envia absolutamente nada para fora.",
  },
];
