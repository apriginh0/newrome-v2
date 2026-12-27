# NewRome v2 — Registro de Feedback do Teste Piloto (Dia 1)

**Data:** 2026-12-26  
**Ambiente:** Linux (Desktop instalado)  
**Versão em teste:** `v2.3.0-pilot.2` (com correções posteriores até a Onda 2 de 2026-12-27)

## Resumo de Status Atual (Fonte Única de Verdade)

| Item reportado no Dia 1                                     | Estado atual               | Evidência / Próximo passo                                                  |
| :---------------------------------------------------------- | :------------------------- | :------------------------------------------------------------------------- |
| Erro `agy` `exit code 2`                                    | **Corrigido e validado**   | `06229c1` — `Testar IA` retornou `Connection successful`                   |
| Onboarding _"Configurar provedor de IA"_ desmarcado com CLI | **Corrigido em código**    | `8c573c4` (`OnboardingCard.tsx`) — conferir no próximo build               |
| Tokens zerados na Auditoria ao usar CLI                     | **Corrigido em código**    | `8c573c4` (`extractCliUsage` captura `usage.input_tokens`/`output_tokens`) |
| Tradutor caindo em frase genérica                           | **Corrigido em código**    | `8c573c4` (remove CNJ cru do prompt + aviso explícito se fallback)         |
| Tradutor sem opção de enviar aos 2 canais                   | **Corrigido em código**    | `1fb15d0` (opção _Ambos: WhatsApp + E-mail_)                               |
| Tradutor bloqueado para Níveis 1–3 no Modo Equipe           | **Corrigido em código**    | `69c3b76` (`rbac.ts` + teste HTTP `level_1`)                               |
| Autonomia sem orientação citada (`[]`)                      | **Corrigido em código**    | `69c3b76` (`orchestrator-service.ts` fail-closed + teste)                  |
| Diagnóstico do DataJud pouco informativo                    | **Corrigido em código**    | `8c573c4` (normaliza chave + detalha HTTP/timeout por processo)            |
| UX Processos / Prazos / `"14 dias"` / Remarcar              | **Corrigido em código**    | `8c573c4` + extração modular (`CaseTranslatorCard`, `CaseRemindersCard`)   |
| DJEN sem íntegra nem link oficial                           | **Corrigido em código**    | `8c573c4` (`Ver íntegra` + CNJ copiável + link `comunica.pje.jus.br`)      |
| Filtros por etiqueta/arquivo no Acervo Local                | **Corrigido em código**    | `8c573c4` (`POST /api/documents/ask` + chips e checkboxes)                 |
| Rótulos ausentes no Painel de Triagem                       | **Corrigido em código**    | `8c573c4` (_Canal de Origem_, _Prioridade_, _Novo Cliente_)                |
| Último backup invisível no Painel Geral                     | **Corrigido em código**    | Onda 2 (`lastBackupExportedAt` no card _Saúde Hoje_)                       |
| Aviso sobre HTTP sem TLS na LAN                             | **Corrigido em código**    | `69c3b76` (`TeamSettingsTab.tsx`)                                          |
| E-mail real, WhatsApp real, Restauração de Backup, Windows  | **Pendente de teste real** | Aguardando validação prática fora dos testes automatizados                 |

---

## 1. O que funcionou perfeitamente

### Bloco 0 — Primeira Abertura, Pânico e Telemetria

- Instalação e inicialização no Linux funcionando; indicador de conexão em tempo real verde (**Tempo real ativo**).
- Nenhum alerta amarelo de chaveiro (`basic_text`) exibido na interface.
- **Botão de Pânico:** funcionamento visual imediato conforme esperado ao ativar/desativar.
- **Telemetria (Cloudflare):** envio de pulso de teste concluído com a mensagem `"Pulso de teste entregue com sucesso"`.

### Bloco 1 — IA, Simulação e Auditoria

- Detecção automática do `agy` (Antigravity CLI) instalado e salvamento das configurações.
- Após a correção `06229c1`, o botão **Testar IA** retornou `Connection successful`.
- Criação de orientação funcionando.
- **Chat de Simulação (1º teste — horário + valor trabalhista):** retorno adequado em modo `draft` (Confiança: 90%), cobrindo o horário autorizado, sem inventar valor de honorários e sinalizando revisão humana.
- **Chat de Simulação / Auditoria (2º teste — pergunta sobre funcionário "Diego"):** registrado corretamente na **Auditoria** como `simulation` / `escalate` / `cli/default`, identificando que a pergunta não estava coberta pelas orientações autorizadas.

