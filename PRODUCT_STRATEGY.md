# NewRome v2 — Orientação Estratégica de Produto e Ecossistema

> Documento de referência para guiar todas as decisões de produto, escopo, arquitetura e modelo comercial do **NewRome**.

---

## 1. Propósito e Público-Alvo

O **NewRome** não tenta imitar nem substituir ERPs jurídicos pesados (como Astrea, ADVBOX, Projuris ou Legal One).

Nosso foco é claro:

- **Quem atendemos:** **Advogados iniciantes, autônomos e pequenos escritórios** com orçamento enxuto.
- **O que prometemos:** A ferramenta **mais simples, econômica e privada possível** para acelerar o atendimento ao cliente e a rotina jurídica essencial.
- **Princípios inegociáveis:**
  1. **Simplicidade radical:** zero burocracia de ERP corporativo; o advogado configura em minutos.
  2. **Privacidade local-first:** banco SQLite local no desktop gratuito (recomendando criptografia nativa de disco — BitLocker no Windows / LUKS no Linux — em vez de SQLCipher C++ para preservar portabilidade e performance), mascaramento de PII (CPF, CNPJ numérico e alfanumérico 2026+, CNJ, telefone) e controle humano via **Modo Copiloto**.
  3. **Independência de IA e economia máxima:** no **Desktop Local**, o usuário escolhe livremente entre **API BYOK** (paga por uso direto ao provedor), **Ollama local** (grátis offline) ou **Assinatura via CLI oficial** (`agy` / Antigravity CLI, `claude`, `codex` — aproveitando o pacote mensal já contratado no próprio computador).

---

## 2. Arquitetura Comercial em Camadas

| Camada                                                  | Público                                               | Infraestrutura                                                                                                             | Valor Central                                                                                                                                                      |
| :------------------------------------------------------ | :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Plano Gratuito (Desktop Local)**                      | Advogado iniciante / autônomo                         | Roda 100% na máquina do usuário (Windows/Linux + SQLite local). Custo ~R$ 0 de servidor.                                   | Atendimento WhatsApp + E-mail, Copiloto, Casos & Prazos informados, Tradutor de Juridiquês, IA via BYOK / Ollama / CLI local.                                      |
| **Plano Pago Base (VPS Gerenciada)**                    | Pequeno escritório que precisa de disponibilidade 24h | VPS dedicada/gerenciada com CPU (custo baixo e ótima margem) + backups automáticos + acesso web/mobile 24h.                | Atendimento contínuo com PC desligado, recursos avançados (PDFs / RAG local, CRM Kanban, DataJud/DJEN) e **IA via API comercial (BYOK ou cota inclusa) / Ollama**. |
| **Equipe na Rede Local (LAN)** _(implementado na v2.3)_ | Pequenos escritórios (2–5 pessoas)                    | Mesmo PC principal do escritório servindo a rede local + Modo Equipe em 4 níveis (`level_1..level_4`) com expiração dupla. | Login individual, auditoria nominal de autoria e controle fino de permissões já disponíveis no piloto.                                                             |
| **Horizonte Comercial (SaaS / VPS Equipe)**             | Escritórios em crescimento com acesso externo         | VPS dedicada/gerenciada com TLS + sincronização remota e delegação de tarefas.                                             | Evolução futura após validação completa do piloto local.                                                                                                           |

> **Fronteira Contratual de Provedores de IA (Desktop Local vs. VPS Gerenciada):**
>
> - **Assinatura via CLI (`agy` / `claude` / `codex`):** exclusiva para uso **pessoal no Desktop Local** instalado na máquina do próprio advogado, respeitando os Termos de Uso de assinaturas individuais.
> - **VPS Gerenciada Comercial (Plano Pago):** nunca revende nem embute logins de assinatura pessoal de CLI em servidor comercial. Na VPS gerenciada, a IA opera de forma 100% aderente aos termos comerciais via: (a) **BYOK econômico** (chaves de API de baixo custo como Gemini Flash / GPT-4o-mini / DeepSeek), (b) **cota de API comercial inclusa na mensalidade** (gateway com teto por cliente usando chaves comerciais) ou (c) **Ollama / modelos open-weight locais na VPS**. Quem desejar usar sua própria VPS auto-hospedada pode rodar o modo headless sob sua própria conta e responsabilidade.

