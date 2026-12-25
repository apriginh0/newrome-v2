import { z } from "zod";
import {
  AskDocumentsRequestSchema,
  BrowserClipRequestSchema,
  ChannelTypeSchema,
  ConvertLeadRequestSchema,
  CreateCaseDocumentSchema,
  CreateLeadSchema,
  DjenPublicationStatusSchema,
  DjenSyncRequestSchema,
  LeadStageSchema,
  UpdateLeadSchema,
} from "@newrome/shared";
import type { CaseSyncService } from "../services/case-sync-service.js";
import type { DjenService } from "../services/djen-service.js";
import type { DocumentService } from "../services/document-service.js";
import type { LeadService } from "../services/lead-service.js";
import type { AppContext } from "./server.js";

export function registerV22Routes(
  ctx: AppContext,
  deps: {
    djenService: DjenService;
    caseSyncService: CaseSyncService;
    documentService: DocumentService;
    leadService: LeadService;
  },
): void {
  const { app } = ctx;

  // --- DataJud Batch Sync & Browser Extension Clipper ---

  app.post("/api/cases/sync-datajud-batch", async () => {
    return deps.caseSyncService.syncAllActiveWithDatajud();
  });

  app.post("/api/cases/clip", async (req, reply) => {
    const parsed = BrowserClipRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return await deps.caseSyncService.ingestBrowserClip(parsed.data);
    } catch (error) {
      return reply.code(400).send({ error: (error as Error).message });
    }
  });

  // --- DJEN / Comunica PJe (por OAB) ---

  app.get("/api/djen/status", async () => {
    return deps.djenService.getSyncStatus();
  });

  app.get("/api/djen/publications", async (req) => {
    const query = req.query as { status?: string; limit?: string; offset?: string };
    const parsedStatus = query.status ? DjenPublicationStatusSchema.safeParse(query.status) : null;
    const limit = query.limit ? Number(query.limit) : undefined;
    const offset = query.offset ? Number(query.offset) : undefined;
    return deps.djenService.listPublications({
      status: parsedStatus?.success ? parsedStatus.data : undefined,
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
    });
  });

  app.post("/api/djen/sync", async (req, reply) => {
    const parsed = DjenSyncRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    return deps.djenService.syncByOab(parsed.data);
  });

  app.patch("/api/djen/publications/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ status: DjenPublicationStatusSchema }).safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    const updated = deps.djenService.updateStatus(id, parsed.data.status);
    if (!updated) return reply.code(404).send({ error: "Publication not found" });
    return updated;
  });

  app.post("/api/djen/publications/:id/translate", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z
      .object({
        createCopilotDraft: z.boolean().optional(),
        channel: ChannelTypeSchema.optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return await deps.djenService.translatePublication(id, parsed.data);
    } catch (error) {
      const msg = (error as Error).message;
      return reply.code(msg === "Publication not found" ? 404 : 400).send({ error: msg });
    }
  });

  // --- Documents & Local RAG (SQLite FTS5) ---

  app.get("/api/documents", async (req) => {
    const query = req.query as {
      caseId?: string;
      libraryOnly?: string;
      search?: string;
      limit?: string;
      offset?: string;
    };
    const limit = query.limit ? Number(query.limit) : undefined;
    const offset = query.offset ? Number(query.offset) : undefined;
    return deps.documentService.list({
      caseId: query.caseId,
      libraryOnly: query.libraryOnly === "true" || query.libraryOnly === "1",
      search: query.search,
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
    });
  });

  // 8 MB HTTP bodyLimit accommodates up to 5 MB binary PDFs encoded as Base64 JSON (~6.7 MB)
  app.post("/api/documents", { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
    const parsed = CreateCaseDocumentSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return reply.code(201).send(await deps.documentService.create(parsed.data));
    } catch (error) {
      return reply.code(400).send({ error: (error as Error).message });
    }
  });

  app.delete("/api/documents/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!deps.documentService.delete(id)) {
      return reply.code(404).send({ error: "Document not found" });
    }
    return { deleted: true };
  });

  app.post("/api/documents/ask", async (req, reply) => {
    const parsed = AskDocumentsRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    return deps.documentService.askDocuments(parsed.data);
  });

  // --- CRM / Leads Kanban ---

  app.get("/api/leads", async (req) => {
    const query = req.query as { stage?: string; search?: string; limit?: string; offset?: string };
    const parsedStage = query.stage ? LeadStageSchema.safeParse(query.stage) : null;
    const limit = query.limit ? Number(query.limit) : undefined;
    const offset = query.offset ? Number(query.offset) : undefined;
    return deps.leadService.list({
      stage: parsedStage?.success ? parsedStage.data : undefined,
      search: query.search,
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
    });
  });

  app.post("/api/leads", async (req, reply) => {
    const parsed = CreateLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    return reply.code(201).send(deps.leadService.create(parsed.data));
  });

  app.patch("/api/leads/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = UpdateLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    const updated = deps.leadService.update(id, parsed.data);
    if (!updated) return reply.code(404).send({ error: "Lead not found" });
    return updated;
  });

  app.delete("/api/leads/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!deps.leadService.delete(id)) {
      return reply.code(404).send({ error: "Lead not found" });
    }
    return { deleted: true };
  });

  app.post("/api/leads/:id/convert", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = ConvertLeadRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return deps.leadService.convertToClient(id, parsed.data);
    } catch (error) {
      const msg = (error as Error).message;
      return reply.code(msg === "Lead not found" ? 404 : 400).send({ error: msg });
    }
  });
}
