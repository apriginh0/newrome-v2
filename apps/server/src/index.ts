import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFullServer } from "./runtime.js";

export { createApp } from "./api/server.js";
export { createFullServer } from "./runtime.js";

export async function startServer() {
  const port = Number(process.env["PORT"] ?? 3456);
  const ctx = await createFullServer({ logger: true, autoStartChannels: true });
  const lanEnabled = ctx.settingsService.getSettings().security.lanAccessEnabled === true;
  const host =
    process.env["NEWROME_LAN_AUTO"] === "true"
      ? lanEnabled
        ? "0.0.0.0"
        : "127.0.0.1"
      : (process.env["HOST"] ?? (lanEnabled ? "0.0.0.0" : "127.0.0.1"));

  process.on("unhandledRejection", (reason) => {
    const message = reason instanceof Error ? reason.message : String(reason);
    ctx.logStore.error("runtime:unhandled", `Unhandled rejection: ${message}`, {
      code: "UNHANDLED_REJECTION",
    });
  });
  process.on("uncaughtException", (err) => {
    ctx.logStore.error("runtime:unhandled", `Uncaught exception: ${err.message}`, {
      code: "UNCAUGHT_EXCEPTION",
    });
  });

  await ctx.app.listen({ port, host });
  ctx.app.log.info(
    { host, port, tokenProvided: Boolean(process.env["NEWROME_API_TOKEN"]) },
    "NewRome v2 server ready",
  );
  // P2: Never emit raw API tokens into structured Pino logs; show ephemeral token ONLY on interactive TTY stderr
  if (!process.env["NEWROME_API_TOKEN"]) {
    ctx.app.log.warn(
      "Generated ephemeral API token (set NEWROME_API_TOKEN in environment for headless deployments)",
    );
    if (process.stderr.isTTY) {
      process.stderr.write(
        `[NewRome] Ephemeral session token (interactive TTY only): ${ctx.securityPolicy.authToken}\n`,
      );
    }
  }

  const shutdown = async () => {
    await ctx.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());

  return ctx;
}

function isSameEntryFile(moduleUrl: string, argvEntry: string | undefined): boolean {
  if (!argvEntry) return false;
  const current = path.resolve(fileURLToPath(moduleUrl));
  const invoked = path.resolve(argvEntry);
  return process.platform === "win32"
    ? current.toLowerCase() === invoked.toLowerCase()
    : current === invoked;
}

const isDirectExecution = isSameEntryFile(import.meta.url, process.argv[1]);

if (isDirectExecution) {
  startServer().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
