import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import type {
  ChecklistItemStatus,
  ClientChecklistItem,
  ClientFile,
  ClientFileOrigin,
  ClientFileStatus,
  ClientFolderSummary,
} from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import { ensureSecureDir, writeFileAtomic } from "../paths.js";
import { ClientChecklistRepo, DEFAULT_ESSENTIAL_CHECKLIST } from "./client-checklist-repo.js";

export { DEFAULT_ESSENTIAL_CHECKLIST } from "./client-checklist-repo.js";

const MAX_CLIENT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_VAULT_EXTENSIONS = new Set([
  ".pdf",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".docx",
  ".txt",
]);

interface ClientFileRow {
  id: string;
  client_id: string | null;
  lead_id: string | null;
  conversation_id: string | null;
  checklist_item_id: string | null;
  category: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  relative_path: string;
  sha256: string;
  origin: ClientFileOrigin;
  status: ClientFileStatus;
  notes: string | null;
  created_at: string;
}

function mapFile(row: ClientFileRow): ClientFile {
  return {
    id: row.id,
    clientId: row.client_id,
    leadId: row.lead_id,
    conversationId: row.conversation_id,
    checklistItemId: row.checklist_item_id,
    category: row.category,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    origin: row.origin,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

export function sanitizeVaultFilename(
  rawFilename: string,
  fallbackMime?: string,
): { safeName: string; extension: string; mimeType: string } {
  const base = path.basename(rawFilename.replace(/\\/g, "/"));
  const cleaned = Array.from(base)
    .filter((ch) => ch.charCodeAt(0) >= 32 && !'<>:"|?*'.includes(ch))
    .join("")
    .trim();
  let ext = path.extname(cleaned).toLowerCase();
  let safeName = cleaned;

  if (!ext && fallbackMime) {
    const mimeMap: Record<string, string> = {
      "application/pdf": ".pdf",
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp",
      "text/plain": ".txt",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    };
    const inferred = mimeMap[fallbackMime.toLowerCase()];
    if (inferred) {
      ext = inferred;
      safeName = `${cleaned || "arquivo"}${inferred}`;
    }
  }

  if (!safeName || safeName === "." || safeName === "..") {
    throw new Error(`Invalid filename: "${rawFilename}"`);
  }
  if (ext === ".doc") {
    throw new Error(
      'Legacy Word 97-2003 (.doc) binary format is not supported. Save the file as ".docx" or ".pdf".',
    );
  }
  if (!ALLOWED_VAULT_EXTENSIONS.has(ext)) {
    throw new Error(
      `Unsupported file extension "${ext || "(none)"}". Allowed: ${Array.from(ALLOWED_VAULT_EXTENSIONS).join(", ")}`,
    );
  }

  const mimeByExt: Record<string, string> = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".txt": "text/plain; charset=utf-8",
  };
  return {
    safeName,
    extension: ext,
    mimeType: fallbackMime?.trim() || mimeByExt[ext] || "application/octet-stream",
  };
}

function sanitizeOwnerSegment(ownerType: "client" | "lead", ownerId: string): string {
  const safeId = ownerId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) throw new Error(`Invalid owner id: "${ownerId}"`);
  return `${ownerType}_${safeId}`;
}

export class ClientFileVaultService {
  private readonly checklistRepo: ClientChecklistRepo;

  constructor(
    private readonly db: DatabaseDriver,
    private readonly baseDir: string,
  ) {
    this.checklistRepo = new ClientChecklistRepo(db);
  }

  resolveAbsolutePath(relativePath: string): string {
    const resolvedBase = path.resolve(this.baseDir);
    const resolvedTarget = path.resolve(resolvedBase, relativePath);
    if (!resolvedTarget.startsWith(resolvedBase + path.sep) && resolvedTarget !== resolvedBase) {
      throw new Error(`Unsafe vault path rejected: "${relativePath}"`);
    }
    return resolvedTarget;
  }

