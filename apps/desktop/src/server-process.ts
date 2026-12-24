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

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close();
        reject(new Error("Could not resolve dynamic port"));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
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
