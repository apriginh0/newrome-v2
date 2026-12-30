import type { IntakeQuestion, LeadQualification } from "@newrome/shared";
import { DEFAULT_ESSENTIAL_CHECKLIST } from "./client-file-vault.js";

export interface FactoryPlaybookSeed {
  slug: string;
  name: string;
  area: string;
  description: string;
  triggerKeywords: string[];
  essentialChecklist: string[];
  questions: IntakeQuestion[];
}

function makeOpeningQuestions(prefix: string): IntakeQuestion[] {
  return [
    {
      id: `${prefix}_open_1`,
      phase: "opening",
      prompt:
        "Me conte com suas palavras o que aconteceu e como você espera que o escritório ajude.",
      enabled: true,
      isCustom: false,
      order: 1,
    },
    {
      id: `${prefix}_open_2`,
      phase: "opening",
      prompt: "Esse atendimento é para você mesmo(a) ou você está buscando ajuda para um familiar?",
      enabled: true,
      isCustom: false,
      order: 2,
    },
    {
      id: `${prefix}_open_3`,
      phase: "opening",
      prompt: "Em qual cidade e estado você mora atualmente?",
      enabled: true,
      isCustom: false,
      order: 3,
    },
  ];
}

function makeQualificationQuestions(prefix: string): IntakeQuestion[] {
  return [
    {
      id: `${prefix}_qual_1`,
      phase: "qualification",
      prompt:
        "Para prepararmos seu contrato, informe o nome completo do titular (ou envie foto nítida do RG/CNH).",
      enabled: true,
      isCustom: false,
      order: 20,
    },
    {
      id: `${prefix}_qual_2`,
      phase: "qualification",
      prompt: "Informe nacionalidade, estado civil e profissão (ex.: agricultor(a), autônomo(a)).",
      enabled: true,
      isCustom: false,
      order: 21,
    },
    {
      id: `${prefix}_qual_3`,
      phase: "qualification",
      prompt: "Informe RG e CPF (se ainda não enviou foto do documento).",
      enabled: true,
      isCustom: false,
      order: 22,
    },
    {
      id: `${prefix}_qual_4`,
      phase: "qualification",
      prompt:
        "Informe o endereço completo com CEP (ou envie uma foto do comprovante de residência).",
      enabled: true,
      isCustom: false,
      order: 23,
    },
  ];
}

