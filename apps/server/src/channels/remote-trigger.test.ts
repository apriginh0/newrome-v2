import { describe, expect, it } from "vitest";
import { parseRemoteTriggerEmail } from "./remote-trigger.js";

describe("parseRemoteTriggerEmail", () => {
  it("aceita gatilho do próprio dono com PIN válido e variáveis extras", () => {
    const res = parseRemoteTriggerEmail({
      fromAddress: "dono@escritorio.com",
      ownerEmail: "dono@escritorio.com",
      subject: "Aviso de DISTRIBUIÇÃO para o cliente: Maria Silva [PIN:9876]",
      body: "PROCESSO=0001234-56.2026.8.26.0100\nDATA=22/12/2026",
      expectedPin: "9876",
    });

    expect(res.matched).toBe(true);
    expect(res.authorized).toBe(true);
    expect(res.triggerKey).toBe("DISTRIBUIÇÃO");
    expect(res.clientName).toBe("Maria Silva");
    expect(res.variables).toEqual({
      PROCESSO: "0001234-56.2026.8.26.0100",
      DATA: "22/12/2026",
    });
  });

  it("rejeita spoofing de remetente e PIN inválido", () => {
    const spoofed = parseRemoteTriggerEmail({
      fromAddress: "hacker@evil.com",
      ownerEmail: "dono@escritorio.com",
      subject: "Aviso de DISTRIBUIÇÃO para o cliente: Maria [PIN:9876]",
      body: "",
      expectedPin: "9876",
    });
    expect(spoofed.authorized).toBe(false);

    const wrongPin = parseRemoteTriggerEmail({
      fromAddress: "dono@escritorio.com",
      ownerEmail: "dono@escritorio.com",
      subject: "TRIGGER: COBRANCA | CLIENT: João",
      body: "PIN: 0000",
      expectedPin: "9876",
    });
    expect(wrongPin.matched).toBe(true);
    expect(wrongPin.authorized).toBe(false);
    expect(wrongPin.reason).toBe("invalid_pin");
  });
});
