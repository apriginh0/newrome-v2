import fs from "node:fs";
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import { APP_VERSION, hasPermissionLevel, type ChannelState } from "@newrome/shared";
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
  getLocalLanAddresses,
  isAllowedHost,
  isAllowedOrigin,
  isAllowedOriginForPath,
  isExtensionOrigin,
  timingSafeTokenEqual,
  type SecurityPolicy,
} from "./auth.js";
import { registerCoreRoutes } from "./core-routes.js";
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
  https?: { cert: Buffer | string; key: Buffer | string };
  registerExtraRoutes?: (ctx: AppContext) => void;
}

function resolveOptionalLanTls(explicit?: {
  cert: Buffer | string;
  key: Buffer | string;
}): { cert: Buffer | string; key: Buffer | string } | undefined {
  if (explicit) return explicit;
  const certPath = process.env["NEWROME_LAN_TLS_CERT"]?.trim();
  const keyPath = process.env["NEWROME_LAN_TLS_KEY"]?.trim();
  if (!certPath || !keyPath) return undefined;
  if (!fs.existsSync(certPath) || !fs.existsSync(keyPath)) {
    throw new Error(`Configured LAN TLS cert/key files not found: ${certPath}, ${keyPath}`);
  }
  return { cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath) };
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
  const backupService = new BackupService(
    db,
    secretStore,
    isMemoryDb
      ? undefined
      : {
          clientFilesDir: paths.clientFilesDir,
          contractTemplatesDir: paths.contractTemplatesDir,
        },
  );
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

  const tlsConfig = resolveOptionalLanTls(options.https);
  const app = Fastify({
    ...(tlsConfig ? { https: tlsConfig } : {}),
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

  registerCoreRoutes(ctx);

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
