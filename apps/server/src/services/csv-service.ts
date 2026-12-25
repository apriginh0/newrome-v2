import type { AIAuditLog, Client, CsvImportResult, Guideline } from "@newrome/shared";
import type { ClientService } from "./client-service.js";
import type { GuidelineService } from "./guideline-service.js";

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

/**
 * Neutralizes CSV Formula Injection (Excel / LibreOffice Calc) by prefixing cells that
 * start with `=`, `+`, `-`, `@`, tab or CR with a single quote `'`.
 */
function neutralizeCsvFormula(str: string): string {
  return FORMULA_PREFIX_REGEX.test(str) ? `'${str}` : str;
}

function stripFormulaNeutralizer(str: string): string {
  return str.startsWith("'") && str.length > 1 && FORMULA_PREFIX_REGEX.test(str.slice(1))
    ? str.slice(1)
    : str;
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const str = neutralizeCsvFormula(raw);
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null | undefined>>,
): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return `${lines.join("\r\n")}\r\n`;
}

/**
 * RFC 4180 CSV parser supporting UTF-8 BOM, quoted multiline values, escaped quotes,
 * and automatic comma vs. semicolon detection (common in Brazilian/European Excel exports).
 */
export function parseCsv(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const delimiter = semiCount > commaCount ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function findColumnIndex(headers: string[], aliases: readonly string[]): number {
  return headers.findIndex((h) => aliases.includes(h));
}

export function exportClientsCsv(clients: readonly Client[]): string {
  return serializeCsv(
    ["name", "email", "whatsapp", "notes"],
    clients.map((c) => [c.name, c.email ?? "", c.whatsapp ? `+${c.whatsapp}` : "", c.notes ?? ""]),
  );
}

export function importClientsCsv(csvText: string, clientService: ClientService): CsvImportResult {
  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    return {
      imported: 0,
      skipped: 0,
      errors: [{ line: 1, message: "CSV must contain a header row and at least one data row" }],
    };
  }

  const headers = (rows[0] ?? []).map(normalizeHeader);
  const nameIdx = findColumnIndex(headers, ["name", "nome", "cliente", "client"]);
  const emailIdx = findColumnIndex(headers, ["email", "e_mail"]);
  const waIdx = findColumnIndex(headers, ["whatsapp", "telefone", "phone", "celular"]);
  const notesIdx = findColumnIndex(headers, ["notes", "observacoes", "obs"]);

  if (nameIdx === -1) {
    return {
      imported: 0,
      skipped: 0,
      errors: [{ line: 1, message: 'Missing required "name" / "nome" column' }],
    };
  }

  let imported = 0;
  let skipped = 0;
  const errors: Array<{ line: number; message: string }> = [];

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] ?? [];
    const name = stripFormulaNeutralizer(cols[nameIdx]?.trim() ?? "");
    const email = emailIdx >= 0 ? stripFormulaNeutralizer(cols[emailIdx]?.trim() ?? "") : "";
    const whatsapp = waIdx >= 0 ? stripFormulaNeutralizer(cols[waIdx]?.trim() ?? "") : "";
    const notes = notesIdx >= 0 ? stripFormulaNeutralizer(cols[notesIdx]?.trim() ?? "") : "";

    if (!name) {
      skipped += 1;
      errors.push({ line: i + 1, message: "Empty client name" });
      continue;
    }

    try {
      clientService.create({
        name,
        email: email || "",
        whatsapp: whatsapp || undefined,
        notes: notes || undefined,
      });
      imported += 1;
    } catch (err) {
      skipped += 1;
      errors.push({
        line: i + 1,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { imported, skipped, errors };
}

export function exportGuidelinesCsv(guidelines: readonly Guideline[]): string {
  return serializeCsv(
    ["title", "question", "answer", "category", "enabled"],
    guidelines.map((g) => [g.title, g.question, g.answer, g.category ?? "", g.enabled ? "1" : "0"]),
  );
}

export function importGuidelinesCsv(
  csvText: string,
  guidelineService: GuidelineService,
): CsvImportResult {
  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    return {
      imported: 0,
      skipped: 0,
      errors: [{ line: 1, message: "CSV must contain a header row and at least one data row" }],
    };
  }

  const headers = (rows[0] ?? []).map(normalizeHeader);
  const titleIdx = findColumnIndex(headers, ["title", "titulo"]);
  const questionIdx = findColumnIndex(headers, ["question", "pergunta", "contexto"]);
  const answerIdx = findColumnIndex(headers, ["answer", "resposta", "orientacao"]);
  const categoryIdx = findColumnIndex(headers, ["category", "categoria"]);
  const enabledIdx = findColumnIndex(headers, ["enabled", "ativo"]);

  if (questionIdx === -1 || answerIdx === -1) {
    return {
      imported: 0,
      skipped: 0,
      errors: [
        {
          line: 1,
          message: 'Missing required "question"/"pergunta" and "answer"/"resposta" columns',
        },
      ],
    };
  }

  let imported = 0;
  let skipped = 0;
  const errors: Array<{ line: number; message: string }> = [];

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] ?? [];
    const title = titleIdx >= 0 ? stripFormulaNeutralizer(cols[titleIdx]?.trim() ?? "") : "";
    const question = stripFormulaNeutralizer(cols[questionIdx]?.trim() ?? "");
    const answer = stripFormulaNeutralizer(cols[answerIdx]?.trim() ?? "");
    const category =
      categoryIdx >= 0 ? stripFormulaNeutralizer(cols[categoryIdx]?.trim() ?? "") : "";
    const enabledRaw = enabledIdx >= 0 ? (cols[enabledIdx]?.trim().toLowerCase() ?? "1") : "1";
    const enabled = !["0", "false", "nao", "no", "inativo"].includes(enabledRaw);

    if (!question || !answer) {
      skipped += 1;
      errors.push({ line: i + 1, message: "Missing question or answer" });
      continue;
    }

    try {
      guidelineService.create({
        title: title || undefined,
        question,
        answer,
        category: category || undefined,
        enabled,
      });
      imported += 1;
    } catch (err) {
      skipped += 1;
      errors.push({
        line: i + 1,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { imported, skipped, errors };
}

export function exportAuditLogsCsv(logs: readonly AIAuditLog[]): string {
  return serializeCsv(
    [
      "createdAt",
      "channel",
      "mode",
      "action",
      "confidence",
      "provider",
      "model",
      "inputTokens",
      "outputTokens",
      "estimatedCostUsd",
      "guardrailBlocked",
      "piiMasked",
      "reason",
      "simulatedReply",
    ],
    logs.map((l) => [
      l.createdAt,
      l.channel,
      l.mode,
      l.action,
      l.confidence,
      l.provider,
      l.model,
      l.inputTokens,
      l.outputTokens,
      l.estimatedCostUsd,
      l.guardrailBlocked,
      l.piiMasked,
      l.reason,
      l.simulatedReply ?? "",
    ]),
  );
}
