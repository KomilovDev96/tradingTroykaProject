import { getOpenTrades, type TradeDTO } from '../db/tradeRepository';
import type { Instrument } from '../instruments/catalog';
import { fetchCandles, streamPrices } from '../marketdata/derivClient';
import { FIBO_QM_STRATEGY, FIBO_QM_VARIANTS, LONG_TERM_STRATEGY, SCALPING_STRATEGY, SR_ZONE_STRATEGY, TREND_FIBO_STRATEGY, ZONA_SHAM_STRATEGY, KUNLIK_BIAS_STRATEGY, SNR_KVAZIMODO_STRATEGY, BIAS_SNR_STRATEGY, MONTH_MID_STRATEGY, BANK_SWEEP_STRATEGY, TR_FIBO_STRATEGY, ZONA_TROYKA_STRATEGY, HOURLY_TROIKA_STRATEGY, BRAT_30_STRATEGY, TROYKA_30_STRATEGY, SNR_COURSE_STRATEGY } from '../strategies';
import { SnrStrategyRunner } from './snrStrategyRunner';
import { Troika30Runner } from './troika30Runner';
import { FiboQmRunner } from './fiboQmRunner';
import { LongTermRunner } from './longTermRunner';
import { EngineRunner } from './runner';
import { SrZoneRunner } from './srZoneRunner';
import { BankSweepRunner } from './bankSweepRunner';
import { BratGridRunner } from './bratGridRunner';
import { TrFiboRunner } from './trFiboRunner';
import { ZT_H4_CAPACITY, ZonaTroykaRunner } from './zonaTroykaRunner';
import { TrendFiboRunner } from './trendFiboRunner';
import { KunlikBiasRunner } from './kunlikBiasRunner';
import { SnrRunner } from './snrRunner';
import { MM_CANDLE_CAPACITY, MonthMidRunner } from './monthMidRunner';
import { ZonaShamRunner } from './zonaShamRunner';

const GRANULARITY_SECONDS = 300; // 5 minutes
const HISTORY_COUNT = 200;
const RECONCILE_INTERVAL_MS = 4 * 60 * 1000;
const H1_SECONDS = 3600;
const M30_SECONDS = 1800;
/** 30m history for Fibo QM: 300 bars ≈ 6 trading days of context for swings and the old high. */
const M30_HISTORY_COUNT = 300;
const M30_RECONCILE_INTERVAL_MS = 5 * 60 * 1000;
const M15_SECONDS = 900;
/** 500 quarter hours ≈ 5 trading days: ~125 H1 candles to build the zones from. */
const M15_HISTORY_COUNT = 500;
/** Zona + Sham: 400 half hours ≈ 8 trading days for the global zones; 60 daily candles for the trend. */
const ZS_M30_HISTORY_COUNT = 400;
const ZS_DAILY_HISTORY_COUNT = 60;
/** Trend + Fibo: 4-hour candles for the trend and its line (130 ≈ 3 weeks), 5-minute ones for the signal candle. */
const H4_SECONDS = 14400;
const TF_H4_HISTORY_COUNT = 130;
/** Zona + Troyka: the zones are built from up to 600 four-hour candles (about 100 days). */
const ZT_H4_HISTORY_COUNT = ZT_H4_CAPACITY;
const TF_M5_HISTORY_COUNT = 260;
/** SnR Strategy: 500 hourly candles for the levels, 200 four-hour ones (about 5 weeks) for the storyline. */
const SF_H1_HISTORY_COUNT = 500;
const SF_H4_HISTORY_COUNT = 200;
const H4_REFRESH_INTERVAL_MS = 30 * 60 * 1000;
/** Kunlik Bias, SNR-Kvazimodo and Bias-SNR: 1-hour candles (the equilibrium, the levels), daily ones (the bias), 4-hour ones (the SNR trend). */
const KB_H1_HISTORY_COUNT = 60;
const KB_H1_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const KB_D1_HISTORY_COUNT = 30;
const KB_D1_REFRESH_INTERVAL_MS = 10 * 60 * 1000;
const SNR_H1_HISTORY_COUNT = 120;
const SNR_H4_HISTORY_COUNT = 60;
const SNR_H4_REFRESH_INTERVAL_MS = 30 * 60 * 1000;
/** Month Mid: the 1-hour candles of the whole month so far (weekends included, Deriv counts calendar hours), asked again every 10 minutes. */
const MM_H1_HISTORY_COUNT = Math.min(MM_CANDLE_CAPACITY, 1000);
const MM_H1_RECONCILE_INTERVAL_MS = 10 * 60 * 1000;
const DAY_SECONDS = 86400;
/** Deriv counts calendar days/hours (weekends included): ~11 trading days of H1, 16 days → ≥8 completed daily bars. */
const H1_HISTORY_COUNT = 400;
const DAILY_HISTORY_COUNT = 16;
const H1_RECONCILE_INTERVAL_MS = 10 * 60 * 1000;
const DAILY_REFRESH_INTERVAL_MS = 60 * 60 * 1000;

