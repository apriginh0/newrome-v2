import { nanoid } from "nanoid";
import type { CreateTemplate, Template, UpdateTemplate } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";

interface TemplateRow {
  id: string;
  trigger_key: string;
  subject: string;
  body: string;
  variables_json: string;
  created_at: string;
  updated_at: string;
}

function mapTemplate(row: TemplateRow): Template {
  return {
    id: row.id,
    triggerKey: row.trigger_key,
    subject: row.subject,
    body: row.body,
    variables: JSON.parse(row.variables_json) as string[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function extractTemplateVariables(subject: string, body: string): string[] {
  const regex = /\{([A-Z0-9_]+)\}/g;
  const vars = new Set<string>();
  for (const text of [subject, body]) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const name = match[1];
      if (name) {
        vars.add(name);
      }
    }
  }
  return Array.from(vars);
}

export function renderTemplateText(text: string, variables: Record<string, string>): string {
  return text.replace(/\{([A-Z0-9_]+)\}/g, (original, name: string) => {
    const upper = name.toUpperCase();
    const entry = Object.entries(variables).find(([key]) => key.toUpperCase() === upper);
    return entry ? entry[1] : original;
  });
}

export class TemplateService {
  constructor(private readonly db: DatabaseDriver) {}

  list(pagination?: { limit?: number; offset?: number }): Template[] {
    const limit = Math.min(1000, Math.max(1, pagination?.limit ?? 500));
    const offset = Math.max(0, pagination?.offset ?? 0);
    return this.db
      .all<TemplateRow>(
        "SELECT * FROM templates ORDER BY trigger_key ASC LIMIT ? OFFSET ?",
        limit,
        offset,
      )
      .map(mapTemplate);
  }

  getById(id: string): Template | null {
    const row = this.db.get<TemplateRow>("SELECT * FROM templates WHERE id = ?", id);
    return row ? mapTemplate(row) : null;
  }

  getByTriggerKey(triggerKey: string): Template | null {
    const normalized = triggerKey.trim().toUpperCase();
    const row = this.db.get<TemplateRow>(
      "SELECT * FROM templates WHERE trigger_key = ?",
      normalized,
    );
    return row ? mapTemplate(row) : null;
  }

  create(input: CreateTemplate): Template {
    const triggerKey = input.triggerKey.trim().toUpperCase();
    if (this.getByTriggerKey(triggerKey)) {
      throw new Error(`Trigger "${triggerKey}" already exists`);
    }
    const subject = input.subject.trim();
    const body = input.body.trim();
    const variables = input.variables?.length
      ? Array.from(new Set(input.variables.map((v) => v.trim().toUpperCase())))
      : extractTemplateVariables(subject, body);
    const now = new Date().toISOString();
    const id = nanoid();

    this.db.run(
      `INSERT INTO templates (id, trigger_key, subject, body, variables_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      triggerKey,
      subject,
      body,
      JSON.stringify(variables),
      now,
      now,
    );

    const created = this.getById(id);
    if (!created) {
      throw new Error("Failed to read created template");
    }
    return created;
  }

  update(id: string, input: UpdateTemplate): Template | null {
    const existing = this.getById(id);
    if (!existing) {
      return null;
    }

    const triggerKey =
      input.triggerKey !== undefined ? input.triggerKey.trim().toUpperCase() : existing.triggerKey;
    const conflict = this.db.get<{ id: string }>(
      "SELECT id FROM templates WHERE trigger_key = ? AND id != ?",
      triggerKey,
      id,
    );
    if (conflict) {
      throw new Error(`Trigger "${triggerKey}" is already in use`);
    }

    const subject = input.subject !== undefined ? input.subject.trim() : existing.subject;
    const body = input.body !== undefined ? input.body.trim() : existing.body;
    const variables =
      input.variables !== undefined
        ? Array.from(new Set(input.variables.map((v) => v.trim().toUpperCase())))
        : extractTemplateVariables(subject, body);
    const now = new Date().toISOString();

    this.db.run(
      `UPDATE templates SET trigger_key = ?, subject = ?, body = ?, variables_json = ?, updated_at = ? WHERE id = ?`,
      triggerKey,
      subject,
      body,
      JSON.stringify(variables),
      now,
      id,
    );
    return this.getById(id);
  }

  delete(id: string): boolean {
    const result = this.db.run("DELETE FROM templates WHERE id = ?", id);
    return result.changes > 0;
  }

  render(
    template: Template,
    clientName: string,
    extraVars?: Record<string, string>,
  ): { subject: string; body: string } {
    const merged: Record<string, string> = {
      ...extraVars,
      CLIENTE: clientName,
      CLIENT: clientName,
    };
    return {
      subject: renderTemplateText(template.subject, merged),
      body: renderTemplateText(template.body, merged),
    };
  }
}
