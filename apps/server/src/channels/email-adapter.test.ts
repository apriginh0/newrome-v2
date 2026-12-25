import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { InjectedMasterKeyProvider, SecretStore } from "../security/secret-store.js";
import { ClientService } from "../services/client-service.js";
import { ConversationService } from "../services/conversation-service.js";
import { SettingsService } from "../services/settings-service.js";
import { TemplateDispatchService } from "../services/template-dispatch-service.js";
import { TemplateService } from "../services/template-service.js";
import { EmailAdapter, type ImapClientLike } from "./email-adapter.js";

function setup(imapClient?: ImapClientLike) {
  const db = new NodeSqliteDriver(":memory:");
  runMigrations(db);
  const store = new SecretStore(
    db,
    new InjectedMasterKeyProvider(crypto.randomBytes(32).toString("base64"), "test"),
  );
  const settings = new SettingsService(db, store);
  settings.updateSettings({
    operation: { panicPaused: false },
    email: {
      enabled: true,
      address: "dono@escritorio.com",
      password: "app-password",
      imapHost: "imap.test.com",
      smtpHost: "smtp.test.com",
      contactFilterMode: "registered_only",
      remoteTriggerEnabled: true,
      remoteTriggerPin: "4321",
    },
  });

  const clients = new ClientService(db, () => "BR");
  const conversations = new ConversationService(db);
  const templates = new TemplateService(db);
  const dispatch = new TemplateDispatchService(db, templates, clients, settings, () => {});
  const sendMail = vi.fn().mockResolvedValue({ messageId: "<sent-1@test>" });

  const adapter = new EmailAdapter(db, settings, clients, conversations, templates, dispatch, {
    imapFactory: imapClient ? () => imapClient : undefined,
    smtpFactory: () => ({ sendMail }),
  });
  dispatch.registerSender("email", async (p) => {
    await adapter.sendMessage({ ...p, isAutomated: true });
  });

  return { db, clients, conversations, templates, adapter, sendMail };
}

