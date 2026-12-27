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
  hasPermissionLevel,
  UpdateClientSchema,
  UpdateGuidelineSchema,
  UpdateSettingsSchema,
  UpdateTemplateSchema,
  type ChannelState,
} from "@newrome/shared";
import { isAiFeaturesEnabled } from "../ai/ai-engine.js";
import { NodeSqliteDriver, type DatabaseDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { LogStore } from "../logging/log-store.js";
import { ensureSecureDir, resolveAppPaths } from "../paths.js";
import { WsHub } from "../realtime/ws-hub.js";
import { createDefaultMasterKeyProvider, SecretStore } from "../security/secret-store.js";
import { BackupService } from "../services/backup-service.js";
import { ClientService } from "../services/client-service.js";
import { ConversationService } from "../services/conversation-service.js";
import {
  exportClientsCsv,
  exportGuidelinesCsv,
  importClientsCsv,
  importGuidelinesCsv,
} from "../services/csv-service.js";
import { GuidelineService } from "../services/guideline-service.js";
import { resolvePlanCapabilities } from "../services/plan-capabilities.js";
import { SECRET_NAMES, SettingsService } from "../services/settings-service.js";
import { TemplateService } from "../services/template-service.js";
import { UserService } from "../services/user-service.js";
import {
  AuthRateLimiter,
  createSecurityPolicy,
  extractBearerToken,
  extractWsToken,
  generateAuthToken,
  getLocalLanAddresses,
  isAllowedHost,
  isAllowedOrigin,
  isAllowedOriginForPath,
  isExtensionOrigin,
  timingSafeTokenEqual,
  type SecurityPolicy,
} from "./auth.js";
import { resolveRequiredPermission } from "./rbac.js";

const STATIC_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' ws: wss: http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*",
  "font-src 'self' data:",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join("; ");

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
  userService: UserService;
  wsHub: WsHub;
  logStore: LogStore;
  authRateLimiter: AuthRateLimiter;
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
  logStore?: LogStore;
  authRateLimiter?: AuthRateLimiter;
  autoStartChannels?: boolean;
  registerExtraRoutes?: (ctx: AppContext) => void;
}

