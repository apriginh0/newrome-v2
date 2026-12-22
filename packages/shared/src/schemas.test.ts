import { describe, expect, it } from "vitest";
import {
  AIDecisionSchema,
  CreateClientSchema,
  EncryptedBackupEnvelopeSchema,
  WsEventSchema,
} from "./index.js";

describe("@newrome/shared schemas", () => {
  it("valida AIDecisionSchema correto e rejeita confiança fora de 0..1", () => {
    const valid = AIDecisionSchema.parse({
      action: "reply",
      confidence: 0.85,
      matchedGuidelineIds: ["g1"],
      replyText: "Olá!",
      reason: "Match direto.",
    });
    expect(valid.action).toBe("reply");

    expect(() =>
      AIDecisionSchema.parse({
        action: "reply",
        confidence: 1.5,
        reason: "Inválido",
      }),
    ).toThrow();
  });

  it("valida CreateClientSchema e WsEventSchema", () => {
    expect(CreateClientSchema.parse({ name: "Maria", email: "maria@ex.com" }).name).toBe("Maria");
    expect(() => CreateClientSchema.parse({ name: "Maria", email: "not-an-email" })).toThrow();

    const event = WsEventSchema.parse({
      type: "panic:changed",
      payload: { paused: true },
      timestamp: new Date().toISOString(),
    });
    expect(event.type).toBe("panic:changed");
  });

  it("valida envelope de backup criptografado", () => {
    const env = EncryptedBackupEnvelopeSchema.parse({
      format: "newrome-backup",
      version: 1,
      createdAt: new Date().toISOString(),
      kdf: "scrypt",
      cipher: "aes-256-gcm",
      saltB64: "c2FsdA==",
      ivB64: "aXY=",
      authTagB64: "dGFn",
      ciphertextB64: "Y2lwaGVy",
    });
    expect(env.version).toBe(1);
  });
});
