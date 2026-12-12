import type { WebSocket, WebSocketServer } from 'ws';

/** Every browser watches one instrument at a time; it says which with {"type":"select","symbol":"..."}. */
export class Hub {
  private clients = new Map<WebSocket, string>();
  /** Called when a client asks for another instrument: the server answers with that instrument's snapshot. */
  onSelect: ((socket: WebSocket, symbol: string) => void) | null = null;

  constructor(private readonly defaultSymbol: string) {}

  attach(wss: WebSocketServer) {
    wss.on('connection', (socket) => {
      this.clients.set(socket, this.defaultSymbol);
      socket.on('close', () => this.clients.delete(socket));
      socket.on('message', (raw) => {
        try {
          const message = JSON.parse(raw.toString()) as { type?: string; symbol?: unknown };
          if (message.type === 'select' && typeof message.symbol === 'string') {
            this.clients.set(socket, message.symbol);
            this.onSelect?.(socket, message.symbol);
          }
        } catch {
          // Not JSON: ignore.
        }
      });
    });
  }

  symbolOf(socket: WebSocket) {
    return this.clients.get(socket) ?? this.defaultSymbol;
  }

  /** To everyone, whatever they watch (e.g. «trades changed»). */
  broadcast(message: unknown) {
    const payload = JSON.stringify(message);
    for (const client of this.clients.keys()) {
      if (client.readyState === client.OPEN) client.send(payload);
    }
  }

  /** Only to those watching `symbol`. */
  broadcastFor(symbol: string, message: unknown) {
    const payload = JSON.stringify(message);
    for (const [client, watching] of this.clients) {
      if (watching === symbol && client.readyState === client.OPEN) client.send(payload);
    }
  }
}
