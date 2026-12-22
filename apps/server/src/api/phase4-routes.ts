import type { BaileysAdapter } from "../channels/whatsapp/baileys-adapter.js";
import type { AppContext } from "./server.js";

export function registerPhase4Routes(
  ctx: AppContext,
  deps: { whatsappAdapter: BaileysAdapter },
): void {
  const { app } = ctx;

  app.post("/api/channels/whatsapp/start", async () => {
    await deps.whatsappAdapter.start();
    return deps.whatsappAdapter.getState();
  });

  app.post("/api/channels/whatsapp/stop", async () => {
    await deps.whatsappAdapter.stop();
    return deps.whatsappAdapter.getState();
  });

  app.post("/api/channels/whatsapp/logout", async () => {
    await deps.whatsappAdapter.logout();
    return deps.whatsappAdapter.getState();
  });
}
