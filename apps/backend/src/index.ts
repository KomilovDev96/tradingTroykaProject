import { env } from './env';
import { getOrCreateDefaultUser } from './db/userRepository';
import { ensureSuperAdmin } from './db/accountRepository';
import { listRecipientIds } from './db/strategyActivationRepository';
import { hashPassword } from './auth/password';
import { createTradesForSignal, getOpenTrades, type TradeDTO } from './db/tradeRepository';
import { MarketRegistry, type Market } from './engine/markets';
import { startCalendar } from './marketdata/calendar';
import { startNews } from './marketdata/news';
import { loadTelegram, startTelegramNotifier } from './notify/telegram';
import { registerBotWebhook } from './notify/miniAppBot';
import { syncChannelSwitches } from './signals/channelAccount';
import { startSignalPublisher } from './signals/publisher';
import { seedRobots } from './db/robotSeed';
import { observeProgress } from './signals/progressPublisher';
import { BRIEFING_MAX_AGE_MS, briefingAgeMs, loadBriefing, refreshBriefing, releasedSince } from './ai/briefing';
import { computeContext, formatContext } from './ai/marketContext';
import { loadAiConfig } from './ai/aiConfig';
import { AiRunner } from './engine/aiRunner';
import { AiLongRunner } from './engine/aiLongRunner';
import { AI_LONG_STRATEGY, AI_STRATEGY, FIBO_QM_STRATEGY } from './strategies';
import { listEnabledInstrumentIds } from './db/instrumentRepository';
import { INSTRUMENTS, findInstrument, type Instrument } from './instruments/catalog';
import { createApp } from './server';

