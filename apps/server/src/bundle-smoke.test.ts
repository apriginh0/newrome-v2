import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, "..");

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close();
        reject(new Error("Could not find free port"));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

describe("Server standalone bundle smoke test", () => {
  it("sobe server.mjs isolado em /tmp (sem node_modules) e responde /health e /api/status", async () => {
    const bundleDir = path.join(serverRoot, "bundle");
    if (!fs.existsSync(path.join(bundleDir, "server.mjs"))) {
      const mod = (await import(path.join(serverRoot, "scripts", "bundle.mjs"))) as {
        buildServerBundle: () => Promise<string>;
      };
      await mod.buildServerBundle();
    }

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-isolated-bundle-"));
    const isolatedServerDir = path.join(tmpRoot, "server");
    const isolatedDataDir = path.join(tmpRoot, "data");
    fs.cpSync(bundleDir, isolatedServerDir, { recursive: true });

    const port = await findFreePort();
    const token = "isolated-bundle-token-123456";
    const child = spawn(process.execPath, [path.join(isolatedServerDir, "server.mjs")], {
      cwd: tmpRoot,
      env: {
        PATH: process.env["PATH"],
        HOST: "127.0.0.1",
        PORT: String(port),
        NEWROME_DATA_DIR: isolatedDataDir,
        NEWROME_API_TOKEN: token,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stderr = "";
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString();
    });

    try {
      const baseUrl = `http://127.0.0.1:${port}`;
      let healthy = false;
      for (let i = 0; i < 40; i++) {
        try {
          const res = await fetch(`${baseUrl}/health`);
          if (res.ok) {
            healthy = true;
            break;
          }
        } catch {
          // still booting
        }
        await new Promise((r) => setTimeout(r, 150));
      }
      expect(healthy, `Server failed to boot. stderr=${stderr}`).toBe(true);

      const unauth = await fetch(`${baseUrl}/api/status`);
      expect(unauth.status).toBe(401);

      const auth = await fetch(`${baseUrl}/api/status`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(auth.status).toBe(200);
      const body = (await auth.json()) as { version: string };
      expect(body.version).toBeTruthy();
    } finally {
      child.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 150));
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  }, 20_000);
});
