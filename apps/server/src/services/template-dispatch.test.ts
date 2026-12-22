import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { InjectedMasterKeyProvider, SecretStore } from "../security/secret-store.js";
import { ClientService } from "./client-service.js";
import { SettingsService } from "./settings-service.js";
import { TemplateDispatchService } from "./template-dispatch-service.js";
import { TemplateService } from "./template-service.js";

describe("TemplateDispatchService", () => {
  it("gera preview, dispara para múltiplos canais e respeita botão de pânico", async () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const store = new SecretStore(
      db,
      new InjectedMasterKeyProvider(crypto.randomBytes(32).toString("base64"), "test"),
    );
    const settings = new SettingsService(db, store);
    const clients = new ClientService(db, () => "BR");
    const templates = new TemplateService(db);
    const dispatch = new TemplateDispatchService(db, templates, clients, settings, () => {});

    const client = clients.create({
      name: "Beatriz",
      email: "bea@ex.com",
      whatsapp: "(11) 98888-7777",
    });
    const tmpl = templates.create({
      triggerKey: "BOAS_VINDAS",
      subject: "Bem-vinda {CLIENTE}",
      body: "Olá {CLIENTE}, link: {LINK}",
    });

    const preview = dispatch.preview(tmpl.id, client.id, { LINK: "https://ex.com" });
    expect(preview.subject).toBe("Bem-vinda Beatriz");
    expect(preview.body).toBe("Olá Beatriz, link: https://ex.com");

    const emailSender = vi.fn().mockResolvedValue(undefined);
    const waSender = vi.fn().mockResolvedValue(undefined);
    dispatch.registerSender("email", emailSender);
    dispatch.registerSender("whatsapp", waSender);

    const logs = await dispatch.dispatch({
      templateId: tmpl.id,
      clientIds: [client.id],
      channels: ["email", "whatsapp"],
      variables: { LINK: "https://ex.com" },
      source: "ui",
    });
    expect(logs).toHaveLength(2);
    expect(logs.every((l) => l.status === "sent")).toBe(true);
    expect(emailSender).toHaveBeenCalledOnce();
    expect(waSender).toHaveBeenCalledOnce();

    settings.setPanicPaused(true);
    await expect(
      dispatch.dispatch({
        templateId: tmpl.id,
        clientIds: [client.id],
        channels: ["email"],
        source: "ui",
      }),
    ).rejects.toThrow(/panic/i);
    db.close();
  });
});
