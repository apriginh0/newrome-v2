import crypto from "node:crypto";
import type { LanguageModel } from "ai";
import type { WAMessage } from "baileys";
import { describe, expect, it, vi } from "vitest";
import type { ImapClientLike } from "./channels/email-adapter.js";
import type { BaileysSocketLike } from "./channels/whatsapp/baileys-adapter.js";
import { NodeSqliteDriver } from "./db/driver.js";
import { runMigrations } from "./db/migrations.js";
import { createFullServer } from "./runtime.js";
import { InjectedMasterKeyProvider, SecretStore } from "./security/secret-store.js";

function createFakeWhatsAppSocket() {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  const sendMessage = vi.fn().mockResolvedValue({ key: { id: "wa-sent-1" } });
  const socket: BaileysSocketLike = {
    user: { id: "5511000000000:1@s.whatsapp.net" },
    ev: {
      on(event, listener) {
        const list = listeners.get(event) ?? [];
        list.push(listener);
        listeners.set(event, list);
      },
    },
    sendMessage,
    sendPresenceUpdate: vi.fn().mockResolvedValue(undefined),
    end: vi.fn(),
  };
  return {
    socket,
    sendMessage,
    emit(event: string, payload: unknown) {
      for (const fn of listeners.get(event) ?? []) {
        fn(payload);
      }
    },
  };
}

