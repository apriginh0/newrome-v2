import {
  ClientErrorReportSchema,
  CreateTeamUserSchema,
  LoginRequestSchema,
  UpdateTeamUserSchema,
} from "@newrome/shared";
import { maskPii } from "../ai/pii-masker.js";
import { redactString } from "../logging/log-store.js";
import type { TelemetryClient } from "../logging/telemetry-client.js";
import { extractBearerToken, getLocalLanAddresses } from "./auth.js";
import type { AppContext } from "./server.js";

export function registerTeamAndTelemetryRoutes(
  ctx: AppContext,
  deps: { telemetryClient: TelemetryClient },
): void {
  const { app, userService, settingsService, wsHub, logStore } = ctx;

  // Public (Host/Origin protected): lets UI & Desktop know team/LAN bootstrap state
  app.get("/api/auth/bootstrap-status", async () => {
    return {
      teamMode: userService.isTeamMode(),
      lanAccessEnabled: settingsService.getSettings().security.lanAccessEnabled === true,
    };
  });

  // Public (Host/Origin + rate-limit protected): username + password login
  app.post("/api/auth/login", async (req, reply) => {
    const clientIp = req.ip || "127.0.0.1";
    if (ctx.authRateLimiter.isBlocked(clientIp)) {
      return reply.code(429).send({ error: "Too many failed login attempts" });
    }
    const parsed = LoginRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    const settings = settingsService.getSettings();
    const res = userService.login(parsed.data.username, parsed.data.password, {
      cutoffHour: settings.security.sessionDailyCutoffHour ?? 4,
      timeZone: settings.operation.businessHours.timezone || "America/Sao_Paulo",
    });
    if (!res) {
      ctx.authRateLimiter.recordFailure(clientIp);
      return reply.code(401).send({ error: "Invalid username or password" });
    }
    ctx.authRateLimiter.reset(clientIp);
    return {
      token: res.token,
      expiresAt: res.expiresAt,
      user: res.user,
    };
  });

  app.get("/api/auth/me", async (req) => {
    return {
      teamMode: userService.isTeamMode(),
      user: req.authUser ?? null,
    };
  });

  app.post("/api/auth/logout", async (req) => {
    const token = extractBearerToken(req.headers.authorization);
    if (token) {
      const removedSessionId = userService.logoutByToken(token);
      if (removedSessionId) {
        wsHub.disconnectSessions([removedSessionId]);
      }
    }
    return { loggedOut: true };
  });

  // Team management (level_4 Admin only — enforced by RBAC hook)
  app.get("/api/users", async () => userService.listUsers());

  app.post("/api/users", async (req, reply) => {
    const parsed = CreateTeamUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      const created = userService.createUser(parsed.data);
      return reply.code(201).send(created);
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message });
    }
  });

  app.patch("/api/users/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = UpdateTeamUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    try {
      const updated = userService.updateUser(id, parsed.data);
      if (!updated) return reply.code(404).send({ error: "User not found" });
      if (parsed.data.active === false || parsed.data.password) {
        const revoked = userService.revokeUserSessions(id);
        wsHub.disconnectSessions(revoked);
      }
      return updated;
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message });
    }
  });

  app.delete("/api/users/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const revoked = userService.revokeUserSessions(id);
      const deleted = userService.deleteUser(id);
      if (!deleted) return reply.code(404).send({ error: "User not found" });
      wsHub.disconnectSessions(revoked);
      return { deleted: true };
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message });
    }
  });

  app.post("/api/users/:id/revoke-sessions", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!userService.getById(id)) {
      return reply.code(404).send({ error: "User not found" });
    }
    const revoked = userService.revokeUserSessions(id);
    const disconnected = wsHub.disconnectSessions(revoked);
    return { revokedSessions: revoked.length, disconnectedSockets: disconnected };
  });

  // Network / LAN status (level_4 Admin only)
  app.get("/api/network/status", async () => {
    const settings = settingsService.getSettings();
    const port = Number(process.env["PORT"] ?? 3456) || 3456;
    const lanIps = getLocalLanAddresses();
    return {
      lanAccessEnabled: settings.security.lanAccessEnabled === true,
      lanUrls: lanIps.map((ip) => `http://${ip}:${port}`),
      port,
    };
  });

  // Frontend UI ErrorBoundary / window.onerror reporting (any authenticated user)
  app.post("/api/diagnostics/client-error", async (req, reply) => {
    const parsed = ClientErrorReportSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Validation failed", details: parsed.error.issues });
    }
    const sanitizedMsg = maskPii(redactString(parsed.data.message)).maskedText.slice(0, 300);
    const scope = parsed.data.scope ? `web:${parsed.data.scope.slice(0, 32)}` : "web:ui";
    logStore.error(scope, sanitizedMsg, {
      code: "CLIENT_UI_ERROR",
      route: parsed.data.route ?? "unknown",
      permissionLevel: req.authUser?.permissionLevel ?? "solo",
    });
    return { recorded: true };
  });

  // Manual pilot telemetry test pulse (level_4 Admin only)
  app.post("/api/diagnostics/telemetry-test", async () => {
    if (!deps.telemetryClient.configured) {
      return {
        ok: false,
        message: "Telemetry endpoint URL or Ingest Token is not configured.",
      };
    }
    const settings = settingsService.getSettings();
    const backend = ctx.secretStore.getBackendInfo();
    const ok = await deps.telemetryClient.sendTestPulse({
      mode: settings.operation.mode,
      panicPaused: settings.operation.panicPaused,
      whatsappStatus: ctx.channelStates.whatsapp.status,
      emailStatus: ctx.channelStates.email.status,
      aiProvider: settings.ai.provider,
      storageSecure: backend.secure,
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
      nodeVersion: process.version,
      arch: process.arch,
      teamMode: userService.isTeamMode(),
      usersCount: userService.countActiveUsers(),
      lanEnabled: settings.security.lanAccessEnabled === true,
    });
    return {
      ok,
      message: ok
        ? "Telemetry test pulse delivered successfully."
        : "Failed to deliver telemetry pulse (check URL, token or network).",
    };
  });
}
