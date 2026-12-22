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
    const now = 1_700_000_000_000;
    const worker = new OutboundQueueWorker(
      db,
      settings,
      { sendWhatsApp, sendEmail: vi.fn().mockResolvedValue(undefined) },
      { sleepFn, nowFn: () => now },
    );

    worker.enqueue({ channel: "whatsapp", recipient: "5511999998888", body: "Msg 1" });
    worker.enqueue({ channel: "whatsapp", recipient: "5511999998888", body: "Msg 2" });

    expect(await worker.processNext()).toBe(true);
    expect(sleepFn).toHaveBeenCalledWith(500);
    expect(sendWhatsApp).toHaveBeenCalledWith("5511999998888", "Msg 1", {
      sendComposing: true,
      delayMs: 500,
    });

    // Rate limit (1/min) blocks second message — AND persists across worker restart via SQLite!
    expect(await worker.processNext()).toBe(false);
    expect(sendWhatsApp).toHaveBeenCalledTimes(1);

    const restartedWorker = new OutboundQueueWorker(
      db,
      settings,
      { sendWhatsApp, sendEmail: vi.fn().mockResolvedValue(undefined) },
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

    // Crash recovery resets stuck 'sending' items back to 'queued'
    db.run(
      `INSERT INTO outbound_queue (id, channel, recipient, body, status, next_attempt_at, created_at)
       VALUES ('stuck-1', 'email', 'a@b.com', 'hello', 'sending', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
    );
    expect(worker.recoverStuckItems()).toBe(1);
    const recovered = db.get<{ status: string }>(
      "SELECT status FROM outbound_queue WHERE id = 'stuck-1'",
    );
    expect(recovered?.status).toBe("queued");

    db.close();
  });
});
