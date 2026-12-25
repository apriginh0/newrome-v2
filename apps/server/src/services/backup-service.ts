import crypto from "node:crypto";
import type { EncryptedBackupEnvelope, RetentionRunResult } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import type { SecretStore } from "../security/secret-store.js";

interface BackupPayload {
  clients: Record<string, unknown>[];
  guidelines: Record<string, unknown>[];
  templates: Record<string, unknown>[];
  guideline_eval_cases: Record<string, unknown>[];
  legal_cases?: Record<string, unknown>[];
  case_reminders?: Record<string, unknown>[];
  case_documents?: Record<string, unknown>[];
  djen_publications?: Record<string, unknown>[];
  leads?: Record<string, unknown>[];
  users?: Record<string, unknown>[];
  configs: Record<string, unknown>[];
  conversations?: Record<string, unknown>[];
  messages?: Record<string, unknown>[];
  secrets?: Record<string, string>;
}

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;

export class BackupService {
  constructor(
    private readonly db: DatabaseDriver,
    private readonly secretStore: SecretStore,
  ) {}

  exportEncrypted(
    password: string,
    includeSecrets = false,
    includeHistory = false,
  ): EncryptedBackupEnvelope {
    const payload: BackupPayload = {
      clients: this.db.all("SELECT * FROM clients"),
      guidelines: this.db.all("SELECT * FROM guidelines"),
      templates: this.db.all("SELECT * FROM templates"),
      guideline_eval_cases: this.db.all("SELECT * FROM guideline_eval_cases"),
      legal_cases: this.db.all("SELECT * FROM legal_cases"),
      case_reminders: this.db.all("SELECT * FROM case_reminders"),
      case_documents: this.db.all("SELECT * FROM case_documents"),
      djen_publications: this.db.all("SELECT * FROM djen_publications"),
      leads: this.db.all("SELECT * FROM leads"),
      users: this.db.all("SELECT * FROM users"),
      configs: this.db.all("SELECT * FROM configs WHERE key NOT LIKE 'secret:%'"),
    };

    if (includeHistory) {
      payload.conversations = this.db.all("SELECT * FROM conversations");
      payload.messages = this.db.all("SELECT * FROM messages");
    }

    if (includeSecrets) {
      const secrets: Record<string, string> = {};
      for (const name of this.secretStore.listSecretNames()) {
        const value = this.secretStore.get(name);
        if (value !== null) {
          secrets[name] = value;
        }
      }
      payload.secrets = secrets;
    }

    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(password, salt, 32, SCRYPT_PARAMS);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(payload), "utf8"),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return {
      format: "newrome-backup",
      version: 1,
      createdAt: new Date().toISOString(),
      kdf: "scrypt",
      cipher: "aes-256-gcm",
      saltB64: salt.toString("base64"),
      ivB64: iv.toString("base64"),
      authTagB64: authTag.toString("base64"),
      ciphertextB64: ciphertext.toString("base64"),
    };
  }

  importEncrypted(
    password: string,
    envelope: EncryptedBackupEnvelope,
  ): {
    clients: number;
    guidelines: number;
    templates: number;
    evalCases: number;
    conversations: number;
    messages: number;
    cases: number;
    documents: number;
    leads: number;
    djenPublications: number;
    users: number;
  } {
    const salt = Buffer.from(envelope.saltB64, "base64");
    const iv = Buffer.from(envelope.ivB64, "base64");
    const authTag = Buffer.from(envelope.authTagB64, "base64");
    const ciphertext = Buffer.from(envelope.ciphertextB64, "base64");

    const key = crypto.scryptSync(password, salt, 32, SCRYPT_PARAMS);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);

    let decoded: string;
    try {
      decoded = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    } catch {
      throw new Error("Failed to decrypt backup: invalid password or corrupted file");
    }

    const payload = JSON.parse(decoded) as BackupPayload;

    this.db.transaction(() => {
      for (const c of payload.clients ?? []) {
        this.db.run(
          `INSERT INTO clients (id, name, email, whatsapp, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             email = excluded.email,
             whatsapp = excluded.whatsapp,
             notes = excluded.notes,
             updated_at = excluded.updated_at`,
          String(c["id"]),
          String(c["name"]),
          (c["email"] as string | null) ?? null,
          (c["whatsapp"] as string | null) ?? null,
          (c["notes"] as string | null) ?? null,
          String(c["created_at"]),
          String(c["updated_at"]),
        );
      }

      for (const g of payload.guidelines ?? []) {
        this.db.run(
          `INSERT INTO guidelines (id, title, question, answer, category, enabled, allow_auto_reply, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             title = excluded.title,
             question = excluded.question,
             answer = excluded.answer,
             category = excluded.category,
             enabled = excluded.enabled,
             allow_auto_reply = excluded.allow_auto_reply,
             updated_at = excluded.updated_at`,
          String(g["id"]),
          String(g["title"]),
          String(g["question"]),
          String(g["answer"]),
          (g["category"] as string | null) ?? null,
          Number(g["enabled"] ?? 1),
          Number(g["allow_auto_reply"] ?? 1),
          String(g["created_at"]),
          String(g["updated_at"]),
        );
      }

      for (const t of payload.templates ?? []) {
        this.db.run(
          `INSERT INTO templates (id, trigger_key, subject, body, variables_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             trigger_key = excluded.trigger_key,
             subject = excluded.subject,
             body = excluded.body,
             variables_json = excluded.variables_json,
             updated_at = excluded.updated_at`,
          String(t["id"]),
          String(t["trigger_key"]),
          String(t["subject"]),
          String(t["body"]),
          String(t["variables_json"] ?? "[]"),
          String(t["created_at"]),
          String(t["updated_at"]),
        );
      }

      for (const e of payload.guideline_eval_cases ?? []) {
        this.db.run(
          `INSERT INTO guideline_eval_cases
           (id, name, input_message, expected_action, expected_substring, last_passed, last_actual_action, last_run_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             input_message = excluded.input_message,
             expected_action = excluded.expected_action,
             expected_substring = excluded.expected_substring,
             updated_at = excluded.updated_at`,
          String(e["id"]),
          String(e["name"]),
          String(e["input_message"]),
          String(e["expected_action"]),
          (e["expected_substring"] as string | null) ?? null,
          e["last_passed"] === null || e["last_passed"] === undefined
            ? null
            : Number(e["last_passed"]),
          (e["last_actual_action"] as string | null) ?? null,
          (e["last_run_at"] as string | null) ?? null,
          String(e["created_at"]),
          String(e["updated_at"]),
        );
      }

      for (const cfg of payload.configs ?? []) {
        const key = String(cfg["key"]);
        if (key.startsWith("secret:")) {
          continue;
        }
        this.db.run(
          `INSERT INTO configs (key, value_json, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
          key,
          String(cfg["value_json"]),
          String(cfg["updated_at"]),
        );
      }

      if ((payload.guidelines?.length ?? 0) > 0) {
        const hasFts = this.db.get<{ name: string }>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'guidelines_fts'",
        );
        if (hasFts) {
          this.db.run("DELETE FROM guidelines_fts");
          this.db.run(`
            INSERT INTO guidelines_fts (guideline_id, title, question, answer)
            SELECT id, title, question, answer FROM guidelines
          `);
        }
      }

      const resolveExistingFk = (table: string, candidate: unknown): string | null => {
        if (typeof candidate !== "string" || !candidate) return null;
        const found = this.db.get<{ id: string }>(
          `SELECT id FROM ${table} WHERE id = ?`,
          candidate,
        );
        return found ? candidate : null;
      };

      for (const conv of payload.conversations ?? []) {
        this.db.run(
          `INSERT INTO conversations
           (id, channel, external_id, client_id, contact_name, contact_address, last_subject, human_paused_until, last_message_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             contact_name = excluded.contact_name,
             last_subject = COALESCE(excluded.last_subject, conversations.last_subject),
             last_message_at = excluded.last_message_at,
             updated_at = excluded.updated_at`,
          String(conv["id"]),
          String(conv["channel"]),
          String(conv["external_id"]),
          resolveExistingFk("clients", conv["client_id"]),
          String(conv["contact_name"]),
          String(conv["contact_address"]),
          (conv["last_subject"] as string | null) ?? null,
          (conv["human_paused_until"] as string | null) ?? null,
          String(conv["last_message_at"]),
          String(conv["created_at"]),
          String(conv["updated_at"]),
        );
      }

      for (const msg of payload.messages ?? []) {
        this.db.run(
          `INSERT OR IGNORE INTO messages
           (id, conversation_id, channel, direction, sender, body, media_type, external_message_id, is_simulation, delivery_status, queue_item_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          String(msg["id"]),
          String(msg["conversation_id"]),
          String(msg["channel"]),
          String(msg["direction"]),
          String(msg["sender"]),
          String(msg["body"]),
          (msg["media_type"] as string | null) ?? null,
          (msg["external_message_id"] as string | null) ?? null,
          Number(msg["is_simulation"] ?? 0),
          String(msg["delivery_status"] ?? "sent"),
          (msg["queue_item_id"] as string | null) ?? null,
          String(msg["created_at"]),
        );
      }

      for (const lc of payload.legal_cases ?? []) {
        this.db.run(
          `INSERT INTO legal_cases
           (id, client_id, title, cnj_number, court, datajud_alias, area, status, opposing_party, notes, last_movement_text, last_movement_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             title = excluded.title,
             cnj_number = excluded.cnj_number,
             court = excluded.court,
             status = excluded.status,
             last_movement_text = excluded.last_movement_text,
             last_movement_at = excluded.last_movement_at,
             updated_at = excluded.updated_at`,
          String(lc["id"]),
          resolveExistingFk("clients", lc["client_id"]),
          String(lc["title"]),
          (lc["cnj_number"] as string | null) ?? null,
          (lc["court"] as string | null) ?? null,
          (lc["datajud_alias"] as string | null) ?? null,
          (lc["area"] as string | null) ?? null,
          String(lc["status"] ?? "active"),
          (lc["opposing_party"] as string | null) ?? null,
          (lc["notes"] as string | null) ?? null,
          (lc["last_movement_text"] as string | null) ?? null,
          (lc["last_movement_at"] as string | null) ?? null,
          String(lc["created_at"]),
          String(lc["updated_at"]),
        );
      }

      for (const rem of payload.case_reminders ?? []) {
        const validCaseId = resolveExistingFk("legal_cases", rem["case_id"]);
        if (!validCaseId) continue;
        this.db.run(
          `INSERT INTO case_reminders
           (id, case_id, title, due_at, kind, notes, completed, completed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             title = excluded.title,
             due_at = excluded.due_at,
             completed = excluded.completed,
             completed_at = excluded.completed_at,
             updated_at = excluded.updated_at`,
          String(rem["id"]),
          validCaseId,
          String(rem["title"]),
          String(rem["due_at"]),
          String(rem["kind"] ?? "deadline"),
          (rem["notes"] as string | null) ?? null,
          Number(rem["completed"] ?? 0),
          (rem["completed_at"] as string | null) ?? null,
          String(rem["created_at"]),
          String(rem["updated_at"]),
        );
      }

      for (const doc of payload.case_documents ?? []) {
        this.db.run(
          `INSERT INTO case_documents
           (id, case_id, client_id, title, filename, mime_type, size_bytes, extracted_text, tags_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             title = excluded.title,
             extracted_text = excluded.extracted_text,
             tags_json = excluded.tags_json,
             updated_at = excluded.updated_at`,
          String(doc["id"]),
          resolveExistingFk("legal_cases", doc["case_id"]),
          resolveExistingFk("clients", doc["client_id"]),
          String(doc["title"]),
          String(doc["filename"]),
          String(doc["mime_type"] ?? "text/plain"),
          Number(doc["size_bytes"] ?? 0),
          String(doc["extracted_text"] ?? ""),
          String(doc["tags_json"] ?? "[]"),
          String(doc["created_at"]),
          String(doc["updated_at"]),
        );
      }

      if ((payload.case_documents?.length ?? 0) > 0) {
        const hasDocFts = this.db.get<{ name: string }>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'case_documents_fts'",
        );
        if (hasDocFts) {
          this.db.run("DELETE FROM case_documents_fts");
          const allDocs = this.db.all<{
            id: string;
            title: string;
            extracted_text: string;
            tags_json: string;
          }>("SELECT id, title, extracted_text, tags_json FROM case_documents");
          for (const d of allDocs) {
            let tagText = "";
            try {
              const parsedTags = JSON.parse(d.tags_json) as unknown;
              if (Array.isArray(parsedTags)) {
                tagText = parsedTags.map(String).join(" ");
              }
            } catch {
              tagText = "";
            }
            this.db.run(
              `INSERT INTO case_documents_fts (document_id, title, extracted_text, tags)
               VALUES (?, ?, ?, ?)`,
              d.id,
              d.title,
              d.extracted_text,
              tagText,
            );
          }
        }
      }

      for (const pub of payload.djen_publications ?? []) {
        this.db.run(
          `INSERT INTO djen_publications
           (id, external_id, cnj_number, case_id, court, publication_date, summary, raw_text, oab_number, oab_state, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(external_id) DO UPDATE SET
             case_id = COALESCE(excluded.case_id, djen_publications.case_id),
             status = excluded.status`,
          String(pub["id"]),
          String(pub["external_id"]),
          (pub["cnj_number"] as string | null) ?? null,
          resolveExistingFk("legal_cases", pub["case_id"]),
          (pub["court"] as string | null) ?? null,
          String(pub["publication_date"]),
          String(pub["summary"]),
          String(pub["raw_text"]),
          String(pub["oab_number"]),
          String(pub["oab_state"]),
          String(pub["status"] ?? "new"),
          String(pub["created_at"]),
        );
      }

      for (const lead of payload.leads ?? []) {
        // P0.2: Nullify conversation_id when restoring a standard backup without conversation history
        this.db.run(
          `INSERT INTO leads
           (id, name, phone, email, source, area, stage, urgency, estimated_value_brl, notes, conversation_id, client_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             stage = excluded.stage,
             urgency = excluded.urgency,
             notes = excluded.notes,
             client_id = excluded.client_id,
             updated_at = excluded.updated_at`,
          String(lead["id"]),
          String(lead["name"]),
          (lead["phone"] as string | null) ?? null,
          (lead["email"] as string | null) ?? null,
          String(lead["source"] ?? "manual"),
          (lead["area"] as string | null) ?? null,
          String(lead["stage"] ?? "new"),
          String(lead["urgency"] ?? "medium"),
          lead["estimated_value_brl"] === null || lead["estimated_value_brl"] === undefined
            ? null
            : Number(lead["estimated_value_brl"]),
          (lead["notes"] as string | null) ?? null,
          resolveExistingFk("conversations", lead["conversation_id"]),
          resolveExistingFk("clients", lead["client_id"]),
          String(lead["created_at"]),
          String(lead["updated_at"]),
        );
      }

      for (const usr of payload.users ?? []) {
        this.db.run(
          `INSERT INTO users
           (id, username, display_name, role_label, permission_level, password_hash, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             display_name = excluded.display_name,
             role_label = excluded.role_label,
             permission_level = excluded.permission_level,
             password_hash = excluded.password_hash,
             active = excluded.active,
             updated_at = excluded.updated_at`,
          String(usr["id"]),
          String(usr["username"]).toLowerCase(),
          String(usr["display_name"]),
          String(usr["role_label"] ?? ""),
          String(usr["permission_level"] ?? "level_1"),
          String(usr["password_hash"]),
          Number(usr["active"] ?? 1),
          String(usr["created_at"]),
          String(usr["updated_at"]),
        );
      }

      if (payload.secrets) {
        for (const [name, value] of Object.entries(payload.secrets)) {
          this.secretStore.set(name, value);
        }
      }
    });

    return {
      clients: payload.clients?.length ?? 0,
      guidelines: payload.guidelines?.length ?? 0,
      templates: payload.templates?.length ?? 0,
      evalCases: payload.guideline_eval_cases?.length ?? 0,
      conversations: payload.conversations?.length ?? 0,
      messages: payload.messages?.length ?? 0,
      cases: payload.legal_cases?.length ?? 0,
      documents: payload.case_documents?.length ?? 0,
      leads: payload.leads?.length ?? 0,
      djenPublications: payload.djen_publications?.length ?? 0,
      users: payload.users?.length ?? 0,
    };
  }

  runRetentionCleanup(retentionDays: number, now = new Date()): RetentionRunResult {
    const cutoffIso = new Date(now.getTime() - retentionDays * 86_400_000).toISOString();

    return this.db.transaction(() => {
      const deletedMessages = this.db.run(
        "DELETE FROM messages WHERE created_at < ?",
        cutoffIso,
      ).changes;
      const deletedConversations = this.db.run(
        `DELETE FROM conversations
         WHERE last_message_at < ?
         AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = conversations.id)`,
        cutoffIso,
      ).changes;
      const deletedAuditLogs = this.db.run(
        "DELETE FROM ai_audit_logs WHERE created_at < ?",
        cutoffIso,
      ).changes;
      const deletedDedupEntries = this.db.run(
        "DELETE FROM message_dedup WHERE processed_at < ?",
        cutoffIso,
      ).changes;

      return {
        deletedMessages,
        deletedConversations,
        deletedAuditLogs,
        deletedDedupEntries,
        cutoffIso,
      };
    });
  }
}
