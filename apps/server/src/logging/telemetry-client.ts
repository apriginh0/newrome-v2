import { nanoid } from "nanoid";
import { maskPii } from "../ai/pii-masker.js";
import type { DatabaseDriver } from "../db/driver.js";
import { redactString, type LogEntry } from "./log-store.js";

export type TelemetryEventType = "error" | "heartbeat" | "diagnostic";

export interface TelemetryHeartbeatPayload {
  mode: string;
  panicPaused: boolean;
  whatsappStatus: string;
  emailStatus: string;
  aiProvider: string;
  storageSecure: boolean;
  uptimeSeconds: number;
  memoryRssMb: number;
  nodeVersion: string;
  arch: string;
  teamMode?: boolean;
  usersCount?: number;
  lanEnabled?: boolean;
}

export interface TelemetryEvent {
  installId: string;
  appVersion: string;
  os: string;
  eventType: TelemetryEventType;
  module?: string;
  errorCode?: string;
  message?: string;
  payload?: TelemetryHeartbeatPayload;
}

export interface TelemetryEndpointConfig {
  endpointUrl: string | null;
  ingestToken: string | null;
}

export interface TelemetryClientOptions {
  endpointUrl?: string;
  ingestToken?: string;
  resolveConfig?: () => TelemetryEndpointConfig;
  appVersion: string;
  db: DatabaseDriver;
  fetchFn?: typeof fetch;
  isEnabled?: () => boolean;
  dedupWindowMs?: number;
  heartbeatIntervalMs?: number;
}

// Optional build-time defaults injected by esbuild in bundle.mjs (never ADMIN_TOKEN)
declare const __BUILD_TELEMETRY_URL__: string | undefined;
declare const __BUILD_TELEMETRY_INGEST_TOKEN__: string | undefined;

export function getBuildTelemetryDefaults(): TelemetryEndpointConfig {
  const url = typeof __BUILD_TELEMETRY_URL__ === "string" ? __BUILD_TELEMETRY_URL__.trim() : "";
  const token =
    typeof __BUILD_TELEMETRY_INGEST_TOKEN__ === "string"
      ? __BUILD_TELEMETRY_INGEST_TOKEN__.trim()
      : "";
  return {
    endpointUrl: url && /^https?:\/\//i.test(url) ? url : null,
    ingestToken: token || null,
  };
}

const INSTALL_ID_CONFIG_KEY = "telemetry.install_id";
const DEFAULT_DEDUP_WINDOW_MS = 60_000;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 24 * 3_600_000;

function sanitizeMessage(raw: string): string {
  return maskPii(redactString(raw)).maskedText.slice(0, 300);
}

/**
 * Privacy-by-whitelist telemetry reporter for pilot diagnostics.
 * Disabled completely (zero network calls) when `endpointUrl` is not configured.
 */
