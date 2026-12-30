import fs from "node:fs";
import type { FastifyInstance } from "fastify";
import {
  ConfirmSignedContractRequestSchema,
  CreateChecklistItemRequestSchema,
  CreateContractTemplateSchema,
  CreateIntakePlaybookSchema,
  PrepareContractProposalRequestSchema,
  RequestPendingDocsRequestSchema,
  UpdateChecklistItemRequestSchema,
  UpdateClientFileRequestSchema,
  UpdateContractTemplateSchema,
  UpdateIntakePlaybookSchema,
  UpdateLeadQualificationRequestSchema,
  UploadClientFileRequestSchema,
  type ChannelType,
} from "@newrome/shared";
import type { ClientFileVaultService } from "../services/client-file-vault.js";
import type { ClientService } from "../services/client-service.js";
import type { ContractIntakeService } from "../services/contract-intake-service.js";
import type { ConversationService } from "../services/conversation-service.js";
import type { LeadService } from "../services/lead-service.js";
import type { OrchestratorService } from "../services/orchestrator-service.js";
import { formatActorDisplay } from "./rbac.js";

export interface IntakeRoutesDeps {
  vault: ClientFileVaultService;
  intakeService: ContractIntakeService;
  clientService: ClientService;
  leadService: LeadService;
  conversationService: ConversationService;
  orchestrator: OrchestratorService;
}

const UPLOAD_BODY_LIMIT_BYTES = 16 * 1024 * 1024; // 16 MB JSON covers 10 MB binary in Base64

