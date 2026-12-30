import { nanoid } from "nanoid";
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import type { Client, CreateClient, UpdateClient } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";

interface ClientRow {
  id: string;
  name: string;
  email: string | null;
  whatsapp: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function mapClient(row: ClientRow): Client {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    whatsapp: row.whatsapp,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Generates Brazilian 12/13-digit WhatsApp variants so legacy 8-digit WhatsApp JIDs
 * (e.g. `555188887777`) match modern 9th-digit registrations (`5551988887777`) and vice versa.
 */
export function buildBrazilPhoneVariants(digits: string): string[] {
  const clean = digits.replace(/\D+/g, "");
  if (!clean) return [];
  const variants = new Set<string>([clean]);

  if (clean.startsWith("55")) {
    if (clean.length === 13 && clean[4] === "9") {
      variants.add(`${clean.slice(0, 4)}${clean.slice(5)}`);
    } else if (clean.length === 12) {
      const firstSubscriberDigit = clean[4];
      if (firstSubscriberDigit && /[6-9]/.test(firstSubscriberDigit)) {
        variants.add(`${clean.slice(0, 4)}9${clean.slice(4)}`);
      }
    }
  }

  return Array.from(variants);
}

export function normalizeWhatsappNumber(
  raw: string | undefined,
  defaultCountryCode: string,
): string | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  const trimmed = raw.trim();
  const country = defaultCountryCode.toUpperCase() as CountryCode;
  const parsed = trimmed.startsWith("+")
    ? parsePhoneNumberFromString(trimmed)
    : parsePhoneNumberFromString(trimmed, country);

  if (!parsed || !parsed.isValid()) {
    throw new Error(`Invalid WhatsApp phone number: "${raw}"`);
  }
  return parsed.number.replace(/^\+/, "");
}

export class ClientService {
  private onPurgeHook?: (clientId: string) => void;

  constructor(
    private readonly db: DatabaseDriver,
    private readonly getDefaultCountryCode: () => string,
  ) {}

  setPurgeHook(fn: (clientId: string) => void): void {
    this.onPurgeHook = fn;
  }

  list(search?: string, pagination?: { limit?: number; offset?: number }): Client[] {
    const limit = Math.min(1000, Math.max(1, pagination?.limit ?? 500));
    const offset = Math.max(0, pagination?.offset ?? 0);
    if (search && search.trim()) {
      const pattern = `%${search.trim().toLowerCase()}%`;
      return this.db
        .all<ClientRow>(
          `SELECT * FROM clients
           WHERE lower(name) LIKE ? OR lower(coalesce(email, '')) LIKE ? OR coalesce(whatsapp, '') LIKE ?
           ORDER BY lower(name) ASC
           LIMIT ? OFFSET ?`,
          pattern,
          pattern,
          pattern,
          limit,
          offset,
        )
        .map(mapClient);
    }
    return this.db
      .all<ClientRow>(
        "SELECT * FROM clients ORDER BY lower(name) ASC LIMIT ? OFFSET ?",
        limit,
        offset,
      )
      .map(mapClient);
  }

  getById(id: string): Client | null {
    const row = this.db.get<ClientRow>("SELECT * FROM clients WHERE id = ?", id);
    return row ? mapClient(row) : null;
  }

  findByEmail(email: string): Client | null {
    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      return null;
    }
    const row = this.db.get<ClientRow>("SELECT * FROM clients WHERE lower(email) = ?", normalized);
    return row ? mapClient(row) : null;
  }

  findByWhatsapp(phoneOrDigits: string): Client | null {
    const variants = buildBrazilPhoneVariants(phoneOrDigits);
    if (variants.length === 0) {
      return null;
    }
    const placeholders = variants.map(() => "?").join(", ");
    const row = this.db.get<ClientRow>(
      `SELECT * FROM clients WHERE whatsapp IN (${placeholders}) LIMIT 1`,
      ...variants,
    );
    return row ? mapClient(row) : null;
  }

