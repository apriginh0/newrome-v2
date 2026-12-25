import { ManualReplyRequestSchema } from "@newrome/shared";
import type { BaileysAdapter } from "../channels/whatsapp/baileys-adapter.js";
import type { OrchestratorService } from "../services/orchestrator-service.js";
import { formatActorDisplay } from "./rbac.js";
import type { AppContext } from "./server.js";

export function registerPhase4Routes(
  ctx: AppContext,
  deps: { whatsappAdapter: BaileysAdapter; orchestrator: OrchestratorService },
): void {
  const { app } = ctx;

  app.post("/api/channels/whatsapp/start", async () => {
    ctx.settingsService.updateSettings({ whatsapp: { enabled: true } });
    await deps.whatsappAdapter.start();
    return deps.whatsappAdapter.getState();
  });

  app.post("/api/channels/whatsapp/stop", async () => {
    ctx.settingsService.updateSettings({ whatsapp: { enabled: false } });
    await deps.whatsappAdapter.stop();
    return deps.whatsappAdapter.getState();
  });

  app.post("/api/channels/whatsapp/logout", async () => {
    ctx.settingsService.updateSettings({ whatsapp: { enabled: false } });
    await deps.whatsappAdapter.logout();
    return deps.whatsappAdapter.getState();
  });

  app.post("/api/conversations/:id/reply", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = ManualReplyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      const sent = await deps.orchestrator.sendManualReply(
        id,
        parsed.data.body,
        formatActorDisplay(req.authUser),
      );
      return reply.code(201).send(sent);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const code = msg.includes("not found") ? 404 : 409;
      return reply.code(code).send({ error: msg });
    }
  });
}