---

## 3. Estratégia de Produtos Satélites (Fora do Monorepo)

Ferramentas altamente especializadas ou com custo de infraestrutura/dados próprio **não devem inchar o monorepo do NewRome**. Elas devem ser construídas ou evoluídas como **produtos independentes** conectáveis via API:

1. **Jurisprudência Nacional (Produto Satélite Independente):**
   - Exige base volumosa de acórdãos atualizados e busca semântica em nuvem — conflita com a proposta barata/local do núcleo.
   - No NewRome base, priorizamos **RAG local** sobre o acervo do próprio advogado (petições, modelos e referências salvas por ele).
   - A busca nacional entra como produto separado (ex.: vendido de forma avulsa) e acoplável via API para clientes do NewRome.

2. **Minutas + "Voz Jurídica" (Enxuta no núcleo → Produto Satélite na evolução avançada):**
   - **Versão enxuta (compatível com o núcleo):** 2–3 peças de exemplo do advogado + contexto do caso/PDFs → rascunho em texto/Markdown exportável em `.docx` limpo.
   - **Evolução robusta (produto independente):** editor avançado, leitura pesada de autos/OCR, fluxos por área do Direito. Excelente porta de entrada para **advogados iniciantes** que ainda não têm um sócio sênior para revisar peças e preferem investir primeiro na ferramenta que os ajuda a **ganhar o processo**, expandindo depois para o ecossistema completo.

### Estratégia Comercial de Cross-Sell e Benefício Percebido

- Cada produto satélite tem preço claro e independente (ex.: R$ 200/mês avulso).
- Clientes ativos do **NewRome** recebem condições exclusivas (ex.: add-on por R$ 100/mês ou upgrade com desconto).
- **Gatilho de valor:** o desconto não precisa ser permanente nem automático — pode ser liberado em **campanhas periódicas ou janelas mensais**, reforçando a percepção de benefício exclusivo para clientes da base e incentivando a decisão sem desvalorizar o produto avulso.

---

## 4. Prioridades de Evolução do Núcleo NewRome

1. **v2.1 (Implementado):**
   - **IA por Assinatura via CLI oficial** (`agy` / Antigravity CLI, `claude`, `codex`) + detecção automática local, complementando BYOK e Ollama.
   - **Casos / Processos (CNJ) + Agenda de Prazos/Lembretes informados:** entidade leve vinculada ao cliente, detecção automática de tribunal/alias DataJud, consulta opcional ao DataJud (CNJ) e lembretes manuais (sem prometer cálculo jurídico automático de prazo fatal).
   - **Tradutor de "Juridiquês" no Copiloto:** transforma movimentações técnicas em explicações humanas prontas para aprovação e envio via WhatsApp/E-mail.
2. **v2.2 (Implementado):**
   - **Captura inteligente sem armazenar Certificado Digital:**
     - **DJEN / Comunica PJe por OAB + UF:** varredura das publicações oficiais do advogado (sem senha ou token A1/A3), com deduplicação, vínculo automático ao caso CNJ e tradução em 1 clique para rascunho no Copiloto.
     - **Sincronização em lote via DataJud (CNJ):** atualização em lote dos casos públicos cadastrados (`POST /api/cases/sync-datajud-batch`).
     - **Extensão leve de navegador (Manifest V3, 1 clique):** atalho pontual (_"Enviar para o NewRome"_) em `apps/browser-extension/` para quando o advogado já estiver autenticado no PJe / e-SAJ / eproc (ex.: segredo de justiça ou texto de decisão), sem o NewRome jamais armazenar certificados digitais nem manter robôs frágeis contra CAPTCHAs.
   - Upload/leitura segura de PDFs e documentos + **RAG local via SQLite FTS5 BM25** (_Lazy Retrieval_) sobre o acervo do próprio advogado.
   - **CRM / Kanban leve** de triagem comercial integrado com conversão atômica em 1 clique para Cliente + Caso inicial.
