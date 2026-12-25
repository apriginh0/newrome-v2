import crypto from "node:crypto";
import net from "node:net";
import { utilityProcess, type UtilityProcess } from "electron";

export interface ServerProcessOptions {
  serverEntryPath: string;
  staticDir?: string;
  masterKeyB64: string;
  storageBackend: string;
  onFatalExit?: (code: number) => void;
}

export interface ServerProcessInfo {
  baseUrl: string;
  port: number;
  token: string;
}

const DEFAULT_DESKTOP_PORT = 3456;

function tryBindPort(port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(port, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close();
        reject(new Error("Could not resolve local port"));
        return;
      }
      const boundPort = addr.port;
      srv.close(() => resolve(boundPort));
    });
  });
}

/**
 * P1 #10: Prefers a stable localhost port (`NEWROME_DESKTOP_PORT` or 3456) so the
 * browser extension keeps working across restarts, falling back to an ephemeral port
 * only if the preferred port is already occupied.
 */
async function findFreePort(): Promise<number> {
  const envPort = Number(process.env["NEWROME_DESKTOP_PORT"] ?? DEFAULT_DESKTOP_PORT);
  const preferred =
    Number.isInteger(envPort) && envPort >= 1024 && envPort <= 65535
      ? envPort
      : DEFAULT_DESKTOP_PORT;
  try {
    return await tryBindPort(preferred);
  } catch {
    return tryBindPort(0);
  }
}

async function waitForHealth(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`NewRome server did not become healthy within ${timeoutMs}ms`);
}

export class ServerProcessManager {
  private child: UtilityProcess | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private stopping = false;
  private restarts = 0;
  private info: ServerProcessInfo | null = null;

  constructor(private readonly options: ServerProcessOptions) {}

  getInfo(): ServerProcessInfo | null {
    return this.info;
  }

  async start(): Promise<ServerProcessInfo> {
    this.stopping = false;
    const port = await findFreePort();
    const token = crypto.randomBytes(32).toString("hex");
    const baseUrl = `http://127.0.0.1:${port}`;
    this.info = { baseUrl, port, token };

    this.spawn(port, token);
    await waitForHealth(baseUrl);
    return this.info;
  }

  private spawn(port: number, token: string): void {
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (typeof v === "string") env[k] = v;
    }
    env["HOST"] = "127.0.0.1";
    env["NEWROME_LAN_AUTO"] = "true";
    env["PORT"] = String(port);
    env["NEWROME_API_TOKEN"] = token;
    env["NEWROME_MASTER_KEY_B64"] = this.options.masterKeyB64;
    env["NEWROME_STORAGE_BACKEND"] = this.options.storageBackend;
    if (this.options.staticDir) {
      env["NEWROME_STATIC_DIR"] = this.options.staticDir;
    }

    const child = utilityProcess.fork(this.options.serverEntryPath, [], { env });
    this.child = child;

    child.on("exit", (code) => {
      if (this.stopping) return;
      if (code !== 0 && this.restarts < 3 && this.info) {
        this.restarts += 1;
        const delayMs = 1000 * 2 ** (this.restarts - 1);
        const info = this.info;
        this.restartTimer = setTimeout(() => {
          this.restartTimer = null;
          if (!this.stopping) {
            this.spawn(info.port, info.token);
          }
        }, delayMs);
      } else if (code !== 0) {
        this.options.onFatalExit?.(code);
      }
    });
  }

  async restart(): Promise<ServerProcessInfo> {
    if (!this.info) {
      return this.start();
    }
    const { port, token, baseUrl } = this.info;
    this.stopping = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    this.child?.kill();
    this.child = null;
    await new Promise((r) => setTimeout(r, 350));
    this.stopping = false;
    this.restarts = 0;
    this.spawn(port, token);
    await waitForHealth(baseUrl);
    return this.info;
  }

  stop(): void {
    this.stopping = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    this.child?.kill();
    this.child = null;
  }
}