  getOwnerFolderPath(ownerType: "client" | "lead", ownerId: string): string {
    const folder = sanitizeOwnerSegment(ownerType, ownerId);
    return this.resolveAbsolutePath(folder);
  }

  private assertChecklistMatchesOwner(
    checklistItemId: string,
    owner: { clientId?: string | null; leadId?: string | null },
  ): void {
    const item = this.checklistRepo.getById(checklistItemId);
    if (!item) {
      throw new Error(`Checklist item not found: "${checklistItemId}"`);
    }
    const sameClient = Boolean(owner.clientId && item.clientId === owner.clientId);
    const sameLead = Boolean(owner.leadId && item.leadId === owner.leadId);
    if (!sameClient && !sameLead) {
      throw new Error("Checklist item belongs to a different client or lead");
    }
  }

  ensureEssentialChecklist(
    owner: { clientId?: string | null; leadId?: string | null },
    labels: readonly string[] = DEFAULT_ESSENTIAL_CHECKLIST,
  ): ClientChecklistItem[] {
    return this.checklistRepo.ensureEssential(owner, labels);
  }

  listChecklist(owner: {
    clientId?: string | null;
    leadId?: string | null;
  }): ClientChecklistItem[] {
    return this.checklistRepo.list(owner);
  }

  addChecklistItem(input: {
    clientId?: string | null;
    leadId?: string | null;
    label: string;
    isEssential?: boolean;
    notes?: string | null;
  }): ClientChecklistItem {
    return this.checklistRepo.add(input);
  }

  updateChecklistItem(
    id: string,
    patch: {
      label?: string;
      status?: ChecklistItemStatus;
      fileId?: string | null;
      receivedOrigin?: ClientFileOrigin | null;
      notes?: string | null;
    },
  ): ClientChecklistItem | null {
    return this.checklistRepo.update(id, patch);
  }

  deleteChecklistItem(id: string): boolean {
    return this.checklistRepo.delete(id);
  }

  buildPendingDocsReminderMessage(
    clientName: string,
    owner: { clientId?: string; leadId?: string },
  ): { message: string; pendingLabels: string[] } {
    return this.checklistRepo.buildPendingReminderMessage(clientName, owner);
  }

  saveFile(input: {
    clientId?: string | null;
    leadId?: string | null;
    conversationId?: string | null;
    checklistItemId?: string | null;
    category?: string;
    filename: string;
    mimeType?: string;
    data: Buffer;
    origin?: ClientFileOrigin;
    notes?: string | null;
  }): ClientFile {
    if (!input.clientId && !input.leadId) {
      throw new Error("Client file must belong to a client or lead");
    }
    if (input.checklistItemId) {
      this.assertChecklistMatchesOwner(input.checklistItemId, {
        clientId: input.clientId,
        leadId: input.leadId,
      });
    }
    if (input.data.byteLength === 0) {
      throw new Error("File content is empty");
    }
    if (input.data.byteLength > MAX_CLIENT_FILE_BYTES) {
      throw new Error(`File exceeds maximum allowed size (${MAX_CLIENT_FILE_BYTES} bytes)`);
    }

    const { safeName, mimeType } = sanitizeVaultFilename(input.filename, input.mimeType);
    const sha256 = crypto.createHash("sha256").update(input.data).digest("hex");

    const existingDup = input.clientId
      ? this.db.get<ClientFileRow>(
          "SELECT * FROM client_files WHERE client_id = ? AND sha256 = ? LIMIT 1",
          input.clientId,
          sha256,
        )
      : this.db.get<ClientFileRow>(
          "SELECT * FROM client_files WHERE lead_id = ? AND sha256 = ? LIMIT 1",
          input.leadId ?? "",
          sha256,
        );
    if (existingDup) {
      if (input.checklistItemId) {
        this.linkFileToChecklist(existingDup.id, input.checklistItemId, existingDup.origin);
      }
      return mapFile(existingDup);
    }

    const id = nanoid();
    const ownerType = input.clientId ? "client" : "lead";
    const ownerId = (input.clientId ?? input.leadId)!;
    const ownerFolder = sanitizeOwnerSegment(ownerType, ownerId);
    const relativePath = path.join(ownerFolder, `${id}_${safeName}`);
    const absPath = this.resolveAbsolutePath(relativePath);
    ensureSecureDir(path.dirname(absPath));
    writeFileAtomic(absPath, input.data, 0o600);

    const origin: ClientFileOrigin = input.origin ?? "upload";
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO client_files
       (id, client_id, lead_id, conversation_id, checklist_item_id, category, filename, mime_type, size_bytes, relative_path, sha256, origin, status, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', ?, ?)`,
      id,
      input.clientId ?? null,
      input.leadId ?? null,
      input.conversationId ?? null,
      input.checklistItemId ?? null,
      input.category?.trim() || "Outros",
      safeName,
      mimeType,
      input.data.byteLength,
      relativePath,
      sha256,
      origin,
      input.notes?.trim() || null,
      now,
    );

    if (input.checklistItemId) {
      this.linkFileToChecklist(id, input.checklistItemId, origin);
    }

    const row = this.db.get<ClientFileRow>("SELECT * FROM client_files WHERE id = ?", id);
    if (!row) throw new Error("Failed to read stored client file");
    return mapFile(row);
  }

