import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { APP_VERSION } from "@newrome/shared";
import { AIEngine, type GenerateDecisionFn } from "./ai/ai-engine.js";
import type { CliCommandRunner } from "./ai/cli-provider.js";
import { OllamaManagerService } from "./ai/ollama-manager.js";
import type { ModelFactory } from "./ai/provider-factory.js";
import { registerCasesRoutes } from "./api/cases-routes.js";
import { registerIntakeRoutes } from "./api/intake-routes.js";
import { registerPhase2Routes } from "./api/phase2-routes.js";
import { registerPhase3Routes } from "./api/phase3-routes.js";
import { registerPhase4Routes } from "./api/phase4-routes.js";
import { registerTeamAndTelemetryRoutes } from "./api/team-routes.js";
import { registerV22Routes } from "./api/v22-routes.js";
import { createApp, type AppContext, type CreateAppOptions } from "./api/server.js";
import { EmailAdapter, type ImapFactory, type SmtpFactory } from "./channels/email-adapter.js";
import { AudioTranscriber } from "./channels/whatsapp/audio-transcriber.js";
import { BaileysAdapter, type BaileysSocketFactory } from "./channels/whatsapp/baileys-adapter.js";
import { toWhatsappJid } from "./channels/whatsapp/jid-utils.js";
import { formatMobileDraftNotification } from "./channels/whatsapp/mobile-approval.js";
import { OutboundQueueWorker } from "./channels/whatsapp/outbound-queue-worker.js";
import { getBuildTelemetryDefaults, TelemetryClient } from "./logging/telemetry-client.js";
import { resolveAppPaths } from "./paths.js";
import { SECRET_NAMES } from "./services/settings-service.js";
import { CaseService } from "./services/case-service.js";
import { CaseSyncService } from "./services/case-sync-service.js";
import { ClientFileVaultService } from "./services/client-file-vault.js";
import { ContractIntakeService } from "./services/contract-intake-service.js";
import { DjenService } from "./services/djen-service.js";
import { DocumentService } from "./services/document-service.js";
import { EvalService } from "./services/eval-service.js";
import { LeadService } from "./services/lead-service.js";
import { OrchestratorService } from "./services/orchestrator-service.js";
import { TemplateDispatchService } from "./services/template-dispatch-service.js";

export interface FullServerOptions extends CreateAppOptions {
  modelFactory?: ModelFactory;
  generateDecision?: GenerateDecisionFn;
  cliRunner?: CliCommandRunner;
  fetchFn?: typeof fetch;
  imapFactory?: ImapFactory;
  smtpFactory?: SmtpFactory;
  socketFactory?: BaileysSocketFactory;
  startQueueWorker?: boolean;
  queueSleepFn?: (ms: number) => Promise<void>;
}

export interface FullServerContext extends AppContext {
  aiEngine: AIEngine;
  ollamaManager: OllamaManagerService;
  evalService: EvalService;
  orchestrator: OrchestratorService;
  caseService: CaseService;
  caseSyncService: CaseSyncService;
  djenService: DjenService;
  documentService: DocumentService;
  leadService: LeadService;
  clientFileVault: ClientFileVaultService;
  contractIntakeService: ContractIntakeService;
  templateDispatchService: TemplateDispatchService;
  emailAdapter: EmailAdapter;
  whatsappAdapter: BaileysAdapter;
  queueWorker: OutboundQueueWorker;
}

