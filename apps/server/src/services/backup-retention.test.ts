import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { InjectedMasterKeyProvider, SecretStore } from "../security/secret-store.js";
import { BackupService } from "./backup-service.js";
import { ClientService } from "./client-service.js";
import { ConversationService } from "./conversation-service.js";
import { GuidelineService } from "./guideline-service.js";
import { TemplateService } from "./template-service.js";

describe("BackupService & Retention", () => {
  it("exporta e importa backup criptografado com senha e rejeita senha incorreta", () => {
    const db1 = new NodeSqliteDriver(":memory:");
    const db2 = new NodeSqliteDriver(":memory:");
    runMigrations(db1);
    runMigrations(db2);

    const keyProvider = new InjectedMasterKeyProvider(
      crypto.randomBytes(32).toString("base64"),
      "test",
    );
    const store1 = new SecretStore(db1, keyProvider);
    const store2 = new SecretStore(db2, keyProvider);

    new ClientService(db1, () => "BR").create({ name: "Cliente A", email: "a@ex.com" });
    new GuidelineService(db1).create({ question: "Horário?", answer: "8h às 18h." });
    new TemplateService(db1).create({
      triggerKey: "DIST",
      subject: "Aviso {CLIENTE}",
      body: "Olá {CLIENTE}",
    });
    store1.set("ai_api_key", "sk-backup-key");

    const backup1 = new BackupService(db1, store1);
    const envelope = backup1.exportEncrypted("SenhaForte123!", true);

    const backup2 = new BackupService(db2, store2);
    expect(() => backup2.importEncrypted("SenhaErrada", envelope)).toThrow();

    const imported = backup2.importEncrypted("SenhaForte123!", envelope);
    expect(imported).toEqual({
      clients: 1,
      guidelines: 1,
      templates: 1,
      evalCases: 0,
      conversations: 0,
      messages: 0,
      cases: 0,
      documents: 0,
      leads: 0,
      djenPublications: 0,
      users: 0,
      contracts: 0,
      playbooks: 0,
      clientFiles: 0,
      checklistItems: 0,
    });
    expect(new ClientService(db2, () => "BR").list()).toHaveLength(1);
    expect(store2.get("ai_api_key")).toBe("sk-backup-key");

    // Backup with includeHistory=true also preserves conversations and messages
    const convs1 = new ConversationService(db1);
    const c1 = convs1.upsertConversation({
      channel: "whatsapp",
      externalId: "5511999998888",
      contactName: "Cliente A",
      contactAddress: "5511999998888@s.whatsapp.net",
    });
    convs1.addMessage({
      conversationId: c1.id,
      channel: "whatsapp",
      direction: "inbound",
      sender: "5511999998888",
      body: "Histórico preservado",
    });

    const fullEnvelope = backup1.exportEncrypted("SenhaForte123!", false, true);
    const fullImported = backup2.importEncrypted("SenhaForte123!", fullEnvelope);
    expect(fullImported.conversations).toBe(1);
    expect(fullImported.messages).toBe(1);
    expect(new ConversationService(db2).getMessages(c1.id)[0]?.body).toBe("Histórico preservado");

    // P0.2: Standard backup (includeHistory=false) containing a Lead linked to a conversation
    // MUST restore cleanly into a brand-new empty DB without FOREIGN KEY constraint errors.
    db1.run(
      `INSERT INTO leads (id, name, source, stage, urgency, conversation_id, created_at, updated_at)
       VALUES ('lead-from-inbox', 'Lead Inbox', 'whatsapp', 'new', 'high', ?, '2026-12-24T00:00:00Z', '2026-12-24T00:00:00Z')`,
      c1.id,
    );
    const stdEnvelopeWithLead = backup1.exportEncrypted("SenhaForte123!", false, false);
    const db3 = new NodeSqliteDriver(":memory:");
    runMigrations(db3);
    const store3 = new SecretStore(db3, keyProvider);
    const backup3 = new BackupService(db3, store3);
    const restoredStd = backup3.importEncrypted("SenhaForte123!", stdEnvelopeWithLead);
    expect(restoredStd.leads).toBe(1);
    const leadRow = db3.get<{ conversation_id: string | null }>(
      "SELECT conversation_id FROM leads WHERE id = 'lead-from-inbox'",
    );
    expect(leadRow?.conversation_id).toBeNull();

    db1.close();
    db2.close();
    db3.close();
  });

  it("remove mensagens, conversas vazias, auditorias e dedup mais antigos que o prazo LGPD", () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const store = new SecretStore(
      db,
      new InjectedMasterKeyProvider(crypto.randomBytes(32).toString("base64"), "test"),
    );
    const convs = new ConversationService(db);
    const oldDate = "2025-01-01T00:00:00.000Z";
    const recentDate = "2026-12-20T00:00:00.000Z";

    const oldConv = convs.upsertConversation({
      channel: "email",
      externalId: "old@ex.com",
      contactName: "Old",
      contactAddress: "old@ex.com",
      timestamp: oldDate,
    });
    convs.addMessage({
      conversationId: oldConv.id,
      channel: "email",
      direction: "inbound",
      sender: "old@ex.com",
      body: "Mensagem antiga",
      createdAt: oldDate,
    });

    const newConv = convs.upsertConversation({
      channel: "email",
      externalId: "new@ex.com",
      contactName: "New",
      contactAddress: "new@ex.com",
      timestamp: recentDate,
    });
    convs.addMessage({
      conversationId: newConv.id,
      channel: "email",
      direction: "inbound",
      sender: "new@ex.com",
      body: "Mensagem recente",
      createdAt: recentDate,
    });

    db.run(
      "INSERT INTO message_dedup (channel, external_message_id, processed_at) VALUES ('email', 'm-old', ?)",
      oldDate,
    );
    db.run(
      `INSERT INTO ai_audit_logs
       (id, channel, mode, provider, model, prompt_version, action, confidence, reason, created_at)
       VALUES ('a-old', 'email', 'simulation', 'openai', 'gpt-4o-mini', 'v2', 'ignore', 0.2, 'test', ?)`,
      oldDate,
    );

    const backup = new BackupService(db, store);
    const res = backup.runRetentionCleanup(90, new Date("2026-12-22T00:00:00.000Z"));
    expect(res.deletedMessages).toBe(1);
    expect(res.deletedConversations).toBe(1);
    expect(res.deletedAuditLogs).toBe(1);
    expect(res.deletedDedupEntries).toBe(1);
    expect(convs.list()).toHaveLength(1);
    expect(convs.list()[0]?.id).toBe(newConv.id);
    db.close();
  });
});
