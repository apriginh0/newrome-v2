import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { ensureSecureDir, ensureSecureFile } from "../paths.js";

export interface RunResult {
  changes: number;
  lastInsertRowid: number | bigint;
}

export interface DatabaseDriver {
  exec(sql: string): void;
  get<T = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T | undefined;
  all<T = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T[];
  run(sql: string, ...params: SQLInputValue[]): RunResult;
  transaction<T>(fn: () => T): T;
  close(): void;
}

export class NodeSqliteDriver implements DatabaseDriver {
  private readonly db: DatabaseSync;

  constructor(filename: string) {
    if (filename !== ":memory:") {
      ensureSecureDir(path.dirname(filename));
    }
    this.db = new DatabaseSync(filename);
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec("PRAGMA busy_timeout = 5000;");
    if (filename !== ":memory:") {
      this.db.exec("PRAGMA journal_mode = WAL;");
      ensureSecureFile(filename);
    }
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  get<T = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T | undefined {
    const stmt = this.db.prepare(sql);
    return stmt.get(...params) as T | undefined;
  }

  all<T = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T[] {
    const stmt = this.db.prepare(sql);
    return stmt.all(...params) as T[];
  }

  run(sql: string, ...params: SQLInputValue[]): RunResult {
    const stmt = this.db.prepare(sql);
    const result = stmt.run(...params);
    return {
      changes: Number(result.changes),
      lastInsertRowid: result.lastInsertRowid,
    };
  }

  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const value = fn();
      this.db.exec("COMMIT;");
      return value;
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  close(): void {
    this.db.close();
  }
}