describe("Full-Pipeline E2E", () => {
  it("executa pipeline completo de E-mail (Copiloto -> Aprovação -> Fila -> SMTP) e WhatsApp (Debounce -> Híbrido -> Handoff -> Reply Manual -> Diagnostics)", async () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const secretStore = new SecretStore(
      db,
      new InjectedMasterKeyProvider(crypto.randomBytes(32).toString("base64"), "test"),
    );

    const rawEmail = Buffer.from(
      [
        "Message-ID: <msg-201@cliente.com>",
        "From: Maria Silva <maria@cliente.com>",
        "Subject: Contrato 2026",
        "Content-Type: text/plain; charset=utf-8",
        "",
        "Qual o horário de atendimento para tratar do contrato?",
      ].join("\r\n"),
    );

    const imapMock: ImapClientLike = {
      mailbox: { uidValidity: 42 },
      connect: vi.fn().mockResolvedValue(undefined),
      logout: vi.fn().mockResolvedValue(undefined),
      getMailboxLock: vi.fn().mockResolvedValue({ release: vi.fn() }),
      search: vi.fn().mockResolvedValueOnce([201]).mockResolvedValue([]),
      fetchOne: vi.fn().mockImplementation(async (_uid: number, query: Record<string, unknown>) => {
        if (query["envelope"]) {
          return {
            size: rawEmail.length,
            envelope: {
              messageId: "<msg-201@cliente.com>",
              from: [{ address: "maria@cliente.com" }],
            },
            headers: Buffer.from(""),
          };
        }
        return { source: rawEmail };
      }),
      on: vi.fn(),
    };

    const sendMail = vi.fn().mockResolvedValue({ messageId: "<sent-e2e-1@office.com>" });
    const fakeWa = createFakeWhatsAppSocket();
    let hoursGuidelineId = "g-hours";
    const generateDecision = vi.fn().mockImplementation(async () => ({
      output: {
        action: "reply" as const,
        confidence: 0.94,
        matchedGuidelineIds: [hoursGuidelineId],
        replyText: "Atendemos de segunda a sexta, das 09h às 18h.",
        reason: "Dúvida coberta pela orientação de horário.",
      },
      inputTokens: 120,
      outputTokens: 30,
    }));

    const authToken = "e2e-secret-token-12345";
    const headers = {
      host: "127.0.0.1:3456",
      authorization: `Bearer ${authToken}`,
    };

    const ctx = await createFullServer({
      dbPath: ":memory:",
      dbDriver: db,
      authToken,
      secretStore,
      modelFactory: () => ({}) as LanguageModel,
      generateDecision,
      imapFactory: () => imapMock,
      smtpFactory: () => ({ sendMail }),
      socketFactory: async () => ({ socket: fakeWa.socket, saveCreds: async () => {} }),
      startQueueWorker: false,
      queueSleepFn: async () => {},
    });

    try {
      // Seed guidelines & clients via HTTP API
      const seededGuideline = await ctx.app.inject({
        method: "POST",
        url: "/api/guidelines",
        headers,
        payload: {
          title: "Horário",
          question: "Qual o horário de atendimento?",
          answer: "Atendemos de segunda a sexta, das 09h às 18h.",
          allowAutoReply: true,
        },
      });
      hoursGuidelineId = (seededGuideline.json() as { id: string }).id;
      await ctx.app.inject({
        method: "POST",
        url: "/api/clients",
        headers,
        payload: { name: "Maria Silva", email: "maria@cliente.com" },
      });
      await ctx.app.inject({
        method: "POST",
        url: "/api/clients",
        headers,
        payload: { name: "Pedro Souza", whatsapp: "+55 11 98888-7777" },
      });

      // Configure Copilot mode + secrets + channels
      await ctx.app.inject({
        method: "PATCH",
        url: "/api/settings",
        headers,
        payload: {
          ai: {
            provider: "openai",
            model: "gpt-4o-mini",
            apiKey: "sk-e2e-supersecret-9999999",
          },
          operation: { mode: "copilot", panicPaused: false },
          email: {
            address: "escritorio@office.com",
            password: "gmail-app-pwd-secret-888",
            imapHost: "imap.office.com",
            smtpHost: "smtp.office.com",
            contactFilterMode: "registered_only",
          },
          whatsapp: {
            contactFilterMode: "registered_only",
            debounceMs: 25,
            handoffPauseMinutes: 30,
          },
        },
      });

      // --- SCENARIO 1: Email inbound -> Copilot -> Approve -> Queue -> SMTP ---
      await ctx.emailAdapter.start();

      const draftsRes = await ctx.app.inject({
        method: "GET",
        url: "/api/drafts?status=pending",
        headers,
      });
      expect(draftsRes.statusCode).toBe(200);
      const drafts = draftsRes.json() as Array<{
        id: string;
        conversationId: string;
        subject: string | null;
        inReplyTo: string | null;
      }>;
      expect(drafts).toHaveLength(1);
      expect(drafts[0]?.subject).toBe("Re: Contrato 2026");
      expect(drafts[0]?.inReplyTo).toBe("<msg-201@cliente.com>");

      const draft = drafts[0]!;
      const approveRes = await ctx.app.inject({
        method: "POST",
        url: `/api/drafts/${draft.id}/approve`,
        headers,
        payload: {},
      });
      expect(approveRes.statusCode).toBe(200);

      // Before queue runs, message should be marked queued
      const msgsBefore = (
        await ctx.app.inject({
          method: "GET",
          url: `/api/conversations/${draft.conversationId}/messages`,
          headers,
        })
      ).json() as Array<{ direction: string; deliveryStatus: string }>;
      expect(msgsBefore.find((m) => m.direction === "outbound")?.deliveryStatus).toBe("queued");

      // Process outbound queue item -> SMTP receives full thread; human-approved reply omits Auto-Submitted (RFC 3834)
      expect(await ctx.queueWorker.processNext()).toBe(true);
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: "maria@cliente.com",
          subject: "Re: Contrato 2026",
          inReplyTo: "<msg-201@cliente.com>",
          headers: {},
        }),
      );

      const msgsAfter = (
        await ctx.app.inject({
          method: "GET",
          url: `/api/conversations/${draft.conversationId}/messages`,
          headers,
        })
      ).json() as Array<{ direction: string; deliveryStatus: string }>;
      expect(msgsAfter.find((m) => m.direction === "outbound")?.deliveryStatus).toBe("sent");

      // Manual email reply via Inbox preserves `Re: Contrato 2026` subject (never generic "NewRome")
      const emailManualRes = await ctx.app.inject({
        method: "POST",
        url: `/api/conversations/${draft.conversationId}/reply`,
        headers,
        payload: { body: "Seguimos à disposição sobre o contrato." },
      });
      expect(emailManualRes.statusCode).toBe(201);
      expect(await ctx.queueWorker.processNext()).toBe(true);
      expect(sendMail).toHaveBeenLastCalledWith(
        expect.objectContaining({
          to: "maria@cliente.com",
          subject: "Re: Contrato 2026",
          inReplyTo: "<msg-201@cliente.com>",
          headers: {},
        }),
      );

      // Automated template dispatch goes through OutboundQueueWorker (queued -> sent + Auto-Submitted header)
      const tmplRes = await ctx.app.inject({
        method: "POST",
        url: "/api/templates",
        headers,
        payload: {
          triggerKey: "PRAZO",
          subject: "Aviso {CLIENTE}",
          body: "Olá {CLIENTE}, prazo atualizado para {DATA}.",
        },
      });
      expect(tmplRes.statusCode).toBe(201);
      const createdTmpl = tmplRes.json() as { id: string };
      const clientsList = (
        await ctx.app.inject({ method: "GET", url: "/api/clients", headers })
      ).json() as Array<{ id: string; email: string | null }>;
      const mariaClient = clientsList.find((c) => c.email === "maria@cliente.com")!;

      const dispatchRes = await ctx.app.inject({
        method: "POST",
        url: `/api/templates/${createdTmpl.id}/dispatch`,
        headers,
        payload: {
          clientIds: [mariaClient.id],
          channels: ["email"],
          variables: { DATA: "15/01/2027" },
        },
      });
      expect(dispatchRes.statusCode).toBe(200);
      const dispatchLogs = dispatchRes.json() as Array<{ status: string; queueItemId?: string }>;
      expect(dispatchLogs[0]?.status).toBe("queued");
      expect(dispatchLogs[0]?.queueItemId).toBeTruthy();

      expect(await ctx.queueWorker.processNext()).toBe(true);
      expect(sendMail).toHaveBeenLastCalledWith(
        expect.objectContaining({
          to: "maria@cliente.com",
          subject: "Aviso Maria Silva",
          text: "Olá Maria Silva, prazo atualizado para 15/01/2027.",
          headers: {
            "Auto-Submitted": "auto-replied",
            "X-Auto-Response-Suppress": "All",
          },
        }),
      );
      const dispatchesAfter = (
        await ctx.app.inject({ method: "GET", url: "/api/dispatches", headers })
      ).json() as Array<{ status: string }>;
      expect(dispatchesAfter[0]?.status).toBe("sent");

      // --- SCENARIO 2: WhatsApp debounce -> Hybrid auto-reply -> fromMe handoff -> Manual reply -> Resume ---
      await ctx.app.inject({
        method: "PATCH",
        url: "/api/settings",
        headers,
        payload: {
          operation: { mode: "hybrid", autoReplyMinConfidence: 0.8 },
        },
      });

      await ctx.whatsappAdapter.start();
      fakeWa.emit("connection.update", { connection: "open" });

      const callsBeforeWa = generateDecision.mock.calls.length;
      const chunks = ["Oi", "tudo bem?", "qual o horário?"];
      for (let i = 0; i < chunks.length; i++) {
        fakeWa.emit("messages.upsert", {
          type: "notify",
          messages: [
            {
              key: {
                remoteJid: "5511988887777@s.whatsapp.net",
                fromMe: false,
                id: `wa-in-${i}`,
              },
              message: { conversation: chunks[i] },
              pushName: "Pedro Souza",
              messageTimestamp: Math.floor(Date.now() / 1000),
            } as WAMessage,
          ],
        });
      }

      // Wait for debounce window (25ms) + async orchestrator processing
      await new Promise((r) => setTimeout(r, 120));
      expect(generateDecision.mock.calls.length).toBe(callsBeforeWa + 1);
      const lastCallArgs = generateDecision.mock.calls[callsBeforeWa]?.[0] as {
        messages: Array<{ content: string }>;
      };
      const mergedPrompt = lastCallArgs.messages[lastCallArgs.messages.length - 1]?.content ?? "";
      expect(mergedPrompt).toContain("Oi");
      expect(mergedPrompt).toContain("qual o horário?");

      // Deliver auto-reply from outbound queue (includes OAB 001/2024 virtual assistant disclosure)
      expect(await ctx.queueWorker.processNext()).toBe(true);
      expect(fakeWa.sendMessage).toHaveBeenCalledWith("5511988887777@s.whatsapp.net", {
        text: "🤖 Assistente virtual do escritório:\nAtendemos de segunda a sexta, das 09h às 18h.",
      });

      // Human replies on phone (fromMe: true) -> pauses automation
      fakeWa.emit("messages.upsert", {
        type: "notify",
        messages: [
          {
            key: {
              remoteJid: "5511988887777@s.whatsapp.net",
              fromMe: true,
              id: "wa-from-me-1",
            },
            message: { conversation: "Oi Pedro, estou assumindo por aqui." },
          } as WAMessage,
        ],
      });
      await new Promise((r) => setTimeout(r, 30));

      const convs = (
        await ctx.app.inject({
          method: "GET",
          url: "/api/conversations?channel=whatsapp",
          headers,
        })
      ).json() as Array<{ id: string; humanPausedUntil: string | null }>;
      expect(convs).toHaveLength(1);
      const waConv = convs[0]!;
      expect(waConv.humanPausedUntil).not.toBeNull();

      // Send manual reply directly from Inbox API
      const manualRes = await ctx.app.inject({
        method: "POST",
        url: `/api/conversations/${waConv.id}/reply`,
        headers,
        payload: { body: "Resposta manual da equipe" },
      });
      expect(manualRes.statusCode).toBe(201);
      const manualBody = manualRes.json() as { deliveryStatus: string; queueItemId: string | null };
      expect(manualBody.deliveryStatus).toBe("queued");
      expect(manualBody.queueItemId).toBeTruthy();

      expect(await ctx.queueWorker.processNext()).toBe(true);
      expect(fakeWa.sendMessage).toHaveBeenCalledWith("5511988887777@s.whatsapp.net", {
        text: "Resposta manual da equipe",
      });

      // Resume automation
      const resumeRes = await ctx.app.inject({
        method: "POST",
        url: `/api/conversations/${waConv.id}/resume`,
        headers,
      });
      expect(resumeRes.statusCode).toBe(200);
      expect((resumeRes.json() as { humanPausedUntil: string | null }).humanPausedUntil).toBeNull();

      // --- SCENARIO 3: Diagnostics endpoints return telemetry with zero secret leakage ---
      const logsRes = await ctx.app.inject({
        method: "GET",
        url: "/api/diagnostics/logs?limit=20",
        headers,
      });
      expect(logsRes.statusCode).toBe(200);
      const logsJson = logsRes.json() as { entries: unknown[] };
      expect(logsJson.entries.length).toBeGreaterThan(0);

      const bundleRes = await ctx.app.inject({
        method: "GET",
        url: "/api/diagnostics/bundle",
        headers,
      });
      expect(bundleRes.statusCode).toBe(200);
      const bundleText = bundleRes.body;
      expect(bundleText).not.toContain("sk-e2e-supersecret");
      expect(bundleText).not.toContain("gmail-app-pwd-secret");
      expect(bundleText).not.toContain(authToken);

      const bundle = bundleRes.json() as {
        counts: { clients: number; guidelines: number; conversations: number };
      };
      expect(bundle.counts.clients).toBe(2);
      expect(bundle.counts.guidelines).toBe(1);
      expect(bundle.counts.conversations).toBe(2);
    } finally {
      await ctx.close();
    }
  });
});
