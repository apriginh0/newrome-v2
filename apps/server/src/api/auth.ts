import crypto from "node:crypto";
import os from "node:os";

const DEFAULT_ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Returns true strictly for RFC1918 private IPv4 addresses (10/8, 172.16/12, 192.168/16).
 */
export function isPrivateIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

/**
 * Lists active RFC1918 IPv4 LAN addresses currently assigned to this machine.
 */
export function getLocalLanAddresses(
  interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces(),
): string[] {
  const result = new Set<string>();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.internal) continue;
      if (info.family === "IPv4" && isPrivateIpv4(info.address)) {
        result.add(info.address);
      }
    }
  }
  return Array.from(result).sort();
}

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

export function isAllowedHost(
  hostHeader: string | undefined,
  policy: SecurityPolicy,
  extraAllowedHosts?: ReadonlySet<string>,
): boolean {
  if (!hostHeader) {
    return false;
  }
  const hostname = extractHostname(hostHeader);
  return policy.allowedHosts.has(hostname) || Boolean(extraAllowedHosts?.has(hostname));
}

export function isExtensionOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) {
    return false;
  }
  try {
    const url = new URL(originHeader.trim());
    return (
      (url.protocol === "chrome-extension:" || url.protocol === "moz-extension:") &&
      url.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export function isAllowedOrigin(
  originHeader: string | undefined,
  policy: SecurityPolicy,
  extraAllowedHosts?: ReadonlySet<string>,
): boolean {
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
    const hostname = url.hostname.toLowerCase();
    return policy.allowedHosts.has(hostname) || Boolean(extraAllowedHosts?.has(hostname));
  } catch {
    return false;
  }
}

/**
 * Allows `chrome-extension://` and `moz-extension://` origins exclusively on the
 * Bearer-authenticated browser clipper endpoint (`/api/cases/clip`), keeping all
 * other routes strictly restricted to `allowedHosts` / `allowedOrigins`.
 */
export function isAllowedOriginForPath(
  originHeader: string | undefined,
  urlPath: string,
  policy: SecurityPolicy,
  extraAllowedHosts?: ReadonlySet<string>,
): boolean {
  if (isAllowedOrigin(originHeader, policy, extraAllowedHosts)) {
    return true;
  }
  return urlPath === "/api/cases/clip" && isExtensionOrigin(originHeader);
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

/**
 * Extracts WS authentication token strictly from headers (Authorization Bearer or
 * Sec-WebSocket-Protocol `newrome-token.<token>`). Query-string `?token=` is intentionally
 * unsupported to prevent secrets from leaking in HTTP access logs.
 */
export function extractWsToken(
  authHeader: string | undefined,
  protocolHeader: string | string[] | undefined,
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
  return null;
}

export class AuthRateLimiter {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly maxFailures = 20,
    private readonly windowMs = 60_000,
    private readonly nowFn: () => number = () => Date.now(),
  ) {}

  isBlocked(clientKey: string): boolean {
    const pruned = this.prune(clientKey);
    return pruned.length >= this.maxFailures;
  }

  recordFailure(clientKey: string): boolean {
    const pruned = this.prune(clientKey);
    pruned.push(this.nowFn());
    this.failures.set(clientKey, pruned);
    return pruned.length >= this.maxFailures;
  }

  reset(clientKey: string): void {
    this.failures.delete(clientKey);
  }

  private prune(clientKey: string): number[] {
    const cutoff = this.nowFn() - this.windowMs;
    const list = (this.failures.get(clientKey) ?? []).filter((ts) => ts > cutoff);
    if (list.length === 0) {
      this.failures.delete(clientKey);
    } else {
      this.failures.set(clientKey, list);
    }
    return list;
  }
}
