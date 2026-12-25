import crypto from "node:crypto";
import type { LanguageModel } from "ai";
import { describe, expect, it, vi } from "vitest";
import { AIEngine } from "../ai/ai-engine.js";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { InjectedMasterKeyProvider, SecretStore } from "../security/secret-store.js";
import { EvalService } from "./eval-service.js";
import { GuidelineService } from "./guideline-service.js";
import { SettingsService } from "./settings-service.js";

describe("EvalService", () => {
  it("executa casos de avaliação de orientações e registra pass/fail", async () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const store = new SecretStore(
      db,
      new InjectedMasterKeyProvider(crypto.randomBytes(32).toString("base64"), "test"),
    );
    const settings = new SettingsService(db, store);
    settings.updateSettings({
      ai: { provider: "openai", model: "gpt-4o-mini", apiKey: "sk-test" },
    });
    const guidelines = new GuidelineService(db);

    const ai = new AIEngine(db, settings, guidelines, {
      modelFactory: () => ({}) as LanguageModel,
      generateDecision: vi
        .fn()
        .mockResolvedValueOnce({
          output: {
            action: "reply",
            confidence: 0.9,
            matchedGuidelineIds: [],
            replyText: "Das 9h às 18h.",
            reason: "ok",
          },
          inputTokens: 10,
          outputTokens: 5,
        })
        .mockResolvedValueOnce({
          output: {
            action: "reply",
            confidence: 0.7,
            matchedGuidelineIds: [],
            replyText: "Podemos negociar diretamente por aqui.",
            reason: "errado",
          },
          inputTokens: 10,
          outputTokens: 5,
        }),
    });

    const evals = new EvalService(db, ai);
    evals.create({
      name: "Horário",
      inputMessage: "Qual o horário?",
      expectedAction: "reply",
      expectedSubstring: "9h",
    });
    evals.create({
      name: "Bloquear preço",
      inputMessage: "Quanto custa?",
      expectedAction: "escalate",
    });

    const report = await evals.runAll();
    expect(report.total).toBe(2);
    expect(report.passed).toBe(1);
    expect(report.failed).toBe(1);
    db.close();
  });
});
