import { describe, expect, it } from "vitest";
import { getTrayLabels, resolveTrayStrategy } from "./tray-support.js";

describe("resolveTrayStrategy & getTrayLabels", () => {
  it("habilita minimizar para bandeja nativamente no Windows e macOS", () => {
    const win = resolveTrayStrategy("win32", {});
    expect(win.minimizeToTrayDefault).toBe(true);
    expect(win.shouldCreateTray).toBe(true);

    const mac = resolveTrayStrategy("darwin", {});
    expect(mac.minimizeToTrayDefault).toBe(true);
    expect(mac.shouldCreateTray).toBe(true);
  });

  it("evita criar tray fantasma e esconder janela no Linux/GNOME sem extensão AppIndicator", () => {
    const gnome = resolveTrayStrategy("linux", { XDG_CURRENT_DESKTOP: "ubuntu:GNOME" });
    expect(gnome.traySupported).toBe(true);
    expect(gnome.shouldCreateTray).toBe(false);
    expect(gnome.minimizeToTrayDefault).toBe(false);
    expect(gnome.reason).toContain("GNOME");

    const forced = resolveTrayStrategy("linux", {
      XDG_CURRENT_DESKTOP: "ubuntu:GNOME",
      NEWROME_FORCE_TRAY: "1",
    });
    expect(forced.shouldCreateTray).toBe(true);
    expect(forced.minimizeToTrayDefault).toBe(true);

    const kde = resolveTrayStrategy("linux", { XDG_CURRENT_DESKTOP: "KDE" });
    expect(kde.shouldCreateTray).toBe(true);
    expect(kde.minimizeToTrayDefault).toBe(true);
  });

  it("localiza labels do menu da bandeja em português e inglês", () => {
    const pt = getTrayLabels("pt-BR");
    expect(pt.open).toBe("Abrir NewRome");
    expect(pt.panicResume).toBe("Retomar Envios");

    const en = getTrayLabels("en-US");
    expect(en.open).toBe("Open NewRome");
    expect(en.panicResume).toBe("Resume Sending");
  });
});