async function main() {
  const userId = await getOrCreateDefaultUser();
  let hub: { broadcast: (msg: unknown) => void; broadcastFor: (symbol: string, msg: unknown) => void } | null = null;

  // The super admin used to only observe, so it holds no row for a position that opened before it could trade:
  // give it one for the restored position (idempotent per signal and account, a closed one is never reopened).
  const joinSuperAdmins = async (trade: TradeDTO | undefined) => {
    if (!trade) return;
    // Fibo QM after TP1: a newcomer never held the half that was closed there.
    if (trade.strategy === FIBO_QM_STRATEGY && trade.targetsHit > 0) return;
    const accountIds = await listRecipientIds(trade.strategy); // only accounts that switched this strategy ON
    if (accountIds.length === 0) return;
    await createTradesForSignal(
      {
        userId,
        symbol: trade.symbol,
        strategy: trade.strategy,
        timeframe: trade.timeframe,
        sessionId: trade.sessionId,
        direction: trade.direction,
        rangeStart: trade.rangeStart,
        rangeEnd: trade.rangeEnd,
        highDemand: trade.highDemand,
        lowDemand: trade.lowDemand,
        rangePoints: trade.rangePoints,
        upperLevel: trade.upperLevel,
        lowerLevel: trade.lowerLevel,
        movementStartTime: trade.movementStartTime,
        movementStartPrice: trade.movementStartPrice,
        confirmationTime: trade.confirmationTime,
        entryPrice: trade.entryPrice,
        stopLoss: trade.stopLoss,
        signalId: trade.signalId,
        longTerm:
          trade.takeProfit1 !== null && trade.takeProfit2 !== null && trade.takeProfit3 !== null && trade.dailySpeed !== null && trade.breakevenStep !== null
            ? {
                dailySpeed: trade.dailySpeed,
                breakevenStep: trade.breakevenStep,
                initialStopLoss: trade.initialStopLoss ?? trade.stopLoss,
                takeProfit1: trade.takeProfit1,
                takeProfit2: trade.takeProfit2,
                takeProfit3: trade.takeProfit3,
                stage: trade.stage,
                targetsHit: trade.targetsHit,
              }
            : undefined,
      },
      accountIds,
    );
  };
  const registry = new MarketRegistry({
    userId,
    // Every runner message also tells the channels' setup-progress notices how far a setup has got.
    hub: () => (hub ? { broadcast: (msg) => hub?.broadcast(msg), broadcastFor: (symbol, msg) => { observeProgress(msg); hub?.broadcastFor(symbol, msg); } } : null),
    afterStart: async (market: Market) => {
      for (const trade of market.restored) await joinSuperAdmins(trade);
    },
  });

  if (env.superAdminEmail) {
    const password = env.superAdminPassword;
    const outcome = await ensureSuperAdmin(env.superAdminEmail, async () => {
      if (!password) throw new Error('SUPERADMIN_PASSWORD is required to create the super admin account');
      return hashPassword(password);
    });
    console.log(`[troyka] Super admin ${env.superAdminEmail}: ${outcome}`);
  }

  await seedRobots().catch((err) => console.error('[robots] Upload of the bundled robots failed:', err));

  // The main instrument (gold) is the one the AI modules, the news briefing and the calendar are built for.
  const mainInstrument: Instrument = findInstrument(env.instrument) ?? { id: env.instrument, name: env.instrument, kind: 'metal', pointSize: 1, decimals: 2, alwaysOpen: false, ruleUnit: 1 };
  const main = await registry.ensure(mainInstrument);

  const aiRunner = new AiRunner(
    { userId, symbol: env.instrument, strategy: AI_STRATEGY, timeframe: '5m' },
    { m5: () => main.runner.candleStore.getCandles(), h1: () => main.longTermRunner.candleStore.getCandles(), daily: () => main.longTermRunner.getDailyCandles() },
    () => hub?.broadcast({ type: 'trades-changed' }),
  );

  const aiLongRunner = new AiLongRunner(
    { userId, symbol: env.instrument, strategy: AI_LONG_STRATEGY, timeframe: '4h' },
    { m5: () => main.runner.candleStore.getCandles(), h1: () => main.longTermRunner.candleStore.getCandles() },
    () => hub?.broadcast({ type: 'trades-changed' }),
  );
  registry.onTick(env.instrument, (price, time) => {
    void aiRunner.tick(price, time);
    void aiLongRunner.tick(price, time);
  });

  await loadAiConfig();
  startCalendar();
  startNews();
  await syncChannelSwitches().catch((err) => console.error('[signals] switch sync failed:', err));
  startSignalPublisher();
  void registerBotWebhook();
  await loadBriefing();
  await loadTelegram();
  startTelegramNotifier();
  await aiRunner.loadFromDb();
  // The long-term module needs H4/daily history; if Deriv is unreachable it starts empty and loads on the first review.
  await aiLongRunner.loadData().catch((err) => console.error('[ai-long] Initial data load failed:', err));
  await aiLongRunner.loadFromDb();

  const openAi = (await getOpenTrades(env.instrument, undefined, AI_STRATEGY)).filter((t) => t.accountId !== null)[0];
  if (openAi) {
    console.log(`[troyka] Restoring open AI ${openAi.direction} trade from ${new Date(openAi.confirmationTime).toISOString()}`);
    aiRunner.hydrateFromOpenTrade(openAi);
    await joinSuperAdmins(openAi);
  }

  /** Writes the news briefing from the current headlines, calendar and a short market snapshot. */
  const writeBriefing = () => {
    const price = aiRunner.getStatus().price;
    const snapshot =
      price === null
        ? 'Market snapshot: no live price.'
        : `Market snapshot (price ${price.toFixed(2)}):
${formatContext(computeContext({ price, now: Date.now(), m5: main.runner.candleStore.getCandles(), h1: main.longTermRunner.candleStore.getCandles(), daily: main.longTermRunner.getDailyCandles() }))}`;
    return refreshBriefing(snapshot, env.instrument, price);
  };

  const app = createApp(registry, aiRunner, aiLongRunner, writeBriefing);
  hub = app.hub;

  app.httpServer.listen(env.port, () => {
    console.log(`[troyka] Backend listening on http://localhost:${env.port}`);
  });

  // While an AI module is on, keep the briefing fresh: every few hours and right after a high-impact USD release.
  const briefingTick = async () => {
    if (!aiRunner.isEnabled() && !aiLongRunner.isEnabled()) return;
    const now = Date.now();
    if (briefingAgeMs(now) > BRIEFING_MAX_AGE_MS || releasedSince(now)) await writeBriefing().catch((err) => console.error('[briefing] Refresh failed:', err instanceof Error ? err.message : err));
  };
  setTimeout(() => void briefingTick(), 45_000).unref();
  setInterval(() => void briefingTick(), 5 * 60_000).unref();

  // The other pairs the super admin switched on start in the background: a slow or failing one never holds gold back.
  for (const id of await listEnabledInstrumentIds()) {
    const instrument = INSTRUMENTS.find((x) => x.id === id);
    if (!instrument || id === env.instrument) continue;
    registry.ensure(instrument).catch((err) => console.error(`[${instrument.name}] Failed to start:`, err instanceof Error ? err.message : err));
  }
}

// Last-resort net: a stray rejection is logged, it must not take the live engine down with it.
process.on('unhandledRejection', (reason) => {
  console.error('[troyka] Unhandled promise rejection:', reason);
});

main().catch((err) => {
  console.error('[troyka] Fatal startup error:', err);
  process.exit(1);
});
