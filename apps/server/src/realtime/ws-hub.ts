import type { WsEvent } from "@newrome/shared";
import type { WebSocket } from "@fastify/websocket";

export class WsHub {
  private readonly clients = new Set<WebSocket>();

  add(socket: WebSocket): void {
    this.clients.add(socket);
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

  broadcast(event: WsEvent): void {
    const serialized = JSON.stringify(event);
    for (const socket of this.clients) {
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
    for (const socket of this.clients) {
      try {
        socket.close(1001, "Server shutting down");
      } catch {
        // ignore close errors during shutdown
      }
    }
    this.clients.clear();
  }
}