  findByName(name: string): Client | null {
    const normalized = name.trim().toLowerCase();
    if (!normalized) {
      return null;
    }
    const exact = this.db.get<ClientRow>("SELECT * FROM clients WHERE lower(name) = ?", normalized);
    if (exact) {
      return mapClient(exact);
    }
    const partial = this.db.all<ClientRow>(
      "SELECT * FROM clients WHERE lower(name) LIKE ? LIMIT 2",
      `%${normalized}%`,
    );
    return partial.length === 1 && partial[0] ? mapClient(partial[0]) : null;
  }

  private assertUniqueContacts(
    email: string | null,
    whatsapp: string | null,
    excludeId?: string,
  ): void {
    if (email) {
      const existingEmail = this.db.get<{ id: string }>(
        excludeId
          ? "SELECT id FROM clients WHERE lower(email) = ? AND id != ? LIMIT 1"
          : "SELECT id FROM clients WHERE lower(email) = ? LIMIT 1",
        ...(excludeId ? [email, excludeId] : [email]),
      );
      if (existingEmail) {
        throw new Error(`A client with email "${email}" already exists`);
      }
    }

    if (whatsapp) {
      const variants = buildBrazilPhoneVariants(whatsapp);
      const placeholders = variants.map(() => "?").join(", ");
      const existingWa = this.db.get<{ id: string }>(
        excludeId
          ? `SELECT id FROM clients WHERE whatsapp IN (${placeholders}) AND id != ? LIMIT 1`
          : `SELECT id FROM clients WHERE whatsapp IN (${placeholders}) LIMIT 1`,
        ...(excludeId ? [...variants, excludeId] : variants),
      );
      if (existingWa) {
        throw new Error(`A client with WhatsApp "+${whatsapp}" already exists`);
      }
    }
  }

