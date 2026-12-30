import fs from "node:fs";
import path from "node:path";
import { ensureSecureDir } from "../paths.js";
import type { DatabaseDriver } from "./driver.js";

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export interface RunMigrationsOptions {
  dbFilePath?: string;
  backupDir?: string;
  maxBackups?: number;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: "001_initial",
    sql: `
      CREATE TABLE IF NOT EXISTS clients (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT,
        whatsapp TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_clients_email ON clients(email);
      CREATE INDEX IF NOT EXISTS idx_clients_whatsapp ON clients(whatsapp);

      CREATE TABLE IF NOT EXISTS guidelines (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        category TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS templates (
        id TEXT PRIMARY KEY,
        trigger_key TEXT NOT NULL UNIQUE,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        variables_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        channel TEXT NOT NULL CHECK(channel IN ('email', 'whatsapp')),
        external_id TEXT NOT NULL,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        contact_name TEXT NOT NULL,
        contact_address TEXT NOT NULL,
        human_paused_until TEXT,
        last_message_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(channel, external_id)
      );
      CREATE INDEX IF NOT EXISTS idx_conversations_last_msg ON conversations(last_message_at DESC);

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        channel TEXT NOT NULL CHECK(channel IN ('email', 'whatsapp')),
        direction TEXT NOT NULL CHECK(direction IN ('inbound', 'outbound')),
        sender TEXT NOT NULL,
        body TEXT NOT NULL,
        media_type TEXT,
        external_message_id TEXT,
        is_simulation INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);

      CREATE TABLE IF NOT EXISTS pending_drafts (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        channel TEXT NOT NULL CHECK(channel IN ('email', 'whatsapp')),
        incoming_message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
        suggested_reply TEXT NOT NULL,
        edited_reply TEXT,
        confidence REAL NOT NULL,
        action TEXT NOT NULL CHECK(action IN ('reply', 'draft', 'ignore', 'escalate')),
        reason TEXT NOT NULL,
        matched_guideline_ids_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected', 'expired')) DEFAULT 'pending',
        approval_code TEXT NOT NULL,
        created_at TEXT NOT NULL,
        resolved_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_drafts_status ON pending_drafts(status, created_at DESC);

      CREATE TABLE IF NOT EXISTS outbound_queue (
        id TEXT PRIMARY KEY,
        channel TEXT NOT NULL CHECK(channel IN ('email', 'whatsapp')),
        recipient TEXT NOT NULL,
        subject TEXT,
        body TEXT NOT NULL,
        in_reply_to TEXT,
        references_header TEXT,
        conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
        status TEXT NOT NULL CHECK(status IN ('queued', 'sending', 'sent', 'failed', 'cancelled')) DEFAULT 'queued',
        attempts INTEGER NOT NULL DEFAULT 0,
        next_attempt_at TEXT NOT NULL,
        last_error TEXT,
        created_at TEXT NOT NULL,
        sent_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_outbound_queue_status ON outbound_queue(status, next_attempt_at);

      CREATE TABLE IF NOT EXISTS template_dispatches (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        channel TEXT NOT NULL CHECK(channel IN ('email', 'whatsapp')),
        recipient TEXT NOT NULL,
        subject TEXT NOT NULL,
        rendered_body TEXT NOT NULL,
        source TEXT NOT NULL CHECK(source IN ('ui', 'remote_email')),
        status TEXT NOT NULL CHECK(status IN ('sent', 'failed', 'queued')),
        error TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_audit_logs (
        id TEXT PRIMARY KEY,
        conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
        channel TEXT NOT NULL CHECK(channel IN ('email', 'whatsapp', 'test')),
        mode TEXT NOT NULL CHECK(mode IN ('simulation', 'copilot', 'autonomous', 'hybrid')),
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        prompt_version TEXT NOT NULL,
        action TEXT NOT NULL CHECK(action IN ('reply', 'draft', 'ignore', 'escalate')),
        confidence REAL NOT NULL,
        reason TEXT NOT NULL,
        input_tokens INTEGER NOT NULL DEFAULT 0,
        output_tokens INTEGER NOT NULL DEFAULT 0,
        estimated_cost_usd REAL NOT NULL DEFAULT 0,
        guardrail_blocked INTEGER NOT NULL DEFAULT 0,
        guardrail_reason TEXT,
        pii_masked INTEGER NOT NULL DEFAULT 0,
        simulated_reply TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_created_at ON ai_audit_logs(created_at DESC);

      CREATE TABLE IF NOT EXISTS guideline_eval_cases (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        input_message TEXT NOT NULL,
        expected_action TEXT NOT NULL CHECK(expected_action IN ('reply', 'draft', 'ignore', 'escalate')),
        expected_substring TEXT,
        last_passed INTEGER,
        last_actual_action TEXT,
        last_run_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS message_dedup (
        channel TEXT NOT NULL CHECK(channel IN ('email', 'whatsapp')),
        external_message_id TEXT NOT NULL,
        processed_at TEXT NOT NULL,
        PRIMARY KEY(channel, external_message_id)
      );

      CREATE TABLE IF NOT EXISTS configs (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: "002_production_hardening",
    sql: `
      ALTER TABLE pending_drafts ADD COLUMN subject TEXT;
      ALTER TABLE pending_drafts ADD COLUMN in_reply_to TEXT;
      ALTER TABLE pending_drafts ADD COLUMN references_header TEXT;

      ALTER TABLE messages ADD COLUMN delivery_status TEXT NOT NULL DEFAULT 'sent';
      ALTER TABLE messages ADD COLUMN queue_item_id TEXT;
      CREATE INDEX IF NOT EXISTS idx_messages_queue_item ON messages(queue_item_id);

      CREATE TABLE IF NOT EXISTS email_sync_state (
        account_email TEXT PRIMARY KEY,
        mailbox TEXT NOT NULL,
        uid_validity INTEGER,
        last_uid INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 3,
    name: "003_guidelines_fts",
    sql: `
      CREATE VIRTUAL TABLE IF NOT EXISTS guidelines_fts USING fts5(
        guideline_id UNINDEXED,
        title,
        question,
        answer,
        tokenize = 'unicode61 remove_diacritics 2'
      );
      INSERT INTO guidelines_fts (guideline_id, title, question, answer)
      SELECT id, title, question, answer FROM guidelines;
    `,
  },
  {
    version: 4,
    name: "004_release_candidate",
    sql: `
      ALTER TABLE conversations ADD COLUMN last_subject TEXT;
      ALTER TABLE outbound_queue ADD COLUMN is_automated INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE template_dispatches ADD COLUMN queue_item_id TEXT;
      CREATE INDEX IF NOT EXISTS idx_template_dispatches_queue_item ON template_dispatches(queue_item_id);
    `,
  },
  {
    version: 5,
    name: "005_ga_hardening",
    sql: `
      CREATE INDEX IF NOT EXISTS idx_outbound_queue_channel_sent
        ON outbound_queue(channel, status, sent_at);
    `,
  },
  {
    version: 6,
    name: "006_legal_cases",
    sql: `
      CREATE TABLE IF NOT EXISTS legal_cases (
        id TEXT PRIMARY KEY,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        cnj_number TEXT,
        court TEXT,
        datajud_alias TEXT,
        area TEXT,
        status TEXT NOT NULL CHECK(status IN ('active', 'archived', 'closed')) DEFAULT 'active',
        opposing_party TEXT,
        notes TEXT,
        last_movement_text TEXT,
        last_movement_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_legal_cases_client ON legal_cases(client_id);
      CREATE INDEX IF NOT EXISTS idx_legal_cases_status ON legal_cases(status, updated_at DESC);

      CREATE TABLE IF NOT EXISTS case_reminders (
        id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL REFERENCES legal_cases(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        due_at TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('deadline', 'hearing', 'meeting', 'task')) DEFAULT 'deadline',
        notes TEXT,
        completed INTEGER NOT NULL DEFAULT 0,
        completed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_case_reminders_case ON case_reminders(case_id, due_at ASC);
      CREATE INDEX IF NOT EXISTS idx_case_reminders_due ON case_reminders(completed, due_at ASC);
    `,
  },
  {
    version: 7,
    name: "007_v22_legal_suite",
    sql: `
      CREATE TABLE IF NOT EXISTS djen_publications (
        id TEXT PRIMARY KEY,
        external_id TEXT NOT NULL UNIQUE,
        cnj_number TEXT,
        case_id TEXT REFERENCES legal_cases(id) ON DELETE SET NULL,
        court TEXT,
        publication_date TEXT NOT NULL,
        summary TEXT NOT NULL,
        raw_text TEXT NOT NULL,
        oab_number TEXT NOT NULL,
        oab_state TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('new', 'reviewed', 'drafted')) DEFAULT 'new',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_djen_pub_date ON djen_publications(publication_date DESC);
      CREATE INDEX IF NOT EXISTS idx_djen_pub_status ON djen_publications(status, publication_date DESC);

      CREATE TABLE IF NOT EXISTS case_documents (
        id TEXT PRIMARY KEY,
        case_id TEXT REFERENCES legal_cases(id) ON DELETE CASCADE,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        extracted_text TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_case_documents_case ON case_documents(case_id, created_at DESC);

      CREATE VIRTUAL TABLE IF NOT EXISTS case_documents_fts USING fts5(
        document_id UNINDEXED,
        title,
        extracted_text,
        tags,
        tokenize = 'unicode61 remove_diacritics 2'
      );

      CREATE TABLE IF NOT EXISTS leads (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        phone TEXT,
        email TEXT,
        source TEXT NOT NULL CHECK(source IN ('whatsapp', 'email', 'manual', 'referral')) DEFAULT 'manual',
        area TEXT,
        stage TEXT NOT NULL CHECK(stage IN ('new', 'triage', 'meeting', 'proposal', 'won', 'lost')) DEFAULT 'new',
        urgency TEXT NOT NULL CHECK(urgency IN ('low', 'medium', 'high')) DEFAULT 'medium',
        estimated_value_brl REAL,
        notes TEXT,
        conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_leads_stage ON leads(stage, updated_at DESC);
    `,
  },
  {
    version: 8,
    name: "008_pre_pilot_hardening",
    sql: `
      ALTER TABLE guidelines ADD COLUMN allow_auto_reply INTEGER NOT NULL DEFAULT 1;
    `,
  },
  {
    version: 9,
    name: "009_team_users_and_sessions",
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        role_label TEXT NOT NULL DEFAULT '',
        permission_level TEXT NOT NULL CHECK(permission_level IN ('level_1', 'level_2', 'level_3', 'level_4')),
        password_hash TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        last_activity_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);

      ALTER TABLE pending_drafts ADD COLUMN prepared_by_name TEXT;
      ALTER TABLE pending_drafts ADD COLUMN reviewed_by_name TEXT;
      ALTER TABLE messages ADD COLUMN actor_name TEXT;
    `,
  },
  {
    version: 10,
    name: "010_intake_contracts_and_client_files",
    sql: `
      CREATE TABLE IF NOT EXISTS contract_templates (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        area TEXT NOT NULL,
        description TEXT,
        filename TEXT,
        mime_type TEXT,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        relative_path TEXT,
        extracted_text TEXT NOT NULL DEFAULT '',
        plain_language_summary TEXT NOT NULL DEFAULT '',
        fillable_template_text TEXT,
        essential_checklist_json TEXT NOT NULL DEFAULT '[]',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_contract_templates_area ON contract_templates(area, active);

      CREATE TABLE IF NOT EXISTS intake_playbooks (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        area TEXT NOT NULL,
        description TEXT,
        contract_template_id TEXT REFERENCES contract_templates(id) ON DELETE SET NULL,
        trigger_keywords_json TEXT NOT NULL DEFAULT '[]',
        questions_json TEXT NOT NULL DEFAULT '[]',
        essential_checklist_json TEXT NOT NULL DEFAULT '[]',
        enabled INTEGER NOT NULL DEFAULT 1,
        is_system_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_intake_playbooks_enabled ON intake_playbooks(enabled, area);

      CREATE TABLE IF NOT EXISTS client_files (
        id TEXT PRIMARY KEY,
        client_id TEXT REFERENCES clients(id) ON DELETE CASCADE,
        lead_id TEXT REFERENCES leads(id) ON DELETE SET NULL,
        conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
        checklist_item_id TEXT,
        category TEXT NOT NULL DEFAULT 'Outros',
        filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        relative_path TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        origin TEXT NOT NULL CHECK(origin IN ('whatsapp', 'email', 'upload', 'in_person', 'generated')) DEFAULT 'upload',
        status TEXT NOT NULL CHECK(status IN ('received', 'verified', 'rejected_illegible')) DEFAULT 'received',
        notes TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_client_files_client ON client_files(client_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_client_files_lead ON client_files(lead_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS client_checklist_items (
        id TEXT PRIMARY KEY,
        client_id TEXT REFERENCES clients(id) ON DELETE CASCADE,
        lead_id TEXT REFERENCES leads(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending', 'received', 'in_person', 'waived')) DEFAULT 'pending',
        is_essential INTEGER NOT NULL DEFAULT 0,
        file_id TEXT REFERENCES client_files(id) ON DELETE SET NULL,
        received_origin TEXT,
        received_at TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_client_checklist_client ON client_checklist_items(client_id, created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_client_checklist_lead ON client_checklist_items(lead_id, created_at ASC);

      ALTER TABLE leads ADD COLUMN playbook_id TEXT REFERENCES intake_playbooks(id) ON DELETE SET NULL;
      ALTER TABLE leads ADD COLUMN contract_template_id TEXT REFERENCES contract_templates(id) ON DELETE SET NULL;
      ALTER TABLE leads ADD COLUMN qualification_json TEXT;
      ALTER TABLE leads ADD COLUMN signature_method TEXT;
      ALTER TABLE leads ADD COLUMN signed_at TEXT;

      ALTER TABLE pending_drafts ADD COLUMN attachment_file_id TEXT;
      ALTER TABLE outbound_queue ADD COLUMN attachment_file_id TEXT;
    `,
  },
];

function createPreMigrationBackup(
  db: DatabaseDriver,
  dbFilePath: string,
  targetVersion: number,
  backupDir?: string,
  maxBackups = 5,
): string | null {
  if (!dbFilePath || dbFilePath === ":memory:" || !fs.existsSync(dbFilePath)) {
    return null;
  }
  const stat = fs.statSync(dbFilePath);
  if (stat.size === 0) {
    return null;
  }

  const targetDir = backupDir ?? path.join(path.dirname(dbFilePath), "backups");
  ensureSecureDir(targetDir);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(targetDir, `pre-migration-v${targetVersion}-${stamp}.db`);
  const tmpBackupPath = `${backupPath}.tmp`;

  // Use SQLite native VACUUM INTO for a 100% consistent, WAL-safe snapshot without loading the DB into RAM.
  try {
    if (fs.existsSync(tmpBackupPath)) fs.unlinkSync(tmpBackupPath);
    const escapedPath = tmpBackupPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escapedPath}';`);
    try {
      fs.chmodSync(tmpBackupPath, 0o600);
    } catch {
      // chmod best-effort on Windows
    }
    fs.renameSync(tmpBackupPath, backupPath);
  } catch {
    if (fs.existsSync(tmpBackupPath)) {
      try {
        fs.unlinkSync(tmpBackupPath);
      } catch {
        // ignore
      }
    }
    try {
      db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      // best-effort fallback
    }
    fs.copyFileSync(dbFilePath, tmpBackupPath);
    try {
      fs.chmodSync(tmpBackupPath, 0o600);
    } catch {
      // chmod best-effort on Windows
    }
    fs.renameSync(tmpBackupPath, backupPath);
  }

  // Keep only the latest `maxBackups` pre-migration snapshots
  try {
    const entries = fs
      .readdirSync(targetDir)
      .filter((name) => name.startsWith("pre-migration-") && name.endsWith(".db"))
      .sort()
      .reverse();
    for (const stale of entries.slice(maxBackups)) {
      fs.unlinkSync(path.join(targetDir, stale));
    }
  } catch {
    // ignore cleanup failure
  }

  return backupPath;
}

export function runMigrations(db: DatabaseDriver, options?: RunMigrationsOptions): number[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set(
    db.all<{ version: number }>("SELECT version FROM schema_migrations").map((row) => row.version),
  );

  const pending = MIGRATIONS.filter((m) => !applied.has(m.version));
  if (pending.length === 0) {
    return [];
  }

  if (options?.dbFilePath) {
    const targetVersion = pending[pending.length - 1]?.version ?? 0;
    createPreMigrationBackup(
      db,
      options.dbFilePath,
      targetVersion,
      options.backupDir,
      options.maxBackups,
    );
  }

  const newlyApplied: number[] = [];
  for (const migration of pending) {
    db.transaction(() => {
      db.exec(migration.sql);
      db.run(
        "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
        migration.version,
        migration.name,
        new Date().toISOString(),
      );
    });
    newlyApplied.push(migration.version);
  }

  return newlyApplied;
}
