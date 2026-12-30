import type { Guideline } from "@newrome/shared";

export interface ReplyValidationResult {
  valid: boolean;
  violations: string[];
}

const URL_REGEX = /https?:\/\/[^\s)>,;"']+/gi;
// Bare domains / link shorteners without http(s):// (e.g. www.site.com, bit.ly/abc, wa.me/55...)
const BARE_DOMAIN_REGEX =
  /(?<![@\w/])(?:www\.[a-z0-9-]+(?:\.[a-z]{2,})+|(?:bit\.ly|tinyurl\.com|t\.co|wa\.me|t\.me|goo\.gl|encurtador\.com\.br)\/[^\s)>,;"']+|[a-z0-9-]+\.(?:com\.br|adv\.br|jus\.br|gov\.br|org\.br|com|net|org)(?:\/[^\s)>,;"']*)?)/gi;
const CURRENCY_REGEX = /R\$\s?\d[\d.,]*/gi;
const DATE_REGEX = /\b(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|1[0-2])(?:\/\d{2,4})?\b/g;
const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/gi;
const PHONE_REGEX =
  /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,3}\)[\s.-]?|\b\d{2}[\s.-])\d{4,5}[\s.-]?\d{4}\b/g;

const FORBIDDEN_MARKERS = ["[IGNORAR]", "SYSTEM:", "PROMPT:", "INSTRUÇÃO DO SISTEMA:"];
const PII_PLACEHOLDERS = ["[CPF]", "[CNPJ]", "[PROCESSO_CNJ]", "[TELEFONE]", "[EMAIL]"];

function normalizeDigits(value: string): string {
  return value.replace(/\D+/g, "");
}

function normalizeUrl(url: string): string {
  return url
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[.,;!?/]+$/, "");
}

function normalizeCurrency(value: string): string {
  return value.toLowerCase().replace(/\s+/g, "");
}

export function validateReply(
  replyText: string,
  guidelines: readonly Guideline[],
  maxReplyChars = 1200,
  extraAuthorizedCorpus?: string | null,
): ReplyValidationResult {
  const violations: string[] = [];
  const trimmed = replyText.trim();

  if (!trimmed) {
    violations.push("empty_reply");
    return { valid: false, violations };
  }

  if (trimmed.length > maxReplyChars) {
    violations.push(`reply_too_long:${trimmed.length}>${maxReplyChars}`);
  }

  const upperReply = trimmed.toUpperCase();
  for (const marker of FORBIDDEN_MARKERS) {
    if (upperReply.includes(marker.toUpperCase())) {
      violations.push(`forbidden_marker:${marker}`);
    }
  }
  for (const placeholder of PII_PLACEHOLDERS) {
    if (upperReply.includes(placeholder)) {
      violations.push(`leaked_pii_placeholder:${placeholder}`);
    }
  }

  const guidelineCorpus = guidelines
    .filter((g) => g.enabled)
    .map((g) => `${g.title}\n${g.question}\n${g.answer}`)
    .join("\n");
  const corpus = extraAuthorizedCorpus?.trim()
    ? `${guidelineCorpus}\n${extraAuthorizedCorpus.trim()}`
    : guidelineCorpus;

  const allowedUrls = new Set([
    ...(corpus.match(URL_REGEX) ?? []).map(normalizeUrl),
    ...(corpus.match(BARE_DOMAIN_REGEX) ?? []).map(normalizeUrl),
  ]);
  for (const url of trimmed.match(URL_REGEX) ?? []) {
    const normalized = normalizeUrl(url);
    if (!allowedUrls.has(normalized)) {
      violations.push(`unauthorized_url:${normalized}`);
    }
  }

  // Strip emails & full http URLs before checking bare domains so emails don't double-trigger
  const withoutEmailsAndUrls = trimmed.replace(EMAIL_REGEX, " ").replace(URL_REGEX, " ");
  for (const domain of withoutEmailsAndUrls.match(BARE_DOMAIN_REGEX) ?? []) {
    const normalized = normalizeUrl(domain);
    if (!allowedUrls.has(normalized)) {
      violations.push(`unauthorized_domain:${normalized}`);
    }
  }

  const allowedEmails = new Set((corpus.match(EMAIL_REGEX) ?? []).map((e) => e.toLowerCase()));
  for (const email of trimmed.match(EMAIL_REGEX) ?? []) {
    const lower = email.toLowerCase();
    if (!allowedEmails.has(lower)) {
      violations.push(`unauthorized_email:${lower}`);
    }
  }

  const allowedPhones = new Set((corpus.match(PHONE_REGEX) ?? []).map(normalizeDigits));
  const corpusDigits = normalizeDigits(corpus);
  for (const phone of trimmed.match(PHONE_REGEX) ?? []) {
    const digits = normalizeDigits(phone);
    if (digits.length >= 8 && !allowedPhones.has(digits) && !corpusDigits.includes(digits)) {
      violations.push(`unauthorized_phone:${digits}`);
    }
  }

  // P1 #2: Flag invented monetary values (R$) and calendar dates (DD/MM[/YYYY]) absent from guidelines
  const allowedCurrency = new Set((corpus.match(CURRENCY_REGEX) ?? []).map(normalizeCurrency));
  for (const amount of trimmed.match(CURRENCY_REGEX) ?? []) {
    const norm = normalizeCurrency(amount);
    if (!allowedCurrency.has(norm)) {
      violations.push(`unauthorized_amount:${norm}`);
    }
  }

  const allowedDates = new Set(corpus.match(DATE_REGEX) ?? []);
  for (const dateStr of trimmed.match(DATE_REGEX) ?? []) {
    if (!allowedDates.has(dateStr)) {
      violations.push(`unauthorized_date:${dateStr}`);
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}
