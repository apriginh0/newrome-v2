import {
  isJidBroadcast,
  isJidGroup,
  isJidNewsletter,
  isJidStatusBroadcast,
  isLidUser,
  isPnUser,
  jidNormalizedUser,
} from "baileys";

export interface JidFilterConfig {
  ignoreGroups: boolean;
  ignoreBroadcasts: boolean;
  ignoreNewsletters: boolean;
}

export interface WhatsAppMessageKeyLike {
  remoteJid?: string | null;
  remoteJidAlt?: string | null;
  fromMe?: boolean | null;
  id?: string | null;
}

export interface ResolvedContact {
  jid: string;
  normalizedId: string;
  phoneNumber: string | null;
  isLid: boolean;
}

export function shouldIgnoreJid(jid: string | null | undefined, config: JidFilterConfig): boolean {
  if (!jid) return true;
  if (config.ignoreBroadcasts && (isJidStatusBroadcast(jid) || isJidBroadcast(jid))) {
    return true;
  }
  if (config.ignoreGroups && isJidGroup(jid)) {
    return true;
  }
  if (config.ignoreNewsletters && isJidNewsletter(jid)) {
    return true;
  }
  return false;
}

function extractDigits(jid: string): string | null {
  const userPart = jid.split("@")[0]?.split(":")[0];
  if (!userPart) return null;
  const digits = userPart.replace(/\D+/g, "");
  return digits.length >= 6 ? digits : null;
}

export function resolveContactIdentifier(key: WhatsAppMessageKeyLike): ResolvedContact | null {
  const rawPrimary = key.remoteJid?.trim();
  const rawAlt = key.remoteJidAlt?.trim();
  if (!rawPrimary) return null;

  const primary = jidNormalizedUser(rawPrimary);
  const alt = rawAlt ? jidNormalizedUser(rawAlt) : null;

  const primaryIsLid = isLidUser(primary);
  const altIsPn = alt ? isPnUser(alt) : false;

  if (primaryIsLid && alt && altIsPn) {
    const phoneNumber = extractDigits(alt);
    return {
      jid: primary,
      normalizedId: phoneNumber ?? alt,
      phoneNumber,
      isLid: true,
    };
  }

  if (isPnUser(primary)) {
    const phoneNumber = extractDigits(primary);
    return {
      jid: primary,
      normalizedId: phoneNumber ?? primary,
      phoneNumber,
      isLid: false,
    };
  }

  if (primaryIsLid) {
    return {
      jid: primary,
      normalizedId: primary,
      phoneNumber: alt ? extractDigits(alt) : null,
      isLid: true,
    };
  }

  return {
    jid: primary,
    normalizedId: extractDigits(primary) ?? primary,
    phoneNumber: extractDigits(primary),
    isLid: false,
  };
}

export function toWhatsappJid(phoneOrJid: string): string {
  const trimmed = phoneOrJid.trim();
  if (trimmed.includes("@")) {
    return jidNormalizedUser(trimmed);
  }
  const digits = trimmed.replace(/\D+/g, "");
  return `${digits}@s.whatsapp.net`;
}
