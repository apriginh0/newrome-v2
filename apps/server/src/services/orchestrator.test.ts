import crypto from "node:crypto";
import type { LanguageModel } from "ai";
import { describe, expect, it, vi } from "vitest";
import type { AIDecision, WsEvent } from "@newrome/shared";
import { AIEngine } from "../ai/ai-engine.js";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { InjectedMasterKeyProvider, SecretStore } from "../security/secret-store.js";
import { ConversationService } from "./conversation-service.js";
import { GuidelineService } from "./guideline-service.js";
import { OrchestratorService } from "./orchestrator-service.js";
import { SettingsService } from "./settings-service.js";

function setup(decision: AIDecision) {
  const db = new NodeSqliteDriver(":memory:");
  runMigrations(db);
  const store = new SecretStore(
    db,
    new InjectedMasterKeyProvider(crypto.randomBytes(32).toString("base64"), "test"),
  );
  const settings = new SettingsService(db, store);
  settings.updateSettings({ ai: { provider: "openai", model: "gpt-4o-mini", apiKey: "sk-test" } });
  const guidelines = new GuidelineService(db);
  const conversations = new ConversationService(db);
  const events: WsEvent[] = [];
  const sender = vi.fn().mockResolvedValue(undefined);

  const ai = new AIEngine(db, settings, guidelines, {
    modelFactory: () => ({}) as LanguageModel,
    generateDecision: vi.fn().mockResolvedValue({
      output: decision,
      inputTokens: 100,
      outputTokens: 20,
    }),
  });

  const orchestrator = new OrchestratorService(db, settings, conversations, ai, (ev) =>
    events.push(ev),
  );
  orchestrator.setSender(sender);

  return { db, settings, conversations, orchestrator, sender, events };
}