export const FACTORY_INTAKE_PLAYBOOKS: readonly FactoryPlaybookSeed[] = [
  {
    slug: "previdenciario-inss",
    name: "Direito Previdenciário (INSS)",
    area: "Previdenciário",
    description:
      "Triagem guiada para aposentadorias (rural/urbana), auxílio-doença/invalidez, salário-maternidade e BPC/LOAS.",
    triggerKeywords: [
      "inss",
      "aposentadoria",
      "aposentar",
      "rural",
      "auxilio",
      "auxílio",
      "doenca",
      "doença",
      "invalidez",
      "maternidade",
      "bpc",
      "loas",
      "beneficio",
      "benefício",
      "pensao",
      "pensão",
      "previdencia",
      "previdência",
    ],
    essentialChecklist: [...DEFAULT_ESSENTIAL_CHECKLIST],
    questions: [
      ...makeOpeningQuestions("prev"),
      {
        id: "prev_tri_1",
        phase: "triage",
        prompt:
          "Qual benefício você precisa buscar ou revisar (aposentadoria rural/urbana, auxílio-doença/invalidez, salário-maternidade, BPC/LOAS ou pensão)?",
        enabled: true,
        isCustom: false,
        order: 10,
      },
      {
        id: "prev_tri_2",
        phase: "triage",
        prompt:
          "Qual a idade da pessoa e como foi o trabalho principal (na roça/agricultura familiar, carteira assinada, autônomo/MEI ou sem contribuição)?",
        enabled: true,
        isCustom: false,
        order: 11,
      },
      {
        id: "prev_tri_3",
        phase: "triage",
        prompt:
          "Se for auxílio-doença/invalidez ou BPC: qual problema de saúde ou condição motiva o pedido e há laudos médicos recentes? Se for salário-maternidade: qual a data do parto ou mês da gestação?",
        enabled: true,
        isCustom: false,
        order: 12,
      },
      {
        id: "prev_tri_4",
        phase: "triage",
        prompt:
          "Você já deu entrada nesse pedido no INSS antes? Se sim, foi negado ou está parado em análise?",
        enabled: true,
        isCustom: false,
        order: 13,
      },
      ...makeQualificationQuestions("prev"),
    ],
  },
  {
    slug: "trabalhista",
    name: "Direito Trabalhista",
    area: "Trabalhista",
    description:
      "Triagem guiada para rescisão, verbas não pagas, vínculo sem carteira assinada, horas extras ou acidente de trabalho.",
    triggerKeywords: [
      "trabalhista",
      "demissao",
      "demissão",
      "demitido",
      "rescisao",
      "rescisão",
      "fgts",
      "carteira assinada",
      "hora extra",
      "horas extras",
      "salario atrasado",
      "salário atrasado",
      "patrao",
      "patrão",
      "verbas rescisorias",
      "verbas rescisórias",
      "sem registro",
      "justa causa",
    ],
    essentialChecklist: [...DEFAULT_ESSENTIAL_CHECKLIST],
    questions: [
      ...makeOpeningQuestions("trab"),
      {
        id: "trab_tri_1",
        phase: "triage",
        prompt: "Você ainda trabalha na empresa ou já saiu? Se saiu, há quanto tempo foi a saída?",
        enabled: true,
        isCustom: false,
        order: 10,
      },
      {
        id: "trab_tri_2",
        phase: "triage",
        prompt:
          "A carteira era assinada? Qual era a função, o tempo total de serviço e o salário aproximado?",
        enabled: true,
        isCustom: false,
        order: 11,
      },
      {
        id: "trab_tri_3",
        phase: "triage",
        prompt:
          "Qual foi o principal problema (verbas rescisórias, FGTS, horas extras, trabalho sem registro ou justa causa)? Possui conversas, contracheques ou testemunhas?",
        enabled: true,
        isCustom: false,
        order: 12,
      },
      ...makeQualificationQuestions("trab"),
    ],
  },
  {
    slug: "familia",
    name: "Direito de Família",
    area: "Família",
    description: "Triagem guiada para pensão alimentícia, guarda, visitas, divórcio ou inventário.",
    triggerKeywords: [
      "divorcio",
      "divórcio",
      "separacao",
      "separação",
      "pensao alimenticia",
      "pensão alimentícia",
      "alimentos",
      "guarda",
      "visitas",
      "inventario",
      "inventário",
      "heranca",
      "herança",
      "uniao estavel",
      "união estável",
    ],
    essentialChecklist: [...DEFAULT_ESSENTIAL_CHECKLIST],
    questions: [
      ...makeOpeningQuestions("fam"),
      {
        id: "fam_tri_1",
        phase: "triage",
        prompt:
          "O caso envolve divórcio, pensão alimentícia, guarda/visitas ou inventário/partilha?",
        enabled: true,
        isCustom: false,
        order: 10,
      },
      {
        id: "fam_tri_2",
        phase: "triage",
        prompt:
          "Existe acordo entre as partes ou será necessário entrar com ação judicial sem consenso?",
        enabled: true,
        isCustom: false,
        order: 11,
      },
      {
        id: "fam_tri_3",
        phase: "triage",
        prompt: "Há filhos menores de 18 anos ou bens a partilhar envolvidos?",
        enabled: true,
        isCustom: false,
        order: 12,
      },
      ...makeQualificationQuestions("fam"),
    ],
  },
  {
    slug: "consumidor-civel",
    name: "Consumidor e Cível",
    area: "Consumidor / Cível",
    description:
      "Triagem guiada para cobranças indevidas, negativação, bancos, planos de saúde, energia/água ou contratos.",
    triggerKeywords: [
      "consumidor",
      "spc",
      "serasa",
      "negativado",
      "nome sujo",
      "cobranca indevida",
      "cobrança indevida",
      "desconto indevido",
      "emprestimo consignado",
      "empréstimo consignado",
      "consignado",
      "plano de saude",
      "plano de saúde",
      "golpe",
      "indenizacao",
      "indenização",
    ],
    essentialChecklist: [...DEFAULT_ESSENTIAL_CHECKLIST],
    questions: [
      ...makeOpeningQuestions("cons"),
      {
        id: "cons_tri_1",
        phase: "triage",
        prompt: "Qual empresa, banco ou pessoa causou o problema e quando isso aconteceu?",
        enabled: true,
        isCustom: false,
        order: 10,
      },
      {
        id: "cons_tri_2",
        phase: "triage",
        prompt:
          "Houve desconto/prejuízo financeiro, corte de serviço ou negativação no SPC/Serasa?",
        enabled: true,
        isCustom: false,
        order: 11,
      },
      {
        id: "cons_tri_3",
        phase: "triage",
        prompt:
          "Você possui prints, boletos, faturas, extratos ou números de protocolo de reclamação?",
        enabled: true,
        isCustom: false,
        order: 12,
      },
      ...makeQualificationQuestions("cons"),
    ],
  },
];

