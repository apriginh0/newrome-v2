import { nanoid } from "nanoid";
import type {
  CreateIntakePlaybook,
  IntakePlaybook,
  IntakeQuestion,
  UpdateIntakePlaybook,
} from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import { DEFAULT_ESSENTIAL_CHECKLIST } from "./client-file-vault.js";
import { FACTORY_INTAKE_PLAYBOOKS } from "./factory-intake-playbooks.js";

interface PlaybookRow {
  id: string;
  slug: string;
  name: string;
  area: string;
  description: string | null;
  contract_template_id: string | null;
  trigger_keywords_json: string;
  questions_json: string;
  essential_checklist_json: string;
  enabled: number;
  is_system_default: number;
  created_at: string;
  updated_at: string;
}

function safeJsonArray<T>(raw: string | null | undefined, fallback: T[] = []): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function mapPlaybook(row: PlaybookRow): IntakePlaybook {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    area: row.area,
    description: row.description,
    contractTemplateId: row.contract_template_id,
    triggerKeywords: safeJsonArray<string>(row.trigger_keywords_json),
    questions: safeJsonArray<IntakeQuestion>(row.questions_json),
    essentialChecklist: safeJsonArray<string>(row.essential_checklist_json, [
      ...DEFAULT_ESSENTIAL_CHECKLIST,
    ]),
    enabled: row.enabled === 1,
    isSystemDefault: row.is_system_default === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function normalizeForKeywordMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsKeywordWithBoundary(normalizedText: string, normalizedKeyword: string): boolean {
  if (!normalizedKeyword) return false;
  const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(normalizedKeyword)}(?![a-z0-9])`, "i");
  return pattern.test(normalizedText);
}

export class IntakePlaybookService {
  constructor(private readonly db: DatabaseDriver) {
    this.ensureFactorySeeded();
  }

  ensureFactorySeeded(): void {
    const existing = this.db.get<{ cnt: number }>("SELECT count(*) as cnt FROM intake_playbooks");
    if ((existing?.cnt ?? 0) > 0) return;
    this.seedMissingFactoryDefaults();
  }

  seedMissingFactoryDefaults(): IntakePlaybook[] {
    const now = new Date().toISOString();
    for (const seed of FACTORY_INTAKE_PLAYBOOKS) {
      const exists = this.db.get<{ id: string }>(
        "SELECT id FROM intake_playbooks WHERE slug = ?",
        seed.slug,
      );
      if (exists) continue;
      this.db.run(
        `INSERT INTO intake_playbooks
         (id, slug, name, area, description, contract_template_id, trigger_keywords_json, questions_json,
          essential_checklist_json, enabled, is_system_default, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, 1, 1, ?, ?)`,
        nanoid(),
        seed.slug,
        seed.name,
        seed.area,
        seed.description,
        JSON.stringify(seed.triggerKeywords),
        JSON.stringify(seed.questions),
        JSON.stringify(seed.essentialChecklist),
        now,
        now,
      );
    }
    return this.list();
  }

  list(): IntakePlaybook[] {
    return this.db
      .all<PlaybookRow>("SELECT * FROM intake_playbooks ORDER BY is_system_default DESC, name ASC")
      .map(mapPlaybook);
  }

  getById(id: string): IntakePlaybook | null {
    const row = this.db.get<PlaybookRow>("SELECT * FROM intake_playbooks WHERE id = ?", id);
    return row ? mapPlaybook(row) : null;
  }

  create(input: CreateIntakePlaybook): IntakePlaybook {
    const id = nanoid();
    const now = new Date().toISOString();
    const baseSlug = normalizeForKeywordMatch(input.name)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    const slug = `${baseSlug || "roteiro"}-${id.slice(0, 6).toLowerCase()}`;

    this.db.run(
      `INSERT INTO intake_playbooks
       (id, slug, name, area, description, contract_template_id, trigger_keywords_json, questions_json,
        essential_checklist_json, enabled, is_system_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      id,
      slug,
      input.name.trim(),
      input.area.trim(),
      input.description?.trim() || null,
      input.contractTemplateId ?? null,
      JSON.stringify(input.triggerKeywords ?? []),
      JSON.stringify(input.questions),
      JSON.stringify(input.essentialChecklist ?? [...DEFAULT_ESSENTIAL_CHECKLIST]),
      input.enabled === false ? 0 : 1,
      now,
      now,
    );

    const created = this.getById(id);
    if (!created) throw new Error("Failed to read created playbook");
    return created;
  }

  update(id: string, input: UpdateIntakePlaybook): IntakePlaybook | null {
    const existing = this.db.get<PlaybookRow>("SELECT * FROM intake_playbooks WHERE id = ?", id);
    if (!existing) return null;

    this.db.run(
      `UPDATE intake_playbooks
       SET name = ?, area = ?, description = ?, contract_template_id = ?, trigger_keywords_json = ?,
           questions_json = ?, essential_checklist_json = ?, enabled = ?, updated_at = ?
       WHERE id = ?`,
      input.name?.trim() ?? existing.name,
      input.area?.trim() ?? existing.area,
      input.description !== undefined ? input.description?.trim() || null : existing.description,
      input.contractTemplateId !== undefined
        ? input.contractTemplateId
        : existing.contract_template_id,
      input.triggerKeywords !== undefined
        ? JSON.stringify(input.triggerKeywords)
        : existing.trigger_keywords_json,
      input.questions !== undefined ? JSON.stringify(input.questions) : existing.questions_json,
      input.essentialChecklist !== undefined
        ? JSON.stringify(input.essentialChecklist)
        : existing.essential_checklist_json,
      input.enabled !== undefined ? (input.enabled ? 1 : 0) : existing.enabled,
      new Date().toISOString(),
      id,
    );

    return this.getById(id);
  }

  delete(id: string): boolean {
    return this.db.run("DELETE FROM intake_playbooks WHERE id = ?", id).changes > 0;
  }

  matchForText(text: string): IntakePlaybook | null {
    const normalized = normalizeForKeywordMatch(text);
    if (!normalized.trim()) return null;
    const playbooks = this.list().filter((p) => p.enabled);
    let best: { playbook: IntakePlaybook; score: number } | null = null;

    for (const pb of playbooks) {
      let score = 0;
      for (const kw of pb.triggerKeywords) {
        const cleanKw = normalizeForKeywordMatch(kw).trim();
        if (containsKeywordWithBoundary(normalized, cleanKw)) {
          score += cleanKw.includes(" ") ? 3 : cleanKw.length >= 6 ? 2 : 1;
        }
      }
      if (score > 0 && (!best || score > best.score)) {
        best = { playbook: pb, score };
      }
    }
    return best?.playbook ?? null;
  }
}
