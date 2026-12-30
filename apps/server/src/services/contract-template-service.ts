import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { extractText as extractPdfTextWithUnpdf } from "unpdf";
import type {
  ContractTemplate,
  CreateContractTemplate,
  UpdateContractTemplate,
} from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import { ensureSecureDir, writeFileAtomic } from "../paths.js";
import { DEFAULT_ESSENTIAL_CHECKLIST, sanitizeVaultFilename } from "./client-file-vault.js";
import { extractTextFromDocxBuffer } from "./docx-extractor.js";

interface ContractTemplateRow {
  id: string;
  title: string;
  area: string;
  description: string | null;
  filename: string | null;
  mime_type: string | null;
  size_bytes: number;
  relative_path: string | null;
  extracted_text: string;
  plain_language_summary: string;
  fillable_template_text: string | null;
  essential_checklist_json: string;
  active: number;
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

function mapContract(row: ContractTemplateRow): ContractTemplate {
  return {
    id: row.id,
    title: row.title,
    area: row.area,
    description: row.description,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    hasOriginalFile: Boolean(row.relative_path),
    extractedText: row.extracted_text,
    plainLanguageSummary: row.plain_language_summary,
    fillableTemplateText: row.fillable_template_text,
    essentialChecklist: safeJsonArray<string>(row.essential_checklist_json, [
      ...DEFAULT_ESSENTIAL_CHECKLIST,
    ]),
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function buildFallbackPlainSummary(title: string, extractedText: string): string {
  const lines = extractedText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const keyClauses = lines.filter((l) =>
    /cl[áa]usula|honor[áa]rio|%|sal[áa]rio|despesa|distrato|meu inss|objeto/i.test(l),
  );
  const snippet = (keyClauses.length > 0 ? keyClauses.slice(0, 12) : lines.slice(0, 10)).join("\n");
  return snippet
    ? `Resumo das condições previstas no contrato "${title}":\n${snippet}`
    : `Condições padrão definidas no contrato "${title}" do escritório.`;
}

export async function extractTextFromContractBuffer(
  buffer: Buffer,
  extension: string,
): Promise<string> {
  if (extension === ".docx") {
    return extractTextFromDocxBuffer(buffer);
  }
  if (extension === ".pdf") {
    try {
      const result = await extractPdfTextWithUnpdf(new Uint8Array(buffer), { mergePages: true });
      const text = typeof result.text === "string" ? result.text.trim() : "";
      if (text) return text;
    } catch {
      // Fall back to ASCII text scan if malformed PDF
    }
    return buffer
      .toString("latin1")
      .replace(/[^\x20-\x7E\xA0-\xFF\n\r]/g, " ")
      .trim()
      .slice(0, 60_000);
  }
  return buffer.toString("utf8").trim();
}

export class ContractTemplateService {
  constructor(
    private readonly db: DatabaseDriver,
    private readonly contractTemplatesDir: string,
  ) {}

  resolveTemplatePath(relativePath: string): string {
    const base = path.resolve(this.contractTemplatesDir);
    const target = path.resolve(base, relativePath);
    if (!target.startsWith(base + path.sep) && target !== base) {
      throw new Error(`Unsafe template path rejected: "${relativePath}"`);
    }
    return target;
  }

  list(): ContractTemplate[] {
    return this.db
      .all<ContractTemplateRow>(
        "SELECT * FROM contract_templates ORDER BY active DESC, updated_at DESC",
      )
      .map(mapContract);
  }

  getById(id: string): ContractTemplate | null {
    const row = this.db.get<ContractTemplateRow>(
      "SELECT * FROM contract_templates WHERE id = ?",
      id,
    );
    return row ? mapContract(row) : null;
  }

  getFile(id: string): { contract: ContractTemplate; absolutePath: string } | null {
    const row = this.db.get<ContractTemplateRow>(
      "SELECT * FROM contract_templates WHERE id = ?",
      id,
    );
    if (!row || !row.relative_path) return null;
    return {
      contract: mapContract(row),
      absolutePath: this.resolveTemplatePath(row.relative_path),
    };
  }

  async create(input: CreateContractTemplate): Promise<ContractTemplate> {
    const id = nanoid();
    const now = new Date().toISOString();
    let filename: string | null = null;
    let mimeType: string | null = null;
    let sizeBytes = 0;
    let relativePath: string | null = null;
    let extractedText = input.contentText?.trim() ?? "";

    if (input.contentBase64) {
      const buf = Buffer.from(input.contentBase64, "base64");
      if (buf.byteLength === 0) throw new Error("Contract file is empty");
      const {
        safeName,
        extension,
        mimeType: resolvedMime,
      } = sanitizeVaultFilename(
        input.filename || `${input.title}.pdf`,
        input.mimeType ?? undefined,
      );
      filename = safeName;
      mimeType = resolvedMime;
      sizeBytes = buf.byteLength;
      relativePath = `${id}_${safeName}`;
      const absPath = this.resolveTemplatePath(relativePath);
      ensureSecureDir(path.dirname(absPath));
      writeFileAtomic(absPath, buf, 0o600);
      if (!extractedText) {
        extractedText = await extractTextFromContractBuffer(buf, extension);
      }
    }

    const plainLanguageSummary =
      input.plainLanguageSummary?.trim() || buildFallbackPlainSummary(input.title, extractedText);
    const essentialChecklist =
      input.essentialChecklist && input.essentialChecklist.length > 0
        ? input.essentialChecklist
        : [...DEFAULT_ESSENTIAL_CHECKLIST];

    this.db.run(
      `INSERT INTO contract_templates
       (id, title, area, description, filename, mime_type, size_bytes, relative_path, extracted_text,
        plain_language_summary, fillable_template_text, essential_checklist_json, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.title.trim(),
      input.area.trim(),
      input.description?.trim() || null,
      filename,
      mimeType,
      sizeBytes,
      relativePath,
      extractedText,
      plainLanguageSummary,
      input.fillableTemplateText?.trim() || extractedText || null,
      JSON.stringify(essentialChecklist),
      input.active === false ? 0 : 1,
      now,
      now,
    );

    const created = this.getById(id);
    if (!created) throw new Error("Failed to read created contract template");
    return created;
  }

  async update(id: string, input: UpdateContractTemplate): Promise<ContractTemplate | null> {
    const existing = this.db.get<ContractTemplateRow>(
      "SELECT * FROM contract_templates WHERE id = ?",
      id,
    );
    if (!existing) return null;

    let filename = existing.filename;
    let mimeType = existing.mime_type;
    let sizeBytes = existing.size_bytes;
    let relativePath = existing.relative_path;
    let extractedText =
      input.contentText !== undefined ? input.contentText.trim() : existing.extracted_text;

    if (input.contentBase64) {
      const buf = Buffer.from(input.contentBase64, "base64");
      const {
        safeName,
        extension,
        mimeType: resolvedMime,
      } = sanitizeVaultFilename(
        input.filename || existing.filename || `${input.title ?? existing.title}.pdf`,
        input.mimeType ?? undefined,
      );
      if (existing.relative_path) {
        try {
          const oldAbs = this.resolveTemplatePath(existing.relative_path);
          if (fs.existsSync(oldAbs)) fs.unlinkSync(oldAbs);
        } catch {
          // ignore
        }
      }
      filename = safeName;
      mimeType = resolvedMime;
      sizeBytes = buf.byteLength;
      relativePath = `${id}_${safeName}`;
      const absPath = this.resolveTemplatePath(relativePath);
      ensureSecureDir(path.dirname(absPath));
      writeFileAtomic(absPath, buf, 0o600);
      extractedText = await extractTextFromContractBuffer(buf, extension);
    }

    this.db.run(
      `UPDATE contract_templates
       SET title = ?, area = ?, description = ?, filename = ?, mime_type = ?, size_bytes = ?,
           relative_path = ?, extracted_text = ?, plain_language_summary = ?,
           fillable_template_text = ?, essential_checklist_json = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      input.title?.trim() ?? existing.title,
      input.area?.trim() ?? existing.area,
      input.description !== undefined ? input.description?.trim() || null : existing.description,
      filename,
      mimeType,
      sizeBytes,
      relativePath,
      extractedText,
      input.plainLanguageSummary !== undefined
        ? input.plainLanguageSummary.trim()
        : existing.plain_language_summary,
      input.fillableTemplateText !== undefined
        ? input.fillableTemplateText?.trim() || null
        : existing.fillable_template_text,
      input.essentialChecklist
        ? JSON.stringify(input.essentialChecklist)
        : existing.essential_checklist_json,
      input.active !== undefined ? (input.active ? 1 : 0) : existing.active,
      new Date().toISOString(),
      id,
    );

    return this.getById(id);
  }

  delete(id: string): boolean {
    const existing = this.db.get<ContractTemplateRow>(
      "SELECT * FROM contract_templates WHERE id = ?",
      id,
    );
    if (!existing) return false;
    if (existing.relative_path) {
      try {
        const abs = this.resolveTemplatePath(existing.relative_path);
        if (fs.existsSync(abs)) fs.unlinkSync(abs);
      } catch {
        // ignore
      }
    }
    return this.db.run("DELETE FROM contract_templates WHERE id = ?", id).changes > 0;
  }
}
