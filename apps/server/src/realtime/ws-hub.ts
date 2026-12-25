import type { WsEvent } from "@newrome/shared";
import type { WebSocket } from "@fastify/websocket";

interface WsClientMeta {
  sessionId?: string;
  isAdmin: boolean;
}

const ADMIN_ONLY_EVENTS = new Set<WsEvent["type"]>(["whatsapp:qr", "security:warning"]);

export class WsHub {
  private readonly clients = new Map<WebSocket, WsClientMeta>();

  add(socket: WebSocket, meta?: string | { sessionId?: string; isAdmin?: boolean }): void {
    const normalized: WsClientMeta =
      typeof meta === "string"
        ? { sessionId: meta, isAdmin: true }
        : { sessionId: meta?.sessionId, isAdmin: meta?.isAdmin ?? true };
    this.clients.set(socket, normalized);
    socket.on("close", () => {
      this.clients.delete(socket);
    });
    socket.on("error", () => {
      this.clients.delete(socket);
    });
  }

  remove(socket: WebSocket): void {
    this.clients.delete(socket);
  }

  disconnectSessions(sessionIds: Iterable<string>): number {
    const idSet = new Set(sessionIds);
    if (idSet.size === 0) return 0;
    let closed = 0;
    for (const [socket, meta] of this.clients) {
      if (meta.sessionId && idSet.has(meta.sessionId)) {
        try {
          socket.close(1008, "Session expired");
        } catch {
          // ignore close errors
        }
        this.clients.delete(socket);
        closed += 1;
      }
    }
    return closed;
  }

  broadcast(event: WsEvent): void {
    const serialized = JSON.stringify(event);
    const adminOnly = ADMIN_ONLY_EVENTS.has(event.type);
    for (const [socket, meta] of this.clients) {
      if (adminOnly && !meta.isAdmin) continue;
      if (socket.readyState === socket.OPEN) {
        try {
          socket.send(serialized);
        } catch {
          this.clients.delete(socket);
        }
      }
    }
  }

  count(): number {
    return this.clients.size;
  }

  closeAll(): void {
    for (const socket of this.clients.keys()) {
      try {
        socket.close(1001, "Server shutting down");
      } catch {
        // ignore close errors during shutdown
      }
    }
    this.clients.clear();
  }
}
