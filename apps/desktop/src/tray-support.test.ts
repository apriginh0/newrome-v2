import { describe, expect, it } from "vitest";
import { resolveTrayStrategy } from "./tray-support.js";

describe("resolveTrayStrategy", () => {
  it("habilita minimizar para bandeja nativamente no Windows e macOS", () => {
    expect(resolveTrayStrategy("win32", {}).minimizeToTrayDefault).toBe(true);
    expect(resolveTrayStrategy("darwin", {}).minimizeToTrayDefault).toBe(true);
  });

  it("evita esconder janela por padrão no Linux/GNOME sem extensão AppIndicator", () => {
    const gnome = resolveTrayStrategy("linux", { XDG_CURRENT_DESKTOP: "ubuntu:GNOME" });
    expect(gnome.traySupported).toBe(true);
    expect(gnome.minimizeToTrayDefault).toBe(false);
    expect(gnome.reason).toContain("GNOME");

    const forced = resolveTrayStrategy("linux", {
      XDG_CURRENT_DESKTOP: "ubuntu:GNOME",
      NEWROME_FORCE_TRAY: "1",
    });
    expect(forced.minimizeToTrayDefault).toBe(true);

    const kde = resolveTrayStrategy("linux", { XDG_CURRENT_DESKTOP: "KDE" });
    expect(kde.minimizeToTrayDefault).toBe(true);
  });
});
