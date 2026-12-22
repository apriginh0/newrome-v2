export interface TrayStrategy {
  traySupported: boolean;
  shouldCreateTray: boolean;
  minimizeToTrayDefault: boolean;
  reason: string;
}

export interface TrayLabels {
  open: string;
  panicPause: string;
  panicResume: string;
  quit: string;
}

export function getTrayLabels(locale: string): TrayLabels {
  if (locale.toLowerCase().startsWith("pt")) {
    return {
      open: "Abrir NewRome",
      panicPause: "Botão de Pânico (Pausar Envios)",
      panicResume: "Retomar Envios",
      quit: "Sair",
    };
  }
  return {
    open: "Open NewRome",
    panicPause: "Panic Pause (Stop Sending)",
    panicResume: "Resume Sending",
    quit: "Quit",
  };
}

export function resolveTrayStrategy(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
): TrayStrategy {
  if (platform === "win32" || platform === "darwin") {
    return {
      traySupported: true,
      shouldCreateTray: true,
      minimizeToTrayDefault: true,
      reason: "Platform natively displays system tray icons.",
    };
  }

  if (platform === "linux") {
    if (env["NEWROME_FORCE_TRAY"] === "1") {
      return {
        traySupported: true,
        shouldCreateTray: true,
        minimizeToTrayDefault: true,
        reason: "Forced via NEWROME_FORCE_TRAY=1.",
      };
    }
    const desktop =
      `${env["XDG_CURRENT_DESKTOP"] ?? ""} ${env["DESKTOP_SESSION"] ?? ""}`.toUpperCase();
    if (desktop.includes("GNOME")) {
      return {
        traySupported: true,
        shouldCreateTray: false,
        minimizeToTrayDefault: false,
        reason:
          "GNOME may hide tray icons without AppIndicator extension; skipping tray creation and keeping window visible on close by default.",
      };
    }
    return {
      traySupported: true,
      shouldCreateTray: true,
      minimizeToTrayDefault: true,
      reason: "Linux desktop environment detected with standard tray support.",
    };
  }

  return {
    traySupported: false,
    shouldCreateTray: false,
    minimizeToTrayDefault: false,
    reason: "Unsupported platform for system tray.",
  };
}
