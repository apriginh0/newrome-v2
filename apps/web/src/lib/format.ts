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