export interface MarketHub {
  broadcast: (message: unknown) => void;
  broadcastFor: (symbol: string, message: unknown) => void;
}

/** The rule-based strategies running on one instrument, with their candles and price stream. */
export interface Market {
  instrument: Instrument;
  runner: EngineRunner;
  longTermRunner: LongTermRunner;
  fiboQmRunner: FiboQmRunner;
  /** Fibo QM on 1-hour, 4-hour and 5-minute candles, by strategy id. */
  fiboQmVariants: Record<string, FiboQmRunner>;
  srZoneRunner: SrZoneRunner;
  zonaShamRunner: ZonaShamRunner;
  trendFiboRunner: TrendFiboRunner;
  kunlikBiasRunner: KunlikBiasRunner;
  snrRunner: SnrRunner;
  biasSnrRunner: SnrRunner;
  monthMidRunner: MonthMidRunner;
  bankSweepRunner: BankSweepRunner;
  bratGridRunner: BratGridRunner;
  troika30Runner: Troika30Runner;
  snrStrategyRunner: SnrStrategyRunner;
  trFiboRunner: TrFiboRunner;
  zonaTroykaRunner: ZonaTroykaRunner;
  hourlyTroikaRunner: LongTermRunner;
  /** Positions that were still open when the market started (restored from Postgres). */
  restored: TradeDTO[];
  /** Wall-clock time of the last price tick (null until the first one). Tells an open market from a closed one. */
  lastTickAt: number | null;
  stop: () => void;
}

interface Deps {
  userId: string;
  hub: () => MarketHub | null;
  /** Called once a market is up, with the positions it restored (e.g. to give super admins their rows). */
  afterStart: (market: Market) => Promise<void>;
}

/**
 * One `Market` per switched-on instrument. Everything instrument-specific (candles, engines, price stream, open
 * positions) lives in the market, so a new pair is just another market and gold is untouched by it.
 */
export class MarketRegistry {
  private markets = new Map<string, Market>();
  private starting = new Map<string, Promise<Market>>();
  private tickListeners = new Map<string, ((price: number, time: number) => void)[]>();

  constructor(private readonly deps: Deps) {}

  get(symbol: string): Market | undefined {
    return this.markets.get(symbol);
  }

  symbols(): string[] {
    return [...this.markets.keys()];
  }

  /** Extra consumers of a market's price ticks (the AI runners listen to gold). */
  onTick(symbol: string, listener: (price: number, time: number) => void) {
    this.tickListeners.set(symbol, [...(this.tickListeners.get(symbol) ?? []), listener]);
  }

  /** Starts the market (once) and resolves when it is ready; a second call while it starts waits for the same start. */
  ensure(instrument: Instrument): Promise<Market> {
    const running = this.markets.get(instrument.id);
    if (running) return Promise.resolve(running);
    const pending = this.starting.get(instrument.id);
    if (pending) return pending;
    const start = this.start(instrument).finally(() => this.starting.delete(instrument.id));
    this.starting.set(instrument.id, start);
    return start;
  }

  stop(symbol: string) {
    this.markets.get(symbol)?.stop();
    this.markets.delete(symbol);
  }

  /** Whoever holds an open position on this instrument (any strategy). A market with positions must not be stopped. */
  async openPositionCount(symbol: string): Promise<number> {
    return (await getOpenTrades(symbol)).filter((t) => t.accountId !== null).length;
  }

