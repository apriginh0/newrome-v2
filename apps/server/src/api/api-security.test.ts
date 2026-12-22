import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { InjectedMasterKeyProvider, SecretStore } from "../security/secret-store.js";
import { AuthRateLimiter } from "./auth.js";
import { createApp, type AppContext } from "./server.js";

const TEST_TOKEN = "test-secret-token-0123456789abcdef";

async function createTestApp(authRateLimiter?: AuthRateLimiter) {
  const dbDriver = new NodeSqliteDriver(":memory:");
  const secretStore = new SecretStore(
    dbDriver,
    new InjectedMasterKeyProvider(crypto.randomBytes(32).toString("base64"), "test"),
  );
  return createApp({ dbDriver, secretStore, authToken: TEST_TOKEN, authRateLimiter });
}

describe("API Security & Phase 1 CRUD", () => {
  let ctx: AppContext | undefined;

  afterEach(async () => {
    if (ctx) {
      await ctx.close();
      ctx = undefined;
    }
  });

  it("permite /health sem token e exige Bearer token em /api/*", async () => {
    ctx = await createTestApp();

    const health = await ctx.app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);

    const unauth = await ctx.app.inject({ method: "GET", url: "/api/status" });
    expect(unauth.statusCode).toBe(401);

    const wrong = await ctx.app.inject({
      method: "GET",
      url: "/api/status",
      headers: { authorization: "Bearer wrong-token" },
    });
    expect(wrong.statusCode).toBe(401);

    const ok = await ctx.app.inject({
      method: "GET",
      url: "/api/status",
      headers: { authorization: `Bearer ${TEST_TOKEN}` },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().mode).toBe("simulation");
  });

  it("bloqueia Host e Origin inválidos contra DNS rebinding e CSRF", async () => {
    ctx = await createTestApp();

    const badHost = await ctx.app.inject({
      method: "GET",
      url: "/api/status",
      headers: {
        host: "evil.attacker.com",
        authorization: `Bearer ${TEST_TOKEN}`,
      },
    });
    expect(badHost.statusCode).toBe(403);

    const badOrigin = await ctx.app.inject({
      method: "GET",
      url: "/api/status",
      headers: {
        host: "127.0.0.1:3456",
        origin: "https://evil.example.com",
        authorization: `Bearer ${TEST_TOKEN}`,
      },
    });
    expect(badOrigin.statusCode).toBe(403);
  });

  it("executa CRUD de clientes, orientações, templates e settings sem expor segredos", async () => {
    ctx = await createTestApp();
    const headers = { authorization: `Bearer ${TEST_TOKEN}` };

    const clientRes = await ctx.app.inject({
      method: "POST",
      url: "/api/clients",
      headers,
      payload: { name: "Carlos", email: "carlos@ex.com", whatsapp: "(11) 99999-8888" },
    });
    expect(clientRes.statusCode).toBe(201);
    const client = clientRes.json() as { id: string; whatsapp: string };
    expect(client.whatsapp).toBe("5511999998888");

    const guideRes = await ctx.app.inject({
      method: "POST",
      url: "/api/guidelines",
      headers,
      payload: { question: "Qual o endereço?", answer: "Av. Paulista, 1000" },
    });
    expect(guideRes.statusCode).toBe(201);

    const tmplRes = await ctx.app.inject({
      method: "POST",
      url: "/api/templates",
      headers,
      payload: { triggerKey: "aviso", subject: "Olá {CLIENTE}", body: "Seu processo atualizou." },
    });
    expect(tmplRes.statusCode).toBe(201);
    expect(tmplRes.json().triggerKey).toBe("AVISO");

    const settingsRes = await ctx.app.inject({
      method: "PATCH",
      url: "/api/settings",
      headers,
      payload: { ai: { apiKey: "sk-hidden-key" } },
    });
    expect(settingsRes.statusCode).toBe(200);
    const body = settingsRes.json();
    expect(body.ai.hasApiKey).toBe(true);
    expect(JSON.stringify(body)).not.toContain("sk-hidden-key");
  });

  it("autentica conexão WebSocket /ws via header/subprotocolo e rejeita ?token= na URL", async () => {
    ctx = await createTestApp();

    const queryTokenWs = await ctx.app.injectWS(`/ws?token=${TEST_TOKEN}`);
    const queryCloseCode = await new Promise<number>((resolve) => {
      queryTokenWs.once("close", (code: number) => resolve(code));
    });
    expect(queryCloseCode).toBe(1008);

    const badWs = await ctx.app.injectWS("/ws");
    const closeCode = await new Promise<number>((resolve) => {
      badWs.once("close", (code: number) => resolve(code));
    });
    expect(closeCode).toBe(1008);

    const goodWs = await ctx.app.injectWS("/ws", {
      headers: { "sec-websocket-protocol": `newrome-token.${TEST_TOKEN}` },
    });
    const received = new Promise<string>((resolve) => {
      goodWs.once("message", (data: Buffer | string) => resolve(data.toString()));
    });
    ctx.wsHub.broadcast({
      type: "panic:changed",
      payload: { paused: true },
      timestamp: new Date().toISOString(),
    });
    expect(JSON.parse(await received).type).toBe("panic:changed");
    goodWs.close();
  });

  it("bloqueia IP com 429 após excesso de tentativas de autenticação inválidas", async () => {
    const limiter = new AuthRateLimiter(3, 60_000);
    ctx = await createTestApp(limiter);

    for (let i = 0; i < 3; i++) {
      const res = await ctx.app.inject({
        method: "GET",
        url: "/api/status",
        headers: { authorization: "Bearer wrong" },
      });
      expect(res.statusCode).toBe(401);
    }

    const blocked = await ctx.app.inject({
      method: "GET",
      url: "/api/status",
      headers: { authorization: `Bearer ${TEST_TOKEN}` },
    });
    expect(blocked.statusCode).toBe(429);
  });
});