describe("OrchestratorService", () => {
  const baseDecision: AIDecision = {
    action: "reply",
    confidence: 0.9,
    matchedGuidelineIds: [],
    replyText: "Olá, atendemos das 9h às 18h.",
    reason: "Match de horário.",
  };

  it("modo simulation audita sem enviar nada", async () => {
    const { db, settings, orchestrator, sender } = setup(baseDecision);
    settings.updateSettings({ operation: { mode: "simulation" } });

    const out = await orchestrator.handleInboundMessage({
      channel: "email",
      externalConversationId: "a@ex.com",
      externalMessageId: "m1",
      contactName: "Ana",
      contactAddress: "a@ex.com",
      text: "Horário?",
    });

    expect(out.status).toBe("simulated");
    expect(sender).not.toHaveBeenCalled();
    db.close();
  });

  it("modo copilot preserva subject/inReplyTo de e-mail e envia somente após aprovação", async () => {
    const { db, settings, orchestrator, sender } = setup(baseDecision);
    settings.updateSettings({ operation: { mode: "copilot" } });

    const out = await orchestrator.handleInboundMessage({
      channel: "email",
      externalConversationId: "pedro@cliente.com",
      externalMessageId: "<w1@cliente.com>",
      contactName: "Pedro",
      contactAddress: "pedro@cliente.com",
      subject: "Dúvida sobre horário",
      inReplyTo: "<w1@cliente.com>",
      referencesHeader: "<w0@cliente.com> <w1@cliente.com>",
      text: "Qual o horário?",
    });

    expect(out.status).toBe("draft_created");
    expect(sender).not.toHaveBeenCalled();
    expect(out.draft?.approvalCode).toHaveLength(4);
    expect(out.draft?.subject).toBe("Re: Dúvida sobre horário");
    expect(out.draft?.inReplyTo).toBe("<w1@cliente.com>");

    const approved = await orchestrator.approveDraft(
      out.draft!.id,
      "Atendemos de segunda a sexta!",
    );
    expect(approved?.status).toBe("approved");
    expect(sender).toHaveBeenCalledOnce();
    expect(sender.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        body: "Atendemos de segunda a sexta!",
        subject: "Re: Dúvida sobre horário",
        inReplyTo: "<w1@cliente.com>",
        referencesHeader: "<w0@cliente.com> <w1@cliente.com>",
      }),
    );
    db.close();
  });

  it("modo hybrid envia acima do limiar alto e manda para copilot na faixa média", async () => {
    const high = setup({ ...baseDecision, confidence: 0.92 });
    high.settings.updateSettings({
      operation: { mode: "hybrid", autoReplyMinConfidence: 0.85, copilotMinConfidence: 0.5 },
    });
    const outHigh = await high.orchestrator.handleInboundMessage({
      channel: "email",
      externalConversationId: "c1@ex.com",
      externalMessageId: "m-high",
      contactName: "C1",
      contactAddress: "c1@ex.com",
      text: "Horário?",
    });
    expect(outHigh.status).toBe("replied");
    expect(high.sender).toHaveBeenCalledOnce();
    high.db.close();

    const mid = setup({ ...baseDecision, confidence: 0.65 });
    mid.settings.updateSettings({
      operation: { mode: "hybrid", autoReplyMinConfidence: 0.85, copilotMinConfidence: 0.5 },
    });
    const outMid = await mid.orchestrator.handleInboundMessage({
      channel: "email",
      externalConversationId: "c2@ex.com",
      externalMessageId: "m-mid",
      contactName: "C2",
      contactAddress: "c2@ex.com",
      text: "Dúvida?",
    });
    expect(outMid.status).toBe("draft_created");
    expect(mid.sender).not.toHaveBeenCalled();
    mid.db.close();
  });

  it("respeita botão de pânico global e cancela envios na fila", async () => {
    const { db, settings, orchestrator, sender } = setup(baseDecision);
    settings.updateSettings({ operation: { mode: "autonomous", autoReplyMinConfidence: 0.8 } });
    db.run(
      `INSERT INTO outbound_queue (id, channel, recipient, body, status, next_attempt_at, created_at)
       VALUES ('q1', 'whatsapp', '551199999', 'oi', 'queued', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
    );

    const panicRes = orchestrator.togglePanic(true);
    expect(panicRes.paused).toBe(true);
    expect(panicRes.cancelledQueued).toBe(1);

    const out = await orchestrator.handleInboundMessage({
      channel: "email",
      externalConversationId: "p@ex.com",
      externalMessageId: "m-panic",
      contactName: "P",
      contactAddress: "p@ex.com",
      text: "Horário?",
    });
    expect(out.status).toBe("panic_paused");
    expect(sender).not.toHaveBeenCalled();
    db.close();
  });

  it("ignora mensagens duplicadas e respeita handoff humano", async () => {
    const { db, settings, conversations, orchestrator, sender } = setup(baseDecision);
    settings.updateSettings({ operation: { mode: "autonomous", autoReplyMinConfidence: 0.8 } });

    const first = await orchestrator.handleInboundMessage({
      channel: "email",
      externalConversationId: "dup@ex.com",
      externalMessageId: "dup-1",
      contactName: "Dup",
      contactAddress: "dup@ex.com",
      text: "Oi",
    });
    expect(first.status).toBe("replied");

    const second = await orchestrator.handleInboundMessage({
      channel: "email",
      externalConversationId: "dup@ex.com",
      externalMessageId: "dup-1",
      contactName: "Dup",
      contactAddress: "dup@ex.com",
      text: "Oi",
    });
    expect(second.status).toBe("duplicate");

    conversations.pauseForHuman(first.conversationId!, 30);
    const paused = await orchestrator.handleInboundMessage({
      channel: "email",
      externalConversationId: "dup@ex.com",
      externalMessageId: "dup-2",
      contactName: "Dup",
      contactAddress: "dup@ex.com",
      text: "Mais uma",
    });
    expect(paused.status).toBe("human_paused");
    expect(sender).toHaveBeenCalledTimes(1);
    db.close();
  });
});
