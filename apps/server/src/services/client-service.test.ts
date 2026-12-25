import { describe, expect, it } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { ClientService } from "./client-service.js";

describe("ClientService", () => {
  it("normaliza telefones usando DDI padrão configurável e aceita formato internacional", () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    let defaultCountry = "BR";
    const service = new ClientService(db, () => defaultCountry);

    const br = service.create({
      name: "Ana Brasil",
      email: "ANA@EXAMPLE.COM",
      whatsapp: "(11) 98765-4321",
    });
    expect(br.email).toBe("ana@example.com");
    expect(br.whatsapp).toBe("5511987654321");

    defaultCountry = "US";
    const us = service.create({
      name: "John US",
      whatsapp: "(415) 555-2671",
    });
    expect(us.whatsapp).toBe("14155552671");

    const intl = service.create({
      name: "Maria PT",
      whatsapp: "+351 912 345 678",
    });
    expect(intl.whatsapp).toBe("351912345678");

    expect(() => service.create({ name: "Invalido", whatsapp: "12345" })).toThrow();
    expect(service.list("john")).toHaveLength(1);
    expect(service.update(br.id, { notes: "Cliente VIP" })?.notes).toBe("Cliente VIP");
    expect(service.delete(us.id)).toBe(true);
    expect(service.getById(us.id)).toBeNull();
    db.close();
  });

  it("faz match do 9o dígito BR (12 vs 13 dígitos), bloqueia duplicidade e executa expurgo/dossiê LGPD", () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const service = new ClientService(db, () => "BR");

    // Registered with 13 digits (DDD 51 + 9 + 8 digits)
    const rs = service.create({
      name: "Carlos Gaúcho",
      email: "carlos@rs.com",
      whatsapp: "(51) 98888-7777",
    });
    expect(rs.whatsapp).toBe("5551988887777");

    // Legacy WhatsApp JID arrives with 12 digits (without 9th digit) -> must match!
    expect(service.findByWhatsapp("555188887777")?.id).toBe(rs.id);
    expect(service.findByWhatsapp("5551988887777")?.id).toBe(rs.id);

    // Duplicate email or equivalent 12-digit BR WhatsApp must be rejected
    expect(() => service.create({ name: "Dup Email", email: "CARLOS@RS.COM" })).toThrow(
      /already exists/i,
    );
    expect(() => service.create({ name: "Dup WA", whatsapp: "+55 51 98888-7777" })).toThrow(
      /already exists/i,
    );

    // Cold contact check before any conversation
    expect(service.findColdWhatsAppClientIds([rs.id])).toEqual([rs.id]);

    // Link a conversation + message, then verify dossier export and full LGPD purge
    db.run(
      `INSERT INTO conversations (id, channel, external_id, client_id, contact_name, contact_address, last_message_at, created_at, updated_at)
       VALUES ('conv-lgpd', 'whatsapp', '555188887777', ?, 'Carlos Gaúcho', '555188887777@s.whatsapp.net', '2026-12-22T00:00:00Z', '2026-12-22T00:00:00Z', '2026-12-22T00:00:00Z')`,
      rs.id,
    );
    db.run(
      `INSERT INTO messages (id, conversation_id, channel, direction, sender, body, created_at)
       VALUES ('msg-lgpd', 'conv-lgpd', 'whatsapp', 'inbound', '555188887777', 'Apague meus dados', '2026-12-22T00:00:00Z')`,
    );

    // Now no longer cold!
    expect(service.findColdWhatsAppClientIds([rs.id])).toEqual([]);

    const dossier = service.exportDossier(rs.id);
    expect(dossier?.client.name).toBe("Carlos Gaúcho");
    expect(dossier?.conversations).toHaveLength(1);
    expect(dossier?.conversations[0]?.messages).toHaveLength(1);

    const purged = service.deleteAndPurgeHistory(rs.id);
    expect(purged).toEqual({
      deleted: true,
      purgedConversations: 1,
      purgedMessages: 1,
      purgedCases: 0,
      purgedDocuments: 0,
      purgedLeads: 0,
    });
    expect(service.getById(rs.id)).toBeNull();
    expect(db.get("SELECT * FROM conversations WHERE id = 'conv-lgpd'")).toBeUndefined();
    expect(db.get("SELECT * FROM messages WHERE id = 'msg-lgpd'")).toBeUndefined();
    db.close();
  });
});