export class TelemetryClient {
  private readonly staticUrl: string | null;
  private readonly staticToken: string | null;
  private readonly resolveConfigFn?: () => TelemetryEndpointConfig;
  private readonly appVersion: string;
  private readonly installId: string;
  private readonly fetchFn: typeof fetch;
  private readonly isEnabledFn: () => boolean;
  private readonly dedupWindowMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly recentErrorKeys = new Map<string, number>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private bootHeartbeatTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: TelemetryClientOptions) {
    const trimmedUrl = options.endpointUrl?.trim() ?? "";
    const trimmedToken = options.ingestToken?.trim() ?? "";
    this.staticUrl = trimmedUrl && /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : null;
    this.staticToken = trimmedToken || null;
    this.resolveConfigFn = options.resolveConfig;
    this.appVersion = options.appVersion;
    this.fetchFn = options.fetchFn ?? fetch;
    this.isEnabledFn = options.isEnabled ?? (() => true);
    this.dedupWindowMs = options.dedupWindowMs ?? DEFAULT_DEDUP_WINDOW_MS;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
    this.installId = this.getOrCreateInstallId(options.db);
  }

  private getActiveEndpoint(): TelemetryEndpointConfig {
    if (this.resolveConfigFn) {
      const dynamic = this.resolveConfigFn();
      const url = dynamic.endpointUrl?.trim() ?? "";
      const token = dynamic.ingestToken?.trim() ?? "";
      if (url && /^https?:\/\//i.test(url) && token) {
        return { endpointUrl: url, ingestToken: token };
      }
    }
    return { endpointUrl: this.staticUrl, ingestToken: this.staticToken };
  }

  get enabled(): boolean {
    const ep = this.getActiveEndpoint();
    return ep.endpointUrl !== null && ep.ingestToken !== null && this.isEnabledFn();
  }

  get configured(): boolean {
    const ep = this.getActiveEndpoint();
    return ep.endpointUrl !== null && ep.ingestToken !== null;
  }

  getInstallId(): string {
    return this.installId;
  }

  private getOrCreateInstallId(db: DatabaseDriver): string {
    const existing = db.get<{ value_json: string }>(
      "SELECT value_json FROM configs WHERE key = ?",
      INSTALL_ID_CONFIG_KEY,
    );
    if (existing?.value_json) {
      try {
        const parsed = JSON.parse(existing.value_json) as unknown;
        if (typeof parsed === "string" && parsed) return parsed;
      } catch {
        return existing.value_json;
      }
    }
    const created = `inst_${nanoid(16)}`;
    db.run(
      `INSERT INTO configs (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO NOTHING`,
      INSTALL_ID_CONFIG_KEY,
      JSON.stringify(created),
      new Date().toISOString(),
    );
    const stored = db.get<{ value_json: string }>(
      "SELECT value_json FROM configs WHERE key = ?",
      INSTALL_ID_CONFIG_KEY,
    );
    if (stored?.value_json) {
      try {
        const parsed = JSON.parse(stored.value_json) as unknown;
        if (typeof parsed === "string" && parsed) return parsed;
      } catch {
        return stored.value_json;
      }
    }
    return created;
  }

  handleLogEntry(entry: LogEntry): void {
    if (!this.enabled || entry.level !== "error") return;
    const sanitized = sanitizeMessage(entry.message);
    const dedupKey = `${entry.scope}:${sanitized}`;
    const now = Date.now();
    const lastSent = this.recentErrorKeys.get(dedupKey);
    if (lastSent !== undefined && now - lastSent < this.dedupWindowMs) {
      return;
    }
    this.recentErrorKeys.set(dedupKey, now);
    if (this.recentErrorKeys.size > 200) {
      const oldestKey = this.recentErrorKeys.keys().next().value;
      if (oldestKey) this.recentErrorKeys.delete(oldestKey);
    }

    const errorCode =
      typeof entry.meta?.["code"] === "string" ? entry.meta["code"].slice(0, 64) : undefined;

    void this.send({
      installId: this.installId,
      appVersion: this.appVersion,
      os: process.platform,
      eventType: "error",
      module: entry.scope.slice(0, 64),
      ...(errorCode ? { errorCode } : {}),
      message: sanitized,
    });
  }

  startHeartbeat(getSnapshot: () => TelemetryHeartbeatPayload, bootDelayMs = 60_000): void {
    this.stop();

    const emit = () => {
      if (!this.enabled) return;
      void this.send({
        installId: this.installId,
        appVersion: this.appVersion,
        os: process.platform,
        eventType: "heartbeat",
        module: "runtime",
        payload: getSnapshot(),
      });
    };

    this.bootHeartbeatTimer = setTimeout(emit, bootDelayMs);
    this.bootHeartbeatTimer.unref?.();
    this.heartbeatTimer = setInterval(emit, this.heartbeatIntervalMs);
    this.heartbeatTimer.unref?.();
  }

  async sendTestPulse(payload: TelemetryHeartbeatPayload): Promise<boolean> {
    const ep = this.getActiveEndpoint();
    if (!ep.endpointUrl || !ep.ingestToken) return false;
    return this.postToEndpoint(ep.endpointUrl, ep.ingestToken, {
      installId: this.installId,
      appVersion: this.appVersion,
      os: process.platform,
      eventType: "diagnostic",
      module: "telemetry-test",
      message: "Manual pilot telemetry connectivity test",
      payload,
    });
  }

  stop(): void {
    if (this.bootHeartbeatTimer) {
      clearTimeout(this.bootHeartbeatTimer);
      this.bootHeartbeatTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  async send(event: TelemetryEvent): Promise<boolean> {
    if (!this.enabled) return false;
    const ep = this.getActiveEndpoint();
    if (!ep.endpointUrl || !ep.ingestToken) return false;
    return this.postToEndpoint(ep.endpointUrl, ep.ingestToken, event);
  }

  private async postToEndpoint(
    endpointUrl: string,
    ingestToken: string,
    event: TelemetryEvent,
  ): Promise<boolean> {
    try {
      const response = await this.fetchFn(endpointUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ingestToken}`,
        },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    } catch {
      // Telemetry failures must never impact the user's app workflow
      return false;
    }
  }
}
