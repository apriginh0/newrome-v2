import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AIAuditSummary, ChannelState } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import { ensureSecureDir, ensureSecureFile } from "../paths.js";

export type LogLevel = "info" | "warn" | "error";
export type LogListener = (entry: LogEntry) => void;

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  scope: string;
  message: string;
  meta?: Record<string, unknown>;
}

export interface DiagnosticBundle {
  generatedAt: string;
  appVersion: string;
  runtime: {
    nodeVersion: string;
    platform: NodeJS.Platform;
    arch: string;
    osRelease: string;
    uptimeSeconds: number;
    memoryRssMb: number;
  };
  operation: {
    mode: string;
    panicPaused: boolean;
    storageBackend: string;
    storageSecure: boolean;
  };
  channels: Record<
    "email" | "whatsapp",
    {
      status: string;
      lastError: string | null;
      connectedAt: string | null;
      updatedAt: string;
    }
  >;
  counts: {
    clients: number;
    guidelines: number;
    templates: number;
    conversations: number;
    messages: number;
    pendingDrafts: number;
    outboundQueue: number;
    aiAuditLogs: number;
  };
  auditSummary?: AIAuditSummary;
  recentLogs: LogEntry[];
}

const SENSITIVE_KEY_PATTERN =
  /(api[_-]?key|password|passwd|secret|token|authorization|pin|cookie|private[_-]?key|credential)/i;

const SECRET_VALUE_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /newrome-token\.[A-Za-z0-9._~+/=-]+/gi,
  /\bsk-[A-Za-z0-9_-]{10,}\b/g,
  /\bAIza[A-Za-z0-9_-]{20,}\b/g,
  /\bghp_[A-Za-z0-9]{20,}\b/g,
  /\bxox[a-z]-[A-Za-z0-9-]{10,}\b/g,
];

export function redactString(input: string): string {
  let output = input;
  for (const pattern of SECRET_VALUE_PATTERNS) {
    output = output.replace(pattern, "[REDACTED]");
  }
  return output;
}

export function redactSensitiveValue(value: unknown, keyHint?: string, depth = 0): unknown {
  if (keyHint && SENSITIVE_KEY_PATTERN.test(keyHint)) {
    return "[REDACTED]";
  }
  if (depth > 6) {
    return "[TRUNCATED]";
  }
  if (typeof value === "string") {
    return redactString(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveValue(item, undefined, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactSensitiveValue(v, k, depth + 1);
    }
    return out;
  }
  return value;
}

export interface LogStoreOptions {
  filePath?: string | null;
  maxBytes?: number;
  maxFiles?: number;
  ringBufferSize?: number;
}

export class LogStore {
  private readonly filePath: string | null;
  private readonly maxBytes: number;
  private readonly maxFiles: number;
  private readonly ringBufferSize: number;
  private readonly buffer: LogEntry[] = [];
  private readonly listeners = new Set<LogListener>();

  constructor(options: LogStoreOptions = {}) {
    this.filePath = options.filePath ?? null;
    this.maxBytes = Math.max(1024, options.maxBytes ?? 5 * 1024 * 1024);
    this.maxFiles = Math.max(1, options.maxFiles ?? 3);
    this.ringBufferSize = Math.max(20, options.ringBufferSize ?? 200);

    if (this.filePath) {
      ensureSecureDir(path.dirname(this.filePath));
    }
  }

  log(level: LogLevel, scope: string, message: string, meta?: Record<string, unknown>): LogEntry {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      scope,
      message: redactString(message),
      ...(meta ? { meta: redactSensitiveValue(meta) as Record<string, unknown> } : {}),
    };

    this.buffer.push(entry);
    if (this.buffer.length > this.ringBufferSize) {
      this.buffer.shift();
    }

    if (this.filePath) {
      this.appendToFile(entry);
    }

    for (const listener of this.listeners) {
      try {
        listener(entry);
      } catch {
        // Never allow telemetry/log listeners to break runtime logging
      }
    }

    return entry;
  }

  onLog(listener: LogListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  info(scope: string, message: string, meta?: Record<string, unknown>): LogEntry {
    return this.log("info", scope, message, meta);
  }

  warn(scope: string, message: string, meta?: Record<string, unknown>): LogEntry {
    return this.log("warn", scope, message, meta);
  }

  error(scope: string, message: string, meta?: Record<string, unknown>): LogEntry {
    return this.log("error", scope, message, meta);
  }

  getRecent(limit = 100): LogEntry[] {
    const clamped = Math.max(1, Math.min(this.ringBufferSize, limit));
    return this.buffer.slice(-clamped).reverse();
  }

  buildDiagnosticBundle(params: {
    appVersion: string;
    db: DatabaseDriver;
    operationMode: string;
    panicPaused: boolean;
    storageBackend: string;
    storageSecure: boolean;
    channels: Record<"email" | "whatsapp", ChannelState>;
    auditSummary?: AIAuditSummary;
    recentLogsLimit?: number;
  }): DiagnosticBundle {
    const countOf = (table: string): number => {
      const row = params.db.get<{ cnt: number }>(`SELECT count(*) as cnt FROM ${table}`);
      return row?.cnt ?? 0;
    };

    const sanitizeChannel = (state: ChannelState) => ({
      status: state.status,
      lastError: state.lastError ? redactString(state.lastError) : null,
      connectedAt: state.connectedAt,
      updatedAt: state.updatedAt,
    });

    return {
      generatedAt: new Date().toISOString(),
      appVersion: params.appVersion,
      runtime: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        osRelease: os.release(),
        uptimeSeconds: Math.round(process.uptime()),
        memoryRssMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
      },
      operation: {
        mode: params.operationMode,
        panicPaused: params.panicPaused,
        storageBackend: params.storageBackend,
        storageSecure: params.storageSecure,
      },
      channels: {
        email: sanitizeChannel(params.channels.email),
        whatsapp: sanitizeChannel(params.channels.whatsapp),
      },
      counts: {
        clients: countOf("clients"),
        guidelines: countOf("guidelines"),
        templates: countOf("templates"),
        conversations: countOf("conversations"),
        messages: countOf("messages"),
        pendingDrafts: countOf("pending_drafts"),
        outboundQueue: countOf("outbound_queue"),
        aiAuditLogs: countOf("ai_audit_logs"),
      },
      ...(params.auditSummary ? { auditSummary: params.auditSummary } : {}),
      recentLogs: this.getRecent(params.recentLogsLimit ?? 100),
    };
  }

  private appendToFile(entry: LogEntry): void {
    if (!this.filePath) return;
    try {
      this.rotateIfNeeded();
      fs.appendFileSync(this.filePath, `${JSON.stringify(entry)}\n`, {
        encoding: "utf8",
        mode: 0o600,
      });
      ensureSecureFile(this.filePath);
    } catch {
      // Never crash app runtime due to diagnostic log file I/O
    }
  }

  private rotateIfNeeded(): void {
    if (!this.filePath || !fs.existsSync(this.filePath)) return;
    const stat = fs.statSync(this.filePath);
    if (stat.size < this.maxBytes) return;

    for (let idx = this.maxFiles; idx >= 1; idx--) {
      const target = `${this.filePath}.${idx}`;
      if (idx === this.maxFiles && fs.existsSync(target)) {
        fs.rmSync(target, { force: true });
      }
      const source = idx === 1 ? this.filePath : `${this.filePath}.${idx - 1}`;
      if (fs.existsSync(source)) {
        fs.renameSync(source, target);
        ensureSecureFile(target);
      }
    }
  }
}
