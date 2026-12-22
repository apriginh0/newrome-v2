import { convert } from "html-to-text";
import type { ContactFilterMode } from "@newrome/shared";

const AUTOMATED_SENDER_PREFIXES = [
  "noreply@",
  "no-reply@",
  "do-not-reply@",
  "donotreply@",
  "mailer-daemon@",
  "postmaster@",
  "bounces@",
  "notifications@",
];

export function extractEmailAddress(rawHeader: string | undefined | null): string | null {
  if (!rawHeader) {
    return null;
  }
  const trimmed = rawHeader.trim();
  if (!trimmed) {
    return null;
  }
  // If angle brackets are present, extract ONLY the LAST <...> address (RFC 5322 addr-spec)
  const angleMatch = /<([^<>]+)>\s*$/.exec(trimmed);
  const candidate = (angleMatch?.[1] ?? trimmed).trim().toLowerCase();
  if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(candidate)) {
    return candidate;
  }
  return null;
}

export function normalizeHeaderMap(
  headers: Headers | Map<string, unknown> | Record<string, unknown>,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (headers instanceof Map) {
    for (const [k, v] of headers.entries()) {
      result[k.toLowerCase()] = stringifyHeaderValue(v);
    }
    return result;
  }
  if (typeof (headers as Headers).forEach === "function" && headers instanceof Headers) {
    headers.forEach((v, k) => {
      result[k.toLowerCase()] = v;
    });
    return result;
  }
  for (const [k, v] of Object.entries(headers)) {
    result[k.toLowerCase()] = stringifyHeaderValue(v);
  }
  return result;
}

function stringifyHeaderValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(stringifyHeaderValue).join(", ");
  if (value && typeof value === "object" && "text" in value) {
    return String((value as { text: unknown }).text ?? "");
  }
  return value === null || value === undefined ? "" : String(value);
}

export function shouldIgnoreAutomatedEmail(
  rawHeaders: Map<string, unknown> | Record<string, unknown>,
  fromAddress: string | null,
): { ignore: boolean; reason?: string } {
  if (!fromAddress) {
    return { ignore: true, reason: "invalid_from_address" };
  }

  const lowerFrom = fromAddress.toLowerCase();
  if (AUTOMATED_SENDER_PREFIXES.some((prefix) => lowerFrom.startsWith(prefix))) {
    return { ignore: true, reason: "automated_sender_prefix" };
  }

  const headers = normalizeHeaderMap(rawHeaders);

  const autoSubmitted = headers["auto-submitted"]?.trim().toLowerCase();
  if (autoSubmitted && autoSubmitted !== "no") {
    return { ignore: true, reason: `auto_submitted:${autoSubmitted}` };
  }

  const precedence = headers["precedence"]?.trim().toLowerCase();
  if (precedence && ["bulk", "list", "junk", "auto_reply"].includes(precedence)) {
    return { ignore: true, reason: `precedence:${precedence}` };
  }

  if (headers["list-unsubscribe"]) {
    return { ignore: true, reason: "list_unsubscribe" };
  }

  if (headers["x-autoreply"] || headers["x-auto-response-suppress"]) {
    return { ignore: true, reason: "auto_reply_header" };
  }

  return { ignore: false };
}

const QUOTE_CUT_PATTERNS: RegExp[] = [
  /^Em\s+.+escreveu:\s*$/i,
  /^On\s+.+wrote:\s*$/i,
  /^-{2,}\s*(Original Message|Mensagem original|Forwarded message|Mensagem encaminhada)\s*-{2,}$/i,
  /^_{5,}\s*$/,
];

/**
 * Conservatively removes trailing quoted reply chains from email bodies so
 * multi-turn threads do not bloat AI prompts, FTS5 queries, or Inbox bubbles.
 * If stripping would leave an empty message, falls back to the original body.
 */
export function stripQuotedEmailReply(rawText: string): string {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return "";

  const lines = normalized.split("\n");
  let cutIndex = lines.length;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i]?.trim() ?? "";

    if (QUOTE_CUT_PATTERNS.some((pattern) => pattern.test(trimmed))) {
      cutIndex = i;
      break;
    }

    // Outlook header block: "De: ..." / "From: ..." followed by "Enviada em:" / "Sent:" / "Date:" / "Para:"
    if (/^(De|From):\s+.+/i.test(trimmed)) {
      const next = (lines[i + 1] ?? "").trim();
      const next2 = (lines[i + 2] ?? "").trim();
      if (
        /^(Enviada em|Enviado em|Data|Sent|Date|Para|To):/i.test(next) ||
        /^(Enviada em|Enviado em|Data|Sent|Date|Para|To):/i.test(next2)
      ) {
        cutIndex = i;
        break;
      }
    }
  }

  // Also trim trailing consecutive ">" quoted lines if there is non-quoted text before them
  let trimmedLines = lines.slice(0, cutIndex);
  while (trimmedLines.length > 0) {
    const last = trimmedLines[trimmedLines.length - 1]?.trim() ?? "";
    if (last === "" || last.startsWith(">")) {
      trimmedLines = trimmedLines.slice(0, -1);
    } else {
      break;
    }
  }

  const cleaned = trimmedLines.join("\n").trim();
  return cleaned.length > 0 ? cleaned : normalized;
}

export function extractPlainBody(parsed: { text?: string | null; html?: string | false | null }) {
  if (parsed.text && parsed.text.trim()) {
    return stripQuotedEmailReply(parsed.text);
  }
  if (typeof parsed.html === "string" && parsed.html.trim()) {
    const converted = convert(parsed.html, {
      wordwrap: false,
      selectors: [
        { selector: "a", options: { hideLinkHrefIfSameAsText: true } },
        { selector: "img", format: "skip" },
      ],
    }).trim();
    return stripQuotedEmailReply(converted);
  }
  return "";
}

export function isContactAllowed(
  address: string,
  mode: ContactFilterMode,
  blocklist: readonly string[],
  isRegisteredClient: boolean,
): boolean {
  const lower = address.trim().toLowerCase();
  const normalizedBlock = blocklist.map((b) => b.trim().toLowerCase()).filter(Boolean);
  if (normalizedBlock.includes(lower)) {
    return false;
  }
  if (mode === "registered_only") {
    return isRegisteredClient;
  }
  return true;
}
