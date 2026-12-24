export function formatContactAddress(address: string, channel: "email" | "whatsapp"): string {
  if (channel === "email") {
    return address;
  }
  const clean = address.replace(/@(s\.whatsapp\.net|lid|c\.us)$/i, "").replace(/:\d+$/, "");
  const digits = clean.replace(/\D+/g, "");
  if (digits.length === 13 && digits.startsWith("55")) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 12 && digits.startsWith("55")) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  if (digits.length >= 8) {
    return `+${digits}`;
  }
  return clean || address;
}

export function formatMessageTime(iso: string, locale = "pt-BR"): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  try {
    if (sameDay) {
      return date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
    }
    return date.toLocaleString(locale, {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso.slice(11, 16);
  }
}

export function formatRelativeTime(iso: string, lang: string): string {
  if (!iso) return "";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  const isEn = lang.toLowerCase().startsWith("en");
  if (diffMin < 1) return isEn ? "now" : "agora";
  if (diffMin < 60) return `${diffMin}m`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d`;
  return new Date(ts).toLocaleDateString(isEn ? "en-US" : "pt-BR", {
    day: "2-digit",
    month: "2-digit",
  });
}

/**
 * Extracts a timezone-neutral civil date key (`YYYY-MM-DD`) without shifting
 * across UTC boundaries (critical for legal deadlines in negative UTC offsets like Brazil UTC-3).
 */
export function extractCivilDateKey(raw: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  return match?.[1] ?? null;
}

export function getLocalTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatCivilDate(raw: string, locale = "pt-BR"): string {
  const key = extractCivilDateKey(raw);
  if (!key) return raw;
  const [yStr, mStr, dStr] = key.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (!year || !month || !day) return key;
  const localNoon = new Date(year, month - 1, day, 12, 0, 0);
  try {
    return localNoon.toLocaleDateString(locale.startsWith("en") ? "en-US" : "pt-BR");
  } catch {
    return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
  }
}

export function isCivilDateOverdue(raw: string, now = new Date()): boolean {
  const key = extractCivilDateKey(raw);
  if (!key) return false;
  return key < getLocalTodayDateKey(now);
}

export function extractTemplateVariables(subject: string, body: string): string[] {
  const regex = /\{([A-Z0-9_]+)\}/g;
  const found = new Set<string>();
  const combined = `${subject}\n${body}`;
  let match: RegExpExecArray | null = regex.exec(combined);
  while (match !== null) {
    const key = match[1];
    if (key && key !== "CLIENTE") {
      found.add(key);
    }
    match = regex.exec(combined);
  }
  return Array.from(found);
}
