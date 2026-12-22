import { AIEngine } from "./ai/ai-engine.js";
import { registerPhase2Routes } from "./api/phase2-routes.js";
import { registerPhase3Routes } from "./api/phase3-routes.js";
import { registerPhase4Routes } from "./api/phase4-routes.js";
import { createApp, type AppContext, type CreateAppOptions } from "./api/server.js";
import { EmailAdapter } from "./channels/email-adapter.js";
import { AudioTranscriber } from "./channels/whatsapp/audio-transcriber.js";
import { BaileysAdapter } from "./channels/whatsapp/baileys-adapter.js";
import { toWhatsappJid } from "./channels/whatsapp/jid-utils.js";
import { formatMobileDraftNotification } from "./channels/whatsapp/mobile-approval.js";
import { OutboundQueueWorker } from "./channels/whatsapp/outbound-queue-worker.js";
import { resolveAppPaths } from "./paths.js";
import { EvalService } from "./services/eval-service.js";
import { OrchestratorService } from "./services/orchestrator-service.js";
import { TemplateDispatchService } from "./services/template-dispatch-service.js";

export async function createFullServer(options: CreateAppOptions = {}): Promise<AppContext> {
  const paths = resolveAppPaths(options.dataDir);
  let stopHooks: Array<() => Promise<void> | void> = [];

  const ctx = await createApp({
    ...options,
    registerExtraRoutes: (appCtx) => {
      const aiEngine = new AIEngine(appCtx.db, appCtx.settingsService, appCtx.guidelineService);
      const evalService = new EvalService(appCtx.db, aiEngine);
      const orchestrator = new OrchestratorService(
        appCtx.db,
        appCtx.settingsService,
        appCtx.conversationService,
        aiEngine,
        (event) => appCtx.wsHub.broadcast(event),
      );
      const templateDispatchService = new TemplateDispatchService(
        appCtx.db,
        appCtx.templateService,
        appCtx.clientService,
        appCtx.settingsService,
        (event) => appCtx.wsHub.broadcast(event),
      );

      const emailAdapter = new EmailAdapter(
        appCtx.settingsService,
        appCtx.clientService,
        appCtx.conversationService,
        appCtx.templateService,
        templateDispatchService,
      );

      const audioTranscriber = new AudioTranscriber(appCtx.settingsService);
      const whatsappAdapter = new BaileysAdapter(
        paths.waAuthDir,
        appCtx.settingsService,
        appCtx.clientService,
        appCtx.conversationService,
        audioTranscriber,
      );

      const queueWorker = new OutboundQueueWorker(appCtx.db, appCtx.settingsService, {
        sendWhatsApp: async (recipient, body, sendOpts) => {
          await whatsappAdapter.sendMessage({ recipient, body }, sendOpts);
        },
        sendEmail: async (payload) => {
          await emailAdapter.sendMessage(payload);
        },
      });
      queueWorker.start();

      orchestrator.setSender(async (payload) => {
        queueWorker.enqueue(payload);
      });

      templateDispatchService.registerSender("email", async (p) => {
        await emailAdapter.sendMessage(p);
      });
      templateDispatchService.registerSender("whatsapp", async (p) => {
        queueWorker.enqueue({ channel: "whatsapp", recipient: p.recipient, body: p.body });
      });

      emailAdapter.onStatus((state) => {
        appCtx.channelStates.email = state;
        appCtx.wsHub.broadcast({
          type: "channel:status",
          payload: state,
          timestamp: new Date().toISOString(),
        });
      });
      emailAdapter.onMessage(async (msg) => {
        await orchestrator.handleInboundMessage(msg);
      });

      whatsappAdapter.onStatus((state) => {
        appCtx.channelStates.whatsapp = state;
        appCtx.wsHub.broadcast({
          type: "channel:status",
          payload: state,
          timestamp: new Date().toISOString(),
        });
      });
      whatsappAdapter.onQr((dataUrl) => {
        appCtx.wsHub.broadcast({
          type: "whatsapp:qr",
          payload: { dataUrl },
          timestamp: new Date().toISOString(),
        });
      });
      whatsappAdapter.onMessage(async (msg) => {
        await orchestrator.handleInboundMessage(msg);
      });

      whatsappAdapter.setMobileApprovalHandler(async (cmd) => {
        const draft = orchestrator.getPendingDraftByCode(cmd.code);
        if (!draft) {
          return `Rascunho #${cmd.code} não encontrado ou já resolvido.`;
        }
        if (cmd.action === "approve") {
          await orchestrator.approveDraft(draft.id);
          return `Rascunho #${cmd.code} aprovado e enviado!`;
        }
        orchestrator.rejectDraft(draft.id);
        return `Rascunho #${cmd.code} descartado.`;
      });

      orchestrator.onDraftCreated((draft) => {
        const waCfg = appCtx.settingsService.getSettings().whatsapp;
        if (
          waCfg.mobileApprovalEnabled &&
          waCfg.ownerPhone &&
          appCtx.channelStates.whatsapp.status === "connected"
        ) {
          const text = formatMobileDraftNotification(draft);
          queueWorker.enqueue({
            channel: "whatsapp",
            recipient: toWhatsappJid(waCfg.ownerPhone),
            body: text,
          });
        }
      });

      registerPhase2Routes(appCtx, { aiEngine, orchestrator, evalService });
      registerPhase3Routes(appCtx, { emailAdapter, templateDispatchService });
      registerPhase4Routes(appCtx, { whatsappAdapter });

      options.registerExtraRoutes?.(appCtx);

      stopHooks = [
        () => queueWorker.stop(),
        () => emailAdapter.stop(),
        () => whatsappAdapter.stop(),
      ];
    },
  });

  const originalClose = ctx.close;
  ctx.close = async () => {
    for (const hook of stopHooks) {
      await hook();
    }
    await originalClose();
  };

  return ctx;
}