### Bloco 2 — Rotina Jurídica Local

- **Clientes:** cadastro e funcionamento OK.
- **Tradutor de "Juridiquês":** fluxo executado e rascunho entregue na **Fila do Copiloto**.
- **DJEN / Comunica PJe (por OAB):** consulta executada, retornando lista de 3 processos com opções de marcar como lida e traduzir.
- **Documentos / RAG Local:** cadastro de arquivos e execução do fluxo de pergunta em _"Perguntar ao Acervo Local"_ funcionando do início ao fim.
- **CRM Jurídico:** criação de lead (`João Interessado`) e conversão em cliente funcionando (moveu de _Novo_ para _Fechado_ e criou o registro em **Clientes**).

### Bloco 3 — Modo Equipe, Rede Local (LAN) e Backup

- Criação do primeiro usuário **Nível 4** sem erros.
- Criação do usuário **Nível 1**.
- Bloqueio/saída, login e restrições de permissão (Nível 1 vs Nível 4) funcionando conforme esperado.
- **Acesso em Rede Local (LAN):** funcionando conforme esperado.
- **Backup Criptografado:** exportação funcionando conforme esperado.

---

## 2. Bugs e comportamentos a corrigir

### Onboarding / Dashboard

- Em **"Primeiros passos no NewRome"**, o item **"Configurar provedor de IA"** permaneceu desmarcado mesmo após configurar e testar o `agy` com sucesso (enquanto _"Cadastrar pelo menos uma orientação..."_ foi marcado corretamente).

### Antigravity CLI (`agy`) — Histórico

- No binário original pré-correção, o botão **Testar IA** falhava com `exit code 2` (`-p took "--output-format" as its prompt`). Corrigido localmente no commit `06229c1` (`--print=<prompt>`), pendente apenas de empacotar em novo instalador.

---

## 3. Pontos a refinar, melhorar ou repensar (UX / Funcionalidades)

### Interface e Terminologia

- **Botão de teste de IA:** na interface o botão se chama **Testar IA** (e não _Testar Conexão_).
- **Aviso `basic_text` na documentação/onboarding:** o usuário não entendeu o que verificar caso seja mencionado `basic_text` no Linux.
- **Telemetria de tokens no modo CLI por assinatura:** na Auditoria, os campos de tokens e custo aparecem zerados (`0` / `$0.00000`) ao usar CLI por assinatura. Seria útil exibir uma estimativa ou contagem dos tokens gastos mesmo nesse modo.

### Casos, Prazos e Lembretes (`CasesPage`)

- **Separação visual entre lista de casos e ferramentas do caso selecionado:** não está claro que as áreas abaixo (sincronização DataJud, Tradutor de Juridiquês e Prazos e Lembretes) são fixas e se adaptam ao caso selecionado. Falta separação visual/cromática/divisória evidente entre os casos registrados e as ferramentas do caso ativo.
- **Comportamento ao marcar lembrete como concluído:** ao clicar no círculo do lembrete (`Verificacao - Tarefa - 26/12/2026`), o ícone fica verde e o texto fica riscado, enquanto no cartão superior apenas desaparece `"1 prazo(s)"`. O fluxo não pareceu intuitivo.
- **Gestão e remarcação de lembretes:** ao excluir e adicionar um lembrete, não ficou claro visualmente a qual caso ele estava vinculado nem se o caso selecionado era alterado automaticamente (aparentando inicialmente que ia sempre para o último caso).
- **Indicador `"14 dias"`:** ao lado de _"Próximos prazos e lembretes"_, o rótulo `"14 dias"` permanece fixo independentemente de alterar, adicionar ou remover lembretes, gerando confusão sobre seu significado.
- **Qualidade do texto do Tradutor de "Juridiquês":** o rascunho gerado para `"Primeiro Teste"` chegou ao Copiloto com texto genérico/vazio demais (`"Olá, Diego! Registramos uma nova atualização no seu processo..."`).

### DJEN / DataJud

- **Nomenclatura dos botões:** na tela aparecem _"Consultar DJEN (OAB)"_ (em _"Radar DJEN / Comunica PJe (por OAB)"_) e _"Sincronizar DataJud (todos)"_.
- **Detalhes e link da fonte no DJEN:** a lista retorna os processos com opções de marcar como lida e traduzir, mas não exibe os detalhes completos coletados nem link direto para verificar na fonte oficial.
- **Feedback do DataJud:** ao clicar em _"Sincronizar DataJud (todos)"_, exibiu apenas um toast discreto `DataJud: 0/2 consultado(s), 0 atualizado(s)` sem explicação adicional.

