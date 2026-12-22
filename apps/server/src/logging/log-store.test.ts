import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { LogStore } from "./log-store.js";

describe("LogStore & Diagnostics", () => {
  it("redige segredos em mensagens e metadados aninhados", () => {
    const store = new LogStore();
    store.info("auth", "Falha com Bearer tok_super_secret_123 e sk-proj-abcdef1234567890", {
      apiKey: "sk-live-secret99999999",
      nested: {
        password: "my-app-password",
        remoteTriggerPin: "987654",
        safeField: "ok",
      },
    });

    const recent = store.getRecent(5);
    expect(recent).toHaveLength(1);
    const serialized = JSON.stringify(recent[0]);
    expect(serialized).not.toContain("tok_super_secret_123");
    expect(serialized).not.toContain("sk-proj-abcdef1234567890");
    expect(serialized).not.toContain("sk-live-secret99999999");
    expect(serialized).not.toContain("my-app-password");
    expect(serialized).not.toContain("987654");
    expect(serialized).toContain("[REDACTED]");
    expect(serialized).toContain("safeField");
  });

  it("rotaciona arquivo JSONL ao atingir maxBytes e mantém permissão 0600", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-log-test-"));
    const logFile = path.join(tmpDir, "logs", "newrome.log");
    try {
      const store = new LogStore({ filePath: logFile, maxBytes: 1024, maxFiles: 2 });
      for (let i = 0; i < 40; i++) {
        store.info("worker", `Evento de teste número ${i} ${"x".repeat(60)}`);
      }

      expect(fs.existsSync(logFile)).toBe(true);
      expect(fs.existsSync(`${logFile}.1`)).toBe(true);
      expect(fs.existsSync(`${logFile}.3`)).toBe(false);

      if (process.platform !== "win32") {
        const mode = fs.statSync(logFile).mode & 0o777;
        expect(mode).toBe(0o600);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("gera diagnostic bundle sanitizado sem qrDataUrl ou segredos", () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const store = new LogStore();
    store.warn("channel:email", "Auth failed with Bearer secret-abc-123");

    const now = new Date().toISOString();
    const bundle = store.buildDiagnosticBundle({
      appVersion: "2.0.0-alpha",
      db,
      operationMode: "copilot",
      panicPaused: false,
      storageBackend: "file_aes256_gcm",
      storageSecure: true,
      channels: {
        email: {
          channel: "email",
          status: "connected",
          lastError: null,
          connectedAt: now,
          updatedAt: now,
        },
        whatsapp: {
          channel: "whatsapp",
          status: "qr_required",
          lastError: null,
          qrDataUrl: "data:image/png;base64,SENSITIVE_QR",
          connectedAt: null,
          updatedAt: now,
        },
      },
    });

    const json = JSON.stringify(bundle);
    expect(json).not.toContain("secret-abc-123");
    expect(json).not.toContain("SENSITIVE_QR");
    expect(bundle.operation.mode).toBe("copilot");
    expect(bundle.counts.clients).toBe(0);
    expect(bundle.recentLogs).toHaveLength(1);
    db.close();
  });
});
