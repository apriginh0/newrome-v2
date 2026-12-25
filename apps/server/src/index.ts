import { fileURLToPath } from "node:url";
import { createFullServer } from "./runtime.js";

export { createApp } from "./api/server.js";
export { createFullServer } from "./runtime.js";

export async function startServer() {
  const port = Number(process.env["PORT"] ?? 3456);
  const host = process.env["HOST"] ?? "127.0.0.1";
  const ctx = await createFullServer({ logger: true, autoStartChannels: true });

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

const isDirectExecution =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectExecution) {
  startServer().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