  private linkFileToChecklist(
    fileId: string,
    checklistItemId: string,
    origin: ClientFileOrigin,
  ): void {
    this.db.run(
      "UPDATE client_files SET checklist_item_id = ? WHERE id = ?",
      checklistItemId,
      fileId,
    );
    this.checklistRepo.update(checklistItemId, {
      status: origin === "in_person" ? "in_person" : "received",
      fileId,
      receivedOrigin: origin,
    });
  }

  listFiles(owner: { clientId?: string | null; leadId?: string | null }): ClientFile[] {
    if (owner.clientId && owner.leadId) {
      return this.db
        .all<ClientFileRow>(
          "SELECT * FROM client_files WHERE client_id = ? OR lead_id = ? ORDER BY created_at DESC",
          owner.clientId,
          owner.leadId,
        )
        .map(mapFile);
    }
    if (owner.clientId) {
      return this.db
        .all<ClientFileRow>(
          "SELECT * FROM client_files WHERE client_id = ? ORDER BY created_at DESC",
          owner.clientId,
        )
        .map(mapFile);
    }
    if (owner.leadId) {
      return this.db
        .all<ClientFileRow>(
          "SELECT * FROM client_files WHERE lead_id = ? ORDER BY created_at DESC",
          owner.leadId,
        )
        .map(mapFile);
    }
    return [];
  }

  getFileWithPath(id: string): { file: ClientFile; absolutePath: string } | null {
    const row = this.db.get<ClientFileRow>("SELECT * FROM client_files WHERE id = ?", id);
    if (!row) return null;
    return {
      file: mapFile(row),
      absolutePath: this.resolveAbsolutePath(row.relative_path),
    };
  }

  updateFile(
    id: string,
    patch: {
      category?: string;
      status?: ClientFileStatus;
      checklistItemId?: string | null;
      notes?: string | null;
    },
  ): ClientFile | null {
    const existing = this.db.get<ClientFileRow>("SELECT * FROM client_files WHERE id = ?", id);
    if (!existing) return null;
    if (patch.checklistItemId) {
      this.assertChecklistMatchesOwner(patch.checklistItemId, {
        clientId: existing.client_id,
        leadId: existing.lead_id,
      });
    }
    this.db.run(
      `UPDATE client_files SET category = ?, status = ?, checklist_item_id = ?, notes = ? WHERE id = ?`,
      patch.category?.trim() ?? existing.category,
      patch.status ?? existing.status,
      patch.checklistItemId !== undefined ? patch.checklistItemId : existing.checklist_item_id,
      patch.notes !== undefined ? patch.notes?.trim() || null : existing.notes,
      id,
    );
    if (patch.checklistItemId) {
      this.checklistRepo.update(patch.checklistItemId, {
        status: existing.origin === "in_person" ? "in_person" : "received",
        fileId: id,
        receivedOrigin: existing.origin,
      });
    }
    const updated = this.db.get<ClientFileRow>("SELECT * FROM client_files WHERE id = ?", id);
    return updated ? mapFile(updated) : null;
  }