### Documentos e RAG Local (`DocumentsPage`)

- **Filtragem de contexto na pergunta:** ao cadastrar arquivos é possível adicionar tags, mas em _"Perguntar ao Acervo Local"_ não é possível selecionar um arquivo específico, tema/subárea ou tag. É necessário um modelo de filtragem simples que permita restringir quais arquivos a IA lê por assunto/subárea.

### CRM Jurídico (`CrmPage`)

- **Rótulos ausentes nos seletores de criação de lead:**
  - O seletor `Alta / Média / Baixa` não indica explicitamente o que representa (urgência/prioridade).
  - O seletor `WhatsApp / E-mail / Manual / Indicação` não indica explicitamente que se trata da origem do lead.

### Dúvidas registradas durante o teste

1. **Acesso ao portal Consulta DataJud:** o portal web do CNJ exibiu restrição de acesso para magistrados e servidores (PDPJ/Gov.br). Dúvida: como a consulta funciona para advogados nessas condições (API pública DataJud vs portal web)?
2. **Primeiro usuário em Modo Equipe:** dúvida sobre se o fluxo funcionaria da mesma forma caso o primeiro usuário cadastrado não fosse Nível 4.
3. **E-mail — Senha de App de 16 dígitos:** dúvida confirmando se trata da senha gerada pelo Google (e não a senha principal da conta).

---

## 4. O que ficou pendente de testar

### Canal E-mail e ferramentas relacionadas

- Configuração de provedor E-mail (IMAP/SMTP) com Senha de App de 16 dígitos.
- Botão de teste de conexão de E-mail.
- Recebimento real de e-mail na **Inbox Unificada**.
- Preservação de thread (`Subject` / `In-Reply-To` / `References`) e geração automática de rascunho na **Fila do Copiloto**.
- Filtros anti-newsletter / anti-auto-reply (`Auto-Submitted`, `noreply@`, etc.) e deduplicação por `Message-ID`.
- Resposta manual pela Inbox e envio de rascunho aprovado pelo Copiloto via SMTP (conferindo status `queued` → `sent` / `failed`).
- Disparo direto de **Templates** por E-mail (1 ou N clientes, variáveis e registro em histórico).
- Gatilho remoto por E-mail com remetente exato e PIN secreto.

### Canal WhatsApp e ferramentas relacionadas

- Pareamento por **QR Code** ao vivo usando chip/número dedicado de teste.
- Recebimento de mensagens na **Inbox Unificada** e agrupamento/debounce de mensagens curtas seguidas.
- Geração de rascunho na **Fila do Copiloto** e envio respeitando a fila anti-ban (`outbound_queue`), delay humanizado e indicador de presença.
- Detecção de **Handoff Humano (`fromMe`)** ao responder manualmente pelo celular e pausa/retomada da automação na conversa.
- Ignorar grupos, status e listas de transmissão.
- Comportamento para áudio/mídia (transcrição ou fallback para Copiloto/humano).
- Disparo direto de **Templates** por WhatsApp (incluindo alerta de contatos frios).
- Aprovação remota do Copiloto pelo celular (conversa consigo mesmo).
- Comportamento efetivo do **Botão de Pânico** bloqueando envios reais em andamento (no Bloco 0 foi validada apenas a parte visual).

### Outros itens ainda não validados na prática

- Empacotamento e instalação de novo `.deb` / `.AppImage` / `.exe` contendo a correção `06229c1` do `agy`.
- Operação em modos **Copiloto**, **Híbrido** e **Autônomo** com tráfego real de canais.
- **Horário de atendimento** (comportamento diferente fora do expediente).
- **Extensão de Navegador (Web Clipper MV3)** e captura de caso com rotação de token.
- **Suíte de Avaliação de Orientações** (Casos de Teste).
- **Restauração (importação) de Backup Criptografado** em ambiente limpo.
- **Dossiê LGPD e expurgo de histórico** de cliente.
- **Expiração real de sessão** (por inatividade de almoço e corte diário da madrugada).
- **Prevenção de suspensão no Desktop (`powerSaveBlocker`)** com tela bloqueada e acesso LAN contínuo.
- **Testes no Windows 10/11** (instalador NSIS, SmartScreen, Firewall em Redes Privadas e `agy`/`.cmd`).
