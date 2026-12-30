import { z } from "zod";
import {
  AITestChatRequestSchema,
  AITestConnectionRequestSchema,
  CreateGuidelineEvalCaseSchema,
  DraftActionRequestSchema,
  hasPermissionLevel,
  PendingDraftStatusSchema,
} from "@newrome/shared";
import type { AIEngine } from "../ai/ai-engine.js";
import { detectCliTools } from "../ai/cli-provider.js";
import type { OllamaManagerService } from "../ai/ollama-manager.js";
import { exportAuditLogsCsv } from "../services/csv-service.js";
import type { EvalService } from "../services/eval-service.js";
import type { OrchestratorService } from "../services/orchestrator-service.js";
import { formatActorDisplay } from "./rbac.js";
import type { AppContext } from "./server.js";

export function registerPhase2Routes(
  ctx: AppContext,
  deps: {
    aiEngine: AIEngine;
    orchestrator: OrchestratorService;
    evalService: EvalService;
    ollamaManager?: OllamaManagerService;
  },
): void {
  const { app } = ctx;

  app.post("/api/ai/chat", async (req, reply) => {
    const parsed = AITestChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    const res = await deps.aiEngine.evaluate({
      channel: "test",
      conversationId: null,
      incomingMessage: parsed.data.message,
      history: parsed.data.history,
      modeOverride: "simulation",
    });
    if (res.auditLog) {
      ctx.wsHub.broadcast({
        type: "audit:logged",
        payload: res.auditLog,
        timestamp: new Date().toISOString(),
      });
    }
    return res;
  });

  app.post("/api/ai/test", async (req, reply) => {
    const parsed = AITestConnectionRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    return deps.aiEngine.testConnection(parsed.data);
  });

  app.get("/api/ai/cli-status", async () => {
    return { tools: detectCliTools() };
  });

  app.get("/api/ai/ollama/status", async (_req, reply) => {
    if (!deps.ollamaManager) {
      return reply.code(501).send({ error: "Ollama manager is not enabled" });
    }
    return deps.ollamaManager.getStatus();
  });

  app.post("/api/ai/ollama/install", async (req, reply) => {
    if (!deps.ollamaManager) {
      return reply.code(501).send({ error: "Ollama manager is not enabled" });
    }
    const body = z.object({ forceOnLowRam: z.boolean().optional() }).safeParse(req.body ?? {});
    if (!body.success) {
      return reply.code(400).send({ error: "Validation failed", details: body.error.issues });
    }
    try {
      const res = await deps.ollamaManager.startInstall({
        forceOnLowRam: body.data.forceOnLowRam,
      });
      return reply.code(res.started ? 202 : 200).send(res);
    } catch (error) {
      return reply
        .code(400)
        .send({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.post("/api/ai/ollama/cancel", async (_req, reply) => {
    if (!deps.ollamaManager) {
      return reply.code(501).send({ error: "Ollama manager is not enabled" });
    }
    return deps.ollamaManager.cancelInstall();
  });

  app.get("/api/drafts", async (req) => {
    const query = req.query as { status?: string };
    const parsed = query.status ? PendingDraftStatusSchema.safeParse(query.status) : null;
    return deps.orchestrator.listDrafts(parsed?.success ? parsed.data : undefined);
  });

  app.patch("/api/drafts/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = DraftActionRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success || !parsed.data.editedReply) {
      return reply.code(400).send({ error: "editedReply is required" });
    }
    const updated = deps.orchestrator.editPendingDraft(
      id,
      parsed.data.editedReply,
      formatActorDisplay(req.authUser),
    );
    if (!updated) return reply.code(404).send({ error: "Pending draft not found" });
    return updated;
  });

  app.post("/api/drafts/:id/approve", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = DraftActionRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      const updated = await deps.orchestrator.approveDraft(
        id,
        parsed.data.editedReply,
        formatActorDisplay(req.authUser),
      );
      if (!updated) return reply.code(404).send({ error: "Pending draft not found" });
      return updated;
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message });
    }
  });

  app.post("/api/drafts/:id/reject", async (req, reply) => {
    const { id } = req.params as { id: string };
    const updated = deps.orchestrator.rejectDraft(id, formatActorDisplay(req.authUser));
    if (!updated) return reply.code(404).send({ error: "Pending draft not found" });
    return updated;
  });

  app.get("/api/audit", async (req) => {
    const query = req.query as { limit?: string };
    const limit = Math.min(500, Math.max(1, Number(query.limit ?? 100) || 100));
    return deps.aiEngine.listAuditLogs(limit);
  });

  app.get("/api/audit/export-csv", async (req, reply) => {
    const query = req.query as { limit?: string };
    const limit = Math.min(2000, Math.max(1, Number(query.limit ?? 500) || 500));
    const csv = exportAuditLogsCsv(deps.aiEngine.listAuditLogs(limit));
    return reply
      .header("Content-Type", "text/csv; charset=utf-8")
      .header("Content-Disposition", 'attachment; filename="newrome-audit.csv"')
      .send(csv);
  });

  app.get("/api/audit/summary", async () => deps.aiEngine.getAuditSummary());

  app.get("/api/evals", async () => deps.evalService.list());

  app.post("/api/evals", async (req, reply) => {
    const parsed = CreateGuidelineEvalCaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    return reply.code(201).send(deps.evalService.create(parsed.data));
  });

  app.delete("/api/evals/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!deps.evalService.delete(id)) return reply.code(404).send({ error: "Eval case not found" });
    return { deleted: true };
  });

  app.post("/api/evals/run", async () => deps.evalService.runAll());

  app.post("/api/panic", async (req, reply) => {
    const parsed = z.object({ paused: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    if (
      !parsed.data.paused &&
      req.authUser &&
      !hasPermissionLevel(req.authUser.permissionLevel, "level_3")
    ) {
      return reply.code(403).send({
        error: "Forbidden: only level_3 or level_4 can resume after panic pause",
        requiredLevel: "level_3",
      });
    }
    return deps.orchestrator.togglePanic(parsed.data.paused);
  });
}