3. **v2.3 (Implementado no Piloto `v2.3.0-pilot.2`):**
   - **Modo Equipe em 4 Níveis (`level_1..level_4`) + Rede Local (LAN):** login individual (`scrypt`), expiração dupla (inatividade + corte diário), autoria nominal, prevenção de suspensão no Desktop (`powerSaveBlocker`) e telemetria sanitizada fim-a-fim.
   - **Melhorias pós-feedback Dia 1:** correção do `agy --print=<prompt>`, captura de tokens reais em CLI, diagnóstico explícito do DataJud, redesenho de Processos/Prazos/DJEN, opção _"Ambos (WhatsApp + E-mail)"_ no Tradutor, filtros por etiqueta/arquivo no Acervo, 3 temas regionais permanentes (_Sol de Olinda_, _Manguebeat_, _Cordel & Xilogravura_) e blindagem P0 (RBAC + autonomia ancorada em orientações).
4. **v2.4 (`2.4.0-pilot.1` — Implementado — Triagem Guiada, Contratos Prontos, Pasta do Cliente e IA Local Calibrada):**
   - **Biblioteca de Contratos Prontos:** upload de contratos reais do escritório (`.pdf`/`.docx`/`.txt`/`.md` até 10 MB), resumo validado em linguagem simples ancorado nas cláusulas (a IA nunca inventa preços, e valores do contrato são autorizados no guardrail pós-IA) e geração de PDF preenchido com a qualificação do contratante (`CONTRATANTE` + cidade/data) preservando as regras originais.
   - **Roteiros de Triagem Prontos de Fábrica:** pacotes pré-curados (Previdenciário/INSS, Trabalhista, Família, Consumidor/Cível) divididos em 3 camadas naturais (_Abertura_, _Triagem do Caso_, _Dados para Contrato_), com matching por fronteira de palavra, opção de bloquear qualquer pergunta, adicionar novas e vincular o contrato da área.
   - **Movimentação no Painel de Triagem + Trava de 10s no Copiloto + Assinatura Realista:** avanço automático `Novo → Triagem`, preparo do contrato em 1 clique (`Triagem → Proposta`) indo ao Copiloto com anexo PDF pronto para conferência em 10s, e confirmação de assinatura (`Proposta → Fechado`) vinculando foto/scan recebido no WhatsApp ou E-mail, upload na hora, PDF digital (ex.: Gov.br) ou entrega em mãos no escritório.
   - **Pasta Local por Cliente + Checklist Essencial Extensível:** captura automática de fotos/PDFs recebidos no WhatsApp e E-mail em `NEWROME_DATA_DIR/client-files/`, checklist enxuto apenas com os 4 documentos essenciais por padrão + adição livre de documentos específicos como pendentes a qualquer momento + botão de 1 clique para cobrar apenas os pendentes no Copiloto (com restauração física dos binários no Backup Criptografado até 35 MB comprimidos, RBAC 4 níveis e Expurgo LGPD).
   - **IA Local Privada Calibrada (`Ollama` + `Qwen3 8B` em 1 clique):** conector nativo `/api/chat` (`think: false`, `keep_alive: "30m"`, JSON Schema), trava educativa de hardware (`>= 13.5 GB` RAM / `>= 8 GB` SSD no volume real do Ollama), mascaramento automático de PII caso `baseUrl` aponte para fora do loopback e guia offline Windows/Linux embutido no app.
5. **v2.5+ (Próximos ciclos):**
   - **Gerador enxuto de Minutas** (peças de referência + contexto do caso → exportação `.docx`).
   - **SaaS / VPS gerenciada para equipes** com acesso externo TLS/HTTPS.
   - **APIs de acoplamento** para os produtos satélites (_Jurisprudência Nacional_ e _Minutas Pro_).
   - **Temas Sazonais / Festivos (pós-testes de E-mail e WhatsApp):** liberar temas como _Frevo no Marco Zero_ (Carnaval), _São João do Interior_ e _Halloween_ **exclusivamente durante o período festivo correspondente**, acompanhados de um aviso amigável na interface comunicando a novidade para reforçar a percepção de evolução contínua do produto.
   - **Tom Regional Opcional — "Modo Arretado" (final do backlog):** camada opcional de micro-mensagens internas com tempero pernambucano, mantida separada da comunicação formal enviada aos clientes e planejada para depois da estabilização completa de E-mail e WhatsApp.