const PT_MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export function formatPortugueseLongDate(date = new Date()): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = PT_MONTHS[date.getMonth()] ?? "janeiro";
  const year = date.getFullYear();
  return `${day} de ${month} de ${year}`;
}

export function formatContratanteLine(
  qualification: LeadQualification,
  fallbackName: string,
): string {
  const name = (qualification.fullName?.trim() || fallbackName).toUpperCase();
  const parts: string[] = [name];
  if (qualification.nationality?.trim()) parts.push(qualification.nationality.trim().toLowerCase());
  else parts.push("brasileiro(a)");
  if (qualification.maritalStatus?.trim())
    parts.push(qualification.maritalStatus.trim().toLowerCase());
  if (qualification.profession?.trim()) parts.push(qualification.profession.trim().toLowerCase());
  if (qualification.rg?.trim()) parts.push(`portador(a) do RG nº ${qualification.rg.trim()}`);
  if (qualification.cpf?.trim())
    parts.push(`inscrito(a) no CPF sob o nº ${qualification.cpf.trim()}`);
  if (qualification.address?.trim()) {
    parts.push(`residente e domiciliado(a) em ${qualification.address.trim()}`);
  } else if (qualification.cityState?.trim()) {
    parts.push(`residente em ${qualification.cityState.trim()}`);
  }
  return `${parts.join(", ")}.`;
}

export function fillContractTemplateText(input: {
  templateText: string;
  qualification: LeadQualification;
  fallbackName: string;
  officeCity?: string;
  now?: Date;
}): string {
  const now = input.now ?? new Date();
  const contratante = formatContratanteLine(input.qualification, input.fallbackName);
  const longDate = formatPortugueseLongDate(now);
  const city = input.officeCity?.trim() || input.qualification.cityState?.trim() || "Local";

  let text = input.templateText;

  // Replace explicit placeholders if present
  const replacements: Record<string, string> = {
    "{{contratante}}": contratante,
    "{{nome}}": input.qualification.fullName?.trim() || input.fallbackName,
    "{{nacionalidade}}": input.qualification.nationality?.trim() || "brasileiro(a)",
    "{{estado_civil}}": input.qualification.maritalStatus?.trim() || "",
    "{{profissao}}": input.qualification.profession?.trim() || "",
    "{{rg}}": input.qualification.rg?.trim() || "",
    "{{cpf}}": input.qualification.cpf?.trim() || "",
    "{{endereco}}": input.qualification.address?.trim() || "",
    "{{data_extenso}}": longDate,
    "{{cidade}}": city,
  };

  let hadExplicitPlaceholder = false;
  for (const [token, value] of Object.entries(replacements)) {
    if (text.includes(token)) {
      hadExplicitPlaceholder = true;
      text = text.split(token).join(value);
    }
  }

  // Also fill blank underline blocks after `CONTRATANTE:` (like the real PDF sent by the user!)
  if (!hadExplicitPlaceholder && /CONTRATANTE:\s*\n(?:\s*_{5,}\s*\n?)+/i.test(text)) {
    text = text.replace(
      /CONTRATANTE:\s*\n(?:\s*_{5,}\s*\n?)+/i,
      `CONTRATANTE:\n${contratante}\n\n`,
    );
  } else if (!hadExplicitPlaceholder && !text.includes(contratante)) {
    text = `CONTRATANTE:\n${contratante}\n\n${text}`;
  }

  // Fill blank date lines such as `Floresta/PE, _____, de __________________, de 2026.`
  text = text.replace(
    /([A-Za-zÀ-ÿ\s]+\/[A-Z]{2}),\s*_{2,},\s*de\s*_{3,},\s*de\s*\d{4}\.?/g,
    `$1, ${longDate}.`,
  );

  return text;
}
