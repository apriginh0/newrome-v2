import os from "node:os";
import { describe, expect, it, vi } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { SecretStore } from "../security/secret-store.js";
import { SettingsService } from "../services/settings-service.js";
import { AIEngine } from "./ai-engine.js";
import {
  OLLAMA_BASE_MODEL,
  OLLAMA_CALIBRATED_MODEL,
  OllamaManagerService,
} from "./ollama-manager.js";
import {
  isStrictLoopbackAiUrl,
  normalizeOllamaNativeBaseUrl,
  runOllamaDecision,
  runOllamaPlainText,
  stripThinkBlocks,
} from "./ollama-provider.js";

function makeTestStack() {
  const db = new NodeSqliteDriver(":memory:");
  runMigrations(db);
  const secrets = new SecretStore(db, {
    getMasterKey: () => Buffer.alloc(32, 7),
    getBackendInfo: () => ({ backend: "test", secure: true, warning: null }),
  });
  const settingsService = new SettingsService(db, secrets);
  return { db, secrets, settingsService };
}

describe("Native Ollama Provider (/api/chat) & Loopback PII Guard", () => {
  it("normaliza /v1 para origem nativa, envia think:false, keep_alive:30m e remove blocos <think>", async () => {
    expect(normalizeOllamaNativeBaseUrl("http://127.0.0.1:11434/v1")).toBe(
      "http://127.0.0.1:11434",
    );
    expect(stripThinkBlocks("<think>raciocinio interno</think>\nResposta limpa.")).toBe(
      "Resposta limpa.",
    );

    const capturedBodies: Array<Record<string, unknown>> = [];
    const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe("http://127.0.0.1:11434/api/chat");
      capturedBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(
        JSON.stringify({
          message: {
            content:
              '<think>ignored</think>{"action":"draft","confidence":0.92,"matchedGuidelineIds":["g1"],"replyText":"Olá! Só paga 30% no êxito.","reason":"Contrato previdenciário"}',
          },
          prompt_eval_count: 140,
          eval_count: 35,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const decisionRes = await runOllamaDecision({
      baseUrl: "http://127.0.0.1:11434/v1",
      model: OLLAMA_CALIBRATED_MODEL,
      system: "System prompt",
      messages: [{ role: "user", content: "Quanto custa?" }],
      timeoutMs: 30000,
      fetchFn,
    });

    expect(decisionRes.output.action).toBe("draft");
    expect(decisionRes.output.replyText).toBe("Olá! Só paga 30% no êxito.");
    expect(decisionRes.inputTokens).toBe(140);
    expect(decisionRes.outputTokens).toBe(35);
    expect(capturedBodies[0]).toMatchObject({
      model: OLLAMA_CALIBRATED_MODEL,
      stream: false,
      think: false,
      keep_alive: "30m",
    });
    expect(capturedBodies[0]?.["format"]).toBeDefined();

    const plainFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            message: { content: "<think>x</think>Explicação simples sem juridiquês." },
            prompt_eval_count: 80,
            eval_count: 20,
          }),
          { status: 200 },
        ),
    ) as unknown as typeof fetch;

    const plain = await runOllamaPlainText({
      baseUrl: "http://127.0.0.1:11434",
      model: OLLAMA_CALIBRATED_MODEL,
      system: "Traduza",
      userPrompt: "Conclusos para despacho",
      timeoutMs: 30000,
      fetchFn: plainFetch,
    });
    expect(plain.text).toBe("Explicação simples sem juridiquês.");
    expect(plain.inputTokens).toBe(80);
    expect(plain.outputTokens).toBe(20);
  });

  it("P1.3: mantém mascaramento de PII ativo quando provider=ollama aponta para URL fora do loopback", async () => {
    expect(isStrictLoopbackAiUrl(undefined)).toBe(true);
    expect(isStrictLoopbackAiUrl("http://127.0.0.1:11434")).toBe(true);
    expect(isStrictLoopbackAiUrl("http://localhost:11434/v1")).toBe(true);
    expect(isStrictLoopbackAiUrl("http://[::1]:11434")).toBe(true);
    expect(isStrictLoopbackAiUrl("http://192.168.1.50:11434")).toBe(false);
    expect(isStrictLoopbackAiUrl("https://ollama.externo.exemplo.com")).toBe(false);

    const { db, settingsService } = makeTestStack();
    settingsService.updateSettings({
      ai: {
        provider: "ollama",
        model: OLLAMA_CALIBRATED_MODEL,
        baseUrl: "https://ollama.externo.exemplo.com",
        piiMaskingEnabled: true,
      },
    });

    const seenMessages: string[] = [];
    const engine = new AIEngine(
      db,
      settingsService,
      {
        list: () => [],
        searchRelevant: () => [],
      } as never,
      {
        modelFactory: () => ({}) as never,
        generateDecision: async ({ messages }) => {
          seenMessages.push(messages.map((m) => m.content).join("\n"));
          return {
            output: {
              action: "draft",
              confidence: 0.85,
              matchedGuidelineIds: [],
              replyText: "Recebemos sua mensagem.",
              reason: "Teste PII remoto",
            },
            inputTokens: 30,
            outputTokens: 10,
          };
        },
      },
    );

    const res = await engine.evaluate({
      channel: "whatsapp",
      conversationId: null,
      incomingMessage: "Meu e-mail é cliente@teste.com.br e preciso de ajuda",
    });

    expect(res.piiMasked).toBe(true);
    expect(seenMessages[0]).not.toContain("cliente@teste.com.br");
    expect(seenMessages[0]).toContain("[EMAIL");
  });
});

