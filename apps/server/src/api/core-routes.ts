import {
  APP_VERSION,
  BackupExportRequestSchema,
  BackupImportRequestSchema,
  ChannelTypeSchema,
  CreateClientSchema,
  CreateGuidelineSchema,
  CreateTemplateSchema,
  UpdateClientSchema,
  UpdateGuidelineSchema,
  UpdateSettingsSchema,
  UpdateTemplateSchema,
} from "@newrome/shared";
import {
  exportClientsCsv,
  exportGuidelinesCsv,
  importClientsCsv,
  importGuidelinesCsv,
} from "../services/csv-service.js";
import { SECRET_NAMES } from "../services/settings-service.js";
import { generateAuthToken } from "./auth.js";
import type { AppContext } from "./server.js";

/**
 * Registers core Phase 1 CRUD, LGPD dossier/purge, CSV import/export, settings,
 * extension token, conversations, backup/retention, and diagnostics routes.
 */
export function registerCoreRoutes(ctx: AppContext): void {
  const {
    app,
    db,
    secretStore,
    settingsService,
    clientService,
    guidelineService,
    templateService,
    conversationService,
    backupService,
    logStore,
    channelStates,
  } = ctx;

  // Clients CRUD + LGPD Dossier/Purge + CSV
  app.get("/api/clients", async (req) => {
    const query = req.query as { search?: string; limit?: string; offset?: string };
    const limit = query.limit ? Number(query.limit) : undefined;
    const offset = query.offset ? Number(query.offset) : undefined;
    return clientService.list(query.search, {
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
    });
  });

  // P1 #13: Paginate through ALL clients so CSV export never silently truncates at 500
  app.get("/api/clients/export-csv", async (_req, reply) => {
    const allClients: ReturnType<typeof clientService.list> = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const page = clientService.list(undefined, { limit: pageSize, offset });
      allClients.push(...page);
      if (page.length < pageSize) break;
    }
    const csv = exportClientsCsv(allClients);
    return reply
      .header("Content-Type", "text/csv; charset=utf-8")
      .header("Content-Disposition", 'attachment; filename="newrome-clients.csv"')
      .send(csv);
  });

  app.post("/api/clients/import-csv", async (req, reply) => {
    const body = req.body as { csv?: unknown };
    if (typeof body?.csv !== "string" || !body.csv.trim()) {
      return reply.code(400).send({ error: "CSV content is required" });
    }
    return importClientsCsv(body.csv, clientService);
  });

  app.get("/api/clients/:id/export", async (req, reply) => {
    const { id } = req.params as { id: string };
    const dossier = clientService.exportDossier(id);
    if (!dossier) return reply.code(404).send({ error: "Client not found" });
    return dossier;
  });

  app.post("/api/clients", async (req, reply) => {
    const parsed = CreateClientSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      const client = clientService.create(parsed.data);
      return reply.code(201).send(client);
    } catch (error) {
      const msg = (error as Error).message;
      return reply.code(msg.includes("already exists") ? 409 : 400).send({ error: msg });
    }
  });

  app.patch("/api/clients/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = UpdateClientSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      const updated = clientService.update(id, parsed.data);
      if (!updated) return reply.code(404).send({ error: "Client not found" });
      return updated;
    } catch (error) {
      const msg = (error as Error).message;
      return reply.code(msg.includes("already exists") ? 409 : 400).send({ error: msg });
    }
  });

  app.delete("/api/clients/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const query = req.query as { purgeHistory?: string };
    if (query.purgeHistory === "true" || query.purgeHistory === "1") {
      const purged = clientService.deleteAndPurgeHistory(id);
      if (!purged.deleted) return reply.code(404).send({ error: "Client not found" });
      logStore.info("lgpd", "Client and linked history purged", {
        purgedConversations: purged.purgedConversations,
        purgedMessages: purged.purgedMessages,
        purgedCases: purged.purgedCases,
        purgedDocuments: purged.purgedDocuments,
        purgedLeads: purged.purgedLeads,
      });
      return purged;
    }
    const removed = clientService.delete(id);
    if (!removed) return reply.code(404).send({ error: "Client not found" });
    return { deleted: true };
  });

  // Guidelines CRUD + CSV
  app.get("/api/guidelines", async (req) => {
    const query = req.query as { search?: string; limit?: string; offset?: string };
    const limit = query.limit ? Number(query.limit) : undefined;
    const offset = query.offset ? Number(query.offset) : undefined;
    return guidelineService.list({
      search: query.search,
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
    });
  });

  app.get("/api/guidelines/export-csv", async (_req, reply) => {
    const allGuidelines: ReturnType<typeof guidelineService.list> = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const page = guidelineService.list({ limit: pageSize, offset });
      allGuidelines.push(...page);
      if (page.length < pageSize) break;
    }
    const csv = exportGuidelinesCsv(allGuidelines);
    return reply
      .header("Content-Type", "text/csv; charset=utf-8")
      .header("Content-Disposition", 'attachment; filename="newrome-guidelines.csv"')
      .send(csv);
  });

  app.post("/api/guidelines/import-csv", async (req, reply) => {
    const body = req.body as { csv?: unknown };
    if (typeof body?.csv !== "string" || !body.csv.trim()) {
      return reply.code(400).send({ error: "CSV content is required" });
    }
    return importGuidelinesCsv(body.csv, guidelineService);
  });

  app.post("/api/guidelines", async (req, reply) => {
    const parsed = CreateGuidelineSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    return reply.code(201).send(guidelineService.create(parsed.data));
  });

  app.patch("/api/guidelines/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = UpdateGuidelineSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    const updated = guidelineService.update(id, parsed.data);
    if (!updated) return reply.code(404).send({ error: "Guideline not found" });
    return updated;
  });

  app.delete("/api/guidelines/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!guidelineService.delete(id)) return reply.code(404).send({ error: "Guideline not found" });
    return { deleted: true };
  });

  // Templates CRUD
  app.get("/api/templates", async (req) => {
    const query = req.query as { limit?: string; offset?: string };
    const limit = query.limit ? Number(query.limit) : undefined;
    const offset = query.offset ? Number(query.offset) : undefined;
    return templateService.list({
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
    });
  });

  app.post("/api/templates", async (req, reply) => {
    const parsed = CreateTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return reply.code(201).send(templateService.create(parsed.data));
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message });
    }
  });

  app.patch("/api/templates/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = UpdateTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      const updated = templateService.update(id, parsed.data);
      if (!updated) return reply.code(404).send({ error: "Template not found" });
      return updated;
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message });
    }
  });

  app.delete("/api/templates/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!templateService.delete(id)) return reply.code(404).send({ error: "Template not found" });
    return { deleted: true };
  });

  // Settings
  app.get("/api/settings", async () => settingsService.getSettings());

  app.patch("/api/settings", async (req, reply) => {
    const parsed = UpdateSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return settingsService.updateSettings(parsed.data);
    } catch (error) {
      return reply.code(400).send({ error: (error as Error).message });
    }
  });

  // Browser Extension dedicated revocable token
  app.get("/api/extension/config", async () => {
    let clipToken = settingsService.getSecret(SECRET_NAMES.extensionClipToken);
    if (!clipToken) {
      clipToken = generateAuthToken();
      secretStore.set(SECRET_NAMES.extensionClipToken, clipToken);
    }
    return {
      clipEndpoint: "/api/cases/clip",
      token: clipToken,
    };
  });

  app.post("/api/extension/token/rotate", async () => {
    const clipToken = generateAuthToken();
    secretStore.set(SECRET_NAMES.extensionClipToken, clipToken);
    return {
      clipEndpoint: "/api/cases/clip",
      token: clipToken,
    };
  });

  // Conversations (read + resume)
  app.get("/api/conversations", async (req) => {
    const query = req.query as {
      channel?: string;
      search?: string;
      limit?: string;
      offset?: string;
    };
    const parsedChannel = query.channel ? ChannelTypeSchema.safeParse(query.channel) : null;
    const limit = query.limit ? Number(query.limit) : undefined;
    const offset = query.offset ? Number(query.offset) : undefined;
    return conversationService.list({
      channel: parsedChannel?.success ? parsedChannel.data : undefined,
      search: query.search,
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
    });
  });

  app.get("/api/conversations/:id/messages", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!conversationService.getById(id)) {
      return reply.code(404).send({ error: "Conversation not found" });
    }
    const query = req.query as { limit?: string; before?: string };
    const parsedLimit = Number(query.limit ?? 100);
    const limit = Number.isFinite(parsedLimit) ? parsedLimit : 100;
    return conversationService.getMessages(id, limit, {
      before: query.before?.trim() || undefined,
    });
  });

  app.post("/api/conversations/:id/resume", async (req, reply) => {
    const { id } = req.params as { id: string };
    const resumed = conversationService.resumeAutomation(id);
    if (!resumed) {
      return reply.code(404).send({ error: "Conversation not found" });
    }
    return resumed;
  });

  // Backup & Retention
  app.post("/api/backup/export", async (req, reply) => {
    const parsed = BackupExportRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    const envelope = backupService.exportEncrypted(
      parsed.data.password,
      parsed.data.includeSecrets ?? false,
      parsed.data.includeHistory ?? false,
    );
    const nowIso = new Date().toISOString();
    db.run(
      `INSERT INTO configs (key, value_json, updated_at) VALUES ('last_backup_exported_at', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      JSON.stringify(nowIso),
      nowIso,
    );
    return envelope;
  });

  app.post("/api/backup/import", { bodyLimit: 64 * 1024 * 1024 }, async (req, reply) => {
    const parsed = BackupImportRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return backupService.importEncrypted(parsed.data.password, parsed.data.envelope);
    } catch (error) {
      return reply.code(400).send({ error: (error as Error).message });
    }
  });

  app.post("/api/retention/run", async () => {
    const retentionDays = settingsService.getSettings().security.retentionDays;
    const res = backupService.runRetentionCleanup(retentionDays);
    logStore.info("retention", "Retention cleanup executed", {
      deletedMessages: res.deletedMessages,
      deletedAuditLogs: res.deletedAuditLogs,
    });
    return res;
  });

  // Diagnostics & Observability
  app.get("/api/diagnostics/logs", async (req) => {
    const query = req.query as { limit?: string };
    const parsedLimit = Number(query.limit ?? 100);
    const limit = Number.isFinite(parsedLimit) ? Math.max(1, Math.min(200, parsedLimit)) : 100;
    return { entries: logStore.getRecent(limit) };
  });

  app.get("/api/diagnostics/bundle", async () => {
    const settings = settingsService.getSettings();
    const backend = secretStore.getBackendInfo();
    const totals = db.get<{
      totalCalls: number;
      totalInputTokens: number;
      totalOutputTokens: number;
      totalEstimatedCostUsd: number;
      guardrailBlocks: number;
      simulationsCount: number;
    }>(`
      SELECT
        count(*) as totalCalls,
        coalesce(sum(input_tokens), 0) as totalInputTokens,
        coalesce(sum(output_tokens), 0) as totalOutputTokens,
        coalesce(sum(estimated_cost_usd), 0) as totalEstimatedCostUsd,
        coalesce(sum(guardrail_blocked), 0) as guardrailBlocks,
        coalesce(sum(CASE WHEN mode = 'simulation' THEN 1 ELSE 0 END), 0) as simulationsCount
      FROM ai_audit_logs
    `);

    return logStore.buildDiagnosticBundle({
      appVersion: APP_VERSION,
      db,
      operationMode: settings.operation.mode,
      panicPaused: settings.operation.panicPaused,
      storageBackend: backend.backend,
      storageSecure: backend.secure,
      channels: channelStates,
      auditSummary: {
        totalCalls: totals?.totalCalls ?? 0,
        totalInputTokens: totals?.totalInputTokens ?? 0,
        totalOutputTokens: totals?.totalOutputTokens ?? 0,
        totalEstimatedCostUsd: Number((totals?.totalEstimatedCostUsd ?? 0).toFixed(6)),
        guardrailBlocks: totals?.guardrailBlocks ?? 0,
        simulationsCount: totals?.simulationsCount ?? 0,
        byAction: {},
      },
    });
  });
}