export async function createApp(options: CreateAppOptions = {}): Promise<AppContext> {
  const paths = resolveAppPaths(options.dataDir);
  const resolvedDbPath = options.dbPath ?? paths.dbPath;
  const isMemoryDb = Boolean(options.dbDriver) || resolvedDbPath === ":memory:";
  if (!isMemoryDb) {
    ensureSecureDir(paths.dataDir);
  }

  const db = options.dbDriver ?? new NodeSqliteDriver(resolvedDbPath);
  runMigrations(db, isMemoryDb ? undefined : { dbFilePath: resolvedDbPath });

  const logStore =
    options.logStore ??
    new LogStore({
      filePath: isMemoryDb ? null : paths.logFilePath,
    });
  logStore.info("server", "Database initialized and migrations applied");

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
  const userService = new UserService(db);
  const wsHub = new WsHub();
  const rateLimiter = options.authRateLimiter ?? new AuthRateLimiter();
  const securityPolicy = createSecurityPolicy({
    authToken: options.authToken,
    allowedHosts: options.allowedHosts,
    allowedOrigins: options.allowedOrigins,
  });

  const getExtraLanHosts = (): Set<string> | undefined => {
    if (settingsService.getSettings().security.lanAccessEnabled) {
      return new Set(getLocalLanAddresses());
    }
    return undefined;
  };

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

  const app = Fastify({
    trustProxy: process.env["NEWROME_TRUST_PROXY"] === "true",
    logger: options.logger
      ? {
          redact: [
            "apiToken",
            "apiKey",
            "password",
            "token",
            "remoteTriggerPin",
            "req.headers.authorization",
            "req.headers['sec-websocket-protocol']",
            "*.apiToken",
            "*.apiKey",
            "*.password",
            "*.token",
            "*.remoteTriggerPin",
          ],
        }
      : false,
    bodyLimit: 2 * 1024 * 1024, // 2 MB default limit
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) {
        cb(null, true);
        return;
      }
      // Browser extension origins are permitted here so preflight OPTIONS can reach onRequest,
      // which restricts extension origins strictly to `/api/cases/clip`.
      cb(
        null,
        isAllowedOrigin(origin, securityPolicy, getExtraLanHosts()) || isExtensionOrigin(origin),
      );
    },
    credentials: false,
    allowedHeaders: ["Authorization", "Content-Type", "X-Background-Poll"],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  });

  await app.register(fastifyWebsocket);

  app.addHook("onRequest", async (req, reply) => {
    const urlPath = req.url.split("?")[0] ?? req.url;
    const extraLanHosts = getExtraLanHosts();
    if (!isAllowedHost(req.headers.host, securityPolicy, extraLanHosts)) {
      return reply.code(403).send({ error: "Forbidden host" });
    }
    if (!isAllowedOriginForPath(req.headers.origin, urlPath, securityPolicy, extraLanHosts)) {
      return reply.code(403).send({ error: "Forbidden origin" });
    }

    // Allow CORS preflight OPTIONS without Bearer auth (origin & host already validated above)
    if (req.method === "OPTIONS") {
      return;
    }

    if (
      urlPath === "/health" ||
      urlPath === "/ws" ||
      urlPath === "/api/auth/bootstrap-status" ||
      urlPath === "/api/auth/login" ||
      !urlPath.startsWith("/api/")
    ) {
      return;
    }

    const clientIp = req.ip || "127.0.0.1";
    if (rateLimiter.isBlocked(clientIp)) {
      logStore.warn("auth", "Rate-limited request blocked", { ip: clientIp, path: urlPath });
      return reply.code(429).send({ error: "Too many failed authentication attempts" });
    }

    const token = extractBearerToken(req.headers.authorization);
    const clipToken =
      urlPath === "/api/cases/clip"
        ? settingsService.getSecret(SECRET_NAMES.extensionClipToken)
        : null;
    const isClipTokenValid = Boolean(token && clipToken && timingSafeTokenEqual(token, clipToken));
    if (isClipTokenValid) {
      rateLimiter.reset(clientIp);
      req.authUser = null;
      req.authSessionId = null;
      return;
    }

    if (userService.isTeamMode()) {
      const isLoopbackIp =
        clientIp === "127.0.0.1" || clientIp === "::1" || clientIp === "::ffff:127.0.0.1";
      const isDesktopTrayPanic =
        urlPath === "/api/panic" &&
        req.method === "POST" &&
        isLoopbackIp &&
        Boolean(token && timingSafeTokenEqual(token, securityPolicy.authToken));
      if (isDesktopTrayPanic) {
        rateLimiter.reset(clientIp);
        req.authUser = null;
        req.authSessionId = null;
        return;
      }

      if (!token) {
        rateLimiter.recordFailure(clientIp);
        return reply.code(401).send({ error: "Unauthorized" });
      }
      const settings = settingsService.getSettings();
      const isBackgroundPoll = req.headers["x-background-poll"] === "1";
      const validation = userService.validateSession(token, {
        idleMinutes: settings.security.sessionIdleMinutes ?? 30,
        touchActivity: !isBackgroundPoll,
      });
      if (!validation.valid) {
        if (validation.reason === "invalid") {
          rateLimiter.recordFailure(clientIp);
        }
        return reply.code(401).send({
          error:
            validation.reason === "idle"
              ? "Session expired due to inactivity"
              : validation.reason === "expired"
                ? "Session expired"
                : "Unauthorized",
          code: validation.reason,
        });
      }
      rateLimiter.reset(clientIp);
      req.authUser = validation.user;
      req.authSessionId = validation.sessionId;

      const requiredLevel = resolveRequiredPermission(req.method, urlPath);
      if (!hasPermissionLevel(validation.user.permissionLevel, requiredLevel)) {
        return reply.code(403).send({
          error: "Forbidden: insufficient permission level",
          requiredLevel,
        });
      }
      return;
    }

    const isMainTokenValid = Boolean(
      token && timingSafeTokenEqual(token, securityPolicy.authToken),
    );
    if (!isMainTokenValid) {
      rateLimiter.recordFailure(clientIp);
      return reply.code(401).send({ error: "Unauthorized" });
    }
    rateLimiter.reset(clientIp);
    req.authUser = null;
    req.authSessionId = null;
  });

  app.addHook("onSend", async (req, reply, payload) => {
    const urlPath = req.url.split("?")[0] ?? req.url;
    if (!urlPath.startsWith("/api/") && !urlPath.startsWith("/ws")) {
      reply.header("Content-Security-Policy", STATIC_CSP);
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header("X-Frame-Options", "DENY");
    }
    return payload;
  });

  app.get("/health", async () => {
    return { status: "ok", version: APP_VERSION };
  });

  app.get("/ws", { websocket: true }, (socket, req) => {
    const clientIp = req.ip || "127.0.0.1";
    if (rateLimiter.isBlocked(clientIp)) {
      socket.close(1008, "Too many attempts");
      return;
    }
    const token = extractWsToken(req.headers.authorization, req.headers["sec-websocket-protocol"]);
    let sessionId: string | undefined;
    let isAdmin = true;
    if (userService.isTeamMode()) {
      if (!token) {
        rateLimiter.recordFailure(clientIp);
        socket.close(1008, "Unauthorized");
        return;
      }
      const settings = settingsService.getSettings();
      const validation = userService.validateSession(token, {
        idleMinutes: settings.security.sessionIdleMinutes ?? 30,
        touchActivity: false,
      });
      if (!validation.valid) {
        if (validation.reason === "invalid") rateLimiter.recordFailure(clientIp);
        socket.close(1008, "Session expired");
        return;
      }
      sessionId = validation.sessionId;
      isAdmin = validation.user.permissionLevel === "level_4";
    } else if (!token || !timingSafeTokenEqual(token, securityPolicy.authToken)) {
      rateLimiter.recordFailure(clientIp);
      socket.close(1008, "Unauthorized");
      return;
    }
    rateLimiter.reset(clientIp);
    wsHub.add(socket, { sessionId, isAdmin });
    const backend = secretStore.getBackendInfo();
    if (isAdmin && !backend.secure && backend.warning) {
      socket.send(
        JSON.stringify({
          type: "security:warning",
          payload: { code: "insecure_storage", message: backend.warning },
          timestamp: new Date().toISOString(),
        }),
      );
    }
  });

  app.get("/api/status", async (req) => {
    const settings = settingsService.getSettings();
    const pendingDraftsRow = db.get<{ cnt: number }>(
      "SELECT count(*) as cnt FROM pending_drafts WHERE status = 'pending'",
    );
    const backupMetaRow = db.get<{ value_json: string }>(
      "SELECT value_json FROM configs WHERE key = 'last_backup_exported_at'",
    );
    let lastBackupExportedAt: string | null = null;
    if (backupMetaRow) {
      try {
        const parsed = JSON.parse(backupMetaRow.value_json) as unknown;
        if (typeof parsed === "string") lastBackupExportedAt = parsed;
      } catch {
        lastBackupExportedAt = null;
      }
    }
    return {
      version: APP_VERSION,
      mode: settings.operation.mode,
      panicPaused: settings.operation.panicPaused,
      channels: channelStates,
      pendingDraftsCount: pendingDraftsRow?.cnt ?? 0,
      aiFeaturesEnabled: isAiFeaturesEnabled(),
      teamMode: userService.isTeamMode(),
      currentUser: req.authUser ?? null,
      language: settings.general.language,
      theme: settings.general.theme,
      lastBackupExportedAt,
      security: settings.security,
      capabilities: resolvePlanCapabilities(),
    };
  });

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
      logStore.info("lgpd", "Client and conversation history purged", {
        purgedConversations: purged.purgedConversations,
        purgedMessages: purged.purgedMessages,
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

  // P1 #13: Paginate through ALL guidelines so CSV export never silently truncates at 500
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

  // Browser Extension dedicated revocable token (works in both Desktop dynamic-port & Headless modes)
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

  app.post("/api/backup/import", { bodyLimit: 50 * 1024 * 1024 }, async (req, reply) => {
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

  const sessionSweepTimer = setInterval(() => {
    if (!userService.isTeamMode()) return;
    try {
      const idleMinutes = settingsService.getSettings().security.sessionIdleMinutes ?? 30;
      const expiredIds = userService.purgeExpiredSessions(idleMinutes);
      if (expiredIds.length > 0) {
        wsHub.disconnectSessions(expiredIds);
      }
    } catch {
      // ignore sweep failure on closing db
    }
  }, 60_000);
  sessionSweepTimer.unref();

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
    userService,
    wsHub,
    logStore,
    authRateLimiter: rateLimiter,
    securityPolicy,
    channelStates,
    close: async () => {
      clearInterval(sessionSweepTimer);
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