describe("OllamaManagerService — Hardware Check, Offline Docs & 1-Click Calibration", () => {
  it("P0.4: bloqueia instalação em PC de 8 GB e não retorna URL 404 por padrão quando Ollama está offline", async () => {
    const { settingsService } = makeTestStack();
    const fetchFn = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;

    const mgr = new OllamaManagerService({
      settingsService,
      dataDir: os.tmpdir(),
      fetchFn,
      getSystemMemory: () => ({
        totalBytes: 8 * 1024 ** 3,
        freeBytes: 3 * 1024 ** 3,
      }),
      getFreeDiskBytes: () => 50 * 1024 ** 3,
      getPlatform: () => "win32",
    });

    const st = await mgr.getStatus();
    expect(st.totalRamGb).toBe(8);
    expect(st.ramEligible).toBe(false);
    expect(st.ollamaRunning).toBe(false);
    expect(st.docsInstallUrl).toBe("");

    await expect(mgr.startInstall()).rejects.toThrow(/Ollama não detectado/i);

    const onlineMgr = new OllamaManagerService({
      settingsService,
      dataDir: os.tmpdir(),
      fetchFn: vi.fn(async (url: string | URL | Request) => {
        if (String(url).endsWith("/api/version")) {
          return new Response(JSON.stringify({ version: "0.9.0" }), { status: 200 });
        }
        return new Response(JSON.stringify({ models: [] }), { status: 200 });
      }) as unknown as typeof fetch,
      getSystemMemory: () => ({ totalBytes: 8 * 1024 ** 3, freeBytes: 3 * 1024 ** 3 }),
      getFreeDiskBytes: () => 50 * 1024 ** 3,
    });
    await expect(onlineMgr.startInstall()).rejects.toThrow(/Memória RAM insuficiente/i);
  });

  it("P2.4: aprova PC de 16 GB, faz fallback para modelfile em /api/create HTTP 400 e limpa /v1 da baseUrl", async () => {
    const { settingsService } = makeTestStack();
    settingsService.updateSettings({
      ai: { provider: "ollama", model: "qwen3:8b", baseUrl: "http://127.0.0.1:11434/v1" },
    });

    let createAttempts = 0;
    const createPayloads: Array<Record<string, unknown>> = [];
    const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith("/api/version")) {
        return new Response(JSON.stringify({ version: "0.5.0" }), { status: 200 });
      }
      if (u.endsWith("/api/tags")) {
        return new Response(JSON.stringify({ models: [{ name: OLLAMA_BASE_MODEL }] }), {
          status: 200,
        });
      }
      if (u.endsWith("/api/create")) {
        createAttempts += 1;
        createPayloads.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        if (createAttempts === 1) {
          return new Response("unsupported structured fields", { status: 400 });
        }
        return new Response(JSON.stringify({ status: "success" }), { status: 200 });
      }
      if (u.endsWith("/api/chat")) {
        return new Response(JSON.stringify({ message: { content: "ok" } }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const mgr = new OllamaManagerService({
      settingsService,
      dataDir: os.tmpdir(),
      fetchFn,
      getSystemMemory: () => ({ totalBytes: 14.2 * 1024 ** 3, freeBytes: 9.5 * 1024 ** 3 }),
      getFreeDiskBytes: () => 40 * 1024 ** 3,
    });

    const startRes = await mgr.startInstall();
    expect(startRes.started).toBe(true);

    await vi.waitFor(() => {
      expect(mgr.getProgress().phase).toBe("ready");
    });

    expect(createAttempts).toBe(2);
    expect(createPayloads[0]?.["from"]).toBe(OLLAMA_BASE_MODEL);
    expect(String(createPayloads[1]?.["modelfile"])).toContain(`FROM ${OLLAMA_BASE_MODEL}`);

    const updated = settingsService.getSettings();
    expect(updated.ai.provider).toBe("ollama");
    expect(updated.ai.model).toBe(OLLAMA_CALIBRATED_MODEL);
    expect(updated.ai.baseUrl).toBe("http://127.0.0.1:11434");
    expect(updated.ai.timeoutMs).toBeGreaterThanOrEqual(90000);
  });
});