  deleteFile(id: string): boolean {
    const row = this.db.get<ClientFileRow>("SELECT * FROM client_files WHERE id = ?", id);
    if (!row) return false;
    try {
      const absPath = this.resolveAbsolutePath(row.relative_path);
      if (fs.existsSync(absPath)) fs.unlinkSync(absPath);
    } catch {
      // ignore missing file on disk
    }
    return this.db.run("DELETE FROM client_files WHERE id = ?", id).changes > 0;
  }

  getFolderSummary(
    ownerType: "client" | "lead",
    ownerId: string,
    autoEnsureEssential = true,
  ): ClientFolderSummary {
    const owner = ownerType === "client" ? { clientId: ownerId } : { leadId: ownerId };
    const checklist = autoEnsureEssential
      ? this.ensureEssentialChecklist(owner)
      : this.listChecklist(owner);
    const files = this.listFiles(owner);
    const receivedChecklist = checklist.filter(
      (i) => i.status === "received" || i.status === "in_person" || i.status === "waived",
    ).length;
    return {
      ownerType,
      ownerId,
      folderPath: this.getOwnerFolderPath(ownerType, ownerId),
      totalChecklist: checklist.length,
      receivedChecklist,
      pendingChecklist: checklist.length - receivedChecklist,
      files,
      checklist,
    };
  }

  linkLeadAssetsToClient(leadId: string, clientId: string): void {
    const leadFiles = this.db.all<ClientFileRow>(
      "SELECT * FROM client_files WHERE lead_id = ?",
      leadId,
    );
    const clientFolder = sanitizeOwnerSegment("client", clientId);
    const targetDir = this.resolveAbsolutePath(clientFolder);
    ensureSecureDir(targetDir);

    for (const row of leadFiles) {
      const oldAbs = this.resolveAbsolutePath(row.relative_path);
      const nextRel = path.join(clientFolder, path.basename(row.relative_path));
      const newAbs = this.resolveAbsolutePath(nextRel);
      if (oldAbs !== newAbs && fs.existsSync(oldAbs)) {
        try {
          fs.renameSync(oldAbs, newAbs);
        } catch {
          fs.copyFileSync(oldAbs, newAbs);
          fs.unlinkSync(oldAbs);
        }
      }
      this.db.run(
        "UPDATE client_files SET client_id = ?, relative_path = ? WHERE id = ?",
        clientId,
        nextRel,
        row.id,
      );
    }

    this.checklistRepo.migrateLeadToClient(leadId, clientId);
  }

  purgeForClient(clientId: string): { purgedFiles: number; purgedChecklist: number } {
    const rows = this.db.all<ClientFileRow>(
      "SELECT * FROM client_files WHERE client_id = ?",
      clientId,
    );
    for (const row of rows) {
      try {
        const abs = this.resolveAbsolutePath(row.relative_path);
        if (fs.existsSync(abs)) fs.unlinkSync(abs);
      } catch {
        // best-effort physical deletion
      }
    }
    try {
      const folder = this.getOwnerFolderPath("client", clientId);
      if (fs.existsSync(folder)) {
        fs.rmSync(folder, { recursive: true, force: true });
      }
    } catch {
      // best-effort folder cleanup
    }
    const purgedFiles = this.db.run(
      "DELETE FROM client_files WHERE client_id = ?",
      clientId,
    ).changes;
    const purgedChecklist = this.db.run(
      "DELETE FROM client_checklist_items WHERE client_id = ?",
      clientId,
    ).changes;
    return { purgedFiles, purgedChecklist };
  }
}
