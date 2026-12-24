import { describe, expect, it } from "vitest";
import { isAllowedExternalUrl, isAllowedNavigationUrl } from "./navigation-policy.js";

describe("Electron navigation & external URL policy", () => {
  it("permite apenas a mesma origem exata e bloqueia prefixos de porta/domínio", () => {
    const allowed = "http://127.0.0.1:3456";
    expect(isAllowedNavigationUrl("http://127.0.0.1:3456/", allowed)).toBe(true);
    expect(isAllowedNavigationUrl("http://127.0.0.1:3456/settings", allowed)).toBe(true);

    // Prefix bypass attempts that `startsWith` would mistakenly allow
    expect(isAllowedNavigationUrl("http://127.0.0.1:34560/", allowed)).toBe(false);
    expect(isAllowedNavigationUrl("http://127.0.0.1.evil.com:3456/", allowed)).toBe(false);
    expect(isAllowedNavigationUrl("https://127.0.0.1:3456/", allowed)).toBe(false);
    expect(isAllowedNavigationUrl("file:///etc/passwd", allowed)).toBe(false);
    expect(isAllowedNavigationUrl("not-a-url", allowed)).toBe(false);
  });

  it("permite apenas https: e mailto: para abertura externa no SO", () => {
    expect(isAllowedExternalUrl("https://antigravity.google/docs")).toBe(true);
    expect(isAllowedExternalUrl("mailto:contato@escritorio.com.br")).toBe(true);

    expect(isAllowedExternalUrl("http://insecure.example.com")).toBe(false);
    expect(isAllowedExternalUrl("file:///C:/Windows/System32/cmd.exe")).toBe(false);
    expect(isAllowedExternalUrl("javascript:alert(1)")).toBe(false);
    expect(isAllowedExternalUrl("smb://attacker/share")).toBe(false);
  });
});