  private async start(instrument: Instrument): Promise<Market> {
    const symbol = instrument.id;
    const unit = instrument.ruleUnit;
    const { userId } = this.deps;
    const hub = this.deps.hub;
    const tag = `[${instrument.name}]`;

    console.log(`${tag} Fetching history from Deriv...`);
    const [history, h1History, dailyHistory] = await Promise.all([
      fetchCandles(symbol, GRANULARITY_SECONDS, HISTORY_COUNT),
      fetchCandles(symbol, H1_SECONDS, H1_HISTORY_COUNT),
      fetchCandles(symbol, DAY_SECONDS, DAILY_HISTORY_COUNT),
    ]);
    console.log(`${tag} Loaded ${history.length} 5m, ${h1History.length} H1 and ${dailyHistory.length} daily candles.`);

    const runner: EngineRunner = new EngineRunner({ userId, symbol, strategy: SCALPING_STRATEGY, timeframe: '5m', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update', symbol, output, candles: runner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    runner.candleStore.seedFromHistory(history);

    const longTermRunner: LongTermRunner = new LongTermRunner({ userId, symbol, strategy: LONG_TERM_STRATEGY, timeframe: '1h', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-long-term', symbol, output, candles: longTermRunner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    longTermRunner.candleStore.seedFromHistory(h1History);
    longTermRunner.setDailyCandles(dailyHistory);

    // «Часовая тройка»: the same H1 engine, but one trade at a time and a 2-pip stop buffer (0.2 of the unit; gold: 0.20).
    const hourlyTroikaRunner: LongTermRunner = new LongTermRunner(
      { userId, symbol, strategy: HOURLY_TROIKA_STRATEGY, timeframe: '1h', unit: unit * 0.2 },
      (output) => {
        hub()?.broadcastFor(symbol, { type: 'update-hourly-troika', symbol, output, candles: hourlyTroikaRunner.candleStore.getCandles() });
        if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
      },
      { maxPositions: 1 },
    );
    hourlyTroikaRunner.candleStore.seedFromHistory(h1History);
    hourlyTroikaRunner.setDailyCandles(dailyHistory);

    const fiboQmRunner: FiboQmRunner = new FiboQmRunner({ userId, symbol, strategy: FIBO_QM_STRATEGY, timeframe: '30m', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-fibo-qm', symbol, output, candles: fiboQmRunner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    // Deriv being unreachable for this extra history must not stop the other strategies: Fibo QM then starts empty
    // and the reconciliation below keeps asking for the whole history until it has it (without it no setup is ever seen).
    let m30HistoryLoaded = false;
    fiboQmRunner.candleStore.seedFromHistory(
      await fetchCandles(symbol, M30_SECONDS, M30_HISTORY_COUNT).then(
        (candles) => {
          m30HistoryLoaded = true;
          return candles;
        },
        (err) => {
          console.error(`${tag} 30m history load failed (will retry):`, err instanceof Error ? err.message : err);
          return [];
        },
      ),
    );

    // Same rules on other candles: each variant is its own runner (own candles, own trades) under its own strategy id.
    const fiboQmVariants: Record<string, FiboQmRunner> = {};
    const fqLoaded: Record<string, boolean> = {};
    for (const v of FIBO_QM_VARIANTS) {
      const variant: FiboQmRunner = new FiboQmRunner({ userId, symbol, strategy: v.strategy, timeframe: v.timeframe, unit }, (output) => {
        hub()?.broadcastFor(symbol, { type: 'update-fibo-qm', strategy: v.strategy, symbol, output, candles: variant.candleStore.getCandles() });
        if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
      }, v.seconds * 1000);
      fiboQmVariants[v.strategy] = variant;
      fqLoaded[v.strategy] = false;
      variant.candleStore.seedFromHistory(
        await fetchCandles(symbol, v.seconds, v.historyCount).then(
          (candles) => {
            fqLoaded[v.strategy] = true;
            return candles;
          },
          (err) => {
            console.error(`${tag} ${v.timeframe} history load failed (will retry):`, err instanceof Error ? err.message : err);
            return [];
          },
        ),
      );
    }

    const srZoneRunner: SrZoneRunner = new SrZoneRunner({ userId, symbol, strategy: SR_ZONE_STRATEGY, timeframe: '15m', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-sr-zone', symbol, output, candles: srZoneRunner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    // Like Fibo QM's history: asked again until it arrives, and never a reason for the other strategies not to start.
    let m15HistoryLoaded = false;
    let m15Seed: Awaited<ReturnType<typeof fetchCandles>> = [];
    srZoneRunner.candleStore.seedFromHistory(
      await fetchCandles(symbol, M15_SECONDS, M15_HISTORY_COUNT).then(
        (candles) => {
          m15HistoryLoaded = true;
          m15Seed = candles;
          return candles;
        },
        (err) => {
          console.error(`${tag} 15m history load failed (will retry):`, err instanceof Error ? err.message : err);
          return [];
        },
      ),
    );

    const zonaShamRunner: ZonaShamRunner = new ZonaShamRunner({ userId, symbol, strategy: ZONA_SHAM_STRATEGY, timeframe: '30m', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-zona-sham', symbol, output, candles: zonaShamRunner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    // Both histories are asked again until they arrive, and are never a reason for the other strategies not to start.
    let zsHistoryLoaded = false;
    const [zsM30, zsDaily, zsM5] = await Promise.all([
      fetchCandles(symbol, M30_SECONDS, ZS_M30_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} Zona + Sham 30m history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
      fetchCandles(symbol, DAY_SECONDS, ZS_DAILY_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} Zona + Sham daily history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
      fetchCandles(symbol, GRANULARITY_SECONDS, TF_M5_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} Zona + Sham 5m history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
    ]);
    if (zsM5) zonaShamRunner.m5Store.seedFromHistory(zsM5);
    if (zsM30) zonaShamRunner.candleStore.seedFromHistory(zsM30);
    if (zsDaily) zonaShamRunner.setDailyCandles(zsDaily);
    zsHistoryLoaded = !!zsM30 && !!zsDaily;

    const trendFiboRunner: TrendFiboRunner = new TrendFiboRunner({ userId, symbol, strategy: TREND_FIBO_STRATEGY, timeframe: '5m', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-trend-fibo', symbol, output, candles: trendFiboRunner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    // The 30-minute candles are the same as for Zona + Sham; the 4-hour and 5-minute ones are asked again until they arrive.
    let tfHistoryLoaded = false;
    const [tfH4, tfM5] = await Promise.all([
      fetchCandles(symbol, H4_SECONDS, TF_H4_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} Trend + Fibo 4h history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
      fetchCandles(symbol, GRANULARITY_SECONDS, TF_M5_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} Trend + Fibo 5m history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
    ]);
    if (zsM30) trendFiboRunner.candleStore.seedFromHistory(zsM30);
    if (tfM5) trendFiboRunner.m5Store.seedFromHistory(tfM5);
    if (tfH4) trendFiboRunner.setH4Candles(tfH4);
    tfHistoryLoaded = !!zsM30 && !!tfH4 && !!tfM5;

    const kunlikBiasRunner: KunlikBiasRunner = new KunlikBiasRunner({ userId, symbol, strategy: KUNLIK_BIAS_STRATEGY, timeframe: '15m', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-kunlik-bias', symbol, output, candles: kunlikBiasRunner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    // 15-minute, 1-hour and daily candles; asked again until they arrive.
    let kbHistoryLoaded = false;
    const [kbM15, kbH1, kbD1] = await Promise.all([
      fetchCandles(symbol, M15_SECONDS, M15_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} Kunlik Bias 15m history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
      fetchCandles(symbol, H1_SECONDS, KB_H1_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} Kunlik Bias 1h history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
      fetchCandles(symbol, DAY_SECONDS, KB_D1_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} Kunlik Bias daily history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
    ]);
    if (kbM15) kunlikBiasRunner.candleStore.seedFromHistory(kbM15);
    if (kbH1) kunlikBiasRunner.setH1Candles(kbH1);
    if (kbD1) kunlikBiasRunner.setD1Candles(kbD1);
    kbHistoryLoaded = !!kbM15 && !!kbH1 && !!kbD1;

    // «SNR-Kvazimodo» and «Bias-SNR»: two runners on the same candles (15m, 1h, 4h, daily), asked again until they arrive.
    const [snrM15, snrH1, snrH4, snrD1] = await Promise.all([
      fetchCandles(symbol, M15_SECONDS, M15_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} SNR 15m history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
      fetchCandles(symbol, H1_SECONDS, SNR_H1_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} SNR 1h history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
      fetchCandles(symbol, H4_SECONDS, SNR_H4_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} SNR 4h history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
      fetchCandles(symbol, DAY_SECONDS, KB_D1_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} SNR daily history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
    ]);
    const snrRunners: SnrRunner[] = [];
    const makeSnr = (strategy: string, message: string): SnrRunner => {
      const runner: SnrRunner = new SnrRunner({ userId, symbol, strategy, timeframe: '15m', unit }, (output) => {
        hub()?.broadcastFor(symbol, { type: message, symbol, output, candles: runner.candleStore.getCandles() });
        if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
      });
      if (snrM15) runner.candleStore.seedFromHistory(snrM15);
      if (snrH1) runner.setH1Candles(snrH1);
      if (snrH4) runner.setH4Candles(snrH4);
      if (snrD1) runner.setD1Candles(snrD1);
      snrRunners.push(runner);
      return runner;
    };
    const snrRunner = makeSnr(SNR_KVAZIMODO_STRATEGY, 'update-snr');
    const biasSnrRunner = makeSnr(BIAS_SNR_STRATEGY, 'update-bias-snr');
    let snrHistoryLoaded = !!snrM15 && !!snrH1 && !!snrH4 && !!snrD1;

    // «Month Mid»: only the 1-hour candles of the month so far; asked again until they arrive.
    const monthMidRunner: MonthMidRunner = new MonthMidRunner({ userId, symbol, strategy: MONTH_MID_STRATEGY, timeframe: '1h', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-month-mid', symbol, output, candles: monthMidRunner.chartCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    let mmHistoryLoaded = false;
    const mmH1 = await fetchCandles(symbol, H1_SECONDS, MM_H1_HISTORY_COUNT).catch((err) => {
      console.error(`${tag} Month Mid 1h history load failed (will retry):`, err instanceof Error ? err.message : err);
      return null;
    });
    if (mmH1) {
      monthMidRunner.candleStore.seedFromHistory(mmH1);
      mmHistoryLoaded = true;
    }

    // «Bank manipulyatsiyasi»: the same 15-minute candles as Classic zones, kept in its own store.
    const bankSweepRunner: BankSweepRunner = new BankSweepRunner({ userId, symbol, strategy: BANK_SWEEP_STRATEGY, timeframe: '15m', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-bank-sweep', symbol, output, candles: bankSweepRunner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    bankSweepRunner.candleStore.seedFromHistory(m15Seed);

    // «Brat-30min»: the same 15-minute candles, own store; the H1 step of the grid is made from them.
    const bratGridRunner: BratGridRunner = new BratGridRunner({ userId, symbol, strategy: BRAT_30_STRATEGY, timeframe: '15m', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-brat-grid', symbol, output, candles: bratGridRunner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    bratGridRunner.candleStore.seedFromHistory(m15Seed);

    // «30мин Тройка»: 30-minute extremes and the hourly reference candle, own stores; a pip is the instrument's point.
    const troika30Runner: Troika30Runner = new Troika30Runner({ userId, symbol, strategy: TROYKA_30_STRATEGY, timeframe: '30m', unit }, instrument.pointSize, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-troika-30', symbol, output, candles: troika30Runner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    troika30Runner.h1Store.seedFromHistory(h1History);
    troika30Runner.candleStore.seedFromHistory(fiboQmRunner.candleStore.getCandles().map((c) => ({ ...c, volume: c.volume ?? 0, complete: true })));

    // «SnR Strategy»: its own 1-hour and 4-hour candles; asked again until they arrive.
    const snrStrategyRunner: SnrStrategyRunner = new SnrStrategyRunner({ userId, symbol, strategy: SNR_COURSE_STRATEGY, timeframe: '1h', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-snr-strategy', symbol, output, candles: snrStrategyRunner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    let sfHistoryLoaded = false;
    const [sfH1, sfH4] = await Promise.all([
      fetchCandles(symbol, H1_SECONDS, SF_H1_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} SnR Strategy 1h history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
      fetchCandles(symbol, H4_SECONDS, SF_H4_HISTORY_COUNT).catch((err) => {
        console.error(`${tag} SnR Strategy 4h history load failed (will retry):`, err instanceof Error ? err.message : err);
        return null;
      }),
    ]);
    if (sfH1) snrStrategyRunner.candleStore.seedFromHistory(sfH1);
    if (sfH4) snrStrategyRunner.setH4Candles(sfH4);
    sfHistoryLoaded = !!sfH1 && !!sfH4;

    // «TR Trend Fibo»: the same 15-minute candles again, in its own store.
    const trFiboRunner: TrFiboRunner = new TrFiboRunner({ userId, symbol, strategy: TR_FIBO_STRATEGY, timeframe: '15m', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-tr-fibo', symbol, output, candles: trFiboRunner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    trFiboRunner.candleStore.seedFromHistory(m15Seed);

    // «Zona + Troyka»: 5-minute and 1-hour candles are the ones already loaded; the 4-hour ones for the zones are asked again until they arrive.
    const zonaTroykaRunner: ZonaTroykaRunner = new ZonaTroykaRunner({ userId, symbol, strategy: ZONA_TROYKA_STRATEGY, timeframe: '5m', unit }, (output) => {
      hub()?.broadcastFor(symbol, { type: 'update-zona-troyka', symbol, output, candles: zonaTroykaRunner.candleStore.getCandles() });
      if (output.events.length > 0) hub()?.broadcast({ type: 'trades-changed' });
    });
    zonaTroykaRunner.candleStore.seedFromHistory(history);
    zonaTroykaRunner.h1Store.seedFromHistory(h1History);
    zonaTroykaRunner.setDailyCandles(dailyHistory);
    let ztHistoryLoaded = false;
    zonaTroykaRunner.h4Store.seedFromHistory(
      await fetchCandles(symbol, H4_SECONDS, ZT_H4_HISTORY_COUNT).then(
        (candles) => {
          ztHistoryLoaded = true;
          return candles;
        },
        (err) => {
          console.error(`${tag} Zona + Troyka 4h history load failed (will retry):`, err instanceof Error ? err.message : err);
          return [];
        },
      ),
    );

    // Section 46: restore open positions across restarts from Postgres, not memory.
    // Only positions someone actually holds (legacy rows without an account are closed by migration).
    const restored: TradeDTO[] = [];
    const restore = async (strategy: string, hydrate: (trade: TradeDTO) => void) => {
      const [open] = (await getOpenTrades(symbol, undefined, strategy)).filter((t) => t.accountId !== null);
      if (!open) return;
      console.log(`${tag} Restoring open ${strategy} ${open.direction} trade from ${new Date(open.confirmationTime).toISOString()}`);
      hydrate(open);
      restored.push(open);
    };
    // The two Troika strategies can hold several positions at once: every open signal is put back, oldest first.
    const restoreAll = async (strategy: string, hydrate: (trade: TradeDTO) => void) => {
      const open = (await getOpenTrades(symbol, undefined, strategy)).filter((t) => t.accountId !== null);
      const seen = new Set<string>();
      for (const trade of open.sort((a, b) => a.confirmationTime - b.confirmationTime)) {
        if (seen.has(trade.signalId)) continue;
        seen.add(trade.signalId);
        console.log(`${tag} Restoring open ${strategy} ${trade.direction} trade from ${new Date(trade.confirmationTime).toISOString()}`);
        hydrate(trade);
        restored.push(trade);
      }
    };
    await restoreAll(SCALPING_STRATEGY, (t) => runner.hydrateFromOpenTrade(t));
    await restoreAll(LONG_TERM_STRATEGY, (t) => longTermRunner.hydrateFromOpenTrade(t));
    await restoreAll(HOURLY_TROIKA_STRATEGY, (t) => hourlyTroikaRunner.hydrateFromOpenTrade(t));
    await restore(FIBO_QM_STRATEGY, (t) => fiboQmRunner.hydrateFromOpenTrade(t));
    for (const v of FIBO_QM_VARIANTS) await restore(v.strategy, (t) => fiboQmVariants[v.strategy].hydrateFromOpenTrade(t));
    await restore(SR_ZONE_STRATEGY, (t) => srZoneRunner.hydrateFromOpenTrade(t));
    await restore(ZONA_SHAM_STRATEGY, (t) => zonaShamRunner.hydrateFromOpenTrade(t));
    await restore(TREND_FIBO_STRATEGY, (t) => trendFiboRunner.hydrateFromOpenTrade(t));
    await restore(KUNLIK_BIAS_STRATEGY, (t) => kunlikBiasRunner.hydrateFromOpenTrade(t));
    await restoreAll(MONTH_MID_STRATEGY, (t) => monthMidRunner.hydrateFromOpenTrade(t));
    await restore(BANK_SWEEP_STRATEGY, (t) => bankSweepRunner.hydrateFromOpenTrade(t));
    await restore(BRAT_30_STRATEGY, (t) => bratGridRunner.hydrateFromOpenTrade(t));
    await restore(TROYKA_30_STRATEGY, (t) => troika30Runner.hydrateFromOpenTrade(t));
    await restore(SNR_COURSE_STRATEGY, (t) => snrStrategyRunner.hydrateFromOpenTrade(t));
    await restore(TR_FIBO_STRATEGY, (t) => trFiboRunner.hydrateFromOpenTrade(t));
    await restoreAll(ZONA_TROYKA_STRATEGY, (t) => zonaTroykaRunner.hydrateFromOpenTrade(t));
    await restore(SNR_KVAZIMODO_STRATEGY, (t) => snrRunner.hydrateFromOpenTrade(t));
    await restore(BIAS_SNR_STRATEGY, (t) => biasSnrRunner.hydrateFromOpenTrade(t));

    const timers = [
      setInterval(async () => {
        try {
          const h1 = await fetchCandles(symbol, H1_SECONDS, sfHistoryLoaded ? 8 : SF_H1_HISTORY_COUNT);
          const h4 = await fetchCandles(symbol, H4_SECONDS, sfHistoryLoaded ? 8 : SF_H4_HISTORY_COUNT);
          snrStrategyRunner.candleStore.reconcile(h1);
          snrStrategyRunner.h4Store.reconcile(h4);
          sfHistoryLoaded = true;
        } catch (err) {
          console.error(`${tag} SnR Strategy candle reconciliation failed:`, err);
        }
      }, RECONCILE_INTERVAL_MS),
      setInterval(async () => {
        try {
          zonaTroykaRunner.candleStore.reconcile(await fetchCandles(symbol, GRANULARITY_SECONDS, 10));
          zonaTroykaRunner.h1Store.reconcile(await fetchCandles(symbol, H1_SECONDS, 6));
          zonaTroykaRunner.h4Store.reconcile(await fetchCandles(symbol, H4_SECONDS, ztHistoryLoaded ? 8 : ZT_H4_HISTORY_COUNT));
          ztHistoryLoaded = true;
        } catch (err) {
          console.error(`${tag} Zona + Troyka candle reconciliation failed:`, err);
        }
      }, RECONCILE_INTERVAL_MS),
      setInterval(async () => {
        try {
          zonaTroykaRunner.setDailyCandles(await fetchCandles(symbol, DAY_SECONDS, DAILY_HISTORY_COUNT));
        } catch (err) {
          console.error(`${tag} Zona + Troyka daily refresh failed:`, err);
        }
      }, DAILY_REFRESH_INTERVAL_MS),
      setInterval(async () => {
        try {
          runner.candleStore.reconcile(await fetchCandles(symbol, GRANULARITY_SECONDS, 10));
        } catch (err) {
          console.error(`${tag} Candle reconciliation failed:`, err);
        }
      }, RECONCILE_INTERVAL_MS),
      setInterval(async () => {
        try {
          const h1 = await fetchCandles(symbol, H1_SECONDS, 6);
          longTermRunner.candleStore.reconcile(h1);
          troika30Runner.h1Store.reconcile(h1);
          hourlyTroikaRunner.candleStore.reconcile(h1);
        } catch (err) {
          console.error(`${tag} H1 candle reconciliation failed:`, err);
        }
      }, H1_RECONCILE_INTERVAL_MS),
      setInterval(async () => {
        try {
          const m30 = await fetchCandles(symbol, M30_SECONDS, m30HistoryLoaded ? 6 : M30_HISTORY_COUNT);
          fiboQmRunner.candleStore.reconcile(m30);
          troika30Runner.candleStore.reconcile(m30);
          if (!m30HistoryLoaded) {
            m30HistoryLoaded = true;
            await fiboQmRunner.onHistoryBackfilled();
            console.log(`${tag} 30m history loaded on retry.`);
          }
        } catch (err) {
          console.error(`${tag} 30m candle reconciliation failed:`, err);
        }
      }, M30_RECONCILE_INTERVAL_MS),
      ...FIBO_QM_VARIANTS.map((v) =>
        setInterval(async () => {
          try {
            fiboQmVariants[v.strategy].candleStore.reconcile(await fetchCandles(symbol, v.seconds, fqLoaded[v.strategy] ? 6 : v.historyCount));
            if (!fqLoaded[v.strategy]) {
              fqLoaded[v.strategy] = true;
              await fiboQmVariants[v.strategy].onHistoryBackfilled();
              console.log(`${tag} ${v.timeframe} history loaded on retry.`);
            }
          } catch (err) {
            console.error(`${tag} ${v.timeframe} candle reconciliation failed:`, err);
          }
        }, M30_RECONCILE_INTERVAL_MS),
      ),
      setInterval(async () => {
        try {
          const m15 = await fetchCandles(symbol, M15_SECONDS, m15HistoryLoaded ? 8 : M15_HISTORY_COUNT);
          srZoneRunner.candleStore.reconcile(m15);
          bankSweepRunner.candleStore.reconcile(m15);
          bratGridRunner.candleStore.reconcile(m15);
          trFiboRunner.candleStore.reconcile(m15);
          m15HistoryLoaded = true;
        } catch (err) {
          console.error(`${tag} 15m candle reconciliation failed:`, err);
        }
      }, RECONCILE_INTERVAL_MS),
      setInterval(async () => {
        try {
          zonaShamRunner.candleStore.reconcile(await fetchCandles(symbol, M30_SECONDS, zsHistoryLoaded ? 6 : ZS_M30_HISTORY_COUNT));
          zonaShamRunner.m5Store.reconcile(await fetchCandles(symbol, GRANULARITY_SECONDS, zsHistoryLoaded ? 10 : TF_M5_HISTORY_COUNT));
          if (!zsHistoryLoaded || zonaShamRunner.getDailyCandles().length === 0) zonaShamRunner.setDailyCandles(await fetchCandles(symbol, DAY_SECONDS, ZS_DAILY_HISTORY_COUNT));
          zsHistoryLoaded = true;
        } catch (err) {
          console.error(`${tag} Zona + Sham candle reconciliation failed:`, err);
        }
      }, M30_RECONCILE_INTERVAL_MS),
      setInterval(async () => {
        try {
          zonaShamRunner.setDailyCandles(await fetchCandles(symbol, DAY_SECONDS, ZS_DAILY_HISTORY_COUNT));
        } catch (err) {
          console.error(`${tag} Zona + Sham daily refresh failed:`, err);
        }
      }, DAILY_REFRESH_INTERVAL_MS),
      setInterval(async () => {
        try {
          trendFiboRunner.candleStore.reconcile(await fetchCandles(symbol, M30_SECONDS, tfHistoryLoaded ? 6 : ZS_M30_HISTORY_COUNT));
          trendFiboRunner.m5Store.reconcile(await fetchCandles(symbol, GRANULARITY_SECONDS, tfHistoryLoaded ? 10 : TF_M5_HISTORY_COUNT));
          if (!tfHistoryLoaded || trendFiboRunner.getH4Candles().length === 0) trendFiboRunner.setH4Candles(await fetchCandles(symbol, H4_SECONDS, TF_H4_HISTORY_COUNT));
          tfHistoryLoaded = true;
        } catch (err) {
          console.error(`${tag} Trend + Fibo candle reconciliation failed:`, err);
        }
      }, RECONCILE_INTERVAL_MS),
      setInterval(async () => {
        try {
          trendFiboRunner.setH4Candles(await fetchCandles(symbol, H4_SECONDS, TF_H4_HISTORY_COUNT));
        } catch (err) {
          console.error(`${tag} Trend + Fibo 4h refresh failed:`, err);
        }
      }, H4_REFRESH_INTERVAL_MS),
      setInterval(async () => {
        try {
          const m15 = await fetchCandles(symbol, M15_SECONDS, snrHistoryLoaded ? 8 : M15_HISTORY_COUNT);
          for (const r of snrRunners) r.candleStore.reconcile(m15);
          if (!snrHistoryLoaded || snrRunner.getH1Candles().length === 0) for (const r of snrRunners) r.setH1Candles(await fetchCandles(symbol, H1_SECONDS, SNR_H1_HISTORY_COUNT));
          if (!snrHistoryLoaded || snrRunner.getH4Candles().length === 0) for (const r of snrRunners) r.setH4Candles(await fetchCandles(symbol, H4_SECONDS, SNR_H4_HISTORY_COUNT));
          if (!snrHistoryLoaded || snrRunner.getD1Candles().length === 0) for (const r of snrRunners) r.setD1Candles(await fetchCandles(symbol, DAY_SECONDS, KB_D1_HISTORY_COUNT));
          snrHistoryLoaded = true;
        } catch (err) {
          console.error(`${tag} SNR candle reconciliation failed:`, err);
        }
      }, RECONCILE_INTERVAL_MS),
      setInterval(async () => {
        try {
          const [h1, h4, d1] = await Promise.all([fetchCandles(symbol, H1_SECONDS, SNR_H1_HISTORY_COUNT), fetchCandles(symbol, H4_SECONDS, SNR_H4_HISTORY_COUNT), fetchCandles(symbol, DAY_SECONDS, KB_D1_HISTORY_COUNT)]);
          for (const r of snrRunners) {
            r.setH1Candles(h1);
            r.setH4Candles(h4);
            r.setD1Candles(d1);
          }
        } catch (err) {
          console.error(`${tag} SNR higher timeframe refresh failed:`, err);
        }
      }, SNR_H4_REFRESH_INTERVAL_MS),
      setInterval(async () => {
        try {
          // Until the month's candles have arrived the whole history is asked for; afterwards only the last few.
          if (!mmHistoryLoaded) {
            monthMidRunner.candleStore.seedFromHistory(await fetchCandles(symbol, H1_SECONDS, MM_H1_HISTORY_COUNT));
            mmHistoryLoaded = true;
          } else monthMidRunner.candleStore.reconcile(await fetchCandles(symbol, H1_SECONDS, 6));
        } catch (err) {
          console.error(`${tag} Month Mid candle reconciliation failed:`, err);
        }
      }, MM_H1_RECONCILE_INTERVAL_MS),
      setInterval(async () => {
        try {
          kunlikBiasRunner.candleStore.reconcile(await fetchCandles(symbol, M15_SECONDS, kbHistoryLoaded ? 8 : M15_HISTORY_COUNT));
          if (!kbHistoryLoaded || kunlikBiasRunner.getH1Candles().length === 0) kunlikBiasRunner.setH1Candles(await fetchCandles(symbol, H1_SECONDS, KB_H1_HISTORY_COUNT));
          if (!kbHistoryLoaded || kunlikBiasRunner.getD1Candles().length === 0) kunlikBiasRunner.setD1Candles(await fetchCandles(symbol, DAY_SECONDS, KB_D1_HISTORY_COUNT));
          kbHistoryLoaded = true;
        } catch (err) {
          console.error(`${tag} Kunlik Bias candle reconciliation failed:`, err);
        }
      }, RECONCILE_INTERVAL_MS),
      setInterval(async () => {
        try {
          kunlikBiasRunner.setH1Candles(await fetchCandles(symbol, H1_SECONDS, KB_H1_HISTORY_COUNT));
        } catch (err) {
          console.error(`${tag} Kunlik Bias 1h refresh failed:`, err);
        }
      }, KB_H1_REFRESH_INTERVAL_MS),
      setInterval(async () => {
        try {
          kunlikBiasRunner.setD1Candles(await fetchCandles(symbol, DAY_SECONDS, KB_D1_HISTORY_COUNT));
        } catch (err) {
          console.error(`${tag} Kunlik Bias daily refresh failed:`, err);
        }
      }, KB_D1_REFRESH_INTERVAL_MS),
      setInterval(async () => {
        try {
          const daily = await fetchCandles(symbol, DAY_SECONDS, DAILY_HISTORY_COUNT);
          longTermRunner.setDailyCandles(daily);
          hourlyTroikaRunner.setDailyCandles(daily);
        } catch (err) {
          console.error(`${tag} Daily candle refresh failed:`, err);
        }
      }, DAILY_REFRESH_INTERVAL_MS),
    ];

    const stopStream = streamPrices(
      symbol,
      (tick) => {
        market.lastTickAt = Date.now();
        void runner.tick(tick.price, tick.time);
        void longTermRunner.tick(tick.price, tick.time);
        void hourlyTroikaRunner.tick(tick.price, tick.time);
        void fiboQmRunner.tick(tick.price, tick.time);
        for (const r of Object.values(fiboQmVariants)) void r.tick(tick.price, tick.time);
        void srZoneRunner.tick(tick.price, tick.time);
        void zonaShamRunner.tick(tick.price, tick.time);
        void trendFiboRunner.tick(tick.price, tick.time);
        void kunlikBiasRunner.tick(tick.price, tick.time);
        void snrRunner.tick(tick.price, tick.time);
        void biasSnrRunner.tick(tick.price, tick.time);
        void monthMidRunner.tick(tick.price, tick.time);
        void bankSweepRunner.tick(tick.price, tick.time);
        void bratGridRunner.tick(tick.price, tick.time);
        void troika30Runner.tick(tick.price, tick.time);
        void snrStrategyRunner.tick(tick.price, tick.time);
        void trFiboRunner.tick(tick.price, tick.time);
        void zonaTroykaRunner.tick(tick.price, tick.time);
        for (const listener of this.tickListeners.get(symbol) ?? []) listener(tick.price, tick.time);
      },
      (err) => console.error(`${tag} Price stream error (will retry):`, err.message),
    );

    const market: Market = {
      instrument,
      runner,
      longTermRunner,
      fiboQmRunner,
      fiboQmVariants,
      srZoneRunner,
      zonaShamRunner,
      trendFiboRunner,
      kunlikBiasRunner,
      snrRunner,
      biasSnrRunner,
      monthMidRunner,
      bankSweepRunner,
      bratGridRunner,
      troika30Runner,
      snrStrategyRunner,
      trFiboRunner,
      zonaTroykaRunner,
      hourlyTroikaRunner,
      restored,
      lastTickAt: Date.now(),
      stop: () => {
        for (const timer of timers) clearInterval(timer);
        stopStream();
      },
    };
    this.markets.set(symbol, market);
    await this.deps.afterStart(market);
    return market;
  }
}
