import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { createFullServer } from "../runtime.js";
import {
  computeNextDailyCutoffIso,
  hashPassword,
  UserService,
  verifyPassword,
} from "../services/user-service.js";
import {
  createSecurityPolicy,
  getLocalLanAddresses,
  isAllowedHost,
  isAllowedOrigin,
  isPrivateIpv4,
} from "./auth.js";

describe("LAN Allowlist & Private IP detection", () => {
  it("aceita apenas IPv4 privados RFC1918 e bloqueia domínios externos (anti DNS rebinding)", () => {
    expect(isPrivateIpv4("192.168.1.50")).toBe(true);
    expect(isPrivateIpv4("10.0.0.15")).toBe(true);
    expect(isPrivateIpv4("172.16.5.2")).toBe(true);
    expect(isPrivateIpv4("172.32.0.1")).toBe(false);
    expect(isPrivateIpv4("8.8.8.8")).toBe(false);
    expect(isPrivateIpv4("evil.com")).toBe(false);

    const lanIps = getLocalLanAddresses({
      lo: [
        {
          address: "127.0.0.1",
          netmask: "255.0.0.0",
          family: "IPv4",
          mac: "",
          internal: true,
          cidr: null,
        },
      ],
      wlan0: [
        {
          address: "192.168.1.42",
          netmask: "255.255.255.0",
          family: "IPv4",
          mac: "",
          internal: false,
          cidr: null,
        },
        {
          address: "200.10.20.30",
          netmask: "255.255.255.0",
          family: "IPv4",
          mac: "",
          internal: false,
          cidr: null,
        },
      ],
    });
    expect(lanIps).toEqual(["192.168.1.42"]);

    const policy = createSecurityPolicy({ authToken: "tok" });
    const extra = new Set(lanIps);
    expect(isAllowedHost("192.168.1.42:3456", policy)).toBe(false);
    expect(isAllowedHost("192.168.1.42:3456", policy, extra)).toBe(true);
    expect(isAllowedHost("evil.com:3456", policy, extra)).toBe(false);
    expect(isAllowedOrigin("http://192.168.1.42:3456", policy, extra)).toBe(true);
    expect(isAllowedOrigin("http://evil.com:3456", policy, extra)).toBe(false);
  });
});

describe("UserService — scrypt, corte diário 04:00, inatividade e trava do último Admin", () => {
  it("valida senha scrypt, calcula corte às 04:00 BRT e bloqueia remoção do último level_4", () => {
    const hash = hashPassword("SenhaForte123");
    expect(verifyPassword("SenhaForte123", hash)).toBe(true);
    expect(verifyPassword("Errada", hash)).toBe(false);

    // 2026-05-10 01:30 BRT (04:30 UTC) -> cutoff 04:00 BRT is same day 07:00 UTC
    expect(
      computeNextDailyCutoffIso(4, "America/Sao_Paulo", new Date("2026-05-10T04:30:00.000Z")),
    ).toBe("2026-05-10T07:00:00.000Z");

    // 2026-05-10 09:00 BRT (12:00 UTC) -> cutoff 04:00 BRT is next day 07:00 UTC
    expect(
      computeNextDailyCutoffIso(4, "America/Sao_Paulo", new Date("2026-05-10T12:00:00.000Z")),
    ).toBe("2026-05-11T07:00:00.000Z");

    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const svc = new UserService(db);

    expect(() =>
      svc.createUser({
        username: "estagiaria",
        displayName: "Júlia",
        permissionLevel: "level_1",
        password: "Password1",
      }),
    ).toThrow(/level_4/);

    const admin = svc.createUser({
      username: "dr.marcos",
      displayName: "Dr. Marcos",
      roleLabel: "Titular",
      permissionLevel: "level_4",
      password: "Password1",
    });

    expect(() => svc.updateUser(admin.id, { active: false })).toThrow(/last active level_4/);
    expect(() => svc.updateUser(admin.id, { permissionLevel: "level_3" })).toThrow(
      /last active level_4/,
    );
    expect(() => svc.deleteUser(admin.id)).toThrow(/last active level_4/);

    // Idle & daily cutoff verification
    const loginTime = new Date("2026-05-10T12:00:00.000Z"); // 09:00 BRT
    const session = svc.login("dr.marcos", "Password1", {
      cutoffHour: 4,
      timeZone: "America/Sao_Paulo",
      now: loginTime,
    });
    expect(session).not.toBeNull();

    // Background poll (touchActivity: false) at +20m does NOT renew last_activity_at
    const pollRes = svc.validateSession(session!.token, {
      idleMinutes: 30,
      touchActivity: false,
      now: new Date(loginTime.getTime() + 20 * 60_000),
    });
    expect(pollRes.valid).toBe(true);

    // At +31m after login, session MUST expire by idle even though background poll ran at +20m
    const expiredIdle = svc.validateSession(session!.token, {
      idleMinutes: 30,
      touchActivity: false,
      now: new Date(loginTime.getTime() + 31 * 60_000),
    });
    expect(expiredIdle).toEqual({ valid: false, reason: "idle" });

    // Next-day 04:01 BRT must expire even if active 1 minute ago
    const s2 = svc.login("dr.marcos", "Password1", {
      cutoffHour: 4,
      timeZone: "America/Sao_Paulo",
      now: new Date("2026-05-11T06:55:00.000Z"), // 03:55 BRT
    });
    const expiredDaily = svc.validateSession(s2!.token, {
      idleMinutes: 30,
      touchActivity: true,
      now: new Date("2026-05-11T07:01:00.000Z"), // 04:01 BRT
    });
    expect(expiredDaily).toEqual({ valid: false, reason: "expired" });
    db.close();
  });
});

