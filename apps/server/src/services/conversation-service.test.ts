import { describe, expect, it } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { ConversationService } from "./conversation-service.js";

describe("ConversationService pagination & lastSubject", () => {
  it("retorna as 100 mensagens mais recentes em ordem cronológica quando há 120 mensagens e suporta cursor before", () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const service = new ConversationService(db);

    const conv = service.upsertConversation({
      channel: "email",
      externalId: "cliente@ex.com",
      contactName: "Cliente",
      contactAddress: "cliente@ex.com",
      lastSubject: "Contrato 2026",
    });
    expect(conv.lastSubject).toBe("Contrato 2026");

    // Subsequent upsert without subject preserves existing lastSubject
    const updated = service.upsertConversation({
      channel: "email",
      externalId: "cliente@ex.com",
      contactName: "Cliente Atualizado",
      contactAddress: "cliente@ex.com",
    });
    expect(updated.lastSubject).toBe("Contrato 2026");

    const base = Date.UTC(2026, 0, 1, 10, 0, 0);
    for (let i = 1; i <= 120; i++) {
      service.addMessage({
        conversationId: conv.id,
        channel: "email",
        direction: i % 2 === 0 ? "outbound" : "inbound",
        sender: i % 2 === 0 ? "assistant" : "cliente@ex.com",
        body: `Msg #${i}`,
        createdAt: new Date(base + i * 1000).toISOString(),
      });
    }

    const latest100 = service.getMessages(conv.id, 100);
    expect(latest100).toHaveLength(100);
    expect(latest100[0]?.body).toBe("Msg #21");
    expect(latest100[99]?.body).toBe("Msg #120");

    // Load older page using `before`
    const older = service.getMessages(conv.id, 50, { before: latest100[0]!.createdAt });
    expect(older).toHaveLength(20);
    expect(older[0]?.body).toBe("Msg #1");
    expect(older[19]?.body).toBe("Msg #20");
    db.close();
  });
});