export async function createFullServer(
  options: FullServerOptions = {},
): Promise<FullServerContext> {
  const paths = resolveAppPaths(options.dataDir);
  let stopHooks: Array<() => Promise<void> | void> = [];
  let runtimeHandles: {
    aiEngine: AIEngine;
    ollamaManager: OllamaManagerService;
    evalService: EvalService;
    orchestrator: OrchestratorService;
    caseService: CaseService;
    caseSyncService: CaseSyncService;
    djenService: DjenService;
    documentService: DocumentService;
    leadService: LeadService;
    clientFileVault: ClientFileVaultService;
    contractIntakeService: ContractIntakeService;
    templateDispatchService: TemplateDispatchService;
    emailAdapter: EmailAdapter;
    whatsappAdapter: BaileysAdapter;
    queueWorker: OutboundQueueWorker;
  } | null = null;

  const ctx = await createApp({
    ...options,
    registerExtraRoutes: (appCtx) => {
      const aiEngine = new AIEngine(appCtx.db, appCtx.settingsService, appCtx.guidelineService, {
        modelFactory: options.modelFactory,
        generateDecision: options.generateDecision,
        cliRunner: options.cliRunner,
        fetchFn: options.fetchFn,
      });
      const ollamaManager = new OllamaManagerService({
        settingsService: appCtx.settingsService,
        dataDir: paths.dataDir,
        fetchFn: options.fetchFn,
        onProgress: (progress) => {
          appCtx.wsHub.broadcast({
            type: "ollama:progress",
            payload: progress,
            timestamp: new Date().toISOString(),
          });
        },
      });
      const evalService = new EvalService(appCtx.db, aiEngine);
      const orchestrator = new OrchestratorService(
        appCtx.db,
        appCtx.settingsService,
        appCtx.conversationService,
        aiEngine,
        (event) => appCtx.wsHub.broadcast(event),
      );
      const caseService = new CaseService(
        appCtx.db,
        appCtx.clientService,
        appCtx.settingsService,
        aiEngine,
        appCtx.conversationService,
        orchestrator,
        options.fetchFn,
      );
      const caseSyncService = new CaseSyncService(caseService, appCtx.settingsService);
      const djenService = new DjenService(
        appCtx.db,
        appCtx.settingsService,
        caseService,
        aiEngine,
        options.fetchFn,
      );
      const documentService = new DocumentService(appCtx.db, aiEngine);
      const leadService = new LeadService(appCtx.db, appCtx.clientService, caseService);
      const ephemeralVaultRoot =
        options.dbPath === ":memory:" && !options.dataDir
          ? fs.mkdtempSync(path.join(os.tmpdir(), "newrome-vault-"))
          : null;
      const clientFilesDir = ephemeralVaultRoot
        ? path.join(ephemeralVaultRoot, "client-files")
        : paths.clientFilesDir;
      const contractTemplatesDir = ephemeralVaultRoot
        ? path.join(ephemeralVaultRoot, "contract-templates")
        : paths.contractTemplatesDir;
      const clientFileVault = new ClientFileVaultService(appCtx.db, clientFilesDir);
      appCtx.backupService.setVaultDirs({ clientFilesDir, contractTemplatesDir });
      const contractIntakeService = new ContractIntakeService(
        appCtx.db,
        contractTemplatesDir,
        clientFileVault,
        leadService,
        appCtx.conversationService,
        orchestrator,
      );
      appCtx.clientService.setPurgeHook((clientId) => {
        clientFileVault.purgeForClient(clientId);
      });
      orchestrator.setInboundIntakeHook((inbound) =>
        contractIntakeService.processInboundForIntake(inbound),
      );
      const templateDispatchService = new TemplateDispatchService(
        appCtx.db,
        appCtx.templateService,
        appCtx.clientService,
        appCtx.settingsService,
        (event) => appCtx.wsHub.broadcast(event),
      );

      const emailAdapter = new EmailAdapter(
        appCtx.db,
        appCtx.settingsService,
        appCtx.clientService,
        appCtx.conversationService,
        appCtx.templateService,
        templateDispatchService,
        { imapFactory: options.imapFactory, smtpFactory: options.smtpFactory },
      );

      const audioTranscriber = new AudioTranscriber(appCtx.settingsService);
      const whatsappAdapter = new BaileysAdapter(
        options.dbPath === ":memory:" ? ":memory:" : paths.waAuthDbPath,
        appCtx.settingsService,
        appCtx.clientService,
        appCtx.conversationService,
        audioTranscriber,
        { socketFactory: options.socketFactory },
      );

      const resolveQueueAttachment = (attachmentFileId?: string | null) => {
        if (!attachmentFileId) return null;
        const found = clientFileVault.getFileWithPath(attachmentFileId);
        if (!found || !fs.existsSync(found.absolutePath)) return null;
        return {
          filename: found.file.filename,
          mimeType: found.file.mimeType,
          data: fs.readFileSync(found.absolutePath),
        };
      };

      const queueWorker = new OutboundQueueWorker(
        appCtx.db,
        appCtx.settingsService,
        {
          sendWhatsApp: async (recipient, body, sendOpts) => {
            const attachment = resolveQueueAttachment(sendOpts?.attachmentFileId);
            await whatsappAdapter.sendMessage({ recipient, body, attachment }, sendOpts);
          },
          sendEmail: async (payload) => {
            const attachment = resolveQueueAttachment(payload.attachmentFileId);
            await emailAdapter.sendMessage({ ...payload, attachment });
          },
        },
        {
          sleepFn: options.queueSleepFn,
          onStatusChange: (queueId, status, error) => {
            const updatedMsg = appCtx.conversationService.updateMessageDeliveryStatus(
              queueId,
              status,
            );
            if (updatedMsg) {
              appCtx.wsHub.broadcast({
                type: "message:updated",
                payload: updatedMsg,
                timestamp: new Date().toISOString(),
              });
            }
            const dispatchStatus =
              status === "cancelled" ? "failed" : status === "sending" ? "queued" : status;
            templateDispatchService.updateStatusByQueueItemId(queueId, dispatchStatus, error);
          },
        },
      );

      queueWorker.recoverStuckItems();
      if (options.startQueueWorker !== false) {
        queueWorker.start();
      }

      orchestrator.setSender(async (payload) => {
        return queueWorker.enqueue(payload);
      });

      templateDispatchService.registerSender("email", async (p) => {
        const queueItemId = queueWorker.enqueue({
          channel: "email",
          recipient: p.recipient,
          subject: p.subject,
          body: p.body,
          isAutomated: true,
        });
        return { status: "queued", queueItemId };
      });
      templateDispatchService.registerSender("whatsapp", async (p) => {
        const queueItemId = queueWorker.enqueue({
          channel: "whatsapp",
          recipient: p.recipient,
          body: p.body,
          isAutomated: true,
        });
        return { status: "queued", queueItemId };
      });

      emailAdapter.onStatus((state) => {
        appCtx.channelStates.email = state;
        appCtx.logStore.info("channel:email", `Status changed to ${state.status}`, {
          lastError: state.lastError,
        });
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
        appCtx.logStore.info("channel:whatsapp", `Status changed to ${state.status}`, {
          lastError: state.lastError,
        });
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

      registerPhase2Routes(appCtx, { aiEngine, orchestrator, evalService, ollamaManager });
      registerPhase3Routes(appCtx, { emailAdapter, templateDispatchService });
      registerPhase4Routes(appCtx, { whatsappAdapter, orchestrator });
      registerCasesRoutes(appCtx, { caseService });
      registerV22Routes(appCtx, { djenService, caseSyncService, documentService, leadService });
      registerIntakeRoutes(appCtx.app, {
        vault: clientFileVault,
        intakeService: contractIntakeService,
        clientService: appCtx.clientService,
        leadService,
        conversationService: appCtx.conversationService,
        orchestrator,
      });

      options.registerExtraRoutes?.(appCtx);

      runtimeHandles = {
        aiEngine,
        ollamaManager,
        evalService,
        orchestrator,
        caseService,
        caseSyncService,
        djenService,
        documentService,
        leadService,
        clientFileVault,
        contractIntakeService,
        templateDispatchService,
        emailAdapter,
        whatsappAdapter,
        queueWorker,
      };

      const buildDefaults = getBuildTelemetryDefaults();
      const telemetryClient = new TelemetryClient({
        appVersion: APP_VERSION,
        db: appCtx.db,
        fetchFn: options.fetchFn,
        isEnabled: () => appCtx.settingsService.getSettings().security.telemetryEnabled !== false,
        resolveConfig: () => {
          const settingsUrl = appCtx.settingsService.getSettings().security.telemetryUrl?.trim();
          const secretToken = appCtx.settingsService
            .getSecret(SECRET_NAMES.telemetryIngestToken)
            ?.trim();
          if (settingsUrl && secretToken) {
            return { endpointUrl: settingsUrl, ingestToken: secretToken };
          }
          const envUrl = process.env["NEWROME_TELEMETRY_URL"]?.trim();
          const envToken = process.env["NEWROME_TELEMETRY_TOKEN"]?.trim();
          if (envUrl && envToken) {
            return { endpointUrl: envUrl, ingestToken: envToken };
          }
          return buildDefaults;
        },
      });
      registerTeamAndTelemetryRoutes(appCtx, { telemetryClient });

      const unsubTelemetry = appCtx.logStore.onLog((entry) =>
        telemetryClient.handleLogEntry(entry),
      );
      telemetryClient.startHeartbeat(() => {
        const settings = appCtx.settingsService.getSettings();
        const backend = appCtx.secretStore.getBackendInfo();
        return {
          mode: settings.operation.mode,
          panicPaused: settings.operation.panicPaused,
          whatsappStatus: appCtx.channelStates.whatsapp.status,
          emailStatus: appCtx.channelStates.email.status,
          aiProvider: settings.ai.provider,
          storageSecure: backend.secure,
          uptimeSeconds: Math.round(process.uptime()),
          memoryRssMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
          nodeVersion: process.version,
          arch: process.arch,
          teamMode: appCtx.userService.isTeamMode(),
          usersCount: appCtx.userService.countActiveUsers(),
          lanEnabled: settings.security.lanAccessEnabled === true,
        };
      });

      stopHooks = [
        () => {
          unsubTelemetry();
          telemetryClient.stop();
        },
        () => queueWorker.stop(),
        () => emailAdapter.stop(),
        () => whatsappAdapter.stop(),
        () => {
          if (ephemeralVaultRoot && fs.existsSync(ephemeralVaultRoot)) {
            fs.rmSync(ephemeralVaultRoot, { recursive: true, force: true });
          }
        },
      ];
    },
  });

  if (!runtimeHandles) {
    throw new Error("Failed to initialize runtime services");
  }

  if (options.autoStartChannels) {
    const currentSettings = ctx.settingsService.getSettings();
    const handles: {
      emailAdapter: EmailAdapter;
      whatsappAdapter: BaileysAdapter;
      djenService: DjenService;
    } = runtimeHandles;
    if (currentSettings.email.enabled) {
      void handles.emailAdapter.start().catch(() => {});
    }
    if (currentSettings.whatsapp.enabled) {
      void handles.whatsappAdapter.start().catch(() => {});
    }
    // Lightweight periodic DJEN sync (only runs if OAB+UF are configured and >= 12h elapsed)
    const runPeriodicDjen = () => {
      void handles.djenService.syncIfDue(12).catch(() => {});
    };
    const djenBootTimer = setTimeout(runPeriodicDjen, 30_000);
    djenBootTimer.unref();
    const djenInterval = setInterval(runPeriodicDjen, 6 * 3_600_000);
    djenInterval.unref();

    // LGPD: Run scheduled retention cleanup once per day when retentionDays > 0
    const runPeriodicRetention = () => {
      const retentionDays = ctx.settingsService.getSettings().security.retentionDays;
      if (retentionDays > 0) {
        try {
          ctx.backupService.runRetentionCleanup(retentionDays);
        } catch {
          // ignore periodic retention failure
        }
      }
    };
    const retentionInterval = setInterval(runPeriodicRetention, 24 * 3_600_000);
    retentionInterval.unref();

    stopHooks.push(() => {
      clearTimeout(djenBootTimer);
      clearInterval(djenInterval);
      clearInterval(retentionInterval);
    });
  }

  const originalClose = ctx.close;
  ctx.close = async () => {
    for (const hook of stopHooks) {
      await hook();
    }
    await originalClose();
  };

  return Object.assign(ctx, runtimeHandles);
}