  create(input: CreateClient): Client {
    const name = input.name.trim();
    if (!name) {
      throw new Error("Client name is required");
    }
    const email = input.email && input.email.trim() ? input.email.trim().toLowerCase() : null;
    const whatsapp = normalizeWhatsappNumber(input.whatsapp, this.getDefaultCountryCode());
    const notes = input.notes && input.notes.trim() ? input.notes.trim() : null;

    this.assertUniqueContacts(email, whatsapp);

    const now = new Date().toISOString();
    const id = nanoid();

    this.db.run(
      `INSERT INTO clients (id, name, email, whatsapp, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      name,
      email,
      whatsapp,
      notes,
      now,
      now,
    );

    const created = this.getById(id);
    if (!created) {
      throw new Error("Failed to read created client");
    }
    return created;
  }

  update(id: string, input: UpdateClient): Client | null {
    const existing = this.getById(id);
    if (!existing) {
      return null;
    }

    const name = input.name !== undefined ? input.name.trim() : existing.name;
    if (!name) {
      throw new Error("Client name is required");
    }
    const email =
      input.email !== undefined
        ? input.email.trim()
          ? input.email.trim().toLowerCase()
          : null
        : existing.email;
    const whatsapp =
      input.whatsapp !== undefined
        ? normalizeWhatsappNumber(input.whatsapp, this.getDefaultCountryCode())
        : existing.whatsapp;
    const notes =
      input.notes !== undefined ? (input.notes.trim() ? input.notes.trim() : null) : existing.notes;

    this.assertUniqueContacts(email, whatsapp, id);

    const now = new Date().toISOString();

    this.db.run(
      `UPDATE clients SET name = ?, email = ?, whatsapp = ?, notes = ?, updated_at = ? WHERE id = ?`,
      name,
      email,
      whatsapp,
      notes,
      now,
      id,
    );

    return this.getById(id);
  }

  delete(id: string): boolean {
    const result = this.db.run("DELETE FROM clients WHERE id = ?", id);
    return result.changes > 0;
  }

  /**
   * LGPD Art. 18 right-to-erasure: permanently deletes the client along with all
   * linked conversations, messages, pending drafts, queue entries, audit logs,
   * dispatches, legal cases, case reminders, documents (including FTS5) and CRM leads.
   */
  deleteAndPurgeHistory(id: string): {
    deleted: boolean;
    purgedConversations: number;
    purgedMessages: number;
    purgedCases: number;
    purgedDocuments: number;
    purgedLeads: number;
  } {
    const client = this.getById(id);
    if (!client) {
      return {
        deleted: false,
        purgedConversations: 0,
        purgedMessages: 0,
        purgedCases: 0,
        purgedDocuments: 0,
        purgedLeads: 0,
      };
    }

    return this.db.transaction(() => {
      const convIds = this.findLinkedConversationIds(client);
      let purgedMessages = 0;

      for (const convId of convIds) {
        this.db.run("DELETE FROM pending_drafts WHERE conversation_id = ?", convId);
        this.db.run("DELETE FROM outbound_queue WHERE conversation_id = ?", convId);
        this.db.run("DELETE FROM ai_audit_logs WHERE conversation_id = ?", convId);
        purgedMessages += this.db.run(
          "DELETE FROM messages WHERE conversation_id = ?",
          convId,
        ).changes;
        this.db.run("DELETE FROM conversations WHERE id = ?", convId);
      }

      // Purge linked documents (by client_id or via client's legal_cases) + FTS5 index
      const docRows = this.db.all<{ id: string }>(
        `SELECT id FROM case_documents
         WHERE client_id = ?
            OR case_id IN (SELECT id FROM legal_cases WHERE client_id = ?)`,
        id,
        id,
      );
      for (const doc of docRows) {
        this.db.run("DELETE FROM case_documents_fts WHERE document_id = ?", doc.id);
      }
      const purgedDocuments = this.db.run(
        `DELETE FROM case_documents
         WHERE client_id = ?
            OR case_id IN (SELECT id FROM legal_cases WHERE client_id = ?)`,
        id,
        id,
      ).changes;

      // Legal cases cascade-delete case_reminders and unlink djen_publications
      const purgedCases = this.db.run("DELETE FROM legal_cases WHERE client_id = ?", id).changes;
      const purgedLeads = this.db.run("DELETE FROM leads WHERE client_id = ?", id).changes;

      // Purge physical & DB client vault files and checklist items (LGPD Art. 18)
      this.onPurgeHook?.(id);
      this.db.run("DELETE FROM client_checklist_items WHERE client_id = ?", id);
      this.db.run("DELETE FROM client_files WHERE client_id = ?", id);

      this.db.run("DELETE FROM template_dispatches WHERE client_id = ?", id);
      const removed = this.db.run("DELETE FROM clients WHERE id = ?", id).changes > 0;
      return {
        deleted: removed,
        purgedConversations: convIds.length,
        purgedMessages,
        purgedCases,
        purgedDocuments,
        purgedLeads,
      };
    });
  }

  /**
   * LGPD Art. 18 portability dossier: exports the client record, legal cases, reminders,
   * documents, leads, conversations, messages and template dispatch logs with zero internal secrets.
   */
  exportDossier(id: string): {
    exportedAt: string;
    client: Client;
    cases: Record<string, unknown>[];
    caseReminders: Record<string, unknown>[];
    caseDocuments: Record<string, unknown>[];
    clientFiles: Record<string, unknown>[];
    clientChecklist: Record<string, unknown>[];
    leads: Record<string, unknown>[];
    conversations: Array<{
      conversation: Record<string, unknown>;
      messages: Record<string, unknown>[];
    }>;
    templateDispatches: Record<string, unknown>[];
  } | null {
    const client = this.getById(id);
    if (!client) return null;

    const convIds = this.findLinkedConversationIds(client);
    const conversations = convIds
      .map((convId) => {
        const conversation = this.db.get<Record<string, unknown>>(
          "SELECT * FROM conversations WHERE id = ?",
          convId,
        );
        if (!conversation) return null;
        const messages = this.db.all<Record<string, unknown>>(
          "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC",
          convId,
        );
        return { conversation, messages };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const templateDispatches = this.db.all<Record<string, unknown>>(
      "SELECT * FROM template_dispatches WHERE client_id = ? ORDER BY created_at DESC",
      id,
    );

    const cases = this.db.all<Record<string, unknown>>(
      "SELECT * FROM legal_cases WHERE client_id = ? ORDER BY updated_at DESC",
      client.id,
    );

    const caseReminders = this.db.all<Record<string, unknown>>(
      `SELECT r.* FROM case_reminders r
       JOIN legal_cases lc ON lc.id = r.case_id
       WHERE lc.client_id = ?
       ORDER BY r.due_at ASC`,
      client.id,
    );

    const caseDocuments = this.db.all<Record<string, unknown>>(
      `SELECT * FROM case_documents
       WHERE client_id = ?
          OR case_id IN (SELECT id FROM legal_cases WHERE client_id = ?)
       ORDER BY created_at DESC`,
      client.id,
      client.id,
    );

    const clientFiles = this.db.all<Record<string, unknown>>(
      "SELECT id, client_id, lead_id, category, filename, mime_type, size_bytes, origin, status, notes, created_at FROM client_files WHERE client_id = ? ORDER BY created_at DESC",
      client.id,
    );

    const clientChecklist = this.db.all<Record<string, unknown>>(
      "SELECT * FROM client_checklist_items WHERE client_id = ? ORDER BY is_essential DESC, created_at ASC",
      client.id,
    );

    const leads = this.db.all<Record<string, unknown>>(
      "SELECT * FROM leads WHERE client_id = ? ORDER BY updated_at DESC",
      client.id,
    );

    return {
      exportedAt: new Date().toISOString(),
      client,
      cases,
      caseReminders,
      caseDocuments,
      clientFiles,
      clientChecklist,
      leads,
      conversations,
      templateDispatches,
    };
  }

  /**
   * Identifies client IDs with WhatsApp configured who have ZERO prior WhatsApp
   * conversations in the Inbox (cold outreach carries higher ban risk).
   */
  findColdWhatsAppClientIds(clientIds: readonly string[]): string[] {
    const cold: string[] = [];
    for (const id of clientIds) {
      const client = this.getById(id);
      if (!client?.whatsapp) continue;
      const variants = buildBrazilPhoneVariants(client.whatsapp);
      const placeholders = variants.map(() => "?").join(", ");
      const existing = this.db.get<{ id: string }>(
        `SELECT id FROM conversations
         WHERE channel = 'whatsapp' AND (client_id = ? OR external_id IN (${placeholders}))
         LIMIT 1`,
        client.id,
        ...variants,
      );
      if (!existing) {
        cold.push(client.id);
      }
    }
    return cold;
  }

  private findLinkedConversationIds(client: Client): string[] {
    const ids = new Set<string>();
    for (const row of this.db.all<{ id: string }>(
      "SELECT id FROM conversations WHERE client_id = ?",
      client.id,
    )) {
      ids.add(row.id);
    }
    if (client.email) {
      for (const row of this.db.all<{ id: string }>(
        "SELECT id FROM conversations WHERE channel = 'email' AND lower(external_id) = ?",
        client.email.toLowerCase(),
      )) {
        ids.add(row.id);
      }
    }
    if (client.whatsapp) {
      const variants = buildBrazilPhoneVariants(client.whatsapp);
      const placeholders = variants.map(() => "?").join(", ");
      for (const row of this.db.all<{ id: string }>(
        `SELECT id FROM conversations WHERE channel = 'whatsapp' AND external_id IN (${placeholders})`,
        ...variants,
      )) {
        ids.add(row.id);
      }
    }
    return Array.from(ids);
  }
}
