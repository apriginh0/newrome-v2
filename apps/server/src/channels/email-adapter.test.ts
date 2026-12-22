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
import { EmailAdapter } from "./email-adapter.js";

function setup() {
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

  const adapter = new EmailAdapter(settings, clients, conversations, templates, dispatch, {
    smtpFactory: () => ({ sendMail }),
  });
  dispatch.registerSender("email", async (p) => {
    await adapter.sendMessage(p);
  });

  return { db, clients, conversations, templates, adapter, sendMail };
}

describe("EmailAdapter", () => {
  it("processa e-mail de cliente cadastrado, ignora newsletter e envia thread headers", async () => {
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
      }),
    );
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
    // 1st call: template to client; 2nd call: confirmation back to owner
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(sendMail.mock.calls[0]?.[0].to).toBe("diego@cliente.com");
    expect(sendMail.mock.calls[0]?.[0].text).toContain("processo 12345");
    expect(sendMail.mock.calls[1]?.[0].to).toBe("dono@escritorio.com");
    expect(sendMail.mock.calls[1]?.[0].text).toContain("sent");
    db.close();
  });
});
