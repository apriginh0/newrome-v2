export interface PiiMaskResult {
  maskedText: string;
  replacementsCount: number;
  kinds: string[];
}

const CNJ_REGEX = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g;
const CNPJ_REGEX = /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g;
const CPF_REGEX = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g;
const PHONE_REGEX =
  /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,3}\)[\s.-]?|\b\d{2}[\s.-])\d{4,5}[\s.-]?\d{4}\b/g;
const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;

export function maskPii(text: string): PiiMaskResult {
  let maskedText = text;
  let replacementsCount = 0;
  const kinds = new Set<string>();

  const replace = (regex: RegExp, token: string, kind: string) => {
    maskedText = maskedText.replace(regex, () => {
      replacementsCount += 1;
      kinds.add(kind);
      return token;
    });
  };

  // Order matters: more specific legal/tax identifiers first
  replace(CNJ_REGEX, "[PROCESSO_CNJ]", "cnj");
  replace(CNPJ_REGEX, "[CNPJ]", "cnpj");
  replace(CPF_REGEX, "[CPF]", "cpf");
  replace(EMAIL_REGEX, "[EMAIL]", "email");
  replace(PHONE_REGEX, "[TELEFONE]", "phone");

  return {
    maskedText,
    replacementsCount,
    kinds: Array.from(kinds),
  };
}
