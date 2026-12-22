import crypto from "node:crypto";

const DEFAULT_ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export interface SecurityPolicy {
  authToken: string;
  allowedHosts: Set<string>;
  allowedOrigins: Set<string>;
}

export function generateAuthToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function createSecurityPolicy(options?: {
  authToken?: string;
  allowedHosts?: string[];
  allowedOrigins?: string[];
}): SecurityPolicy {
  const token = options?.authToken ?? process.env["NEWROME_API_TOKEN"] ?? generateAuthToken();
  const hosts = new Set(DEFAULT_ALLOWED_HOSTS);
  for (const h of options?.allowedHosts ?? []) {
    hosts.add(h.toLowerCase().trim());
  }
  const extraHosts = process.env["NEWROME_ALLOWED_HOSTS"];
  if (extraHosts) {
    for (const h of extraHosts.split(",")) {
      const clean = h.toLowerCase().trim();
      if (clean) hosts.add(clean);
    }
  }

  const origins = new Set<string>();
  for (const o of options?.allowedOrigins ?? []) {
    origins.add(o.toLowerCase().trim());
  }
  const extraOrigins = process.env["NEWROME_ALLOWED_ORIGINS"];
  if (extraOrigins) {
    for (const o of extraOrigins.split(",")) {
      const clean = o.toLowerCase().trim();
      if (clean) origins.add(clean);
    }
  }

  return { authToken: token, allowedHosts: hosts, allowedOrigins: origins };
}

function extractHostname(hostHeader: string): string {
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith("[")) {
    const close = trimmed.indexOf("]");
    return close > 0 ? trimmed.slice(0, close + 1) : trimmed;
  }
  const colon = trimmed.indexOf(":");
  return colon > 0 ? trimmed.slice(0, colon) : trimmed;
}

export function isAllowedHost(hostHeader: string | undefined, policy: SecurityPolicy): boolean {
  if (!hostHeader) {
    return false;
  }
  const hostname = extractHostname(hostHeader);
  return policy.allowedHosts.has(hostname);
}

export function isAllowedOrigin(originHeader: string | undefined, policy: SecurityPolicy): boolean {
  if (!originHeader || originHeader === "null") {
    return originHeader === undefined;
  }
  const lower = originHeader.toLowerCase().trim();
  if (policy.allowedOrigins.has(lower)) {
    return true;
  }
  try {
    const url = new URL(originHeader);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return false;
    }
    return policy.allowedHosts.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function timingSafeTokenEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match?.[1]?.trim() || null;
}

export function extractWsToken(
  authHeader: string | undefined,
  protocolHeader: string | string[] | undefined,
  rawUrl: string | undefined,
): string | null {
  const bearer = extractBearerToken(authHeader);
  if (bearer) {
    return bearer;
  }
  const protoList = Array.isArray(protocolHeader)
    ? protocolHeader.join(",")
    : (protocolHeader ?? "");
  for (const part of protoList.split(",")) {
    const trimmed = part.trim();
    if (trimmed.startsWith("newrome-token.")) {
      return trimmed.slice("newrome-token.".length);
    }
  }
  if (rawUrl) {
    try {
      const url = new URL(rawUrl, "http://127.0.0.1");
      const tokenParam = url.searchParams.get("token");
      if (tokenParam) {
        return tokenParam;
      }
    } catch {
      return null;
    }
  }
  return null;
}
