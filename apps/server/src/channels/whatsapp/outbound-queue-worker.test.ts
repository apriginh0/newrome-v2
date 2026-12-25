import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { NodeSqliteDriver } from "../../db/driver.js";
import { runMigrations } from "../../db/migrations.js";
import { InjectedMasterKeyProvider, SecretStore } from "../../security/secret-store.js";
import { SettingsService } from "../../services/settings-service.js";
import { OutboundQueueWorker } from "./outbound-queue-worker.js";

describe("OutboundQueueWorker", () => {
  it("aplica delay humanizado, composing, rate limit e respeita botão de pânico", async () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const store = new SecretStore(
      db,
      new InjectedMasterKeyProvider(crypto.randomBytes(32).toString("base64"), "test"),
    );
    const settings = new SettingsService(db, store);
    settings.updateSettings({
      whatsapp: {
        minDelayMs: 500,
        maxDelayMs: 500,
        sendComposing: true,
        maxMessagesPerMinute: 1,
        maxMessagesPerHour: 10,
      },
    });

    const sleepFn = vi.fn().mockResolvedValue(undefined);
    const sendWhatsApp = vi.fn().mockResolvedValue(undefined);
    const sendEmail = vi.fn().mockResolvedValue(undefined);
    const now = 1_700_000_000_000;
    const worker = new OutboundQueueWorker(
      db,
      settings,
      { sendWhatsApp, sendEmail },
      { sleepFn, nowFn: () => now },
    );

    worker.enqueue({ channel: "whatsapp", recipient: "5511999998888", body: "Msg 1" });
    worker.enqueue({ channel: "whatsapp", recipient: "5511999998888", body: "Msg 2" });
    worker.enqueue({
      channel: "email",
      recipient: "cliente@ex.com",
      subject: "Retorno",
      body: "E-mail atrás do WhatsApp",
    });

    expect(await worker.processNext()).toBe(true);
    expect(sleepFn).toHaveBeenCalledWith(500);
    expect(sendWhatsApp).toHaveBeenCalledWith("5511999998888", "Msg 1", {
      sendComposing: true,
      delayMs: 500,
    });

    // P1 #3: WhatsApp rate limit (1/min) does NOT block queued emails behind it!
    expect(await worker.processNext()).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendWhatsApp).toHaveBeenCalledTimes(1);

    // Next poll sees only rate-limited WhatsApp Msg 2 -> waits
    expect(await worker.processNext()).toBe(false);
    expect(sendWhatsApp).toHaveBeenCalledTimes(1);

    const restartedWorker = new OutboundQueueWorker(
      db,
      settings,
      { sendWhatsApp, sendEmail },
      { sleepFn, nowFn: () => now },
    );
    expect(restartedWorker.canSendWhatsAppNow()).toBe(false);

    // Daily limit blocks when maxMessagesPerDay is reached
    settings.updateSettings({
      whatsapp: { maxMessagesPerMinute: 10, maxMessagesPerHour: 100, maxMessagesPerDay: 1 },
    });
    expect(restartedWorker.canSendWhatsAppNow()).toBe(false);

    // Panic pauses queue even with higher rate limit
    settings.updateSettings({
      operation: { panicPaused: true },
      whatsapp: { maxMessagesPerMinute: 10, maxMessagesPerDay: 500 },
    });
    expect(await worker.processNext()).toBe(false);
    expect(sendWhatsApp).toHaveBeenCalledTimes(1);

    // P1 #4 (at-most-once): Crash recovery marks interrupted 'sending' items as 'failed' (never auto-resends)
    db.run(
      `INSERT INTO outbound_queue (id, channel, recipient, body, status, next_attempt_at, created_at)
       VALUES ('stuck-1', 'email', 'a@b.com', 'hello', 'sending', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
    );
    expect(worker.recoverStuckItems()).toBe(1);
    const recovered = db.get<{ status: string; last_error: string | null }>(
      "SELECT status, last_error FROM outbound_queue WHERE id = 'stuck-1'",
    );
    expect(recovered?.status).toBe("failed");
    expect(recovered?.last_error).toMatch(/at-most-once/i);

    db.close();
  });
});
