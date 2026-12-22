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
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class GuidelineService {
  constructor(private readonly db: DatabaseDriver) {}

  list(options?: { enabledOnly?: boolean; search?: string }): Guideline[] {
    const clauses: string[] = [];
    const params: string[] = [];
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
    return this.db
      .all<GuidelineRow>(`SELECT * FROM guidelines ${where} ORDER BY created_at ASC`, ...params)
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
    const category = input.category?.trim() ? input.category.trim() : null;
    const enabled = input.enabled === false ? 0 : 1;

    this.db.run(
      `INSERT INTO guidelines (id, title, question, answer, category, enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      title,
      input.question.trim(),
      input.answer.trim(),
      category,
      enabled,
      now,
      now,
    );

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
    const now = new Date().toISOString();

    this.db.run(
      `UPDATE guidelines SET title = ?, question = ?, answer = ?, category = ?, enabled = ?, updated_at = ? WHERE id = ?`,
      title,
      question,
      answer,
      category,
      enabled,
      now,
      id,
    );
    return this.getById(id);
  }

  delete(id: string): boolean {
    const result = this.db.run("DELETE FROM guidelines WHERE id = ?", id);
    return result.changes > 0;
  }
}
