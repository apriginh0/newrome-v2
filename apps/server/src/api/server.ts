import fs from "node:fs";
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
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
  type ChannelState,
} from "@newrome/shared";
import { NodeSqliteDriver, type DatabaseDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { resolveAppPaths } from "../paths.js";
import { WsHub } from "../realtime/ws-hub.js";
import { createDefaultMasterKeyProvider, SecretStore } from "../security/secret-store.js";
import { BackupService } from "../services/backup-service.js";
import { ClientService } from "../services/client-service.js";
import { ConversationService } from "../services/conversation-service.js";
import { GuidelineService } from "../services/guideline-service.js";
import { SettingsService } from "../services/settings-service.js";
import { TemplateService } from "../services/template-service.js";
import {
  createSecurityPolicy,
  extractBearerToken,
  extractWsToken,
  isAllowedHost,
  isAllowedOrigin,
  timingSafeTokenEqual,
  type SecurityPolicy,
} from "./auth.js";

export interface AppContext {
  app: FastifyInstance;
  db: DatabaseDriver;
  secretStore: SecretStore;
  settingsService: SettingsService;
  clientService: ClientService;
  guidelineService: GuidelineService;
  templateService: TemplateService;
  conversationService: ConversationService;
  backupService: BackupService;
  wsHub: WsHub;
  securityPolicy: SecurityPolicy;
  channelStates: Record<"email" | "whatsapp", ChannelState>;
  close: () => Promise<void>;
}

export interface CreateAppOptions {
  dbPath?: string;
  dbDriver?: DatabaseDriver;
  dataDir?: string;
  authToken?: string;
  allowedHosts?: string[];
  allowedOrigins?: string[];
  staticDir?: string;
  logger?: boolean;
  secretStore?: SecretStore;
  registerExtraRoutes?: (ctx: AppContext) => void;
}

export async function createApp(options: CreateAppOptions = {}): Promise<AppContext> {
  const paths = resolveAppPaths(options.dataDir);
  const db = options.dbDriver ?? new NodeSqliteDriver(options.dbPath ?? paths.dbPath);
  runMigrations(db);

  const secretStore =
    options.secretStore ?? new SecretStore(db, createDefaultMasterKeyProvider(paths.masterKeyPath));
  const settingsService = new SettingsService(db, secretStore);
  const clientService = new ClientService(
    db,
    () => settingsService.getSettings().general.defaultCountryCode,
  );
  const guidelineService = new GuidelineService(db);
  const templateService = new TemplateService(db);
  const conversationService = new ConversationService(db);
  const backupService = new BackupService(db, secretStore);
  const wsHub = new WsHub();
  const securityPolicy = createSecurityPolicy({
    authToken: options.authToken,
    allowedHosts: options.allowedHosts,
    allowedOrigins: options.allowedOrigins,
  });

  const now = new Date().toISOString();
  const channelStates: Record<"email" | "whatsapp", ChannelState> = {
    email: {
      channel: "email",
      status: "stopped",
      lastError: null,
      connectedAt: null,
      updatedAt: now,
    },
    whatsapp: {
      channel: "whatsapp",
      status: "stopped",
      lastError: null,
      qrDataUrl: null,
      connectedAt: null,
      updatedAt: now,
    },
  };

  const app = Fastify({ logger: options.logger ?? false });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) {
        cb(null, true);
        return;
      }
      cb(null, isAllowedOrigin(origin, securityPolicy));
    },
    credentials: false,
    allowedHeaders: ["Authorization", "Content-Type"],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  });

  await app.register(fastifyWebsocket);

  app.addHook("onRequest", async (req, reply) => {
    if (!isAllowedHost(req.headers.host, securityPolicy)) {
      return reply.code(403).send({ error: "Forbidden host" });
    }
    if (!isAllowedOrigin(req.headers.origin, securityPolicy)) {
      return reply.code(403).send({ error: "Forbidden origin" });
    }

    const urlPath = req.url.split("?")[0] ?? req.url;
    if (urlPath === "/health" || urlPath === "/ws" || !urlPath.startsWith("/api/")) {
      return;
    }

    const token = extractBearerToken(req.headers.authorization);
    if (!token || !timingSafeTokenEqual(token, securityPolicy.authToken)) {
      return reply.code(401).send({ error: "Unauthorized" });
    }
  });

  app.get("/health", async () => {
    return { status: "ok", version: APP_VERSION };
  });

  app.get("/ws", { websocket: true }, (socket, req) => {
    const token = extractWsToken(
      req.headers.authorization,
      req.headers["sec-websocket-protocol"],
      req.url,
    );
    if (!token || !timingSafeTokenEqual(token, securityPolicy.authToken)) {
      socket.close(1008, "Unauthorized");
      return;
    }
    wsHub.add(socket);
    const backend = secretStore.getBackendInfo();
    if (!backend.secure && backend.warning) {
      socket.send(
        JSON.stringify({
          type: "security:warning",
          payload: { code: "insecure_storage", message: backend.warning },
          timestamp: new Date().toISOString(),
        }),
      );
    }
  });

  app.get("/api/status", async () => {
    const settings = settingsService.getSettings();
    const pendingDraftsRow = db.get<{ cnt: number }>(
      "SELECT count(*) as cnt FROM pending_drafts WHERE status = 'pending'",
    );
    return {
      version: APP_VERSION,
      mode: settings.operation.mode,
      panicPaused: settings.operation.panicPaused,
      channels: channelStates,
      pendingDraftsCount: pendingDraftsRow?.cnt ?? 0,
      security: settings.security,
    };
  });

  // Clients CRUD
  app.get("/api/clients", async (req) => {
    const query = req.query as { search?: string };
    return clientService.list(query.search);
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
      return reply.code(400).send({ error: (error as Error).message });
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
      return reply.code(400).send({ error: (error as Error).message });
    }
  });

  app.delete("/api/clients/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const removed = clientService.delete(id);
    if (!removed) return reply.code(404).send({ error: "Client not found" });
    return { deleted: true };
  });

  // Guidelines CRUD
  app.get("/api/guidelines", async (req) => {
    const query = req.query as { search?: string };
    return guidelineService.list({ search: query.search });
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
  app.get("/api/templates", async () => templateService.list());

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
    return settingsService.updateSettings(parsed.data);
  });

  // Conversations (read + resume)
  app.get("/api/conversations", async (req) => {
    const query = req.query as { channel?: string; search?: string };
    const parsedChannel = query.channel ? ChannelTypeSchema.safeParse(query.channel) : null;
    return conversationService.list({
      channel: parsedChannel?.success ? parsedChannel.data : undefined,
      search: query.search,
    });
  });

  app.get("/api/conversations/:id/messages", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!conversationService.getById(id)) {
      return reply.code(404).send({ error: "Conversation not found" });
    }
    return conversationService.getMessages(id);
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
    return backupService.exportEncrypted(parsed.data.password, parsed.data.includeSecrets ?? false);
  });

  app.post("/api/backup/import", async (req, reply) => {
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
    return backupService.runRetentionCleanup(retentionDays);
  });

  const ctx: AppContext = {
    app,
    db,
    secretStore,
    settingsService,
    clientService,
    guidelineService,
    templateService,
    conversationService,
    backupService,
    wsHub,
    securityPolicy,
    channelStates,
    close: async () => {
      wsHub.closeAll();
      await app.close();
      db.close();
    },
  };

  if (options.registerExtraRoutes) {
    options.registerExtraRoutes(ctx);
  }

  const staticDir = options.staticDir ?? process.env["NEWROME_STATIC_DIR"];
  if (staticDir && fs.existsSync(staticDir)) {
    await app.register(fastifyStatic, { root: staticDir, prefix: "/" });
    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith("/api/") || req.url.startsWith("/ws")) {
        return reply.code(404).send({ error: "Not found" });
      }
      return reply.sendFile("index.html");
    });
  }

  return ctx;
}
