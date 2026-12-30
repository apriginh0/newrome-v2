import os from "node:os";
import { describe, expect, it, vi } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { SecretStore } from "../security/secret-store.js";
import { SettingsService } from "../services/settings-service.js";
import {
  OLLAMA_BASE_MODEL,
  OLLAMA_CALIBRATED_MODEL,
  OllamaManagerService,
} from "./ollama-manager.js";
import {
  normalizeOllamaNativeBaseUrl,
  runOllamaDecision,
  runOllamaPlainText,
  stripThinkBlocks,
} from "./ollama-provider.js";

function makeSettingsService() {
  const db = new NodeSqliteDriver(":memory:");
  runMigrations(db);
  const secrets = new SecretStore(db, {
    getMasterKey: () => Buffer.alloc(32, 7),
    getBackendInfo: () => ({ backend: "test", secure: true, warning: null }),
  });
  return new SettingsService(db, secrets);
}

describe("Native Ollama Provider (/api/chat)", () => {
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
});

describe("OllamaManagerService — Hardware Check & 1-Click Calibration", () => {
  it("bloqueia instalação em computadores com 8 GB de RAM e informa link da documentação quando Ollama está offline", async () => {
    const settingsService = makeSettingsService();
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
    expect(st.docsInstallUrl).toContain("#ia-local");

    await expect(mgr.startInstall()).rejects.toThrow(/Ollama não detectado/i);

    // Now simulate Ollama running on an 8 GB machine -> still blocked by RAM safety guard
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

  it("aprova PC de 16 GB (mesmo com 14 GB visíveis por GPU integrada), calibra newrome-juridico:8b e atualiza settings", async () => {
    const settingsService = makeSettingsService();
    const calls: string[] = [];
    const fetchFn = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      calls.push(u);
      if (u.endsWith("/api/version")) {
        return new Response(JSON.stringify({ version: "0.9.0" }), { status: 200 });
      }
      if (u.endsWith("/api/tags")) {
        // Simulate qwen3:8b already downloaded on SSD
        return new Response(JSON.stringify({ models: [{ name: OLLAMA_BASE_MODEL }] }), {
          status: 200,
        });
      }
      if (u.endsWith("/api/create")) {
        return new Response(JSON.stringify({ status: "success" }), { status: 200 });
      }
      if (u.endsWith("/api/chat")) {
        return new Response(JSON.stringify({ message: { content: "ok" } }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const phases: string[] = [];
    const mgr = new OllamaManagerService({
      settingsService,
      dataDir: os.tmpdir(),
      fetchFn,
      onProgress: (p) => phases.push(p.phase),
      getSystemMemory: () => ({ totalBytes: 14.2 * 1024 ** 3, freeBytes: 9.5 * 1024 ** 3 }),
      getFreeDiskBytes: () => 40 * 1024 ** 3,
    });

    const status = await mgr.getStatus();
    expect(status.ramEligible).toBe(true);
    expect(status.baseModelInstalled).toBe(true);

    const startRes = await mgr.startInstall();
    expect(startRes.started).toBe(true);

    // Wait for async pipeline to finish
    await vi.waitFor(() => {
      expect(mgr.getProgress().phase).toBe("ready");
    });

    expect(calls.some((c) => c.endsWith("/api/create"))).toBe(true);
    expect(calls.some((c) => c.endsWith("/api/pull"))).toBe(false); // Skipped redundant pull!
    expect(phases).toContain("calibrating");
    expect(phases).toContain("ready");

    const updated = settingsService.getSettings();
    expect(updated.ai.provider).toBe("ollama");
    expect(updated.ai.model).toBe(OLLAMA_CALIBRATED_MODEL);
    expect(updated.ai.timeoutMs).toBeGreaterThanOrEqual(90000);
  });
});
