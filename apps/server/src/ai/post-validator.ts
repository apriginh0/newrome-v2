import type { Guideline } from "@newrome/shared";

export interface ReplyValidationResult {
  valid: boolean;
  violations: string[];
}

const URL_REGEX = /https?:\/\/[^\s)>,;"']+/gi;
const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/gi;
const PHONE_REGEX =
  /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,3}\)[\s.-]?|\b\d{2}[\s.-])\d{4,5}[\s.-]?\d{4}\b/g;

const FORBIDDEN_MARKERS = ["[IGNORAR]", "SYSTEM:", "PROMPT:", "INSTRUÇÃO DO SISTEMA:"];
const PII_PLACEHOLDERS = ["[CPF]", "[CNPJ]", "[PROCESSO_CNJ]", "[TELEFONE]", "[EMAIL]"];

function normalizeDigits(value: string): string {
  return value.replace(/\D+/g, "");
}

function normalizeUrl(url: string): string {
  return url.toLowerCase().replace(/[.,;!?]+$/, "");
}

export function validateReply(
  replyText: string,
  guidelines: readonly Guideline[],
  maxReplyChars = 1200,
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

  const corpus = guidelines
    .filter((g) => g.enabled)
    .map((g) => `${g.title}\n${g.question}\n${g.answer}`)
    .join("\n");

  const allowedUrls = new Set((corpus.match(URL_REGEX) ?? []).map(normalizeUrl));
  for (const url of trimmed.match(URL_REGEX) ?? []) {
    const normalized = normalizeUrl(url);
    if (!allowedUrls.has(normalized)) {
      violations.push(`unauthorized_url:${normalized}`);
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

  return {
    valid: violations.length === 0,
    violations,
  };
}
