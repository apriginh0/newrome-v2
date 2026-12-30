import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { AIDecisionSchema, APP_VERSION } from "@newrome/shared";

describe("NewRome v2 server smoke tests", () => {
  it("supports node:sqlite in-memory operations and WAL check", () => {
    const db = new DatabaseSync(":memory:");
    const journalRow = db.prepare("PRAGMA journal_mode").get() as {
      journal_mode: string;
    };
    expect(journalRow.journal_mode).toBeDefined();

    db.exec("CREATE TABLE items (id INTEGER PRIMARY KEY, label TEXT NOT NULL)");
    db.prepare("INSERT INTO items (label) VALUES (?)").run("ok");
    const row = db.prepare("SELECT label FROM items WHERE id = 1").get() as {
      label: string;
    };
    expect(row.label).toBe("ok");
    db.close();
  });

  it("imports all core ESM dependencies cleanly", async () => {
    const [
      aiMod,
      openaiMod,
      googleMod,
      anthropicMod,
      compatMod,
      baileysMod,
      boomMod,
      pinoMod,
      qrcodeMod,
      imapflowMod,
      nodemailerMod,
      mailparserMod,
      htmlToTextMod,
      fastifyMod,
      phoneMod,
      envPathsMod,
      nanoidMod,
      zodMod,
    ] = await Promise.all([
      import("ai"),
      import("@ai-sdk/openai"),
      import("@ai-sdk/google"),
      import("@ai-sdk/anthropic"),
      import("@ai-sdk/openai-compatible"),
      import("baileys"),
      import("@hapi/boom"),
      import("pino"),
      import("qrcode"),
      import("imapflow"),
      import("nodemailer"),
      import("mailparser"),
      import("html-to-text"),
      import("fastify"),
      import("libphonenumber-js"),
      import("env-paths"),
      import("nanoid"),
      import("zod"),
    ]);

    expect(APP_VERSION).toBe("2.4.0-pilot.1");
    expect(typeof aiMod.generateText).toBe("function");
    expect(typeof openaiMod.createOpenAI).toBe("function");
    expect(typeof googleMod.createGoogleGenerativeAI).toBe("function");
    expect(typeof anthropicMod.createAnthropic).toBe("function");
    expect(typeof compatMod.createOpenAICompatible).toBe("function");
    expect(typeof baileysMod.default).toBe("function");
    expect(typeof boomMod.Boom).toBe("function");
    expect(typeof pinoMod.default).toBe("function");
    expect(typeof qrcodeMod.toDataURL).toBe("function");
    expect(typeof imapflowMod.ImapFlow).toBe("function");
    expect(typeof nodemailerMod.createTransport).toBe("function");
    expect(typeof mailparserMod.simpleParser).toBe("function");
    expect(typeof htmlToTextMod.convert).toBe("function");
    expect(typeof fastifyMod.default).toBe("function");
    expect(typeof phoneMod.parsePhoneNumberFromString).toBe("function");
    expect(typeof envPathsMod.default).toBe("function");
    expect(typeof nanoidMod.nanoid).toBe("function");
    expect(typeof zodMod.z.object).toBe("function");
  });

  it("validates compatibility between ai SDK and shared Zod schema", async () => {
    const aiMod = await import("ai");
    const sample = AIDecisionSchema.parse({
      action: "reply",
      confidence: 0.95,
      matchedGuidelineIds: ["g-1"],
      replyText: "Nosso horário é das 8h às 18h.",
      reason: "Respondido diretamente pela orientação de horário.",
    });
    expect(sample.action).toBe("reply");

    const hasOutputObject =
      "Output" in aiMod &&
      typeof aiMod.Output === "object" &&
      aiMod.Output !== null &&
      "object" in aiMod.Output &&
      typeof aiMod.Output.object === "function";

    const hasGenerateObject =
      "generateObject" in aiMod && typeof aiMod.generateObject === "function";

    expect(hasOutputObject || hasGenerateObject).toBe(true);

    if (hasOutputObject) {
      const outputSpec = aiMod.Output.object({ schema: AIDecisionSchema });
      expect(outputSpec).toBeDefined();
    }
  });
});
