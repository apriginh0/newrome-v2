import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  powerSaveBlocker,
  safeStorage,
  session,
  shell,
  Tray,
} from "electron";
import { isAllowedExternalUrl, isAllowedNavigationUrl } from "./navigation-policy.js";
import { loadOrCreateDesktopMasterKey } from "./secret-bridge.js";
import { ServerProcessManager } from "./server-process.js";
import { getTrayLabels, resolveTrayStrategy } from "./tray-support.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let serverManager: ServerProcessManager | null = null;
let powerSaveBlockerId: number | null = null;
let isQuitting = false;

function syncPowerSaveBlocker(lanEnabled: boolean): void {
  if (lanEnabled) {
    if (powerSaveBlockerId === null || !powerSaveBlocker.isStarted(powerSaveBlockerId)) {
      powerSaveBlockerId = powerSaveBlocker.start("prevent-app-suspension");
    }
  } else if (powerSaveBlockerId !== null) {
    if (powerSaveBlocker.isStarted(powerSaveBlockerId)) {
      powerSaveBlocker.stop(powerSaveBlockerId);
    }
    powerSaveBlockerId = null;
  }
}

const DESKTOP_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' ws: wss: http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*",
  "font-src 'self' data:",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join("; ");

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
}

function resolveAssetPath(...segments: string[]): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, ...segments);
  }
  return path.resolve(__dirname, "..", "..", ...segments);
}

function resolveServerEntryPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "server", "server.mjs");
  }
  const bundled = resolveAssetPath("server", "bundle", "server.mjs");
  if (fs.existsSync(bundled)) {
    return bundled;
  }
  return resolveAssetPath("server", "dist", "index.js");
}

function createWindow(targetUrl: string, minimizeToTray: boolean): BrowserWindow {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, "assets", "icon.png")
    : path.resolve(__dirname, "..", "assets", "icon.png");

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: "NewRome v2",
    icon: nativeImage.createFromPath(iconPath),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event, url) => {
    if (!isAllowedNavigationUrl(url, targetUrl)) {
      event.preventDefault();
      if (isAllowedExternalUrl(url)) {
        void shell.openExternal(url);
      }
    }
  });

  win.on("close", (event) => {
    if (!isQuitting && minimizeToTray && tray) {
      event.preventDefault();
      win.webContents.send("newrome:window-hidden");
      win.hide();
    }
  });

  void win.loadURL(targetUrl);
  return win;
}

function setupTray(baseUrl: string, token: string): void {
  const trayIconFile = app.isPackaged
    ? path.join(process.resourcesPath, "assets", "tray-icon.png")
    : path.resolve(__dirname, "..", "assets", "tray-icon.png");
  const fallbackIconFile = app.isPackaged
    ? path.join(process.resourcesPath, "assets", "icon.png")
    : path.resolve(__dirname, "..", "assets", "icon.png");
  const icon = nativeImage.createFromPath(
    fs.existsSync(trayIconFile) ? trayIconFile : fallbackIconFile,
  );
  if (icon.isEmpty()) return;

  const labels = getTrayLabels(app.getLocale());
  const togglePanic = (paused: boolean) => {
    void fetch(`${baseUrl}/api/panic`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ paused }),
    }).catch(() => {});
  };

  tray = new Tray(icon);
  tray.setToolTip("NewRome v2");
  const menu = Menu.buildFromTemplate([
    {
      label: labels.open,
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: labels.panicPause,
      click: () => togglePanic(true),
    },
    {
      label: labels.panicResume,
      click: () => togglePanic(false),
    },
    { type: "separator" },
    {
      label: labels.quit,
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on("click", () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    }
  });
}

async function bootstrap(): Promise<void> {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [DESKTOP_CSP],
      },
    });
  });

  const keyFilePath = path.join(app.getPath("userData"), "desktop-master.key");
  const keyInfo = loadOrCreateDesktopMasterKey(keyFilePath, safeStorage, process.platform);
  const trayStrategy = resolveTrayStrategy(process.platform, process.env);

  const serverEntryPath = resolveServerEntryPath();
  const staticDir = app.isPackaged
    ? path.join(process.resourcesPath, "web")
    : resolveAssetPath("web", "dist");

  serverManager = new ServerProcessManager({
    serverEntryPath,
    staticDir,
    masterKeyB64: keyInfo.masterKeyB64,
    storageBackend: keyInfo.backend,
    onFatalExit: (code) => {
      dialog.showErrorBox(
        "NewRome v2",
        `O servidor local encerrou inesperadamente (código ${code}) após 3 tentativas de recuperação. Reinicie o aplicativo ou consulte os logs de diagnóstico.`,
      );
      isQuitting = true;
      app.quit();
    },
  });

  const serverInfo = await serverManager.start();

  // Check initial LAN setting to enable prevent-app-suspension if LAN mode was previously enabled
  try {
    const statusRes = await fetch(`${serverInfo.baseUrl}/api/status`, {
      headers: { Authorization: `Bearer ${serverInfo.token}` },
    });
    if (statusRes.ok) {
      const data = (await statusRes.json()) as { security?: { lanAccessEnabled?: boolean } };
      syncPowerSaveBlocker(data.security?.lanAccessEnabled === true);
    }
  } catch {
    // In team mode initial /api/status requires user login; LAN sync happens via set-lan-mode IPC
  }

  ipcMain.handle("newrome:get-server-config", () => ({
    baseUrl: serverInfo.baseUrl,
    token: serverInfo.token,
    storageBackend: keyInfo.backend,
    storageSecure: keyInfo.secure,
    storageWarning: keyInfo.warning,
  }));

  ipcMain.handle("newrome:get-tray-status", () => ({
    available: trayStrategy.traySupported,
    minimizeToTray: trayStrategy.minimizeToTrayDefault,
    reason: trayStrategy.reason,
  }));

  ipcMain.handle("newrome:set-lan-mode", async (_event, enabled: boolean) => {
    syncPowerSaveBlocker(Boolean(enabled));
    if (serverManager) {
      await serverManager.restart();
    }
    return { ok: true, lanAccessEnabled: Boolean(enabled) };
  });

  const targetUrl = process.env["NEWROME_DEV_URL"] ?? serverInfo.baseUrl;
  if (trayStrategy.shouldCreateTray) {
    setupTray(serverInfo.baseUrl, serverInfo.token);
  }
  mainWindow = createWindow(targetUrl, trayStrategy.minimizeToTrayDefault);
}

if (hasSingleInstanceLock) {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    void bootstrap().catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      dialog.showErrorBox(
        "NewRome v2 — Erro ao iniciar",
        `Não foi possível inicializar o servidor local do NewRome v2.\n\nDetalhe: ${message}`,
      );
      isQuitting = true;
      serverManager?.stop();
      app.quit();
    });
    app.on("activate", () => {
      if (mainWindow) {
        mainWindow.show();
      }
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
    syncPowerSaveBlocker(false);
    serverManager?.stop();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
