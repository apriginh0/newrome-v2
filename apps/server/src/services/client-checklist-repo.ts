import { nanoid } from "nanoid";
import type { ChecklistItemStatus, ClientChecklistItem, ClientFileOrigin } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";

export const DEFAULT_ESSENTIAL_CHECKLIST: readonly string[] = [
  "Contrato Assinado",
  "RG / CNH",
  "CPF",
  "Comprovante de Residência",
];

export interface ChecklistRow {
  id: string;
  client_id: string | null;
  lead_id: string | null;
  label: string;
  status: ChecklistItemStatus;
  is_essential: number;
  file_id: string | null;
  received_origin: ClientFileOrigin | null;
  received_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export function mapChecklistRow(row: ChecklistRow): ClientChecklistItem {
  return {
    id: row.id,
    clientId: row.client_id,
    leadId: row.lead_id,
    label: row.label,
    status: row.status,
    isEssential: row.is_essential === 1,
    fileId: row.file_id,
    receivedOrigin: row.received_origin,
    receivedAt: row.received_at,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class ClientChecklistRepo {
  constructor(private readonly db: DatabaseDriver) {}

  getById(id: string): ClientChecklistItem | null {
    const row = this.db.get<ChecklistRow>("SELECT * FROM client_checklist_items WHERE id = ?", id);
    return row ? mapChecklistRow(row) : null;
  }

  ensureEssential(
    owner: { clientId?: string | null; leadId?: string | null },
    labels: readonly string[] = DEFAULT_ESSENTIAL_CHECKLIST,
  ): ClientChecklistItem[] {
    const existing = this.list(owner);
    const existingKeys = new Set(existing.map((item) => item.label.trim().toLowerCase()));
    const now = new Date().toISOString();

    for (const rawLabel of labels) {
      const label = rawLabel.trim();
      if (!label || existingKeys.has(label.toLowerCase())) continue;
      this.db.run(
        `INSERT INTO client_checklist_items
         (id, client_id, lead_id, label, status, is_essential, file_id, received_origin, received_at, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'pending', 1, NULL, NULL, NULL, NULL, ?, ?)`,
        nanoid(),
        owner.clientId ?? null,
        owner.leadId ?? null,
        label,
        now,
        now,
      );
      existingKeys.add(label.toLowerCase());
    }
    return this.list(owner);
  }

  list(owner: { clientId?: string | null; leadId?: string | null }): ClientChecklistItem[] {
    if (owner.clientId && owner.leadId) {
      return this.db
        .all<ChecklistRow>(
          `SELECT * FROM client_checklist_items
           WHERE client_id = ? OR lead_id = ?
           ORDER BY is_essential DESC, created_at ASC`,
          owner.clientId,
          owner.leadId,
        )
        .map(mapChecklistRow);
    }
    if (owner.clientId) {
      return this.db
        .all<ChecklistRow>(
          `SELECT * FROM client_checklist_items
           WHERE client_id = ?
           ORDER BY is_essential DESC, created_at ASC`,
          owner.clientId,
        )
        .map(mapChecklistRow);
    }
    if (owner.leadId) {
      return this.db
        .all<ChecklistRow>(
          `SELECT * FROM client_checklist_items
           WHERE lead_id = ?
           ORDER BY is_essential DESC, created_at ASC`,
          owner.leadId,
        )
        .map(mapChecklistRow);
    }
    return [];
  }

  add(input: {
    clientId?: string | null;
    leadId?: string | null;
    label: string;
    isEssential?: boolean;
    notes?: string | null;
  }): ClientChecklistItem {
    if (!input.clientId && !input.leadId) {
      throw new Error("Checklist item must belong to a client or lead");
    }
    const id = nanoid();
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO client_checklist_items
       (id, client_id, lead_id, label, status, is_essential, file_id, received_origin, received_at, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'pending', ?, NULL, NULL, NULL, ?, ?, ?)`,
      id,
      input.clientId ?? null,
      input.leadId ?? null,
      input.label.trim(),
      input.isEssential ? 1 : 0,
      input.notes?.trim() || null,
      now,
      now,
    );
    const created = this.getById(id);
    if (!created) throw new Error("Failed to read created checklist item");
    return created;
  }

  update(
    id: string,
    patch: {
      label?: string;
      status?: ChecklistItemStatus;
      fileId?: string | null;
      receivedOrigin?: ClientFileOrigin | null;
      notes?: string | null;
    },
  ): ClientChecklistItem | null {
    const existing = this.db.get<ChecklistRow>(
      "SELECT * FROM client_checklist_items WHERE id = ?",
      id,
    );
    if (!existing) return null;

    const now = new Date().toISOString();
    const nextStatus = patch.status ?? existing.status;
    const isNowReceived = nextStatus === "received" || nextStatus === "in_person";
    const nextReceivedAt = isNowReceived ? (existing.received_at ?? now) : null;
    const nextOrigin =
      patch.receivedOrigin !== undefined
        ? patch.receivedOrigin
        : nextStatus === "in_person"
          ? "in_person"
          : isNowReceived
            ? (existing.received_origin ?? "upload")
            : null;

    this.db.run(
      `UPDATE client_checklist_items
       SET label = ?, status = ?, file_id = ?, received_origin = ?, received_at = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      patch.label?.trim() ?? existing.label,
      nextStatus,
      patch.fileId !== undefined ? patch.fileId : existing.file_id,
      nextOrigin,
      nextReceivedAt,
      patch.notes !== undefined ? patch.notes?.trim() || null : existing.notes,
      now,
      id,
    );

    return this.getById(id);
  }

  delete(id: string): boolean {
    return this.db.run("DELETE FROM client_checklist_items WHERE id = ?", id).changes > 0;
  }

  migrateLeadToClient(leadId: string, clientId: string): void {
    const existingClientLabels = new Set(
      this.list({ clientId }).map((i) => i.label.trim().toLowerCase()),
    );
    const leadItems = this.db.all<ChecklistRow>(
      "SELECT * FROM client_checklist_items WHERE lead_id = ?",
      leadId,
    );
    for (const item of leadItems) {
      if (existingClientLabels.has(item.label.trim().toLowerCase())) {
        if (item.status === "received" || item.status === "in_person") {
          this.db.run(
            `UPDATE client_checklist_items
             SET status = ?, file_id = COALESCE(?, file_id), received_origin = COALESCE(?, received_origin),
                 received_at = COALESCE(?, received_at), updated_at = ?
             WHERE client_id = ? AND lower(label) = ?`,
            item.status,
            item.file_id,
            item.received_origin,
            item.received_at,
            new Date().toISOString(),
            clientId,
            item.label.trim().toLowerCase(),
          );
        }
        this.db.run("DELETE FROM client_checklist_items WHERE id = ?", item.id);
      } else {
        this.db.run(
          "UPDATE client_checklist_items SET client_id = ? WHERE id = ?",
          clientId,
          item.id,
        );
        existingClientLabels.add(item.label.trim().toLowerCase());
      }
    }
  }

  buildPendingReminderMessage(
    clientName: string,
    owner: { clientId?: string; leadId?: string },
  ): { message: string; pendingLabels: string[] } {
    const pending = this.list(owner).filter((i) => i.status === "pending");
    const pendingLabels = pending.map((i) => i.label);
    if (pendingLabels.length === 0) {
      return {
        message: `Olá, ${clientName}! Conferimos sua pasta e no momento já recebemos todos os documentos solicitados.`,
        pendingLabels: [],
      };
    }
    const bullets = pendingLabels.map((l) => `• ${l}`).join("\n");
    const message = [
      `Olá, ${clientName}! Tudo bem?`,
      "Para darmos continuidade ao seu atendimento, ainda precisamos dos seguintes documentos pendentes:",
      "",
      bullets,
      "",
      "Você pode enviar por aqui mesmo (foto nítida ou PDF) ou entregar pessoalmente no escritório. Qualquer dúvida, estamos à disposição!",
    ].join("\n");
    return { message, pendingLabels };
  }
}
