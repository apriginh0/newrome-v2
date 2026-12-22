export interface TrayStrategy {
  traySupported: boolean;
  minimizeToTrayDefault: boolean;
  reason: string;
}

export function resolveTrayStrategy(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
): TrayStrategy {
  if (platform === "win32" || platform === "darwin") {
    return {
      traySupported: true,
      minimizeToTrayDefault: true,
      reason: "Platform natively displays system tray icons.",
    };
  }

  if (platform === "linux") {
    if (env["NEWROME_FORCE_TRAY"] === "1") {
      return {
        traySupported: true,
        minimizeToTrayDefault: true,
        reason: "Forced via NEWROME_FORCE_TRAY=1.",
      };
    }
    const desktop =
      `${env["XDG_CURRENT_DESKTOP"] ?? ""} ${env["DESKTOP_SESSION"] ?? ""}`.toUpperCase();
    if (desktop.includes("GNOME")) {
      return {
        traySupported: true,
        minimizeToTrayDefault: false,
        reason:
          "GNOME may hide tray icons without AppIndicator extension; keeping window visible on close by default.",
      };
    }
    return {
      traySupported: true,
      minimizeToTrayDefault: true,
      reason: "Linux desktop environment detected with standard tray support.",
    };
  }

  return {
    traySupported: false,
    minimizeToTrayDefault: false,
    reason: "Unsupported platform for system tray.",
  };
}
