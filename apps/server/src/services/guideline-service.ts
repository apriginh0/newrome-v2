import { nanoid } from "nanoid";
import type { CreateGuideline, Guideline, UpdateGuideline } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";

interface GuidelineRow {
  id: string;
  title: string;
  question: string;
  answer: string;
  category: string | null;
  enabled: number;
  allow_auto_reply?: number;
  created_at: string;
  updated_at: string;
}

function mapGuideline(row: GuidelineRow): Guideline {
  return {
    id: row.id,
    title: row.title,
    question: row.question,
    answer: row.answer,
    category: row.category,
    enabled: row.enabled === 1,
    allowAutoReply: row.allow_auto_reply !== 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Extracts safe unicode word tokens for FTS5 MATCH queries so arbitrary user
 * messages containing punctuation, quotes or FTS operators never trigger syntax errors.
 */
export function buildSafeFtsQuery(rawQuery: string): string | null {
  const rawTokens = rawQuery.match(/[\p{L}\p{N}]+/gu) ?? [];
  const filtered = rawTokens.filter((token) => token.length >= 2);
  const pool = filtered.length > 0 ? filtered : rawTokens;
  const unique = Array.from(new Set(pool.map((t) => t.toLowerCase()))).slice(0, 12);
  if (unique.length === 0) {
    return null;
  }
  return unique.map((token) => `"${token}"*`).join(" OR ");
}

export class GuidelineService {
  constructor(private readonly db: DatabaseDriver) {}

  list(options?: {
    enabledOnly?: boolean;
    search?: string;
    limit?: number;
    offset?: number;
  }): Guideline[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];
    if (options?.enabledOnly) {
      clauses.push("enabled = 1");
    }
    if (options?.search?.trim()) {
      const pattern = `%${options.search.trim().toLowerCase()}%`;
      clauses.push(
        "(lower(title) LIKE ? OR lower(question) LIKE ? OR lower(answer) LIKE ? OR lower(coalesce(category, '')) LIKE ?)",
      );
      params.push(pattern, pattern, pattern, pattern);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(1000, Math.max(1, options?.limit ?? 500));
    const offset = Math.max(0, options?.offset ?? 0);
    return this.db
      .all<GuidelineRow>(
        `SELECT * FROM guidelines ${where} ORDER BY created_at ASC LIMIT ? OFFSET ?`,
        ...params,
        limit,
        offset,
      )
      .map(mapGuideline);
  }

  getById(id: string): Guideline | null {
    const row = this.db.get<GuidelineRow>("SELECT * FROM guidelines WHERE id = ?", id);
    return row ? mapGuideline(row) : null;
  }

  create(input: CreateGuideline): Guideline {
    const now = new Date().toISOString();
    const id = nanoid();
    const title = input.title?.trim() || input.question.trim().slice(0, 80);
    const question = input.question.trim();
    const answer = input.answer.trim();
    const category = input.category?.trim() ? input.category.trim() : null;
    const enabled = input.enabled === false ? 0 : 1;
    const allowAutoReply = input.allowAutoReply === false ? 0 : 1;

    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO guidelines (id, title, question, answer, category, enabled, allow_auto_reply, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        title,
        question,
        answer,
        category,
        enabled,
        allowAutoReply,
        now,
        now,
      );
      this.syncFtsRow(id, title, question, answer);
    });

    const created = this.getById(id);
    if (!created) {
      throw new Error("Failed to read created guideline");
    }
    return created;
  }

  update(id: string, input: UpdateGuideline): Guideline | null {
    const existing = this.getById(id);
    if (!existing) {
      return null;
    }

    const title = input.title !== undefined ? input.title.trim() : existing.title;
    const question = input.question !== undefined ? input.question.trim() : existing.question;
    const answer = input.answer !== undefined ? input.answer.trim() : existing.answer;
    const category =
      input.category !== undefined
        ? input.category.trim()
          ? input.category.trim()
          : null
        : existing.category;
    const enabled =
      input.enabled !== undefined ? (input.enabled ? 1 : 0) : existing.enabled ? 1 : 0;
    const allowAutoReply =
      input.allowAutoReply !== undefined
        ? input.allowAutoReply
          ? 1
          : 0
        : existing.allowAutoReply === false
          ? 0
          : 1;
    const now = new Date().toISOString();

    this.db.transaction(() => {
      this.db.run(
        `UPDATE guidelines SET title = ?, question = ?, answer = ?, category = ?, enabled = ?, allow_auto_reply = ?, updated_at = ? WHERE id = ?`,
        title,
        question,
        answer,
        category,
        enabled,
        allowAutoReply,
        now,
        id,
      );
      this.syncFtsRow(id, title, question, answer);
    });
    return this.getById(id);
  }

  delete(id: string): boolean {
    return this.db.transaction(() => {
      const result = this.db.run("DELETE FROM guidelines WHERE id = ?", id);
      if (result.changes > 0) {
        this.deleteFtsRow(id);
      }
      return result.changes > 0;
    });
  }

  rebuildFtsIndex(): void {
    this.db.transaction(() => {
      this.db.run("DELETE FROM guidelines_fts");
      this.db.run(`
        INSERT INTO guidelines_fts (guideline_id, title, question, answer)
        SELECT id, title, question, answer FROM guidelines
      `);
    });
  }

  /**
   * For small knowledge bases (<= directLimitThreshold), returns all enabled guidelines.
   * For larger knowledge bases, retrieves the top-K most relevant enabled guidelines via SQLite FTS5 BM25.
   */
  searchRelevant(
    query: string,
    options?: { limit?: number; directLimitThreshold?: number },
  ): Guideline[] {
    const limit = Math.max(1, options?.limit ?? 15);
    const directLimitThreshold = Math.max(1, options?.directLimitThreshold ?? 30);

    const countRow = this.db.get<{ cnt: number }>(
      "SELECT count(*) as cnt FROM guidelines WHERE enabled = 1",
    );
    const totalEnabled = countRow?.cnt ?? 0;

    if (totalEnabled === 0) {
      return [];
    }

    if (totalEnabled <= directLimitThreshold) {
      return this.list({ enabledOnly: true });
    }

    const ftsQuery = buildSafeFtsQuery(query);
    if (ftsQuery) {
      try {
        const matched = this.db
          .all<GuidelineRow>(
            `SELECT g.*
             FROM guidelines_fts f
             INNER JOIN guidelines g ON g.id = f.guideline_id
             WHERE guidelines_fts MATCH ? AND g.enabled = 1
             ORDER BY bm25(guidelines_fts) ASC
             LIMIT ?`,
            ftsQuery,
            limit,
          )
          .map(mapGuideline);
        if (matched.length > 0) {
          return matched;
        }
      } catch {
        // Fallback below if FTS query fails unexpectedly
      }
    }

    return this.db
      .all<GuidelineRow>(
        "SELECT * FROM guidelines WHERE enabled = 1 ORDER BY updated_at DESC LIMIT ?",
        limit,
      )
      .map(mapGuideline);
  }

  private syncFtsRow(id: string, title: string, question: string, answer: string): void {
    this.db.run("DELETE FROM guidelines_fts WHERE guideline_id = ?", id);
    this.db.run(
      "INSERT INTO guidelines_fts (guideline_id, title, question, answer) VALUES (?, ?, ?, ?)",
      id,
      title,
      question,
      answer,
    );
  }

  private deleteFtsRow(id: string): void {
    this.db.run("DELETE FROM guidelines_fts WHERE guideline_id = ?", id);
  }
}
