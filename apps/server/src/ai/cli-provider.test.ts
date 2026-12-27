import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { InjectedMasterKeyProvider, SecretStore } from "../security/secret-store.js";
import { GuidelineService } from "../services/guideline-service.js";
import { SettingsService } from "../services/settings-service.js";
import { AIEngine } from "./ai-engine.js";
import {
  buildSafeCliEnv,
  detectCliTools,
  extractJsonFromText,
  resolveExecutableInPath,
  resolveSpawnCommand,
  runCliDecision,
  unwrapCliStdout,
} from "./cli-provider.js";

describe("CLI Subscription AI Provider", () => {
  it("extrai JSON direto, markdown fenced e envelope do Claude Code", () => {
    const direct = extractJsonFromText('{"action":"reply","confidence":0.9,"reason":"ok"}');
    expect(direct).toEqual({ action: "reply", confidence: 0.9, reason: "ok" });

    const fenced = extractJsonFromText(
      'Claro! Aqui está:\n```json\n{"action":"draft","confidence":0.7,"reason":"revisar"}\n```',
    );
    expect(fenced).toEqual({ action: "draft", confidence: 0.7, reason: "revisar" });

    const claudeWrapped = unwrapCliStdout(
      "claude",
      JSON.stringify({
        type: "result",
        is_error: false,
        result: '{"action":"ignore","confidence":1,"reason":"healthcheck","replyText":null}',
      }),
    );
    expect(extractJsonFromText(claudeWrapped)).toEqual({
      action: "ignore",
      confidence: 1,
      reason: "healthcheck",
      replyText: null,
    });
  });

  it("rejeita nomes de comando maliciosos e detecta binários reais no PATH", () => {
    expect(resolveExecutableInPath("claude; rm -rf /")).toBeNull();
    expect(resolveExecutableInPath("../evil")).toBeNull();

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-cli-detect-"));
    try {
      const fakeAgy = path.join(tmpDir, "agy");
      fs.writeFileSync(fakeAgy, "#!/bin/sh\necho ok\n", { mode: 0o755 });

      const tools = detectCliTools(tmpDir, process.platform);
      const antigravity = tools.find((t) => t.id === "antigravity");
      const claude = tools.find((t) => t.id === "claude");
      expect(antigravity?.available).toBe(true);
      expect(antigravity?.command).toBe("agy");
      expect(antigravity?.loginCommand).toBe("agy login");
      expect(claude?.available).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("executa AIEngine.evaluate e testConnection usando provedor CLI sem API Key e com custo 0", async () => {
    const db = new NodeSqliteDriver(":memory:");
    try {
      runMigrations(db);
      const secretStore = new SecretStore(
        db,
        new InjectedMasterKeyProvider(crypto.randomBytes(32).toString("base64"), "test"),
      );
      const settingsService = new SettingsService(db, secretStore);
      const guidelineService = new GuidelineService(db);

      guidelineService.create({
        title: "Horário",
        question: "Qual o horário de atendimento?",
        answer: "Atendemos de segunda a sexta, das 9h às 18h.",
      });

      settingsService.updateSettings({
        ai: {
          provider: "cli",
          cliTool: "claude",
          model: "default",
          piiMaskingEnabled: true,
        },
        operation: { mode: "copilot" },
      });

      const capturedCommands: string[] = [];
      const engine = new AIEngine(db, settingsService, guidelineService, {
        cliRunner: async ({ executable, args, stdin }) => {
          capturedCommands.push(`${executable} ${args.join(" ")}`);
          if (stdin.includes("ping")) {
            return {
              exitCode: 0,
              stderr: "",
              stdout: JSON.stringify({
                type: "result",
                result:
                  '{"action":"ignore","confidence":1,"reason":"healthcheck","replyText":null}',
              }),
            };
          }
          expect(stdin).toContain("[CPF]");
          return {
            exitCode: 0,
            stderr: "",
            stdout: JSON.stringify({
              type: "result",
              result:
                '{"action":"reply","confidence":0.94,"matchedGuidelineIds":[],"replyText":"Atendemos de segunda a sexta, das 9h às 18h.","reason":"coberto"}',
            }),
          };
        },
      });

      const testRes = await engine.testConnection();
      expect(testRes.ok).toBe(true);
      expect(testRes.provider).toBe("cli");

      const evalRes = await engine.evaluate({
        channel: "whatsapp",
        conversationId: null,
        incomingMessage: "Meu CPF é 123.456.789-01, qual o horário de atendimento?",
      });
      expect(evalRes.ok).toBe(true);
      expect(evalRes.piiMasked).toBe(true);
      expect(evalRes.decision.action).toBe("reply");
      expect(evalRes.auditLog?.estimatedCostUsd).toBe(0);
      expect(evalRes.auditLog?.provider).toBe("cli");
      expect(capturedCommands[0]).toContain(
        "claude -p --output-format json --tools  --strict-mcp-config",
      );

      // Also verify antigravity (agy) & codex hardened sandbox/no-tools args
      const agyRes = await runCliDecision({
        cliTool: "antigravity",
        model: "default",
        system: "sys",
        messages: [{ role: "user", content: "oi" }],
        timeoutMs: 5000,
        runner: async ({ executable, args, stdin }) => {
          expect(executable).toBe("agy");
          expect(stdin).toBe("");
          expect(args.slice(0, 5)).toEqual([
            "--output-format",
            "json",
            "--disable-slash-commands",
            "--sandbox",
            "--no-server",
          ]);
          expect(args[5]).toMatch(/^--print=/);
          expect(args[5]).toContain("CLIENTE: oi");
          return {
            exitCode: 0,
            stderr: "",
            stdout: JSON.stringify({
              status: "SUCCESS",
              response: '{"action":"ignore","confidence":0.9,"reason":"ok","replyText":null}',
              usage: { input_tokens: 412, output_tokens: 38 },
            }),
          };
        },
      });
      expect(agyRes.output.action).toBe("ignore");
      expect(agyRes.inputTokens).toBe(412);
      expect(agyRes.outputTokens).toBe(38);

      const codexRes = await runCliDecision({
        cliTool: "codex",
        model: "gpt-5",
        system: "sys",
        messages: [{ role: "user", content: "oi" }],
        timeoutMs: 5000,
        runner: async ({ executable, args }) => {
          expect(executable).toBe("codex");
          expect(args).toEqual([
            "exec",
            "--sandbox",
            "read-only",
            "--skip-git-repo-check",
            "--model",
            "gpt-5",
            "-",
          ]);
          return {
            exitCode: 0,
            stderr: "",
            stdout: '{"action":"ignore","confidence":0.9,"reason":"ok","replyText":null}',
          };
        },
      });
      expect(codexRes.output.action).toBe("ignore");
    } finally {
      db.close();
    }
  });

  it("P0.5 & P1 #11: remove segredos do env da CLI e resolve shim .cmd do Windows sem shell", () => {
    const scrubbed = buildSafeCliEnv({
      PATH: "/usr/bin",
      HOME: "/home/user",
      NEWROME_MASTER_KEY_B64: "SUPER_SECRET_KEY",
      NEWROME_API_TOKEN: "SECRET_TOKEN",
      OPENAI_API_KEY: "sk-leak",
    });
    expect(scrubbed["PATH"]).toBe("/usr/bin");
    expect(scrubbed["HOME"]).toBe("/home/user");
    expect(scrubbed["NEWROME_MASTER_KEY_B64"]).toBeUndefined();
    expect(scrubbed["NEWROME_API_TOKEN"]).toBeUndefined();
    expect(scrubbed["OPENAI_API_KEY"]).toBeUndefined();

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-win-shim-"));
    try {
      const targetJs = path.join(tmpDir, "cli.mjs");
      const shimCmd = path.join(tmpDir, "claude.cmd");
      fs.writeFileSync(targetJs, "console.log('ok');", "utf8");
      fs.writeFileSync(shimCmd, '@ECHO off\r\n"%_prog%"  "%dp0%\\cli.mjs" %*\r\n', "utf8");

      const resolved = resolveSpawnCommand(shimCmd, ["-p"], "win32");
      expect(resolved.command).toBe(process.execPath);
      expect(resolved.args[0]).toBe(targetJs);
      expect(resolved.args[1]).toBe("-p");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
