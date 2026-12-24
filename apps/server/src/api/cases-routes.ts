import {
  CreateCaseReminderSchema,
  CreateLegalCaseSchema,
  LegalCaseStatusSchema,
  TranslateMovementRequestSchema,
  UpdateCaseReminderSchema,
  UpdateLegalCaseSchema,
} from "@newrome/shared";
import type { CaseService } from "../services/case-service.js";
import type { AppContext } from "./server.js";

export function registerCasesRoutes(ctx: AppContext, deps: { caseService: CaseService }): void {
  const { app } = ctx;

  app.get("/api/cases", async (req) => {
    const query = req.query as {
      search?: string;
      status?: string;
      clientId?: string;
      limit?: string;
      offset?: string;
    };
    const parsedStatus = query.status ? LegalCaseStatusSchema.safeParse(query.status) : null;
    const limit = query.limit ? Number(query.limit) : undefined;
    const offset = query.offset ? Number(query.offset) : undefined;
    return deps.caseService.listCases({
      search: query.search,
      status: parsedStatus?.success ? parsedStatus.data : undefined,
      clientId: query.clientId,
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
    });
  });

  app.get("/api/cases/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const item = deps.caseService.getCaseById(id);
    if (!item) return reply.code(404).send({ error: "Case not found" });
    return item;
  });

  app.post("/api/cases", async (req, reply) => {
    const parsed = CreateLegalCaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return reply.code(201).send(deps.caseService.createCase(parsed.data));
    } catch (error) {
      return reply.code(400).send({ error: (error as Error).message });
    }
  });

  app.patch("/api/cases/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = UpdateLegalCaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      const updated = deps.caseService.updateCase(id, parsed.data);
      if (!updated) return reply.code(404).send({ error: "Case not found" });
      return updated;
    } catch (error) {
      return reply.code(400).send({ error: (error as Error).message });
    }
  });

  app.delete("/api/cases/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!deps.caseService.deleteCase(id)) {
      return reply.code(404).send({ error: "Case not found" });
    }
    return { deleted: true };
  });

  app.post("/api/cases/:id/sync-datajud", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return await deps.caseService.syncWithDatajud(id);
    } catch (error) {
      const msg = (error as Error).message;
      return reply.code(msg === "Case not found" ? 404 : 400).send({ error: msg });
    }
  });

  app.post("/api/cases/:id/translate-update", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = TranslateMovementRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return await deps.caseService.translateMovement(id, parsed.data);
    } catch (error) {
      const msg = (error as Error).message;
      return reply.code(msg === "Case not found" ? 404 : 400).send({ error: msg });
    }
  });

  app.get("/api/cases/:id/reminders", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!deps.caseService.getCaseById(id)) {
      return reply.code(404).send({ error: "Case not found" });
    }
    return deps.caseService.listReminders(id);
  });

  app.post("/api/cases/:id/reminders", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = CreateCaseReminderSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return reply.code(201).send(deps.caseService.createReminder(id, parsed.data));
    } catch (error) {
      const msg = (error as Error).message;
      return reply.code(msg === "Case not found" ? 404 : 400).send({ error: msg });
    }
  });

  app.get("/api/reminders/upcoming", async (req) => {
    const query = req.query as { days?: string };
    const days = Math.min(365, Math.max(1, Number(query.days ?? 14) || 14));
    return deps.caseService.listUpcomingReminders(days);
  });

  app.patch("/api/reminders/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = UpdateCaseReminderSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    const updated = deps.caseService.updateReminder(id, parsed.data);
    if (!updated) return reply.code(404).send({ error: "Reminder not found" });
    return updated;
  });

  app.delete("/api/reminders/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!deps.caseService.deleteReminder(id)) {
      return reply.code(404).send({ error: "Reminder not found" });
    }
    return { deleted: true };
  });
}