describe("EmailAdapter", () => {
  it("processa e-mail de cliente cadastrado, ignora newsletter e envia thread + Auto-Submitted", async () => {
    const { db, clients, adapter, sendMail } = setup();
    clients.create({ name: "Maria", email: "maria@cliente.com" });

    const inbound: unknown[] = [];
    adapter.onMessage((msg) => {
      inbound.push(msg);
    });

    const clientMail = Buffer.from(
      [
        "Message-ID: <msg-1@cliente.com>",
        "From: Maria <maria@cliente.com>",
        "Subject: Horário de atendimento",
        "Content-Type: text/plain; charset=utf-8",
        "",
        "Qual o horário de vocês?",
      ].join("\r\n"),
    );

    const newsletterMail = Buffer.from(
      [
        "Message-ID: <news-1@promo.com>",
        "From: Promo <promo@promo.com>",
        "List-Unsubscribe: <https://promo.com/u>",
        "Subject: Oferta",
        "",
        "Compre agora!",
      ].join("\r\n"),
    );

    expect(await adapter.processRawEmail(clientMail)).toBe(true);
    expect(await adapter.processRawEmail(newsletterMail)).toBe(false);
    expect(inbound).toHaveLength(1);

    await adapter.sendMessage({
      recipient: "maria@cliente.com",
      subject: "Re: Horário de atendimento",
      body: "Atendemos das 9h às 18h.",
      inReplyTo: "<msg-1@cliente.com>",
      referencesHeader: "<msg-1@cliente.com>",
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        inReplyTo: "<msg-1@cliente.com>",
        references: "<msg-1@cliente.com>",
        headers: {
          "Auto-Submitted": "auto-replied",
          "X-Auto-Response-Suppress": "All",
        },
      }),
    );
    db.close();
  });

  it("pollInbox usa { uid: true }, pula source de newsletters/anexos >5MB e avança cursor UID", async () => {
    const rawValid = Buffer.from(
      [
        "Message-ID: <uid-102@cliente.com>",
        "From: Maria <maria@cliente.com>",
        "Subject: Dúvida",
        "",
        "Oi!",
      ].join("\r\n"),
    );

    const search = vi.fn().mockResolvedValue([100, 101, 102]);
    const fetchOne = vi
      .fn()
      .mockImplementation(async (uid: number, query: Record<string, unknown>) => {
        if (query["envelope"]) {
          if (uid === 100) {
            return {
              size: 1000,
              envelope: {
                messageId: "<news-100@promo.com>",
                from: [{ address: "promo@promo.com" }],
              },
              headers: Buffer.from("List-Unsubscribe: <https://promo/u>\r\n"),
            };
          }
          if (uid === 101) {
            return {
              size: 10 * 1024 * 1024, // 10 MB -> deve pular sem baixar source
              envelope: {
                messageId: "<huge-101@cliente.com>",
                from: [{ address: "maria@cliente.com" }],
              },
              headers: Buffer.from(""),
            };
          }
          return {
            size: 500,
            envelope: {
              messageId: "<uid-102@cliente.com>",
              from: [{ address: "maria@cliente.com" }],
            },
            headers: Buffer.from(""),
          };
        }
        if (query["source"] && uid === 102) {
          return { source: rawValid };
        }
        return null;
      });

    const release = vi.fn();
    let lockReleasedBeforeHandler = false;

    const imapMock: ImapClientLike = {
      mailbox: { uidValidity: 999 },
      connect: vi.fn().mockResolvedValue(undefined),
      logout: vi.fn().mockResolvedValue(undefined),
      getMailboxLock: vi.fn().mockResolvedValue({ release }),
      search,
      fetchOne,
      on: vi.fn(),
    };

    const { db, clients, adapter } = setup(imapMock);
    clients.create({ name: "Maria", email: "maria@cliente.com" });
    const received: unknown[] = [];
    adapter.onMessage((m) => {
      lockReleasedBeforeHandler = release.mock.calls.length > 0;
      received.push(m);
    });

    await adapter.start();
    expect(search).toHaveBeenCalledWith(expect.any(Object), { uid: true });
    expect(received).toHaveLength(1);
    expect(lockReleasedBeforeHandler).toBe(true);

    // Full source should ONLY have been downloaded for UID 102 (not 100 or 101)
    const sourceFetches = fetchOne.mock.calls.filter((c) => Boolean(c[1]?.source));
    expect(sourceFetches).toHaveLength(1);
    expect(sourceFetches[0]?.[0]).toBe(102);

    // Next poll uses uid cursor "103:*"
    search.mockResolvedValueOnce([]);
    await adapter.pollInbox();
    // P1 #5: Subsequent syncs query strictly by UID range (without `seen: false`) so emails opened on mobile aren't skipped
    expect(search.mock.calls[1]?.[0]).toEqual({ uid: "103:*" });
    expect(search.mock.calls[1]?.[1]).toEqual({ uid: true });

    await adapter.stop();
    db.close();
  });

  it("executa gatilho remoto do dono com PIN válido e envia confirmação", async () => {
    const { db, clients, templates, adapter, sendMail } = setup();
    clients.create({ name: "Diego", email: "diego@cliente.com" });
    templates.create({
      triggerKey: "DIST",
      subject: "Aviso Processual - {CLIENTE}",
      body: "Olá {CLIENTE}, processo {PROCESSO} distribuído.",
    });

    const triggerMail = Buffer.from(
      [
        "Message-ID: <trig-1@escritorio.com>",
        "From: dono@escritorio.com",
        "Subject: Aviso de DIST para o cliente: Diego [PIN:4321]",
        "",
        "PROCESSO=12345",
      ].join("\r\n"),
    );

    expect(await adapter.processRawEmail(triggerMail)).toBe(true);
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(sendMail.mock.calls[0]?.[0].to).toBe("diego@cliente.com");
    expect(sendMail.mock.calls[0]?.[0].text).toContain("processo 12345");
    expect(sendMail.mock.calls[1]?.[0].to).toBe("dono@escritorio.com");
    expect(sendMail.mock.calls[1]?.[0].text).toContain("sent");
    db.close();
  });
});
