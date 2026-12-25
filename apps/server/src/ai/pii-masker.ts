export interface PiiMaskResult {
  maskedText: string;
  replacementsCount: number;
  kinds: string[];
}

const CNJ_REGEX = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g;
// 20-digit unformatted CNJ: NNNNNNN DD YYYY J TR OOOO (valid year 19xx/20xx and justice branch 1..9)
const CNJ_COMPACT_REGEX = /\b\d{9}(?:19|20)\d{2}[1-9]\d{6}\b/g;
// Official RFB CNPJ formatted pattern supporting both classic numeric & 2026+ alphanumeric CNPJs (IN RFB 2.229/2024)
const CNPJ_FORMATTED_REGEX =
  /\b[A-Za-z0-9]{2}\.[A-Za-z0-9]{3}\.[A-Za-z0-9]{3}\/[A-Za-z0-9]{4}-\d{2}\b/g;
const CNPJ_COMPACT_REGEX = /\b[A-Za-z0-9]{12}\d{2}\b/g;
const CPF_FORMATTED_REGEX = /\b\d{3}[\s.]\d{3}[\s.]\d{3}[\s-]\d{2}\b/g;
const ELEVEN_DIGITS_REGEX = /\b\d{11}\b/g;
const PHONE_REGEX =
  /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,3}\)[\s.-]?|\b\d{2}[\s.-])\d{4,5}[\s.-]?\d{4}\b/g;
// Unformatted Brazilian mobile/landline with valid real BR DDD (10-13 digits) or 9-digit mobile (9xxxx-xxxx)
const COMPACT_BR_PHONE_REGEX =
  /(?:\+55\d{10,11}|\b55(?:1[1-9]|2[12478]|3[1-578]|4[1-9]|5[13-5]|6[1-9]|7[13-579]|8[1-9]|9[1-9])[2-9]\d{7,8}\b|\b(?:1[1-9]|2[12478]|3[1-578]|4[1-9]|5[13-5]|6[1-9]|7[13-579]|8[1-9]|9[1-9])9\d{8}\b|\b9\d{4}[\s.-]?\d{4}\b)/g;
const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;

/**
 * Validates both classic numeric CNPJs and 2026+ alphanumeric CNPJs using the official
 * Receita Federal Modulo-11 algorithm (`charCode - 48`).
 */
export function isValidCnpj(raw: string): boolean {
  const clean = raw.replace(/[.\-/]/g, "").toUpperCase();
  if (!/^[0-9A-Z]{12}\d{2}$/.test(clean)) return false;
  if (/^([0-9A-Z])\1{13}$/.test(clean)) return false;

  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum1 = 0;
  for (let i = 0; i < 12; i++) {
    sum1 += (clean.charCodeAt(i) - 48) * weights1[i]!;
  }
  const rem1 = sum1 % 11;
  const check1 = rem1 < 2 ? 0 : 11 - rem1;
  if (check1 !== Number(clean[12])) return false;

  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum2 = 0;
  for (let i = 0; i < 13; i++) {
    sum2 += (clean.charCodeAt(i) - 48) * weights2[i]!;
  }
  const rem2 = sum2 % 11;
  const check2 = rem2 < 2 ? 0 : 11 - rem2;
  return check2 === Number(clean[13]);
}

export function isValidCpfDigits(digits: string): boolean {
  if (!/^\d{11}$/.test(digits)) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum1 = 0;
  for (let i = 0; i < 9; i++) {
    sum1 += Number(digits[i]) * (10 - i);
  }
  const rem1 = (sum1 * 10) % 11;
  const check1 = rem1 === 10 ? 0 : rem1;
  if (check1 !== Number(digits[9])) return false;

  let sum2 = 0;
  for (let i = 0; i < 10; i++) {
    sum2 += Number(digits[i]) * (11 - i);
  }
  const rem2 = (sum2 * 10) % 11;
  const check2 = rem2 === 10 ? 0 : rem2;
  return check2 === Number(digits[10]);
}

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
  replace(CNJ_COMPACT_REGEX, "[PROCESSO_CNJ]", "cnj");
  replace(CNPJ_FORMATTED_REGEX, "[CNPJ]", "cnpj");
  replace(CPF_FORMATTED_REGEX, "[CPF]", "cpf");
  replace(EMAIL_REGEX, "[EMAIL]", "email");

  // Unformatted 14-char numeric or alphanumeric CNPJs verified by official RFB Modulo-11 checksum
  maskedText = maskedText.replace(CNPJ_COMPACT_REGEX, (match) => {
    if (isValidCnpj(match)) {
      replacementsCount += 1;
      kinds.add("cnpj");
      return "[CNPJ]";
    }
    return match;
  });

  // Unformatted 11-digit Brazilian CPFs verified by checksum BEFORE generic 11-digit phones
  maskedText = maskedText.replace(ELEVEN_DIGITS_REGEX, (match) => {
    if (isValidCpfDigits(match)) {
      replacementsCount += 1;
      kinds.add("cpf");
      return "[CPF]";
    }
    return match;
  });

  replace(PHONE_REGEX, "[TELEFONE]", "phone");
  replace(COMPACT_BR_PHONE_REGEX, "[TELEFONE]", "phone");

  return {
    maskedText,
    replacementsCount,
    kinds: Array.from(kinds),
  };
}
