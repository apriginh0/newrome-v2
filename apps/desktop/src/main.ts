import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, ipcMain, Menu, nativeImage, safeStorage, shell, Tray } from "electron";
import { loadOrCreateDesktopMasterKey } from "./secret-bridge.js";
import { ServerProcessManager } from "./server-process.js";
import { resolveTrayStrategy } from "./tray-support.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let serverManager: ServerProcessManager | null = null;
let isQuitting = false;

function resolveAssetPath(...segments: string[]): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, ...segments);
  }
  return path.resolve(__dirname, "..", "..", ...segments);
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
    if (url.startsWith("https://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event, url) => {
    const allowedOrigin = new URL(targetUrl).origin;
    if (!url.startsWith(allowedOrigin)) {
      event.preventDefault();
      if (url.startsWith("https://")) {
        void shell.openExternal(url);
      }
    }
  });

  win.on("close", (event) => {
    if (!isQuitting && minimizeToTray && tray) {
      event.preventDefault();
      win.hide();
    }
  });

  void win.loadURL(targetUrl);
  return win;
}

function setupTray(baseUrl: string, token: string): void {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, "assets", "icon.png")
    : path.resolve(__dirname, "..", "assets", "icon.png");
  const icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) return;

  tray = new Tray(icon);
  tray.setToolTip("NewRome v2");
  const menu = Menu.buildFromTemplate([
    {
      label: "Open NewRome",
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: "Panic Pause (Stop Sending)",
      click: () => {
        void fetch(`${baseUrl}/api/panic`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ paused: true }),
        }).catch(() => {});
      },
    },
    { type: "separator" },
    {
      label: "Quit",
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
  const keyFilePath = path.join(app.getPath("userData"), "desktop-master.key");
  const keyInfo = loadOrCreateDesktopMasterKey(keyFilePath, safeStorage, process.platform);
  const trayStrategy = resolveTrayStrategy(process.platform, process.env);

  const serverEntryPath = app.isPackaged
    ? path.join(process.resourcesPath, "server", "index.js")
    : resolveAssetPath("server", "dist", "index.js");
  const staticDir = app.isPackaged
    ? path.join(process.resourcesPath, "web")
    : resolveAssetPath("web", "dist");

  serverManager = new ServerProcessManager({
    serverEntryPath,
    staticDir,
    masterKeyB64: keyInfo.masterKeyB64,
    storageBackend: keyInfo.backend,
  });

  const serverInfo = await serverManager.start();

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

  const targetUrl = process.env["NEWROME_DEV_URL"] ?? serverInfo.baseUrl;
  setupTray(serverInfo.baseUrl, serverInfo.token);
  mainWindow = createWindow(targetUrl, trayStrategy.minimizeToTrayDefault);
}

app.whenReady().then(() => {
  void bootstrap();
  app.on("activate", () => {
    if (mainWindow) {
      mainWindow.show();
    }
  });
});

app.on("before-quit", () => {
  isQuitting = true;
  serverManager?.stop();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