export function registerIntakeRoutes(app: FastifyInstance, deps: IntakeRoutesDeps): void {
  const { vault, intakeService, clientService, leadService, conversationService, orchestrator } =
    deps;

  // --- Contract Templates ---

  app.get("/api/contracts", async () => {
    return intakeService.listContracts();
  });

  app.post("/api/contracts", { bodyLimit: UPLOAD_BODY_LIMIT_BYTES }, async (request, reply) => {
    const parsed = CreateContractTemplateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid contract payload", details: parsed.error.flatten() });
    }
    try {
      const created = await intakeService.createContract(parsed.data);
      return reply.code(201).send(created);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.patch(
    "/api/contracts/:id",
    { bodyLimit: UPLOAD_BODY_LIMIT_BYTES },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parsed = UpdateContractTemplateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "Invalid contract update", details: parsed.error.flatten() });
      }
      try {
        const updated = await intakeService.updateContract(id, parsed.data);
        if (!updated) return reply.code(404).send({ error: "Contract template not found" });
        return updated;
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
      }
    },
  );

  app.delete("/api/contracts/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const ok = intakeService.deleteContract(id);
    if (!ok) return reply.code(404).send({ error: "Contract template not found" });
    return { ok: true };
  });

  app.get("/api/contracts/:id/download", async (request, reply) => {
    const { id } = request.params as { id: string };
    const item = intakeService.getContractFile(id);
    if (!item || !fs.existsSync(item.absolutePath)) {
      return reply.code(404).send({ error: "Original contract file not found" });
    }
    const buf = fs.readFileSync(item.absolutePath);
    const fname = item.contract.filename || `${item.contract.id}.pdf`;
    reply.header("Content-Type", item.contract.mimeType || "application/pdf");
    reply.header("Content-Disposition", `attachment; filename="${fname.replace(/"/g, "")}"`);
    return reply.send(buf);
  });

  // --- Intake Playbooks (Factory & Custom Question Scripts) ---

  app.get("/api/intake/playbooks", async () => {
    return intakeService.listPlaybooks();
  });

  app.post("/api/intake/playbooks/reset-defaults", async () => {
    return intakeService.seedMissingFactoryPlaybooks();
  });

  app.post("/api/intake/playbooks", async (request, reply) => {
    const parsed = CreateIntakePlaybookSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid playbook payload", details: parsed.error.flatten() });
    }
    return reply.code(201).send(intakeService.createPlaybook(parsed.data));
  });

  app.patch("/api/intake/playbooks/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = UpdateIntakePlaybookSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid playbook update", details: parsed.error.flatten() });
    }
    const updated = intakeService.updatePlaybook(id, parsed.data);
    if (!updated) return reply.code(404).send({ error: "Playbook not found" });
    return updated;
  });

  app.delete("/api/intake/playbooks/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const ok = intakeService.deletePlaybook(id);
    if (!ok) return reply.code(404).send({ error: "Playbook not found" });
    return { ok: true };
  });

  // --- Lead Qualification, 10s Contract Proposal & Signed Closing ---

  app.patch("/api/leads/:id/qualification", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = UpdateLeadQualificationRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid qualification payload", details: parsed.error.flatten() });
    }
    const updated = intakeService.updateLeadQualification(id, parsed.data);
    if (!updated) return reply.code(404).send({ error: "Lead not found" });
    return updated;
  });

  app.post("/api/leads/:id/prepare-proposal", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = PrepareContractProposalRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid proposal payload", details: parsed.error.flatten() });
    }
    try {
      const actor = formatActorDisplay(request.authUser);
      const res = intakeService.prepareContractProposal(id, parsed.data, actor);
      return reply.code(201).send(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes("not found") ? 404 : 400).send({ error: msg });
    }
  });

  app.post(
    "/api/leads/:id/confirm-signed",
    { bodyLimit: UPLOAD_BODY_LIMIT_BYTES },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parsed = ConfirmSignedContractRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "Invalid signature confirmation payload",
          details: parsed.error.flatten(),
        });
      }
      try {
        return intakeService.confirmSignedContract(id, parsed.data);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return reply.code(msg.includes("not found") ? 404 : 400).send({ error: msg });
      }
    },
  );

  // --- Client & Lead Local Folder + Extensible Essential Checklist ---

  app.get("/api/clients/:id/files", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!clientService.getById(id)) return reply.code(404).send({ error: "Client not found" });
    return vault.getFolderSummary("client", id, true);
  });

  app.get("/api/leads/:id/files", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!leadService.getById(id)) return reply.code(404).send({ error: "Lead not found" });
    return vault.getFolderSummary("lead", id, true);
  });

  app.post(
    "/api/clients/:id/files",
    { bodyLimit: UPLOAD_BODY_LIMIT_BYTES },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      if (!clientService.getById(id)) return reply.code(404).send({ error: "Client not found" });
      const parsed = UploadClientFileRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "Invalid file payload", details: parsed.error.flatten() });
      }
      try {
        const saved = vault.saveFile({
          clientId: id,
          filename: parsed.data.filename,
          mimeType: parsed.data.mimeType,
          data: Buffer.from(parsed.data.contentBase64, "base64"),
          category: parsed.data.category,
          origin: parsed.data.origin ?? "upload",
          checklistItemId: parsed.data.checklistItemId ?? null,
          notes: parsed.data.notes ?? null,
        });
        return reply.code(201).send(saved);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
      }
    },
  );

  app.post(
    "/api/leads/:id/files",
    { bodyLimit: UPLOAD_BODY_LIMIT_BYTES },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const lead = leadService.getById(id);
      if (!lead) return reply.code(404).send({ error: "Lead not found" });
      const parsed = UploadClientFileRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "Invalid file payload", details: parsed.error.flatten() });
      }
      try {
        const saved = vault.saveFile({
          clientId: lead.clientId,
          leadId: id,
          conversationId: lead.conversationId,
          filename: parsed.data.filename,
          mimeType: parsed.data.mimeType,
          data: Buffer.from(parsed.data.contentBase64, "base64"),
          category: parsed.data.category,
          origin: parsed.data.origin ?? "upload",
          checklistItemId: parsed.data.checklistItemId ?? null,
          notes: parsed.data.notes ?? null,
        });
        return reply.code(201).send(saved);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
      }
    },
  );

  app.get("/api/files/:id/download", async (request, reply) => {
    const { id } = request.params as { id: string };
    const item = vault.getFileWithPath(id);
    if (!item || !fs.existsSync(item.absolutePath)) {
      return reply.code(404).send({ error: "File not found" });
    }
    const buf = fs.readFileSync(item.absolutePath);
    reply.header("Content-Type", item.file.mimeType || "application/octet-stream");
    reply.header(
      "Content-Disposition",
      `attachment; filename="${item.file.filename.replace(/"/g, "")}"`,
    );
    return reply.send(buf);
  });

  app.patch("/api/files/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = UpdateClientFileRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid file update", details: parsed.error.flatten() });
    }
    const updated = vault.updateFile(id, parsed.data);
    if (!updated) return reply.code(404).send({ error: "File not found" });
    return updated;
  });

  app.delete("/api/files/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const ok = vault.deleteFile(id);
    if (!ok) return reply.code(404).send({ error: "File not found" });
    return { ok: true };
  });

  // --- Extensible Checklist Items (Add custom pending docs after closing!) ---

  app.get("/api/clients/:id/checklist", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!clientService.getById(id)) return reply.code(404).send({ error: "Client not found" });
    return vault.ensureEssentialChecklist({ clientId: id });
  });

  app.get("/api/leads/:id/checklist", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!leadService.getById(id)) return reply.code(404).send({ error: "Lead not found" });
    return vault.ensureEssentialChecklist({ leadId: id });
  });

  app.post("/api/clients/:id/checklist", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!clientService.getById(id)) return reply.code(404).send({ error: "Client not found" });
    const parsed = CreateChecklistItemRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid checklist item", details: parsed.error.flatten() });
    }
    const created = vault.addChecklistItem({
      clientId: id,
      label: parsed.data.label,
      isEssential: parsed.data.isEssential ?? false,
      notes: parsed.data.notes ?? null,
    });
    return reply.code(201).send(created);
  });

  app.post("/api/leads/:id/checklist", async (request, reply) => {
    const { id } = request.params as { id: string };
    const lead = leadService.getById(id);
    if (!lead) return reply.code(404).send({ error: "Lead not found" });
    const parsed = CreateChecklistItemRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid checklist item", details: parsed.error.flatten() });
    }
    const created = vault.addChecklistItem({
      clientId: lead.clientId,
      leadId: id,
      label: parsed.data.label,
      isEssential: parsed.data.isEssential ?? false,
      notes: parsed.data.notes ?? null,
    });
    return reply.code(201).send(created);
  });

  app.patch("/api/checklist/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = UpdateChecklistItemRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid checklist update", details: parsed.error.flatten() });
    }
    const updated = vault.updateChecklistItem(id, parsed.data);
    if (!updated) return reply.code(404).send({ error: "Checklist item not found" });
    return updated;
  });

  app.delete("/api/checklist/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const ok = vault.deleteChecklistItem(id);
    if (!ok) return reply.code(404).send({ error: "Checklist item not found" });
    return { ok: true };
  });

  // --- 1-Click Pending Documents Reminder (creates Copilot Draft) ---

  app.post("/api/clients/:id/request-pending-docs", async (request, reply) => {
    const { id } = request.params as { id: string };
    const client = clientService.getById(id);
    if (!client) return reply.code(404).send({ error: "Client not found" });
    const parsed = RequestPendingDocsRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid request", details: parsed.error.flatten() });
    }

    const { message, pendingLabels } = vault.buildPendingDocsReminderMessage(client.name, {
      clientId: client.id,
    });
    if (pendingLabels.length === 0) {
      return reply.code(400).send({ error: "No pending documents to request for this client" });
    }

    const channel: ChannelType =
      parsed.data.channel ?? (client.whatsapp ? "whatsapp" : client.email ? "email" : "whatsapp");
    const addr =
      channel === "email"
        ? client.email?.trim() || `${client.id}@manual.local`
        : client.whatsapp?.replace(/\D+/g, "") || client.id;
    const conv = conversationService.upsertConversation({
      channel,
      externalId: addr,
      clientId: client.id,
      contactName: client.name,
      contactAddress: addr,
      lastSubject: "Documentos pendentes",
    });

    const draft = orchestrator.createManualDraft({
      conversationId: conv.id,
      channel,
      subject: channel === "email" ? `Documentos pendentes — ${client.name}` : null,
      suggestedReply: message,
      reason: `Cobrança de ${pendingLabels.length} documento(s) pendente(s) no checklist do cliente.`,
      preparedByName: formatActorDisplay(request.authUser),
    });

    return reply.code(201).send({ draft, pendingLabels, message });
  });

  app.post("/api/leads/:id/request-pending-docs", async (request, reply) => {
    const { id } = request.params as { id: string };
    const lead = leadService.getById(id);
    if (!lead) return reply.code(404).send({ error: "Lead not found" });
    const parsed = RequestPendingDocsRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid request", details: parsed.error.flatten() });
    }

    const { message, pendingLabels } = vault.buildPendingDocsReminderMessage(lead.name, {
      leadId: lead.id,
      clientId: lead.clientId ?? undefined,
    });
    if (pendingLabels.length === 0) {
      return reply.code(400).send({ error: "No pending documents to request for this lead" });
    }

    const channel: ChannelType =
      parsed.data.channel ?? (lead.phone ? "whatsapp" : lead.email ? "email" : "whatsapp");
    const addr =
      channel === "email"
        ? lead.email?.trim() || `${lead.id}@manual.local`
        : lead.phone?.replace(/\D+/g, "") || lead.id;
    const conv = conversationService.upsertConversation({
      channel,
      externalId: addr,
      clientId: lead.clientId,
      contactName: lead.name,
      contactAddress: addr,
      lastSubject: "Documentos pendentes",
    });

    const draft = orchestrator.createManualDraft({
      conversationId: conv.id,
      channel,
      subject: channel === "email" ? `Documentos pendentes — ${lead.name}` : null,
      suggestedReply: message,
      reason: `Cobrança de ${pendingLabels.length} documento(s) pendente(s) no checklist.`,
      preparedByName: formatActorDisplay(request.authUser),
    });

    return reply.code(201).send({ draft, pendingLabels, message });
  });
}
