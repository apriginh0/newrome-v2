import { describe, expect, it } from "vitest";
import { resolveContactIdentifier, shouldIgnoreJid, toWhatsappJid } from "./jid-utils.js";

describe("jid-utils", () => {
  it("ignora grupos, status, broadcasts e newsletters conforme config", () => {
    const cfg = { ignoreGroups: true, ignoreBroadcasts: true, ignoreNewsletters: true };
    expect(shouldIgnoreJid("120363000000000000@g.us", cfg)).toBe(true);
    expect(shouldIgnoreJid("status@broadcast", cfg)).toBe(true);
    expect(shouldIgnoreJid("123456@newsletter", cfg)).toBe(true);
    expect(shouldIgnoreJid("5511999998888@s.whatsapp.net", cfg)).toBe(false);
    expect(shouldIgnoreJid("120363000000000000@g.us", { ...cfg, ignoreGroups: false })).toBe(false);
  });

  it("resolve corretamente LID com remoteJidAlt contendo PN", () => {
    const lidResolved = resolveContactIdentifier({
      remoteJid: "123456789012345@lid",
      remoteJidAlt: "5511999998888@s.whatsapp.net",
    });
    expect(lidResolved?.isLid).toBe(true);
    expect(lidResolved?.phoneNumber).toBe("5511999998888");
    expect(lidResolved?.normalizedId).toBe("5511999998888");

    const pnResolved = resolveContactIdentifier({
      remoteJid: "5511988887777:4@s.whatsapp.net",
    });
    expect(pnResolved?.isLid).toBe(false);
    expect(pnResolved?.phoneNumber).toBe("5511988887777");

    expect(toWhatsappJid("+55 (11) 99999-8888")).toBe("5511999998888@s.whatsapp.net");
  });
});
