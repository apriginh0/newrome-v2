import { z } from "zod";
import { TemplateDispatchRequestSchema, TemplatePreviewRequestSchema } from "@newrome/shared";
import type { EmailAdapter } from "../channels/email-adapter.js";
import type { TemplateDispatchService } from "../services/template-dispatch-service.js";
import type { AppContext } from "./server.js";

const EmailTestSchema = z.object({
  address: z.string().optional(),
  password: z.string().optional(),
  imapHost: z.string().optional(),
  imapPort: z.number().int().min(1).max(65535).optional(),
  imapSecure: z.boolean().optional(),
  smtpHost: z.string().optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().optional(),
});

export function registerPhase3Routes(
  ctx: AppContext,
  deps: {
    emailAdapter: EmailAdapter;
    templateDispatchService: TemplateDispatchService;
  },
): void {
  const { app } = ctx;

  app.post("/api/channels/email/start", async () => {
    ctx.settingsService.updateSettings({ email: { enabled: true } });
    await deps.emailAdapter.start();
    return deps.emailAdapter.getState();
  });

  app.post("/api/channels/email/stop", async () => {
    ctx.settingsService.updateSettings({ email: { enabled: false } });
    await deps.emailAdapter.stop();
    return deps.emailAdapter.getState();
  });

  app.post("/api/channels/email/test", async (req, reply) => {
    const parsed = EmailTestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    return deps.emailAdapter.testConnection(parsed.data);
  });

  app.post("/api/templates/:id/preview", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = TemplatePreviewRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return deps.templateDispatchService.preview(id, parsed.data.clientId, parsed.data.variables);
    } catch (error) {
      return reply.code(404).send({ error: (error as Error).message });
    }
  });

  app.post("/api/templates/:id/dispatch", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = TemplateDispatchRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      return await deps.templateDispatchService.dispatch({
        templateId: id,
        clientIds: parsed.data.clientIds,
        channels: parsed.data.channels,
        variables: parsed.data.variables,
        source: "ui",
      });
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message });
    }
  });

  app.post("/api/templates/cold-check", async (req, reply) => {
    const parsed = z.object({ clientIds: z.array(z.string().min(1)).max(100) }).safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    return { coldClientIds: ctx.clientService.findColdWhatsAppClientIds(parsed.data.clientIds) };
  });

  app.get("/api/dispatches", async (req) => {
    const query = req.query as { limit?: string };
    const limit = Math.min(500, Math.max(1, Number(query.limit ?? 100) || 100));
    return deps.templateDispatchService.listLogs(limit);
  });
}
