import { describe, expect, it, vi } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { LogStore } from "./log-store.js";
import { TelemetryClient } from "./telemetry-client.js";

function setupDb() {
  const db = new NodeSqliteDriver(":memory:");
  runMigrations(db);
  return db;
}

describe("TelemetryClient", () => {
  it("fica completamente desligado quando NEWROME_TELEMETRY_URL não está configurada", async () => {
    const db = setupDb();
    const fetchFn = vi.fn();
    const client = new TelemetryClient({
      endpointUrl: undefined,
      ingestToken: undefined,
      appVersion: "2.2.3",
      db,
      fetchFn,
    });

    expect(client.enabled).toBe(false);
    const sent = await client.send({
      installId: client.getInstallId(),
      appVersion: "2.2.3",
      os: "linux",
      eventType: "heartbeat",
    });
    expect(sent).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
    db.close();
  });

  it("sanitiza PII/segredos em erros e deduplica repetições rápidas", async () => {
    const db = setupDb();
    const fetchFn = vi.fn().mockResolvedValue({ ok: true });
    const logStore = new LogStore();
    const client = new TelemetryClient({
      endpointUrl: "https://newrome-telemetry.example.workers.dev/v1/telemetry",
      ingestToken: "tok_test_123",
      appVersion: "2.2.3",
      db,
      fetchFn,
      dedupWindowMs: 60_000,
    });

    const unsub = logStore.onLog((entry) => client.handleLogEntry(entry));
    logStore.error("channel:email", "Falha para CPF 123.456.789-01 com Bearer segredo_abc", {
      code: "ECONNRESET",
    });
    // Duplicate error within dedup window must be suppressed
    logStore.error("channel:email", "Falha para CPF 123.456.789-01 com Bearer segredo_abc", {
      code: "ECONNRESET",
    });
    // Info logs must never be sent
    logStore.info("channel:email", "Mensagem normal");
    unsub();

    await vi.waitFor(() => {
      expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://newrome-telemetry.example.workers.dev/v1/telemetry");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer tok_test_123");
    const body = JSON.parse(String(init.body)) as {
      eventType: string;
      module: string;
      errorCode: string;
      message: string;
    };
    expect(body.eventType).toBe("error");
    expect(body.module).toBe("channel:email");
    expect(body.errorCode).toBe("ECONNRESET");
    expect(body.message).toContain("[CPF]");
    expect(body.message).toContain("[REDACTED]");
    expect(body.message).not.toContain("123.456.789-01");
    expect(body.message).not.toContain("segredo_abc");
    db.close();
  });

  it("persiste installId anônimo estável no SQLite", () => {
    const db = setupDb();
    const c1 = new TelemetryClient({
      endpointUrl: undefined,
      ingestToken: undefined,
      appVersion: "2.2.3",
      db,
    });
    const c2 = new TelemetryClient({
      endpointUrl: undefined,
      ingestToken: undefined,
      appVersion: "2.2.3",
      db,
    });
    expect(c1.getInstallId()).toMatch(/^inst_/);
    expect(c2.getInstallId()).toBe(c1.getInstallId());
    db.close();
  });

  it("respeita em tempo real quando o usuário desliga a telemetria nas configurações", async () => {
    const db = setupDb();
    const fetchFn = vi.fn().mockResolvedValue({ ok: true });
    let userAllowed = false;
    const client = new TelemetryClient({
      endpointUrl: "https://newrome-telemetry.example.workers.dev/v1/telemetry",
      ingestToken: "tok_test_123",
      appVersion: "2.2.4",
      db,
      fetchFn,
      isEnabled: () => userAllowed,
    });

    expect(client.configured).toBe(true);
    expect(client.enabled).toBe(false);
    const blocked = await client.send({
      installId: client.getInstallId(),
      appVersion: "2.2.4",
      os: "linux",
      eventType: "heartbeat",
    });
    expect(blocked).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();

    userAllowed = true;
    expect(client.enabled).toBe(true);
    const sent = await client.send({
      installId: client.getInstallId(),
      appVersion: "2.2.4",
      os: "linux",
      eventType: "heartbeat",
    });
    expect(sent).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    db.close();
  });
});