describe("API RBAC (level_1..level_4), Backup de usuários e Telemetria fim-a-fim", () => {
  it("impõe matriz de 4 níveis, X-Background-Poll, backup de users e telemetria client-error/test", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-team-test-"));
    const fetchFn = vi.fn().mockResolvedValue({ ok: true });
    const ctx = await createFullServer({
      dbPath: ":memory:",
      dataDir: tmpDir,
      authToken: "solo-master-token",
      startQueueWorker: false,
      fetchFn,
    });
    try {
      // Solo mode initially
      const boot1 = await ctx.app.inject({ method: "GET", url: "/api/auth/bootstrap-status" });
      expect(boot1.json()).toEqual({ teamMode: false, lanAccessEnabled: false });

      // Create Admin (level_4) and 3 team levels via solo token before team mode activates
      const createAdmin = await ctx.app.inject({
        method: "POST",
        url: "/api/users",
        headers: { authorization: "Bearer solo-master-token" },
        payload: {
          username: "admin",
          displayName: "Dr. Marcos",
          roleLabel: "Titular",
          permissionLevel: "level_4",
          password: "AdminPassword1",
        },
      });
      expect(createAdmin.statusCode).toBe(201);

      // Now teamMode is TRUE: solo-master-token must no longer work on normal endpoints!
      const boot2 = await ctx.app.inject({ method: "GET", url: "/api/auth/bootstrap-status" });
      expect(boot2.json()).toEqual({ teamMode: true, lanAccessEnabled: false });

      const blockedSolo = await ctx.app.inject({
        method: "GET",
        url: "/api/status",
        headers: { authorization: "Bearer solo-master-token" },
      });
      expect(blockedSolo.statusCode).toBe(401);

      // Electron Desktop System Tray emergency panic from loopback MUST still work in Team Mode
      const trayPanicOn = await ctx.app.inject({
        method: "POST",
        url: "/api/panic",
        headers: { authorization: "Bearer solo-master-token" },
        payload: { paused: true },
      });
      expect(trayPanicOn.statusCode).toBe(200);
      const trayPanicOff = await ctx.app.inject({
        method: "POST",
        url: "/api/panic",
        headers: { authorization: "Bearer solo-master-token" },
        payload: { paused: false },
      });
      expect(trayPanicOff.statusCode).toBe(200);

      // Login as Admin
      const loginAdmin = await ctx.app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { username: "admin", password: "AdminPassword1" },
      });
      expect(loginAdmin.statusCode).toBe(200);
      const adminToken = (loginAdmin.json() as { token: string }).token;

      // Create level_1, level_2, level_3 users
      for (const [username, level] of [
        ["estagiaria", "level_1"],
        ["secretaria", "level_2"],
        ["coordenadora", "level_3"],
      ] as const) {
        const res = await ctx.app.inject({
          method: "POST",
          url: "/api/users",
          headers: { authorization: `Bearer ${adminToken}` },
          payload: {
            username,
            displayName: username,
            permissionLevel: level,
            password: "UserPassword1",
          },
        });
        expect(res.statusCode).toBe(201);
      }

      const loginAs = async (username: string) => {
        const res = await ctx.app.inject({
          method: "POST",
          url: "/api/auth/login",
          payload: { username, password: "UserPassword1" },
        });
        return (res.json() as { token: string }).token;
      };

      const tok1 = await loginAs("estagiaria");
      const tok2 = await loginAs("secretaria");
      const tok3 = await loginAs("coordenadora");

      // Level 1: can access translator routes (404 for unknown ID proves RBAC allowed, not 403)
      expect(
        (
          await ctx.app.inject({
            method: "POST",
            url: "/api/cases/missing-id/translate-update",
            headers: { authorization: `Bearer ${tok1}` },
            payload: { movementText: "Conclusos para despacho" },
          })
        ).statusCode,
      ).toBe(404);
      expect(
        (
          await ctx.app.inject({
            method: "POST",
            url: "/api/djen/publications/missing-id/translate",
            headers: { authorization: `Bearer ${tok1}` },
            payload: { createCopilotDraft: false },
          })
        ).statusCode,
      ).toBe(404);

      // Level 1: can read cases & create lead, CANNOT create client (level_2) or access settings (level_4)
      expect(
        (
          await ctx.app.inject({
            method: "GET",
            url: "/api/cases",
            headers: { authorization: `Bearer ${tok1}` },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await ctx.app.inject({
            method: "POST",
            url: "/api/clients",
            headers: { authorization: `Bearer ${tok1}` },
            payload: { name: "Cliente Bloqueado" },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await ctx.app.inject({
            method: "GET",
            url: "/api/settings",
            headers: { authorization: `Bearer ${tok1}` },
          })
        ).statusCode,
      ).toBe(403);

      // Level 2: can create client and ACTIVATE panic, CANNOT deactivate panic (level_3) or create guideline (level_3)
      expect(
        (
          await ctx.app.inject({
            method: "POST",
            url: "/api/clients",
            headers: { authorization: `Bearer ${tok2}` },
            payload: { name: "Cliente Permitido" },
          })
        ).statusCode,
      ).toBe(201);
      expect(
        (
          await ctx.app.inject({
            method: "POST",
            url: "/api/panic",
            headers: { authorization: `Bearer ${tok2}` },
            payload: { paused: true },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await ctx.app.inject({
            method: "POST",
            url: "/api/panic",
            headers: { authorization: `Bearer ${tok2}` },
            payload: { paused: false },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await ctx.app.inject({
            method: "POST",
            url: "/api/guidelines",
            headers: { authorization: `Bearer ${tok2}` },
            payload: { question: "Q?", answer: "A" },
          })
        ).statusCode,
      ).toBe(403);

      // Level 3: can deactivate panic and create guideline, CANNOT read settings or manage users (level_4)
      expect(
        (
          await ctx.app.inject({
            method: "POST",
            url: "/api/panic",
            headers: { authorization: `Bearer ${tok3}` },
            payload: { paused: false },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await ctx.app.inject({
            method: "POST",
            url: "/api/guidelines",
            headers: { authorization: `Bearer ${tok3}` },
            payload: { question: "Horário?", answer: "9h às 18h" },
          })
        ).statusCode,
      ).toBe(201);
      expect(
        (
          await ctx.app.inject({
            method: "GET",
            url: "/api/users",
            headers: { authorization: `Bearer ${tok3}` },
          })
        ).statusCode,
      ).toBe(403);

      // Level 4: configure telemetry via settings + run telemetry-test + report sanitized client-error
      const patchRes = await ctx.app.inject({
        method: "PATCH",
        url: "/api/settings",
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          security: {
            telemetryUrl: "https://newrome-telemetry.example.workers.dev/v1/telemetry",
            telemetryIngestToken: "tok_ingest_test",
          },
        },
      });
      expect(patchRes.statusCode).toBe(200);

      const pulseRes = await ctx.app.inject({
        method: "POST",
        url: "/api/diagnostics/telemetry-test",
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(pulseRes.statusCode).toBe(200);
      expect((pulseRes.json() as { ok: boolean }).ok).toBe(true);

      const clientErrRes = await ctx.app.inject({
        method: "POST",
        url: "/api/diagnostics/client-error",
        headers: { authorization: `Bearer ${tok1}` },
        payload: {
          message: "Crash na tela para CPF 123.456.789-01",
          scope: "ui",
          route: "cases",
        },
      });
      expect(clientErrRes.statusCode).toBe(200);
      const logs = ctx.logStore.getRecent(5);
      expect(logs.some((l) => l.scope === "web:ui" && l.message.includes("[CPF]"))).toBe(true);
      expect(logs.some((l) => l.message.includes("123.456.789-01"))).toBe(false);

      // WsHub must only deliver admin-only events (whatsapp:qr) to admin sockets
      const adminSent: string[] = [];
      const staffSent: string[] = [];
      const makeFakeSocket = (sink: string[]) =>
        ({
          OPEN: 1,
          readyState: 1,
          send: (msg: string) => sink.push(msg),
          on: () => {},
          close: () => {},
        }) as unknown as Parameters<typeof ctx.wsHub.add>[0];

      ctx.wsHub.add(makeFakeSocket(adminSent), { sessionId: "s-adm", isAdmin: true });
      ctx.wsHub.add(makeFakeSocket(staffSent), { sessionId: "s-stf", isAdmin: false });
      ctx.wsHub.broadcast({
        type: "whatsapp:qr",
        payload: { dataUrl: "data:image/png;base64,abc" },
        timestamp: new Date().toISOString(),
      });
      expect(adminSent.length).toBe(1);
      expect(staffSent.length).toBe(0);

      // Backup export + restore users into clean DB
      const envelope = ctx.backupService.exportEncrypted("BackupSecret123", false, false);
      const cleanCtx = await createFullServer({
        dbPath: ":memory:",
        dataDir: tmpDir,
        authToken: "clean-tok",
        startQueueWorker: false,
      });
      const imported = cleanCtx.backupService.importEncrypted("BackupSecret123", envelope);
      expect(imported.users).toBe(4);
      expect(cleanCtx.userService.isTeamMode()).toBe(true);
      expect(cleanCtx.userService.login("admin", "AdminPassword1")).not.toBeNull();

      await cleanCtx.close();
    } finally {
      await ctx.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
