import { nanoid } from "nanoid";
import type {
  ConvertLeadRequest,
  ConvertLeadResponse,
  CreateLead,
  Lead,
  LeadSource,
  LeadStage,
  LeadUrgency,
  UpdateLead,
} from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import type { CaseService } from "./case-service.js";
import type { ClientService } from "./client-service.js";

interface LeadRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  source: LeadSource;
  area: string | null;
  stage: LeadStage;
  urgency: LeadUrgency;
  estimated_value_brl: number | null;
  notes: string | null;
  conversation_id: string | null;
  client_id: string | null;
  playbook_id?: string | null;
  contract_template_id?: string | null;
  qualification_json?: string | null;
  signature_method?: "whatsapp_photo" | "email_scan" | "digital_pdf" | "in_person" | null;
  signed_at?: string | null;
  created_at: string;
  updated_at: string;
}

function mapLead(row: LeadRow): Lead {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    source: row.source,
    area: row.area,
    stage: row.stage,
    urgency: row.urgency,
    estimatedValueBrl: row.estimated_value_brl,
    notes: row.notes,
    conversationId: row.conversation_id,
    clientId: row.client_id,
    playbookId: row.playbook_id ?? null,
    contractTemplateId: row.contract_template_id ?? null,
    qualificationJson: row.qualification_json ?? null,
    signatureMethod: row.signature_method ?? null,
    signedAt: row.signed_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class LeadService {
  constructor(
    private readonly db: DatabaseDriver,
    private readonly clientService: ClientService,
    private readonly caseService: CaseService,
  ) {}

  list(options?: { stage?: LeadStage; search?: string; limit?: number; offset?: number }): Lead[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (options?.stage) {
      clauses.push("stage = ?");
      params.push(options.stage);
    }
    if (options?.search?.trim()) {
      const pattern = `%${options.search.trim().toLowerCase()}%`;
      clauses.push(
        "(lower(name) LIKE ? OR lower(coalesce(email, '')) LIKE ? OR coalesce(phone, '') LIKE ? OR lower(coalesce(area, '')) LIKE ?)",
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(1000, Math.max(1, options?.limit ?? 500));
    const offset = Math.max(0, options?.offset ?? 0);

    return this.db
      .all<LeadRow>(
        `SELECT * FROM leads ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
        ...params,
        limit,
        offset,
      )
      .map(mapLead);
  }

  getById(id: string): Lead | null {
    const row = this.db.get<LeadRow>("SELECT * FROM leads WHERE id = ?", id);
    return row ? mapLead(row) : null;
  }

  findByConversationId(conversationId: string): Lead | null {
    const row = this.db.get<LeadRow>(
      "SELECT * FROM leads WHERE conversation_id = ? ORDER BY updated_at DESC LIMIT 1",
      conversationId,
    );
    return row ? mapLead(row) : null;
  }

  create(input: CreateLead): Lead {
    const id = nanoid();
    const now = new Date().toISOString();
    const email = input.email?.trim() ? input.email.trim().toLowerCase() : null;

    this.db.run(
      `INSERT INTO leads
       (id, name, phone, email, source, area, stage, urgency, estimated_value_brl, notes, conversation_id, client_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      id,
      input.name.trim(),
      input.phone?.trim() || null,
      email,
      input.source ?? "manual",
      input.area?.trim() || null,
      input.stage ?? "new",
      input.urgency ?? "medium",
      input.estimatedValueBrl ?? null,
      input.notes?.trim() || null,
      input.conversationId ?? null,
      now,
      now,
    );

    const created = this.getById(id);
    if (!created) throw new Error("Failed to read created lead");
    return created;
  }

  update(id: string, input: UpdateLead): Lead | null {
    const existing = this.getById(id);
    if (!existing) return null;

    const email =
      input.email !== undefined
        ? input.email?.trim()
          ? input.email.trim().toLowerCase()
          : null
        : existing.email;

    this.db.run(
      `UPDATE leads
       SET name = ?, phone = ?, email = ?, source = ?, area = ?, stage = ?, urgency = ?,
           estimated_value_brl = ?, notes = ?, conversation_id = ?, updated_at = ?
       WHERE id = ?`,
      input.name !== undefined ? input.name.trim() : existing.name,
      input.phone !== undefined ? input.phone?.trim() || null : existing.phone,
      email,
      input.source ?? existing.source,
      input.area !== undefined ? input.area?.trim() || null : existing.area,
      input.stage ?? existing.stage,
      input.urgency ?? existing.urgency,
      input.estimatedValueBrl !== undefined ? input.estimatedValueBrl : existing.estimatedValueBrl,
      input.notes !== undefined ? input.notes?.trim() || null : existing.notes,
      input.conversationId !== undefined ? input.conversationId : existing.conversationId,
      new Date().toISOString(),
      id,
    );

    return this.getById(id);
  }

  delete(id: string): boolean {
    return this.db.run("DELETE FROM leads WHERE id = ?", id).changes > 0;
  }

  /**
   * Atomically converts a CRM lead into a registered Client (reusing existing contact if already registered)
   * and optionally creates an initial LegalCase.
   */
  convertToClient(id: string, input?: ConvertLeadRequest): ConvertLeadResponse {
    const lead = this.getById(id);
    if (!lead) {
      throw new Error("Lead not found");
    }

    return this.db.transaction(() => {
      let clientId = lead.clientId;
      if (!clientId) {
        const existingByEmail = lead.email ? this.clientService.findByEmail(lead.email) : null;
        const existingByPhone =
          !existingByEmail && lead.phone ? this.clientService.findByWhatsapp(lead.phone) : null;
        const existing = existingByEmail ?? existingByPhone;

        if (existing) {
          clientId = existing.id;
        } else {
          // CRM phone notes may contain informal text (e.g. "11 98888-7777 falar c/ Maria").
          // Try normalized phone first; if invalid for WhatsApp E.164, preserve it in client notes
          // instead of failing conversion with HTTP 400.
          let createdClient;
          try {
            createdClient = this.clientService.create({
              name: lead.name,
              email: lead.email ?? "",
              whatsapp: lead.phone ?? undefined,
              notes: lead.notes ?? undefined,
            });
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (!lead.phone || !msg.includes("Invalid WhatsApp phone number")) {
              throw err;
            }
            const digitsOnly = lead.phone.replace(/[^\d+]/g, "");
            try {
              createdClient = this.clientService.create({
                name: lead.name,
                email: lead.email ?? "",
                whatsapp: digitsOnly || undefined,
                notes: lead.notes ?? undefined,
              });
            } catch {
              const fallbackNotes = [lead.notes, `Telefone anotado no CRM: ${lead.phone}`]
                .filter(Boolean)
                .join("\n");
              createdClient = this.clientService.create({
                name: lead.name,
                email: lead.email ?? "",
                notes: fallbackNotes,
              });
            }
          }
          clientId = createdClient.id;
        }
      }

      let caseId: string | null = null;
      if (input?.createInitialCase) {
        const createdCase = this.caseService.createCase({
          clientId,
          title: input.caseTitle?.trim() || `${lead.area ?? "Caso"} — ${lead.name}`,
          cnjNumber: input.cnjNumber?.trim() || null,
          area: lead.area,
          notes: lead.notes,
        });
        caseId = createdCase.id;
      }

      this.db.run(
        "UPDATE leads SET stage = 'won', client_id = ?, updated_at = ? WHERE id = ?",
        clientId,
        new Date().toISOString(),
        id,
      );

      const updatedLead = this.getById(id);
      if (!updatedLead) throw new Error("Failed to read converted lead");

      return {
        lead: updatedLead,
        clientId,
        caseId,
      };
    });
  }
}
