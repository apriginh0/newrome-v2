window.NEWROME_DOCS_SECTIONS = window.NEWROME_DOCS_SECTIONS || [];

window.NEWROME_DOCS_SECTIONS.push(
  {
    id: "dashboard-panico",
    tocTitle: "4. Painel Geral e Botão de Pânico",
    kicker: "Visão Diária",
    title: "4. Painel Geral, 'Saúde Hoje' e Botão de Pânico",
    roles: ["all", "quickstart", "team", "admin"],
    badges: ["Todos os Perfis", "Controle de Emergência"],
    intro:
      "A primeira tela do sistema resume em segundos se os canais estão conectados, quando foi o último backup e se existem prazos, rascunhos ou publicações pendentes.",
    html: `
      <h3>O que observar ao abrir o dia</h3>
      <ul>
        <li>
          <strong>Faixa "Saúde Hoje":</strong> mostra o horário da última consulta ao DJEN (destacando se houve falha de
          conexão com o portal oficial), a contagem de prazos/lembretes próximos ou atrasados e a <strong>data do último
          backup criptografado</strong> (com alerta se nunca foi exportado ou passou de 7 dias).
        </li>
        <li>
          <strong>Indicadores e Economia:</strong> exibe quantos atendimentos foram resolvidos, estimativa de tempo
          poupado, rascunhos pendentes na Fila do Copiloto, consumo estimado em dólares (para chaves pagas por token) e
          quantas <strong>Travas de Segurança</strong> foram acionadas.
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
    tocTitle: "5. Copiloto e Caixa de Entrada",
    kicker: "Atendimento ao Cliente",
    title: "5. Fila do Copiloto e Caixa de Entrada Unificada",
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

      <h3>Caixa de Entrada Unificada e Pausa Automática (Atendimento Humano)</h3>
      <ul>
        <li>
          <strong>WhatsApp + E-mail no mesmo lugar:</strong> acompanhe todas as conversas, veja a confirmação real de
          entrega (<code>Na fila</code> → <code>Enviando</code> → <code>Enviado</code> ou <code>Falhou</code>) e veja
          qual membro da equipe enviou cada resposta manual.
        </li>
        <li>
          <strong>Pausa automática quando você responde pelo celular:</strong> se o advogado ou a secretária responder um
          cliente diretamente pelo aparelho celular (ou pela caixa de resposta manual da Caixa de Entrada), o NewRome detecta na
          hora e coloca aquela conversa em <strong>Pausa (atendimento humano)</strong> pelo tempo configurado (padrão: 30 minutos).
          Assim, a IA nunca interrompe uma conversa que um humano já assumiu! Se quiser devolver para a IA antes, basta
          clicar em <strong>Retomar Automação</strong>.
        </li>
        <li>
          <strong>Enviar para Triagem em 1 clique:</strong> quando um contato novo (ainda não cadastrado como cliente)
          chama no WhatsApp ou E-mail pedindo orçamento/consulta, clique em <strong>Enviar para Triagem</strong> no topo da
          conversa para abrir o cartão no <strong>Painel de Triagem</strong> automaticamente.
        </li>
      </ul>
    `,
  },
  {
    id: "casos-djen-tradutor",
    tocTitle: "6. Processos, Prazos, DJEN e Tradutor",
    kicker: "Rotina Processual",
    title: "6. Processos e Prazos (CNJ), Radar DJEN, DataJud e Tradutor de 'Juridiquês'",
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
        Tanto dentro do quadro <strong>Processo em foco</strong> quanto direto em uma publicação nova do
        <strong>Radar DJEN</strong> (onde você também pode clicar em <strong>Ver íntegra</strong> e conferir o link
        oficial no portal DJEN), basta escolher o canal (<strong>WhatsApp</strong>, <strong>E-mail</strong> ou
        <strong>Ambos</strong>) e clicar em <strong>Traduzir e enviar ao Copiloto</strong>. A IA reescreve o texto
        técnico em linguagem clara, respeitosa e sem prometer resultado de causa, criando o(s) rascunho(s) na Fila do
        Copiloto para revisão antes do envio.
      </p>

      <div class="callout callout-warn">
        <strong>Aviso Ético Indispensável sobre Prazos Fatais</strong>
        A seção <strong>Prazos e Lembretes</strong> de cada processo permite criar, <strong>editar/remarcar datas</strong>
        e separar pendentes de concluídos (com filtro rápido de <strong>7, 15 ou 30 dias</strong>), funcionando como
        agenda de apoio informada manualmente pela equipe. O NewRome não realiza contagem automática de feriados forenses
        locais nem substitui a conferência obrigatória nos diários oficiais e portais dos tribunais.
      </div>
    `,
  },
  {
    id: "crm-rag-orientacoes",
    tocTitle: "7. Triagem, Contratos, Pasta e Acervo",
    kicker: "Captação, Contratos & Conhecimento Local",
    title: "7. Painel de Triagem, Contratos Prontos, Pasta do Cliente, Acervo e Orientações",
    roles: ["all", "team", "admin"],
    badges: ["Captação Guiada & Cofre Local", "Níveis 1 a 4"],
    intro:
      "Conduza novos clientes da primeira mensagem até a assinatura do contrato, guarde todos os documentos recebidos em pasta local com checklist enxuto, pesquise seu acervo PDF e calibre as orientações da IA.",
    html: `
      <h3>1. Contratos Prontos do Escritório e Roteiros de Fábrica (Nível 3 e 4)</h3>
      <p>
        Na tela <strong>Painel de Triagem</strong>, você encontra três sub-abas integradas:
        <strong>Painel de Triagem</strong>, <strong>Contratos do Escritório</strong> e
        <strong>Roteiros de Triagem</strong>.
      </p>
      <ul>
        <li>
          <strong>Contratos do Escritório (<code>.pdf</code>, <code>.docx</code>, <code>.txt</code> ou <code>.md</code> até 10 MB):</strong>
          cadastre seus contratos reais já fechados. A IA <strong>nunca calcula nem inventa preços</strong>: ela usa apenas
          a explicação em linguagem simples ancorada nas cláusulas do seu contrato (honorários, condições e deveres) para
          esclarecer dúvidas do cliente sem juridiquês. <em>(Arquivos antigos <code>.doc</code> Word 97–2003 devem ser salvos
          como <code>.docx</code> ou <code>.pdf</code> antes do envio.)</em>
        </li>
        <li>
          <strong>Roteiros de Triagem Prontos de Fábrica:</strong> o sistema já entrega 4 roteiros pré-curados
          (<em>Previdenciário / INSS</em>, <em>Trabalhista</em>, <em>Família e Sucessões</em> e
          <em>Consumidor / Cível Geral</em>) organizados em 3 fases naturais (<strong>Abertura</strong>,
          <strong>Triagem</strong> e <strong>Dados p/ Contrato</strong>). Você pode desmarcar qualquer pergunta que quiser
          bloquear, adicionar novas perguntas e vincular o contrato correspondente (perfis <strong>Nível 1 e 2</strong>
          consultam os modelos em modo somente leitura; <strong>Nível 3 e 4</strong> editam).
        </li>
      </ul>

      <h3>2. Proposta em 10 Segundos no Copiloto e Fechamento Assinado</h3>
      <ol>
        <li>
          <strong>Avanço automático na triagem:</strong> conforme o potencial cliente conversa no WhatsApp ou E-mail, o
          cartão avança de <code>Novo → Triagem</code> e os documentos enviados já caem na pasta dele.
        </li>
        <li>
          <strong>Preparar Contrato → Copiloto (a partir do Nível 1):</strong> abra <strong>Contrato &amp; Pasta</strong>
          no cartão, confira a qualificação do contratante (Nome, Estado Civil, Profissão, RG, CPF, Endereço e cidade
          opcional do escritório) e clique em <strong>Preparar Contrato → Copiloto</strong>. O NewRome gera o PDF
          preenchido (ou anexa o PDF original), move o cartão para <code>Proposta</code> e envia o rascunho com anexo PDF
          para a <strong>Fila do Copiloto</strong> — onde o responsável confere em 10 segundos e clica em
          <strong>Aprovar e Enviar</strong> (a partir do <strong>Nível 2</strong>).
        </li>
        <li>
          <strong>Confirmar Contrato Assinado → Fechado (a partir do Nível 2):</strong> assim que o cliente devolver o
          contrato assinado — seja por <strong>foto/scan no WhatsApp</strong>, <strong>scan/PDF por E-mail</strong>,
          <strong>assinatura digital (ex.: Gov.br)</strong> ou <strong>assinado/entregue em mãos no escritório</strong> —
          selecione o arquivo recebido (ou anexe na hora) e clique em <strong>Confirmar Assinado e Fechar</strong>. O
          sistema move para <code>Fechado</code>, cria/vincula a ficha em <strong>Clientes</strong>, migra toda a pasta de
          arquivos e abre o processo inicial automaticamente.
        </li>
      </ol>

      <h3>3. Pasta Local do Cliente e Checklist Essencial Extensível</h3>
      <ul>
        <li>
          <strong>Captura automática WhatsApp + E-mail:</strong> fotos e PDFs enviados pelo cliente entram sozinhos na
          pasta local dele (acessível em <strong>Clientes → Pasta &amp; Docs</strong> ou em
          <strong>Contrato &amp; Pasta</strong> na Triagem).
        </li>
        <li>
          <strong>Checklist enxuto + documentos sob demanda:</strong> toda pasta nasce apenas com os 4 itens essenciais
          (<em>Contrato Assinado</em>, <em>RG / CNH</em>, <em>CPF</em> e <em>Comprovante de Residência</em>) para não
          poluir a tela. Sempre que precisar de um documento específico do caso (ex.: <em>Laudo médico</em>,
          <em>Notas de produtor rural</em>, <em>CNIS</em>, <em>CTPS</em>), digite no campo e clique em
          <strong>Adicionar pendente</strong>. Quando o cliente entregar, anexe o arquivo ou marque
          <strong>Em mãos</strong>.
        </li>
        <li>
          <strong>Cobrar pendentes em 1 clique (a partir do Nível 2):</strong> o botão
          <strong>Cobrar pendente(s)</strong> monta automaticamente uma mensagem educada listando apenas o que ainda falta
          e coloca na Fila do Copiloto para revisão. Exclusões de arquivos ou itens personalizados exigem confirmação e
          permissão de <strong>Nível 3 ou 4</strong>.
        </li>
      </ul>

      <h3>4. Acervo e Pesquisa (PDFs e Documentos Locais com IA)</h3>
      <ul>
        <li>
          Envie arquivos <code>.pdf</code> (até 5 MB — incluindo PDFs do PJe, e-SAJ e Word), <code>.txt</code>,
          <code>.md</code> ou <code>.csv</code>, adicionando <strong>etiquetas/subáreas</strong> (ex.:
          <code>#previdenciario</code>, <code>#familia</code>, <code>#contratos</code>) e vinculando a um Processo ou à
          <strong>Biblioteca Geral do Escritório</strong>.
        </li>
        <li>
          No quadro <strong>Consultar Acervo com IA</strong>, combine filtros por <strong>Processo</strong>,
          <strong>etiquetas</strong> ou <strong>arquivos específicos</strong> para restringir o que a IA vai ler,
          recebendo resposta com citação direta das fontes locais.
        </li>
      </ul>

      <h3>5. Orientações da IA, Bateria de Testes e Modelos de Mensagem (Nível 3 e 4)</h3>
      <ul>
        <li>
          <strong>Autonomia gradual ancorada:</strong> a IA só responde automaticamente quando ancorada em uma Orientação
          ativa e liberada (ou encaminha para o Copiloto se marcada como <em>Somente Copiloto</em>). Valores e condições
          presentes no resumo do Contrato vinculado também são reconhecidos pelo validador de segurança.
        </li>
        <li>
          <strong>Bateria de Testes e Modelos de Mensagem:</strong> valide perguntas simuladas antes de ativar respostas
          automáticas e crie comunicados reutilizáveis com <code>{CLIENTE}</code> respeitando a fila anti-bloqueio, além
          dos temas visuais offline em <strong>Configurações → Segurança e Backup</strong>.
        </li>
      </ul>
    `,
  },
);
