window.NEWROME_DOCS_SECTIONS = window.NEWROME_DOCS_SECTIONS || [];

window.NEWROME_DOCS_SECTIONS.push(
  {
    id: "dashboard-panico",
    tocTitle: "4. Dashboard e Botão de Pânico",
    kicker: "Visão Diária",
    title: "4. Dashboard, Painel 'Saúde Hoje' e Botão de Pânico",
    roles: ["all", "quickstart", "team", "admin"],
    badges: ["Todos os Perfis", "Controle de Emergência"],
    intro:
      "A primeira tela do sistema resume em segundos se os canais estão conectados, se há rascunhos aguardando revisão e se existem prazos ou publicações pendentes.",
    html: `
      <h3>O que observar ao abrir o dia</h3>
      <ul>
        <li>
          <strong>Faixa "Saúde Hoje":</strong> mostra o horário da última consulta ao DJEN (destacando se houve falha de
          conexão com o portal oficial) e a contagem de prazos/lembretes próximos ou atrasados (clicável para ir direto
          aos Casos).
        </li>
        <li>
          <strong>Indicadores e Economia:</strong> exibe quantos atendimentos foram resolvidos, estimativa de tempo
          poupado, rascunhos pendentes na Fila do Copiloto, consumo estimado em dólares (para chaves pagas por token) e
          quantos bloqueios o <em>Guardrail</em> de segurança fez.
        </li>
        <li>
          <strong>Cartões de Canais (E-mail e WhatsApp):</strong> todos os níveis veem se o canal está
          <em>Conectado</em> ou <em>Parado</em>, mas apenas o <strong>Nível 4 (Administrador)</strong> visualiza os
          botões de Iniciar/Parar/Desconectar e o QR Code de pareamento.
        </li>
      </ul>

      <div class="callout callout-danger">
        <strong>Para que serve o Botão de Pânico (topo da tela e Bandeja do Windows)?</strong>
        Ao clicar em <strong>Botão de Pânico</strong>, o NewRome <strong>congela imediatamente todos os envios</strong>
        (WhatsApp e E-mail) e cancela qualquer resposta automática que estivesse aguardando na fila.
        <ul>
          <li>Quem pode <strong>ativar</strong> em caso de emergência: <strong>Nível 2, Nível 3 e Nível 4</strong> (além do ícone do NewRome perto do relógio do Windows no PC principal).</li>
          <li>Quem pode <strong>retomar os envios</strong> após verificar a situação: apenas <strong>Nível 3 e Nível 4</strong>.</li>
        </ul>
      </div>
    `,
  },
  {
    id: "copiloto-inbox",
    tocTitle: "5. Copiloto e Conversas (Inbox)",
    kicker: "Atendimento ao Cliente",
    title: "5. Fila do Copiloto e Conversas (Inbox Unificada)",
    roles: ["all", "quickstart", "team", "admin"],
    badges: ["Rotina Diária", "Níveis 1 a 4"],
    intro:
      "O coração do atendimento diário: veja como a equipe prepara rascunhos, aprova envios e assume conversas manualmente sem que o robô atropele o humano.",
    html: `
      <h3>Como trabalhar na Fila do Copiloto</h3>
      <p>
        Toda vez que chega uma mensagem de cliente (ou quando você traduz um andamento processual), o NewRome cria um
        cartão na <strong>Fila do Copiloto</strong> contendo a mensagem recebida, o histórico recente, as orientações
        encontradas, o nível de confiança da IA e o texto sugerido.
      </p>
      <div class="grid-2">
        <div class="mini-card">
          <h4>Fluxo de Preparação (Nível 1 — Básico)</h4>
          <p>
            Ideal para estagiários ou colaboradores em treinamento: a pessoa clica em
            <strong>Preparar Rascunho</strong>, ajusta o texto com calma e clica em <strong>Salvar Rascunho</strong>.
            A mensagem <strong>não é enviada</strong> ao cliente e fica identificada com
            <em>"Preparado por Nome"</em> aguardando revisão final.
          </p>
        </div>
        <div class="mini-card">
          <h4>Fluxo de Aprovação e Envio (Nível 2, 3 e 4)</h4>
          <p>
            Quem possui permissão operacional pode clicar em <strong>Aprovar e Enviar</strong> (1 clique),
            <strong>Editar e Enviar</strong> (atalho <code>Ctrl + Enter</code>) ou <strong>Descartar</strong>. O cartão
            registra automaticamente <em>"Revisado por Nome"</em> para auditoria interna.
          </p>
        </div>
      </div>

      <h3>Conversas (Inbox Unificada) e Pausa Automática (Handoff Humano)</h3>
      <ul>
        <li>
          <strong>WhatsApp + E-mail no mesmo lugar:</strong> acompanhe todas as conversas, veja a confirmação real de
          entrega (<code>Na fila</code> → <code>Enviando</code> → <code>Enviado</code> ou <code>Falhou</code>) e veja
          qual membro da equipe enviou cada resposta manual.
        </li>
        <li>
          <strong>Pausa automática quando você responde pelo celular:</strong> se o advogado ou a secretária responder um
          cliente diretamente pelo aparelho celular (ou pela caixa de resposta manual da Inbox), o NewRome detecta na
          hora e coloca aquela conversa em <strong>Pausa Humana</strong> pelo tempo configurado (padrão: 30 minutos).
          Assim, a IA nunca interrompe uma conversa que um humano já assumiu! Se quiser devolver para a IA antes, basta
          clicar em <strong>Retomar Automação</strong>.
        </li>
        <li>
          <strong>Criar Lead no CRM em 1 clique:</strong> quando um contato novo (ainda não cadastrado como cliente)
          chama no WhatsApp ou E-mail pedindo orçamento/consulta, clique em <strong>Enviar para o CRM</strong> no topo da
          conversa para abrir o card de triagem comercial automaticamente.
        </li>
      </ul>
    `,
  },
  {
    id: "casos-djen-tradutor",
    tocTitle: "6. Casos, Prazos, DJEN e Tradutor",
    kicker: "Rotina Processual",
    title: "6. Casos (CNJ), Prazos, Radar DJEN, DataJud e Tradutor de 'Juridiquês'",
    roles: ["all", "team", "admin"],
    badges: ["Sem Certificado Digital", "Níveis 1 a 4"],
    intro:
      "Acompanhe processos judiciais ou consultivos, monitore publicações oficiais pela OAB e transforme movimentações técnicas em mensagens compreensíveis para o cliente.",
    html: `
      <h3>DataJud (CNJ) vs. Radar DJEN (OAB) vs. Extensão Clipper — Qual a diferença?</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Ferramenta</th>
              <th>Como funciona</th>
              <th>Quando usar</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Radar DJEN / Comunica PJe</strong></td>
              <td>Busca no Diário de Justiça Eletrônico Nacional usando apenas seu <strong>número da OAB + UF</strong> (varredura automática a cada 12h + botão manual).</td>
              <td>Principal radar diário para capturar intimações e publicações oficiais do advogado em lote, sem senha nem token A1/A3.</td>
            </tr>
            <tr>
              <td><strong>Sincronizar DataJud (CNJ)</strong></td>
              <td>Consulta a base pública nacional de metadados processuais do CNJ pelo número de 20 dígitos do processo (individual ou em lote).</td>
              <td>Conferir a última fase/movimentação pública registrada pelo tribunal para processos já cadastrados. <em>(Exige chave pública gratuita do DataJud em Configurações.)</em></td>
            </tr>
            <tr>
              <td><strong>Extensão Web Clipper (1 clique)</strong></td>
              <td>Captura o texto selecionado na aba do navegador quando você já está logado no PJe / e-SAJ / eproc.</td>
              <td>Processos em <strong>segredo de justiça</strong> ou despachos internos que não saem na base pública.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Tradutor de "Juridiquês" → Copiloto</h3>
      <p>
        Tanto dentro de um Caso quanto direto em uma publicação nova do <strong>Radar DJEN</strong>, basta clicar em
        <strong>Traduzir → Copiloto</strong>. A IA reescreve o texto técnico (ex.: <em>"Conclusos para julgamento"</em>,
        <em>"Juntada de petição de contrarrazões"</em>) em linguagem clara, respeitosa e sem prometer resultado de causa,
        criando um rascunho na Fila do Copiloto vinculado ao cliente daquele processo para você revisar antes de enviar.
      </p>

      <div class="callout callout-warn">
        <strong>Aviso Ético Indispensável sobre Prazos Fatais</strong>
        A seção <strong>Prazos e Lembretes</strong> de cada caso funciona como uma agenda de apoio para compromissos,
        audiências, reuniões e prazos <strong>informados manualmente pela equipe</strong>. O NewRome não realiza contagem
        automática de feriados forenses locais nem substitui a conferência obrigatória nos diários oficiais e portais dos
        tribunais.
      </div>
    `,
  },
  {
    id: "crm-rag-orientacoes",
    tocTitle: "7. CRM, PDFs (RAG), Orientações e Templates",
    kicker: "Produtividade do Escritório",
    title: "7. CRM Comercial, Acervo PDF (RAG Local), Orientações e Templates",
    roles: ["all", "team", "admin"],
    badges: ["Captação & Conhecimento Local"],
    intro:
      "Organize a entrada de novos clientes, pesquise contratos e peças em PDF 100% na máquina local e ensine exatamente o que a IA pode ou não responder.",
    html: `
      <h3>CRM Jurídico (Funil de Triagem)</h3>
      <p>
        Organize contatos interessados em 6 colunas simples:
        <code>Novo → Triagem → Reunião → Proposta → Fechado / Descartado</code>. Quando o cliente fechar contrato, clique
        em <strong>Converter em Cliente</strong> (disponível a partir do <strong>Nível 2</strong>): o sistema cria o
        cadastro do Cliente (ou reaproveita se já existir) e já abre o Caso inicial vinculado sem retrabalho.
      </p>

      <h3>Documentos e Pesquisa Inteligente no Acervo Local (RAG FTS5)</h3>
      <ul>
        <li>
          Envie arquivos <code>.pdf</code> (até 5 MB — incluindo PDFs gerados pelo PJe, e-SAJ e Word),
          <code>.txt</code>, <code>.md</code> ou <code>.csv</code>, vinculando a um Caso específico ou à
          <strong>Biblioteca Geral do Escritório</strong>.
        </li>
        <li>
          No quadro <strong>Perguntar ao Acervo Local</strong>, faça perguntas naturais (ex.: <em>"Qual o valor da multa
          rescisória neste contrato?"</em> ou <em>"Quais teses usamos nas ações de plano de saúde?"</em>). O NewRome
          localiza os trechos exatos no banco SQLite local e responde <strong>citando quais documentos do seu acervo
          foram usados</strong>.
        </li>
      </ul>

      <h3>Orientações da IA, Autonomia Gradual e Casos de Teste (Nível 3 e 4)</h3>
      <ul>
        <li>
          <strong>A IA só sabe o que está nas Orientações ativas:</strong> se um cliente perguntar algo fora das
          orientações, a IA é instruída a escalar para revisão humana e bloqueada de inventar valores, prazos, links ou
          telefones não autorizados.
        </li>
        <li>
          <strong>Trava "Permitir resposta automática":</strong> mesmo que o escritório use o modo Híbrido ou Autônomo no
          futuro, você pode desmarcar essa opção em orientações delicadas (ex.: honorários, acordos) para obrigar que
          aquele assunto <strong>sempre caia no Copiloto</strong>.
        </li>
        <li>
          <strong>Suite de Avaliação (Casos de Teste):</strong> cadastre perguntas simuladas e a ação esperada
          (<code>reply</code>, <code>draft</code>, <code>escalate</code>, <code>ignore</code>) e clique em executar para
          testar automaticamente se suas orientações estão bem escritas.
        </li>
      </ul>

      <h3>Templates e Disparo Rápido (Nível 3 e 4)</h3>
      <p>
        Crie modelos reutilizáveis de comunicados (ex.: solicitação de documentos, lembrete de audiência, boas-vindas)
        com variáveis como <code>{CLIENTE}</code>, visualize a prévia real antes do envio e dispare por E-mail ou
        WhatsApp respeitando automaticamente a fila de cadência anti-ban.
      </p>
    `,
  },
);
