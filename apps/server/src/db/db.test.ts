import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NodeSqliteDriver } from "./driver.js";
import { runMigrations } from "./migrations.js";

describe("DatabaseDriver & Migrations", () => {
  it("aplica migrações de forma idempotente e cria todas as tabelas", () => {
    const db = new NodeSqliteDriver(":memory:");
    const first = runMigrations(db);
    expect(first).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    const second = runMigrations(db);
    expect(second).toEqual([]);

    const tables = new Set(
      db
        .all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")
        .map((r) => r.name),
    );

    for (const expected of [
      "schema_migrations",
      "clients",
      "guidelines",
      "templates",
      "conversations",
      "messages",
      "pending_drafts",
      "outbound_queue",
      "template_dispatches",
      "ai_audit_logs",
      "guideline_eval_cases",
      "message_dedup",
      "configs",
      "email_sync_state",
      "guidelines_fts",
    ]) {
      expect(tables.has(expected), `Tabela ausente: ${expected}`).toBe(true);
    }

    const fk = db.get<{ foreign_keys: number }>("PRAGMA foreign_keys");
    expect(fk?.foreign_keys).toBe(1);
    db.close();
  });

  it("habilita modo WAL em arquivo real e faz rollback em transação com erro", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-db-test-"));
    const dbPath = path.join(tmpDir, "test.db");
    const db = new NodeSqliteDriver(dbPath);
    try {
      runMigrations(db);
      const mode = db.get<{ journal_mode: string }>("PRAGMA journal_mode");
      expect(mode?.journal_mode.toLowerCase()).toBe("wal");

      expect(() =>
        db.transaction(() => {
          db.run(
            "INSERT INTO clients (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
            "c1",
            "Rollback Me",
            "2026-01-01T00:00:00Z",
            "2026-01-01T00:00:00Z",
          );
          throw new Error("boom");
        }),
      ).toThrow("boom");

      expect(db.get("SELECT * FROM clients WHERE id = 'c1'")).toBeUndefined();
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("cria backup automático pré-migração quando há migrações pendentes em arquivo real", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-premig-test-"));
    const dbPath = path.join(tmpDir, "newrome.db");
    const backupDir = path.join(tmpDir, "backups");
    const db = new NodeSqliteDriver(dbPath);
    try {
      // Seed minimal file content before running migrations so file size > 0
      db.exec("CREATE TABLE IF NOT EXISTS dummy_seed (id INTEGER PRIMARY KEY);");
      const applied = runMigrations(db, { dbFilePath: dbPath, backupDir });
      expect(applied.length).toBeGreaterThan(0);

      const backups = fs
        .readdirSync(backupDir)
        .filter((f) => f.startsWith("pre-migration-") && f.endsWith(".db"));
      expect(backups).toHaveLength(1);

      // Re-running with no pending migrations must NOT create redundant backups
      const second = runMigrations(db, { dbFilePath: dbPath, backupDir });
      expect(second).toEqual([]);
      const backupsAfter = fs
        .readdirSync(backupDir)
        .filter((f) => f.startsWith("pre-migration-") && f.endsWith(".db"));
      expect(backupsAfter).toHaveLength(1);
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
