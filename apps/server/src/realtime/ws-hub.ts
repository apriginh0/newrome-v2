import type { WsEvent } from "@newrome/shared";
import type { WebSocket } from "@fastify/websocket";

export class WsHub {
  private readonly clients = new Map<WebSocket, { sessionId?: string }>();

  add(socket: WebSocket, sessionId?: string): void {
    this.clients.set(socket, { sessionId });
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
    for (const socket of this.clients.keys()) {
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
