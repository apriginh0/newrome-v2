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

export function extractPlainBody(parsed: { text?: string | null; html?: string | false | null }) {
  if (parsed.text && parsed.text.trim()) {
    return parsed.text.trim();
  }
  if (typeof parsed.html === "string" && parsed.html.trim()) {
    return convert(parsed.html, {
      wordwrap: false,
      selectors: [
        { selector: "a", options: { hideLinkHrefIfSameAsText: true } },
        { selector: "img", format: "skip" },
      ],
    }).trim();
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
