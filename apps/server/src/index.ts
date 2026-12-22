import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import { APP_VERSION } from "@newrome/shared";

export function buildServer() {
  const app = Fastify({ logger: true });

  app.get("/health", async () => {
    return { status: "ok", version: APP_VERSION };
  });

  return app;
}

const isDirectExecution =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectExecution) {
  const port = Number(process.env.PORT ?? 3456);
  const host = process.env.HOST ?? "127.0.0.1";
  const server = buildServer();
  server.listen({ port, host }).catch((err) => {
    server.log.error(err);
    process.exit(1);
  });
}
