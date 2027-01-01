import { WebSocket } from 'ws';

const WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';
const REQUEST_TIMEOUT_MS = 15000;
const PING_INTERVAL_MS = 20000;

export interface RemoteCandle {
  time: number; // ms epoch UTC, candle open time
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  complete: boolean;
}

export interface PriceTick {
  time: number; // ms epoch UTC
  price: number;
}

interface DerivMessage {
  req_id?: number;
  error?: { message: string; code?: string };
  tick?: { epoch: number; quote: number; symbol: string };
  candles?: Array<{ epoch: number; open: number; high: number; low: number; close: number }>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const RECONNECT_BASE_MS = 2000;
const RECONNECT_MAX_MS = 60_000;
/** A closed market refuses the subscription; asking again every few seconds would only spam Deriv. */
const CLOSED_RETRY_MS = 60_000;
const SUBSCRIBE_RETRY_MS = 10_000;
/** Gap between history requests: many pairs starting at once must not hit Deriv's rate limit (HTTP 429). */
const HISTORY_GAP_MS = 150;
const MAX_HISTORY_COUNT = 5000;

interface Stream {
  onTick: (tick: PriceTick) => void;
  /** (Re)subscribes this stream's symbol on the current connection. */
  subscribe: () => void;
}

/**
 * ONE WebSocket to Deriv's public market-data API (https://developers.deriv.com/docs/options/ws-public/) shared by every
 * pair: candle history requests and all tick subscriptions go through it. One connection per pair (plus one per request)
 * made Deriv answer 429 as soon as a dozen pairs were switched on. Reconnects back off, and every stream resubscribes itself.
 */
class DerivHub {
  private ws: WebSocket | null = null;
  private opening: Promise<void> | null = null;
  private sequence = 0;
  private pending = new Map<number, { resolve: (msg: DerivMessage) => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private streams = new Map<string, Stream>();
  private subscribed = new Set<string>();
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  private historyQueue: Promise<unknown> = Promise.resolve();

  private open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(WS_URL);
      const timeout = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out connecting to Deriv'));
      }, REQUEST_TIMEOUT_MS);
      ws.on('error', () => undefined); // failures surface through 'close' / the open promise
      ws.once('open', () => {
        clearTimeout(timeout);
        this.ws = ws;
        this.failures = 0;
        this.attach(ws);
        resolve();
      });
      ws.once('error', (err) => {
        clearTimeout(timeout);
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
  }

  private attach(ws: WebSocket) {
    ws.on('message', (raw) => {
      let msg: DerivMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg.req_id && this.pending.has(msg.req_id)) {
        const p = this.pending.get(msg.req_id)!;
        clearTimeout(p.timer);
        this.pending.delete(msg.req_id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg);
      }
      if (msg.tick && Number.isFinite(msg.tick.quote) && msg.tick.quote > 0 && Number.isFinite(msg.tick.epoch)) {
        this.streams.get(msg.tick.symbol)?.onTick({ time: msg.tick.epoch * 1000, price: msg.tick.quote });
      }
    });
    ws.once('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.subscribed.clear();
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error('Connection closed'));
      }
      this.pending.clear();
      this.scheduleReconnect();
    });
    // Deriv closes idle sockets.
    this.pingTimer = setInterval(() => {
      this.send({ ping: 1 }).catch(() => ws.terminate());
    }, PING_INTERVAL_MS);
    for (const stream of this.streams.values()) stream.subscribe();
  }

  private scheduleReconnect() {
    if (this.reconnectTimer || this.streams.size === 0) return;
    const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** this.failures) + Math.random() * 1000;
    this.failures += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.ensureOpen().catch(() => this.scheduleReconnect());
    }, delay);
  }

  /** The open socket, connecting first when needed (one attempt at a time for all callers). */
  private async ensureOpen(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return this.ws;
    if (!this.opening) this.opening = this.open().finally(() => (this.opening = null));
    await this.opening;
    return this.ws!;
  }

  private async send(payload: Record<string, unknown>): Promise<DerivMessage> {
    const ws = await this.ensureOpen();
    return new Promise((resolve, reject) => {
      const req_id = ++this.sequence;
      const timer = setTimeout(() => {
        this.pending.delete(req_id);
        reject(new Error('Deriv did not respond in time'));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(req_id, { resolve, reject, timer });
      ws.send(JSON.stringify({ ...payload, req_id }));
    });
  }

  fetchCandles(symbol: string, granularitySeconds: number, count: number, endEpoch?: number): Promise<RemoteCandle[]> {
    const ask = (n: number) => this.send({ ticks_history: symbol, end: endEpoch ?? 'latest', count: n, style: 'candles', granularity: granularitySeconds });
    const run = async () => {
      let msg = await ask(count);
      // Deriv only looks back `count` candles of clock time: over a weekend or holiday a short window of a closed market
      // is empty, and the server could not even start. Look much further back and keep the newest `count`.
      const wider = Math.min(MAX_HISTORY_COUNT, count * 25);
      if (!msg.candles?.length && wider > count) {
        await sleep(HISTORY_GAP_MS);
        msg = await ask(wider);
      }
      if (!msg.candles?.length) throw new Error(`Deriv returned no candle history for ${symbol}`);
      return msg.candles.slice(-count).map((c) => ({ time: c.epoch * 1000, open: c.open, high: c.high, low: c.low, close: c.close, volume: 0, complete: true }));
    };
    const result = this.historyQueue.then(run, run);
    this.historyQueue = result.catch(() => undefined).then(() => sleep(HISTORY_GAP_MS));
    return result;
  }

  private subscribing = new Set<string>();

  async subscribe(symbol: string) {
    if (this.subscribed.has(symbol) || this.subscribing.has(symbol)) return;
    this.subscribing.add(symbol);
    try {
      await this.send({ ticks: symbol, subscribe: 1 });
      this.subscribed.add(symbol);
    } finally {
      this.subscribing.delete(symbol);
    }
  }

  addStream(symbol: string, stream: Stream) {
    this.streams.set(symbol, stream);
  }

  /** The subscription itself stays (cheap, and a pair switched on again reuses it); ticks of a removed stream are ignored. */
  removeStream(symbol: string) {
    this.streams.delete(symbol);
  }
}

const hub = new DerivHub();

/** One-off historical candle fetch (queued on the shared connection). */
/** `endEpoch` (seconds) asks for the history up to that moment instead of the latest. */
export function fetchCandles(symbol: string, granularitySeconds: number, count: number, endEpoch?: number): Promise<RemoteCandle[]> {
  return hub.fetchCandles(symbol, granularitySeconds, count, endEpoch);
}

/**
 * Live ticks of one symbol over the shared connection; resubscribes after every reconnect and keeps retrying
 * (slowly while the market is closed). Returns an abort function.
 */
export function streamPrices(symbol: string, onTick: (tick: PriceTick) => void, onError: (err: Error) => void): () => void {
  let aborted = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const subscribe = () => {
    if (aborted) return;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    hub.subscribe(symbol).catch((err) => {
      const error = err instanceof Error ? err : new Error(String(err));
      onError(error);
      if (!aborted) retryTimer = setTimeout(subscribe, /closed/i.test(error.message) ? CLOSED_RETRY_MS : SUBSCRIBE_RETRY_MS);
    });
  };

  hub.addStream(symbol, { onTick, subscribe });
  subscribe();

  return () => {
    aborted = true;
    if (retryTimer) clearTimeout(retryTimer);
    hub.removeStream(symbol);
  };
}
