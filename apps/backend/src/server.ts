import { publicResults } from './db/publicResultsRepository';
import { tradeWindow } from './marketdata/tradeWindow';
import { entryReasons } from './marketdata/entryReasons';
import { fetchCandles } from './marketdata/derivClient';
import { marketState } from './ai/marketHours';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { env } from './env';
import type { MarketRegistry } from './engine/markets';
import type { EngineRunner } from './engine/runner';
import type { LongTermRunner } from './engine/longTermRunner';
import type { FiboQmRunner } from './engine/fiboQmRunner';
import type { SrZoneRunner } from './engine/srZoneRunner';
import type { TrendFiboRunner } from './engine/trendFiboRunner';
import type { KunlikBiasRunner } from './engine/kunlikBiasRunner';
import type { SnrRunner } from './engine/snrRunner';
import type { MonthMidRunner } from './engine/monthMidRunner';
import type { BankSweepRunner } from './engine/bankSweepRunner';
import type { BratGridRunner } from './engine/bratGridRunner';
import type { Troika30Runner } from './engine/troika30Runner';
import type { SnrStrategyRunner } from './engine/snrStrategyRunner';
import type { TrFiboRunner } from './engine/trFiboRunner';
import type { ZonaTroykaRunner } from './engine/zonaTroykaRunner';
import type { ZonaShamRunner } from './engine/zonaShamRunner';
import { FIBO_QM_REPLAY_MAX_DAYS, FiboQmReplayError, replayFiboQm } from './engine/fiboQmReplay';
import type { AiRunner } from './engine/aiRunner';
import type { AiLongRunner } from './engine/aiLongRunner';
import { parseAuthorInput } from './db/authorValidation';
import { parseBannerInput } from './db/bannerValidation';
import { listEnabledInstrumentIds, setInstrumentEnabled } from './db/instrumentRepository';
import { INSTRUMENTS, findInstrument } from './instruments/catalog';
import { createBanner, deleteBanner, listAllBanners, listVisibleBanners, reorderBanners, updateBanner, type BannerInput } from './db/bannerRepository';
import { createAuthor, deleteAuthor, listAuthors, readAssignments, saveAssignments, updateAuthor, type Assignments, type AuthorInput } from './db/authorRepository';
import { listPlansPage } from './db/aiLongRepository';
import { askClaude } from './ai/claudeClient';
import { briefingState, type Briefing } from './ai/briefing';
import { articleImage, getHeadlines, getPageHeadlines, newsStatus } from './marketdata/news';
import { eventsAround, worldEventsAround } from './marketdata/calendar';
import { classifyHeadline, eventPairs } from './marketdata/newsClassify';
import { clearTelegramToken, describeTelegram, listChats, saveTelegram, sendBriefingNow, sendHeadlinesNow, sendTest } from './notify/telegram';
import { clearAiKey, describeAiConfig, getAiConfig, saveAiConfig, validateBaseUrl } from './ai/aiConfig';
import { aiStatsInRange, listAiAnalysesPage } from './db/aiRepository';
import { AI_LONG_STRATEGY, AI_STRATEGY, BANK_SWEEP_STRATEGY, BIAS_SNR_STRATEGY, FIBO_QM_STRATEGY, KUNLIK_BIAS_STRATEGY, LONG_TERM_STRATEGY, MONTH_MID_STRATEGY, SNR_KVAZIMODO_STRATEGY, parseStrategies, parseStrategy, SR_ZONE_STRATEGY, TREND_FIBO_STRATEGY, TR_FIBO_STRATEGY, ZONA_SHAM_STRATEGY, ZONA_TROYKA_STRATEGY, HOURLY_TROIKA_STRATEGY, BRAT_30_STRATEGY, TROYKA_30_STRATEGY, SNR_COURSE_STRATEGY } from './strategies';
import { getAllClosedTrades, getClosedTradesInRange, getOpenTrades, getTradeById, listTrades, type TradeDTO, type TradeFilters } from './db/tradeRepository';
import { computeByDayOfWeek, computeByDirection, computePnlCurve, computeStopLossStats, computeSummary } from './stats/computeStats';
import { Hub } from './ws/hub';
import { hashPassword, verifyPassword } from './auth/password';
import { AttemptLimiter } from './auth/rateLimit';
import { CHART_TIMEFRAMES, chartCandles } from './marketdata/candleCache';
import { authenticate, clearSessionCookie, readCookie, requireAuth, SESSION_COOKIE, setSessionCookie } from './auth/session';
import { TERMS_VERSION } from './terms';
import { botUsername, handleBotUpdate, webhookSecret } from './notify/miniAppBot';
import { startBotLogin, takeBotLogin } from './access/botLogin';
import { forgetMembership, gateStatus, landingChannel, mayUseApp, requireSubscription } from './access/gate';
import { miniAppActive } from './notify/miniAppSwitch';
import { findPicture, PICTURE_PATH } from './signals/slideshow';
import { closingForChannels } from './signals/mirrorClose';
import { validateInitData, type TelegramUser } from './auth/telegramInitData';
import { checkPassword, normalizeLogin, normalizePhone, validateRegistration } from './auth/validation';
import {
  createAccount,
  acceptTerms,
  createTelegramAccount,
  findAccountByTelegramId,
  linkTelegram,
  updateTelegramUsername,
  createResetRequest,
  changeOwnPassword,
  createSession,
  deleteSession,
  findAccountByLogin,
  findAccountWithPasswordById,
  setAccountPaused,
  touchLastLogin,
  type AccountDTO,
} from './db/accountRepository';
import { createAdminRouter } from './admin/routes';
import { sendRobot } from './admin/robotRoutes';
import { findRobot, isRobotStrategy, listRobots } from './db/robotRepository';
import { activationKey, getActivationMap, setActivation } from './db/strategyActivationRepository';

function parseTradeFilters(query: Record<string, unknown>): TradeFilters {
  return {
    from: query.from ? Number(query.from) : undefined,
    to: query.to ? Number(query.to) : undefined,
    symbol: typeof query.symbol === 'string' ? query.symbol : undefined,
    direction: query.direction === 'BUY' || query.direction === 'SELL' ? query.direction : undefined,
    result:
      query.result === 'PROFIT' || query.result === 'STOP_LOSS' || query.result === 'MANUAL_CLOSE' ? query.result : undefined,
    status: query.status === 'OPEN' || query.status === 'CLOSED' || query.status === 'STOP_LOSS' ? query.status : undefined,
    strategy: parseStrategies(query.strategies, query.strategy) ?? undefined,
    closedOnly: query.closed === '1' ? true : undefined,
  };
}

function toCsv(rows: Array<Record<string, string | number | null>>): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const escape = (value: string | number | null) => {
    const str = value === null ? '' : String(value);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  return [headers.join(','), ...rows.map((row) => headers.map((h) => escape(row[h])).join(','))].join('\n');
}

/** Express 4 doesn't catch rejected promises — forward them to the error middleware instead of crashing. */
function route(handler: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

export function createApp(registry: MarketRegistry, aiRunner: AiRunner, aiLongRunner: AiLongRunner, writeBriefing: () => Promise<Briefing>) {
  const app = express();
  // Behind Caddy in production: trust the private-network proxy so req.ip is the real client.
  app.set('trust proxy', 'loopback, uniquelocal');
  // Local-only dev tool: accept the configured origin plus any localhost port, since Vite's
  // default 5173 is frequently taken by other projects and falls back to a random port.
  const LOCALHOST_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1):\d+$/;
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || origin === env.frontendOrigin || LOCALHOST_ORIGIN.test(origin)) callback(null, true);
        else callback(new Error(`Origin ${origin} not allowed`));
      },
      // The session cookie must travel with cross-port requests in local dev (5173 -> 4000).
      credentials: true,
    }),
  );
  // Banner images travel as data URLs (≤ ~600 KB), above express's 100 KB default; only this path gets the bigger limit.
  app.use('/api/banners', express.json({ limit: '1mb' }));
  // A hand-written Telegram post may carry a picture of up to 5 MB (base64 in the JSON).
  app.use('/api/admin/signals/posts', express.json({ limit: '8mb' }));
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, instrument: env.instrument, source: 'deriv-public' });
  });

  const loginLimiter = new AttemptLimiter(10, 15 * 60 * 1000);
  const registerLimiter = new AttemptLimiter(20, 60 * 60 * 1000);
  const forgotLimiter = new AttemptLimiter(5, 60 * 60 * 1000);

  app.post('/api/auth/register', route(async (req, res) => {
    if (registerLimiter.isBlocked(req.ip ?? '')) {
      res.status(429).json({ error: 'TOO_MANY_ATTEMPTS' });
      return;
    }
    const input = validateRegistration(req.body ?? {});
    if (!input.ok) {
      res.status(400).json({ error: input.error });
      return;
    }
    // Signing up means accepting the terms and the privacy policy.
    if (req.body?.acceptTerms !== true) {
      res.status(400).json({ error: 'TERMS_REQUIRED' });
      return;
    }
    registerLimiter.recordFailure(req.ip ?? ''); // counts every sign-up attempt per IP, not just failures
    const { password, ...rest } = input.value;
    const created = await createAccount({ ...rest, passwordHash: await hashPassword(password), termsVersion: TERMS_VERSION });
    if (!created.ok) {
      res.status(409).json({ error: created.error });
      return;
    }
    const session = await createSession(created.account.id);
    await touchLastLogin(created.account.id);
    setSessionCookie(res, session.token, session.expiresAt);
    res.status(201).json({ account: created.account });
  }));

  app.post('/api/auth/login', route(async (req, res) => {
    const login = normalizeLogin(req.body?.login ?? req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const key = `${req.ip}|${login}`;
    if (loginLimiter.isBlocked(key)) {
      res.status(429).json({ error: 'TOO_MANY_ATTEMPTS' });
      return;
    }
    const account = login ? await findAccountByLogin(login) : null;
    if (!account || !(await verifyPassword(password, account.passwordHash))) {
      loginLimiter.recordFailure(key);
      res.status(401).json({ error: 'INVALID_CREDENTIALS' });
      return;
    }
    loginLimiter.reset(key);
    const session = await createSession(account.id);
    await touchLastLogin(account.id);
    setSessionCookie(res, session.token, session.expiresAt);
    const { passwordHash: _hash, lastLoginAt: _last, createdAt: _created, ...dto } = account;
    res.json({ account: dto });
  }));

  /** Reads and validates the Mini App initData; answers the error itself and returns null when it can't be used. */
  const readTelegramUser = (req: Request, res: Response): TelegramUser | null => {
    if (!env.telegramBotToken) {
      res.status(503).json({ error: 'TELEGRAM_DISABLED' });
      return null;
    }
    const initData = req.body?.initData;
    if (typeof initData !== 'string' || initData.length === 0 || initData.length > 4096) {
      res.status(400).json({ error: 'INITDATA_INVALID' });
      return null;
    }
    const checked = validateInitData(initData, env.telegramBotToken);
    if (!checked.ok) {
      res.status(401).json({ error: checked.error });
      return null;
    }
    return checked.user;
  };

  /**
   * Mini App sign-in. A Telegram user we have not seen gets a normal USER account (the site already has open
   * sign-up, so this adds no new privilege); Telegram can never create or elevate a SUPERADMIN. Accounts that
   * already exist are connected through /api/auth/telegram/link instead of being guessed by name or phone.
   */
  app.get('/api/auth/telegram/status', route(async (_req, res) => {
    res.json({ active: await miniAppActive() });
  }));

  app.post('/api/auth/telegram', route(async (req, res) => {
    if (!(await miniAppActive())) {
      res.status(403).json({ error: 'MINIAPP_OFF' });
      return;
    }
    if (loginLimiter.isBlocked(`tg|${req.ip}`)) {
      res.status(429).json({ error: 'TOO_MANY_ATTEMPTS' });
      return;
    }
    const tg = readTelegramUser(req, res);
    if (!tg) {
      if (env.telegramBotToken) loginLimiter.recordFailure(`tg|${req.ip}`);
      return;
    }
    const telegramId = String(tg.id);
    let account = await findAccountByTelegramId(telegramId);
    if (!account) {
      const name = [tg.firstName, tg.lastName].filter(Boolean).join(' ').trim().slice(0, 60) || tg.username || 'Telegram';
      account = await createTelegramAccount({ telegramId, telegramUsername: tg.username, name });
    }
    const session = await createSession(account.id);
    await touchLastLogin(account.id);
    setSessionCookie(res, session.token, session.expiresAt);
    res.json({ account });
  }));

  const botLoginLimiter = new AttemptLimiter(30, 15 * 60 * 1000);

  /** Sign-in through the bot, step 1: a one-time request. For a signed-in account it connects Telegram instead. */
  app.post('/api/auth/bot/start', route(async (req, res) => {
    if (botLoginLimiter.isBlocked(req.ip ?? '')) return void res.status(429).json({ error: 'TOO_MANY_ATTEMPTS' });
    const username = await botUsername();
    if (!username) return void res.status(503).json({ error: 'TELEGRAM_DISABLED' });
    botLoginLimiter.recordFailure(req.ip ?? ''); // counts every request
    const me = await authenticate(req);
    const login = startBotLogin(me?.id ?? null);
    if (!login) return void res.status(429).json({ error: 'TOO_MANY_ATTEMPTS' });
    res.json({ url: `https://t.me/${username}?start=login_${login.code}`, pollToken: login.pollToken, digits: login.digits });
  }));

  /** Step 2: the browser asks until the person has pressed «confirm» in the bot. */
  app.post('/api/auth/bot/poll', route(async (req, res) => {
    const found = takeBotLogin(typeof req.body?.pollToken === 'string' ? req.body.pollToken : '');
    if (typeof found === 'string') return void res.json({ status: found });
    const person = found.person!;
    if (found.accountId) {
      // Connecting: only the very account that asked, still signed in.
      const me = await authenticate(req);
      if (!me || me.id !== found.accountId) return void res.json({ status: 'expired' });
      const taken = await findAccountByTelegramId(person.telegramId);
      if ((taken && taken.id !== me.id) || (!taken && (await linkTelegram(me.id, person.telegramId, person.username)) === 'TELEGRAM_TAKEN')) {
        return void res.json({ status: 'taken' });
      }
      forgetMembership(person.telegramId);
      return void res.json({ status: 'ok', account: me });
    }
    const account = (await findAccountByTelegramId(person.telegramId)) ?? (await createTelegramAccount({ telegramId: person.telegramId, telegramUsername: person.username, name: person.name }));
    const session = await createSession(account.id);
    await touchLastLogin(account.id);
    setSessionCookie(res, session.token, session.expiresAt);
    res.json({ status: 'ok', account });
  }));

  /** What a client still has to do before the app opens. `POST` asks Telegram anew («I have subscribed»). */
  app.get('/api/auth/gate', requireAuth, route(async (_req, res) => {
    res.json(await gateStatus(accountOf(res)));
  }));
  app.post('/api/auth/gate/check', requireAuth, route(async (_req, res) => {
    res.json(await gateStatus(accountOf(res), true));
  }));

  /** For the front page: the channel to subscribe to and whether it is required. Open to everyone. */
  app.get('/api/auth/landing', route(async (_req, res) => {
    res.json(await landingChannel());
  }));

  /** The scoreboard of the front page: aggregates only, no accounts and no single trades. Open to everyone. */
  app.get('/api/public/results', route(async (_req, res) => {
    res.json(await publicResults());
  }));

  /** The pictures of a slideshow post, for Telegram to fetch. Open: the name is random and lives a few minutes. */
  app.get(`${PICTURE_PATH}/:name`, (req, res) => {
    const png = findPicture(String(req.params.name));
    if (!png) return void res.status(404).end();
    res.type('png').send(png);
  });

  /** The bot's webhook: Telegram calls it with a secret header; the answer is always 200 so Telegram never retries. */
  app.post('/api/telegram/webhook', route(async (req, res) => {
    if (!env.telegramBotToken || req.get('x-telegram-bot-api-secret-token') !== webhookSecret()) return void res.status(403).json({ error: 'FORBIDDEN' });
    res.json({ ok: true });
    handleBotUpdate(req.body ?? {}).catch((err) => console.error('[telegram] bot update failed:', err instanceof Error ? err.message : err));
  }));

  /** A signed-in account connects its Telegram, so the Mini App opens straight into it. */
  app.post('/api/auth/telegram/link', requireAuth, route(async (req, res) => {
    const tg = readTelegramUser(req, res);
    if (!tg) return;
    const me = accountOf(res);
    const taken = await findAccountByTelegramId(String(tg.id));
    if (taken && taken.id !== me.id) {
      res.status(409).json({ error: 'TELEGRAM_TAKEN' });
      return;
    }
    if (taken) await updateTelegramUsername(me.id, tg.username);
    else if ((await linkTelegram(me.id, String(tg.id), tg.username)) === 'TELEGRAM_TAKEN') {
      res.status(409).json({ error: 'TELEGRAM_TAKEN' });
      return;
    }
    res.json({ ok: true });
  }));

  app.post('/api/auth/logout', route(async (req, res) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) await deleteSession(token);
    clearSessionCookie(res);
    res.json({ ok: true });
  }));

  /** Accounts that existed before the terms (and Telegram sign-ups) accept them here before using the app. */
  app.post('/api/auth/consent', requireAuth, route(async (req, res) => {
    if (req.body?.version !== TERMS_VERSION) return void res.status(400).json({ error: 'INVALID_REQUEST' });
    res.json({ account: await acceptTerms(accountOf(res).id, TERMS_VERSION) });
  }));

  app.get('/api/auth/me', route(async (req, res) => {
    const account = await authenticate(req);
    if (!account) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    res.json({ account });
  }));

  /** «Забыли пароль»: leaves the phone number for the super admin. Same answer whether or not it matches an account. */
  app.post('/api/auth/forgot', route(async (req, res) => {
    if (forgotLimiter.isBlocked(req.ip ?? '')) {
      res.status(429).json({ error: 'TOO_MANY_ATTEMPTS' });
      return;
    }
    const phone = normalizePhone(req.body?.phone);
    if (!phone) {
      res.status(400).json({ error: 'PHONE_INVALID' });
      return;
    }
    forgotLimiter.recordFailure(req.ip ?? '');
    await createResetRequest(phone);
    res.json({ ok: true });
  }));

  // Everything below needs a signed-in account.
  app.use('/api', requireAuth);
  app.use('/api', requireSubscription);
  app.use('/api/admin', createAdminRouter());

  const accountOf = (res: Response) => res.locals.account as AccountDTO;

  /** The instrument a request is about: `symbol` if it is running, else the main one. */
  const marketOf = (symbol: unknown) => registry.get(typeof symbol === 'string' ? symbol : env.instrument) ?? registry.get(env.instrument)!;

  const snapshot = (symbol?: string) => {
    const market = marketOf(symbol);
    return {
      symbol: market.instrument.id,
      instrument: market.instrument.id,
      output: market.runner.getLatest(),
      candles: market.runner.candleStore.getCandles(),
      longTerm: { output: market.longTermRunner.getLatest(), candles: market.longTermRunner.candleStore.getCandles() },
      fiboQm: { output: market.fiboQmRunner.getLatest(), candles: market.fiboQmRunner.candleStore.getCandles() },
      fiboQmVariants: Object.fromEntries(Object.entries(market.fiboQmVariants).map(([id, r]) => [id, { output: r.getLatest(), candles: r.candleStore.getCandles() }])),
      srZone: { output: market.srZoneRunner.getLatest(), candles: market.srZoneRunner.candleStore.getCandles() },
      zonaSham: { output: market.zonaShamRunner.getLatest(), candles: market.zonaShamRunner.candleStore.getCandles() },
      trendFibo: { output: market.trendFiboRunner.getLatest(), candles: market.trendFiboRunner.candleStore.getCandles() },
      kunlikBias: { output: market.kunlikBiasRunner.getLatest(), candles: market.kunlikBiasRunner.candleStore.getCandles() },
      snr: { output: market.snrRunner.getLatest(), candles: market.snrRunner.candleStore.getCandles() },
      biasSnr: { output: market.biasSnrRunner.getLatest(), candles: market.biasSnrRunner.candleStore.getCandles() },
      monthMid: { output: market.monthMidRunner.getLatest(), candles: market.monthMidRunner.chartCandles() },
      bankSweep: { output: market.bankSweepRunner.getLatest(), candles: market.bankSweepRunner.candleStore.getCandles() },
      bratGrid: { output: market.bratGridRunner.getLatest(), candles: market.bratGridRunner.candleStore.getCandles() },
      troika30: { output: market.troika30Runner.getLatest(), candles: market.troika30Runner.candleStore.getCandles() },
      snrStrategy: { output: market.snrStrategyRunner.getLatest(), candles: market.snrStrategyRunner.candleStore.getCandles() },
      trFibo: { output: market.trFiboRunner.getLatest(), candles: market.trFiboRunner.candleStore.getCandles() },
      zonaTroyka: { output: market.zonaTroykaRunner.getLatest(), candles: market.zonaTroykaRunner.candleStore.getCandles() },
      hourlyTroika: { output: market.hourlyTroikaRunner.getLatest(), candles: market.hourlyTroikaRunner.candleStore.getCandles() },
    };
  };

  app.get('/api/snapshot', (req, res) => {
    res.json(snapshot(typeof req.query.symbol === 'string' ? req.query.symbol : undefined));
  });

  /** Open or closed, judged by the price feed (crypto never closes); `reopensAt` is known for the weekend gap. */
  const marketStatus = (market: { instrument: { alwaysOpen: boolean }; lastTickAt: number | null }) =>
    market.instrument.alwaysOpen ? { open: true, reopensAt: null } : (({ open, reopensAt }) => ({ open, reopensAt }))(marketState(Date.now(), market.lastTickAt));

  /** One pair for the multi-chart wall: the engine output and the native candles of one strategy, nothing else. */
  app.get('/api/pair-view', route(async (req, res) => {
    const market = marketOf(req.query.symbol);
    const strategy = String(req.query.strategy ?? 'TROYKA');
    const runner = strategy === 'TROYKA_H1' ? market.longTermRunner : market.fiboQmVariants[strategy] ? market.fiboQmVariants[strategy] : strategy === 'FIBO_QM' ? market.fiboQmRunner : strategy === 'SR_ZONE' ? market.srZoneRunner : strategy === 'ZONA_SHAM' ? market.zonaShamRunner : strategy === 'TREND_FIBO' ? market.trendFiboRunner : strategy === 'KUNLIK_BIAS' ? market.kunlikBiasRunner : strategy === 'SNR_KVAZIMODO' ? market.snrRunner : strategy === 'BIAS_SNR' ? market.biasSnrRunner : strategy === 'MONTH_MID' ? market.monthMidRunner : strategy === 'BANK_SWEEP' ? market.bankSweepRunner : strategy === 'TR_FIBO' ? market.trFiboRunner : strategy === 'ZONA_TROYKA' ? market.zonaTroykaRunner : strategy === 'HOURLY_TROIKA' ? market.hourlyTroikaRunner : strategy === 'BRAT_30' ? market.bratGridRunner : strategy === 'TROYKA_30' ? market.troika30Runner : strategy === SNR_COURSE_STRATEGY ? market.snrStrategyRunner : market.runner;
    res.json({ symbol: market.instrument.id, output: runner.getLatest(), candles: runner === market.monthMidRunner ? market.monthMidRunner.chartCandles() : runner.candleStore.getCandles(), market: marketStatus(market) });
  }));

  /** Candles for viewing a strategy chart on another timeframe; signals never read these. */
  app.get('/api/candles', route(async (req, res) => {
    const tf = String(req.query.tf ?? '');
    if (!Object.hasOwn(CHART_TIMEFRAMES, tf)) return void res.status(400).json({ error: 'INVALID_TIMEFRAME' });
    const candles = await chartCandles(marketOf(req.query.symbol).instrument.id, tf).catch((err) => {
      console.error(`[chart] ${tf} candles failed:`, err instanceof Error ? err.message : err);
      return null;
    });
    if (!candles) return void res.status(502).json({ error: 'NO_DATA' });
    res.json(candles);
  }));

  /** «Закрыть позицию»: closes only the caller's own position — of the scalping or, with `strategy`, the long-term Troika. */
  app.post('/api/close-position', route(async (req, res) => {
    const strategy = req.body?.strategy;
    // The AI modules work on the main instrument only; the rule-based strategies run per instrument (`symbol`).
    const market = marketOf(req.body?.symbol);
    const target = market.fiboQmVariants[strategy] ? market.fiboQmVariants[strategy] : strategy === SNR_COURSE_STRATEGY ? market.snrStrategyRunner : strategy === TROYKA_30_STRATEGY ? market.troika30Runner : strategy === BRAT_30_STRATEGY ? market.bratGridRunner : strategy === HOURLY_TROIKA_STRATEGY ? market.hourlyTroikaRunner : strategy === ZONA_TROYKA_STRATEGY ? market.zonaTroykaRunner : strategy === TR_FIBO_STRATEGY ? market.trFiboRunner : strategy === BANK_SWEEP_STRATEGY ? market.bankSweepRunner : strategy === MONTH_MID_STRATEGY ? market.monthMidRunner : strategy === SNR_KVAZIMODO_STRATEGY ? market.snrRunner : strategy === BIAS_SNR_STRATEGY ? market.biasSnrRunner : strategy === KUNLIK_BIAS_STRATEGY ? market.kunlikBiasRunner : strategy === TREND_FIBO_STRATEGY ? market.trendFiboRunner : strategy === ZONA_SHAM_STRATEGY ? market.zonaShamRunner : strategy === SR_ZONE_STRATEGY ? market.srZoneRunner : strategy === FIBO_QM_STRATEGY ? market.fiboQmRunner : strategy === AI_LONG_STRATEGY ? aiLongRunner : strategy === AI_STRATEGY ? aiRunner : strategy === LONG_TERM_STRATEGY ? market.longTermRunner : market.runner;
    const price = target === aiRunner || target === aiLongRunner ? (target as AiRunner | AiLongRunner).getStatus().price : ((target as EngineRunner | LongTermRunner | FiboQmRunner | SrZoneRunner | ZonaShamRunner | TrendFiboRunner | KunlikBiasRunner | SnrRunner | MonthMidRunner | BankSweepRunner | BratGridRunner | Troika30Runner | SnrStrategyRunner | TrFiboRunner | ZonaTroykaRunner).getLatest()?.currentPrice ?? null);
    if (price === null) {
      res.status(409).json({ error: 'NO_DATA' });
      return;
    }
    const onlySignalId = typeof req.body?.signalId === 'string' ? req.body.signalId : undefined;
    // A single open position can be closed on its own; the multi-position runners take the signal id.
    const close = (accountId: string, signalId?: string) => (target as EngineRunner | LongTermRunner | MonthMidRunner).closePositionFor(accountId, price, Date.now(), signalId);
    const me = accountOf(res);
    const closed = me.role === 'SUPERADMIN' ? await closingForChannels(me.id, close, onlySignalId) : await close(me.id, onlySignalId);
    if (!closed) {
      res.status(409).json({ error: 'NO_POSITION' });
      return;
    }
    res.json(closed);
  }));

  /** AI strategy: visible to and controlled by the super admin only (checked here, not just hidden in the UI). */
  const requireSuperAdmin = (_req: Request, res: Response, next: NextFunction) => {
    if (accountOf(res).role !== 'SUPERADMIN') {
      res.status(403).json({ error: 'FORBIDDEN' });
      return;
    }
    next();
  };
  // ---- Strategy authors: everyone reads them, only the super admin edits ----
  app.get('/api/authors', route(async (_req, res) => {
    res.json({ authors: await listAuthors(), assignments: await readAssignments() });
  }));

  app.post('/api/authors', requireSuperAdmin, route(async (req, res) => {
    const input = parseAuthorInput(req.body, false);
    if (!input) return void res.status(400).json({ error: 'INVALID_AUTHOR' });
    res.status(201).json(await createAuthor(input as AuthorInput));
  }));
  app.put('/api/authors/assignments', requireSuperAdmin, route(async (req, res) => {
    res.json(await saveAssignments((req.body ?? {}) as Assignments));
  }));
  app.patch('/api/authors/:id', requireSuperAdmin, route(async (req, res) => {
    const input = parseAuthorInput(req.body, true);
    if (!input) return void res.status(400).json({ error: 'INVALID_AUTHOR' });
    const updated = await updateAuthor(String(req.params.id), input);
    if (!updated) return void res.status(404).json({ error: 'NOT_FOUND' });
    res.json(updated);
  }));
  app.delete('/api/authors/:id', requireSuperAdmin, route(async (req, res) => {
    if (!(await deleteAuthor(String(req.params.id)))) return void res.status(404).json({ error: 'NOT_FOUND' });
    res.json({ ok: true });
  }));

  /** The market list for the Mini App home: every running pair with its price, 24h change, a small H1 line and open/closed. */
  app.get('/api/watchlist', route(async (_req, res) => {
    const enabled = new Set(await listEnabledInstrumentIds());
    const rows = registry.symbols().filter((id) => enabled.has(id)).map((id) => {
      const market = registry.get(id)!;
      const closes = market.longTermRunner.candleStore.getCandles().map((c) => c.close);
      const price = market.runner.getLatest()?.currentPrice ?? closes.at(-1) ?? null;
      const spark = closes.slice(-48);
      const base = closes.length > 24 ? closes[closes.length - 25] : closes[0];
      const changePct = price !== null && base ? ((price - base) / base) * 100 : null;
      return { symbol: id, name: market.instrument.name, decimals: market.instrument.decimals, price, changePct, spark, market: marketStatus(market) };
    });
    res.json({ items: rows });
  }));

  // ---- Instruments (pairs): everyone sees the switched-on ones, only the super admin sees and switches the rest ----
  app.get('/api/instruments', route(async (_req, res) => {
    const enabled = new Set(await listEnabledInstrumentIds());
    const isAdmin = accountOf(res).role === 'SUPERADMIN';
    const list = INSTRUMENTS.filter((x) => isAdmin || enabled.has(x.id)).map((x) => ({
      ...x,
      enabled: enabled.has(x.id),
      /** Whether the trading engine runs on it now. */
      live: registry.get(x.id) !== undefined,
      main: x.id === env.instrument,
    }));
    res.json({ instruments: list });
  }));
  app.put('/api/instruments/:id/enabled', requireSuperAdmin, route(async (req, res) => {
    const id = String(req.params.id);
    if (!findInstrument(id)) return void res.status(404).json({ error: 'NOT_FOUND' });
    if (typeof req.body?.enabled !== 'boolean') return void res.status(400).json({ error: 'INVALID_REQUEST' });
    if (id === env.instrument && !req.body.enabled) return void res.status(400).json({ error: 'INSTRUMENT_REQUIRED' });
    if (req.body.enabled) {
      // Start the engines first: a pair that Deriv cannot serve must not end up «enabled» without running.
      try {
        await registry.ensure(findInstrument(id)!);
      } catch (err) {
        console.error(`[${id}] Failed to start:`, err instanceof Error ? err.message : err);
        return void res.status(502).json({ error: 'NO_DATA' });
      }
      await setInstrumentEnabled(id, true);
    } else {
      // A running market owns positions people hold: it may only be stopped when nobody holds one.
      if ((await registry.openPositionCount(id)) > 0) return void res.status(409).json({ error: 'INSTRUMENT_HAS_OPEN_TRADES' });
      await setInstrumentEnabled(id, false);
      registry.stop(id);
    }
    res.json({ ok: true });
  }));

  // ---- Home page banners: everyone reads the active ones, only the super admin manages them ----
  app.get('/api/banners', route(async (_req, res) => {
    res.json({ banners: await listVisibleBanners() });
  }));
  app.get('/api/banners/all', requireSuperAdmin, route(async (_req, res) => {
    res.json({ banners: await listAllBanners() });
  }));
  app.post('/api/banners', requireSuperAdmin, route(async (req, res) => {
    const input = parseBannerInput(req.body, false);
    if (!input) return void res.status(400).json({ error: 'INVALID_BANNER' });
    res.status(201).json(await createBanner(input as BannerInput));
  }));
  app.put('/api/banners/order', requireSuperAdmin, route(async (req, res) => {
    const ids = (req.body as { ids?: unknown } | undefined)?.ids;
    if (!Array.isArray(ids) || ids.length > 200 || !ids.every((x) => typeof x === 'string')) return void res.status(400).json({ error: 'INVALID_ORDER' });
    await reorderBanners(ids as string[]);
    res.json({ banners: await listAllBanners() });
  }));
  app.patch('/api/banners/:id', requireSuperAdmin, route(async (req, res) => {
    const input = parseBannerInput(req.body, true);
    if (!input) return void res.status(400).json({ error: 'INVALID_BANNER' });
    const updated = await updateBanner(String(req.params.id), input);
    if (!updated) return void res.status(404).json({ error: 'NOT_FOUND' });
    res.json(updated);
  }));
  app.delete('/api/banners/:id', requireSuperAdmin, route(async (req, res) => {
    if (!(await deleteBanner(String(req.params.id)))) return void res.status(404).json({ error: 'NOT_FOUND' });
    res.json({ ok: true });
  }));

  const aiStatus = (res: Response) => res.json(aiRunner.getStatus());
  app.get('/api/ai/status', requireSuperAdmin, (_req, res) => aiStatus(res));
  /** Stored answers of the AI (rejected ones too), newest first: `?page=1&pageSize=10&decision=BUY|SELL|SKIP` → `{ items, total }`. */
  app.get('/api/ai/analyses', requireSuperAdmin, route(async (req, res) => {
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10));
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const decision = req.query.decision === 'BUY' || req.query.decision === 'SELL' || req.query.decision === 'SKIP' ? req.query.decision : undefined;
    res.json(await listAiAnalysesPage(page, pageSize, decision));
  }));
  app.get('/api/ai/stats', requireSuperAdmin, route(async (req, res) => {
    res.json(await aiStatsInRange(Number(req.query.from), Number(req.query.to)));
  }));
  /** AI endpoint settings. The key itself is write-only: GET returns a mask, an empty key on PUT keeps the stored one. */
  app.get('/api/ai/config', requireSuperAdmin, (_req, res) => res.json(describeAiConfig()));
  app.put('/api/ai/config', requireSuperAdmin, route(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
    const baseUrl = str(body.baseUrl);
    if (baseUrl !== undefined && baseUrl.trim() !== '' && !validateBaseUrl(baseUrl)) {
      res.status(400).json({ error: 'AI_URL_INVALID' });
      return;
    }
    const model = str(body.model);
    if (model !== undefined && (model.trim() === '' || model.length > 100)) {
      res.status(400).json({ error: 'AI_MODEL_INVALID' });
      return;
    }
    await saveAiConfig({
      apiKey: str(body.apiKey),
      baseUrl,
      model,
      authStyle: body.authStyle === 'bearer' || body.authStyle === 'x-api-key' ? body.authStyle : undefined,
      protocol: body.protocol === 'openai' || body.protocol === 'anthropic' ? body.protocol : undefined,
    });
    if (!getAiConfig().apiKey) {
      if (aiRunner.isEnabled()) aiRunner.setEnabled(false);
      if (aiLongRunner.isEnabled()) aiLongRunner.setEnabled(false);
    }
    res.json(describeAiConfig());
  }));
  app.delete('/api/ai/config/key', requireSuperAdmin, route(async (_req, res) => {
    await clearAiKey();
    if (aiRunner.isEnabled()) aiRunner.setEnabled(false);
    if (aiLongRunner.isEnabled()) aiLongRunner.setEnabled(false);
    res.json(describeAiConfig());
  }));
  /** One tiny request with the saved settings: tells the super admin whether the key/endpoint/model work. */
  app.post('/api/ai/test', requireSuperAdmin, route(async (_req, res) => {
    const started = Date.now();
    try {
      const reply = await askClaude('Reply with the single word: ok', 'ping', 16);
      res.json({ ok: true, ms: Date.now() - started, reply: reply.text.slice(0, 80), inputTokens: reply.usage.inputTokens, outputTokens: reply.usage.outputTokens });
    } catch (err) {
      res.json({ ok: false, ms: Date.now() - started, error: err instanceof Error ? err.message.slice(0, 300) : 'request failed' });
    }
  }));
  /** News briefing shared by both AI strategies. */
  const briefingPayload = () => ({ ...briefingState(), news: newsStatus(), headlines: getHeadlines(Date.now(), 24, 30), events: eventsAround(Date.now(), 3, 48) });
  app.get('/api/ai/briefing', requireSuperAdmin, (_req, res) => res.json(briefingPayload()));
  app.post('/api/ai/briefing/refresh', requireSuperAdmin, route(async (_req, res) => {
    try {
      await writeBriefing();
    } catch (err) {
      res.status(409).json({ error: 'BRIEFING_FAILED', detail: err instanceof Error ? err.message.slice(0, 300) : undefined });
      return;
    }
    res.json(briefingPayload());
  }));

  // Home page carousel: the strong and medium headlines of the last day, for every signed-in user (read-only, no personal data).
  app.get('/api/news/feed', route(async (_req, res) => {
    const now = Date.now();
    const items = getPageHeadlines(now, 200)
      .filter((h) => now - h.time <= 24 * 3_600_000)
      .map((h) => ({ ...h, ...classifyHeadline(h.title) }))
      .filter((h) => h.level === 'high' || h.level === 'medium')
      // The strong ones first, then by time; pictures are a plus, not a requirement.
      .sort((a, b) => Number(b.level === 'high') - Number(a.level === 'high') || b.time - a.time)
      .slice(0, 12);
    // Feeds without a picture: take the og:image of the article page (cached, parallel, short timeout).
    await Promise.all(items.map(async (h) => {
      if (!h.image && h.link) h.image = await articleImage(h.link);
    }));
    res.json({ items });
  }));

  // --- News page and Telegram (super admin only) ---
  app.get('/api/news', requireSuperAdmin, (_req, res) => {
    const now = Date.now();
    res.json({
      ...briefingState(),
      news: newsStatus(),
      headlines: getPageHeadlines(now, 200).map((h) => ({ ...h, ...classifyHeadline(h.title) })),
      events: worldEventsAround(now, 48, 120).map((e) => ({ ...e, pairs: eventPairs(e.country) })),
    });
  });
  app.get('/api/news/telegram', requireSuperAdmin, (_req, res) => res.json(describeTelegram()));
  app.put('/api/news/telegram', requireSuperAdmin, route(async (req, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const chatId = typeof b.chatId === 'string' ? b.chatId.trim() : undefined;
    if (chatId !== undefined && chatId !== '' && !/^-?\d{5,20}$|^@[A-Za-z0-9_]{4,}$/.test(chatId)) {
      res.status(400).json({ error: 'TELEGRAM_CHAT_INVALID' });
      return;
    }
    const token = typeof b.token === 'string' ? b.token.trim() : undefined;
    if (token && !/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) {
      res.status(400).json({ error: 'TELEGRAM_TOKEN_INVALID' });
      return;
    }
    const o = (b.options ?? {}) as Record<string, unknown>;
    await saveTelegram({
      token,
      chatId,
      enabled: typeof b.enabled === 'boolean' ? b.enabled : undefined,
      options: {
        ...(typeof o.briefing === 'boolean' ? { briefing: o.briefing } : {}),
        ...(typeof o.events === 'boolean' ? { events: o.events } : {}),
        ...(typeof o.headlines === 'boolean' ? { headlines: o.headlines } : {}),
      },
    });
    res.json(describeTelegram());
  }));
  app.delete('/api/news/telegram/token', requireSuperAdmin, route(async (_req, res) => {
    await clearTelegramToken();
    res.json(describeTelegram());
  }));
  const telegramAction = (action: () => Promise<unknown>) => route(async (_req, res) => {
    try {
      await action();
      res.json({ ok: true, ...describeTelegram() });
    } catch (err) {
      res.status(409).json({ error: 'TELEGRAM_FAILED', detail: err instanceof Error ? err.message.slice(0, 300) : undefined });
    }
  });
  app.post('/api/news/telegram/test', requireSuperAdmin, telegramAction(sendTest));
  app.post('/api/news/telegram/send-briefing', requireSuperAdmin, telegramAction(sendBriefingNow));
  app.post('/api/news/telegram/send-headlines', requireSuperAdmin, telegramAction(sendHeadlinesNow));
  /** Chats the bot can see, so the group can be picked without knowing its numeric id. */
  app.get('/api/news/telegram/chats', requireSuperAdmin, route(async (_req, res) => {
    try {
      res.json({ chats: await listChats() });
    } catch (err) {
      res.status(409).json({ error: 'TELEGRAM_FAILED', detail: err instanceof Error ? err.message.slice(0, 300) : undefined });
    }
  }));

  // --- long-term AI module (separate from the scalping AI above) ---
  const aiLongStatus = (res: Response) => res.json(aiLongRunner.getStatus());
  app.get('/api/ai-long/status', requireSuperAdmin, (_req, res) => aiLongStatus(res));
  app.get('/api/ai-long/plans', requireSuperAdmin, route(async (req, res) => {
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 10));
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    res.json(await listPlansPage(page, pageSize));
  }));
  app.get('/api/ai-long/analyses', requireSuperAdmin, route(async (req, res) => {
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 10));
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    res.json(await listAiAnalysesPage(page, pageSize, undefined, AI_LONG_STRATEGY));
  }));
  app.post('/api/ai-long/enable', requireSuperAdmin, (_req, res) => {
    try {
      aiLongRunner.setEnabled(true);
    } catch {
      res.status(409).json({ error: 'AI_NOT_CONFIGURED' });
      return;
    }
    aiLongStatus(res);
  });
  app.post('/api/ai-long/disable', requireSuperAdmin, (_req, res) => {
    aiLongRunner.setEnabled(false);
    aiLongStatus(res);
  });
  /** «Проверить сейчас»: asks the model without waiting for the next 4-hour close. */
  app.post('/api/ai-long/analyze-now', requireSuperAdmin, route(async (_req, res) => {
    if (!aiLongRunner.isEnabled()) {
      res.status(409).json({ error: 'AI_LONG_OFF' });
      return;
    }
    void aiLongRunner.analyzeNow();
    aiLongStatus(res);
  }));
  app.post('/api/ai-long/cancel-plan', requireSuperAdmin, route(async (_req, res) => {
    if (!(await aiLongRunner.cancelPending())) {
      res.status(409).json({ error: 'NO_PENDING_PLAN' });
      return;
    }
    aiLongStatus(res);
  }));

  app.post('/api/ai/enable', requireSuperAdmin, (_req, res) => {
    try {
      aiRunner.setEnabled(true);
    } catch {
      res.status(409).json({ error: 'AI_NOT_CONFIGURED' });
      return;
    }
    aiStatus(res);
  });
  app.post('/api/ai/disable', requireSuperAdmin, (_req, res) => {
    aiRunner.setEnabled(false);
    aiStatus(res);
  });
  app.post('/api/ai/close-position', requireSuperAdmin, route(async (_req, res) => {
    const price = aiRunner.getStatus().price;
    if (price === null) {
      res.status(409).json({ error: 'NO_DATA' });
      return;
    }
    const closed = await closingForChannels(accountOf(res).id, (accountId) => aiRunner.closePositionFor(accountId, price, Date.now()));
    if (!closed) {
      res.status(409).json({ error: 'NO_POSITION' });
      return;
    }
    res.json(closed);
  }));

  /** «Остановить / Продолжить анализ» — per account: a paused account gets no new positions. */
  app.post('/api/me/pause', route(async (_req, res) => {
    res.json({ account: await setAccountPaused(accountOf(res).id, true) });
  }));

  app.post('/api/me/resume', route(async (_req, res) => {
    res.json({ account: await setAccountPaused(accountOf(res).id, false) });
  }));

  /** Change your own password: requires the current one; other browsers are signed out, this one stays. */
  app.post('/api/me/password', route(async (req, res) => {
    const account = accountOf(res);
    const key = `password|${account.id}`;
    if (loginLimiter.isBlocked(key)) {
      res.status(429).json({ error: 'TOO_MANY_ATTEMPTS' });
      return;
    }
    const next = checkPassword(req.body?.newPassword);
    if (!next.ok) {
      res.status(400).json({ error: next.error });
      return;
    }
    const stored = await findAccountWithPasswordById(account.id);
    const current = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    if (!stored || !(await verifyPassword(current, stored.passwordHash))) {
      loginLimiter.recordFailure(key);
      res.status(400).json({ error: 'WRONG_CURRENT_PASSWORD' });
      return;
    }
    loginLimiter.reset(key);
    await changeOwnPassword(account.id, await hashPassword(next.value), readCookie(req, SESSION_COOKIE));
    res.json({ ok: true });
  }));

  /** The robots users may download now: only the ones the super admin switched on. */
  app.get('/api/robots', route(async (_req, res) => {
    res.json({ robots: await listRobots(true) });
  }));

  app.get('/api/strategies/:id/robot', route(async (req, res) => {
    const id = String(req.params.id);
    const robot = isRobotStrategy(id) ? await findRobot(id) : null;
    if (!robot?.enabled) return void res.status(404).json({ error: 'NOT_FOUND' });
    sendRobot(res, robot);
  }));

  /** Per-account strategy switches. No row = OFF, so everyone starts with everything off. Turning one off stops NEW positions only. */
  app.get('/api/strategies/activation', route(async (_req, res) => {
    res.json({ activation: await getActivationMap(accountOf(res).id) });
  }));

  app.put('/api/strategies/:id/activation', route(async (req, res) => {
    const id = parseStrategy(req.params.id);
    const enabled = req.body?.enabled;
    if (!id || typeof enabled !== 'boolean') {
      res.status(400).json({ error: 'INVALID_REQUEST' });
      return;
    }
    // AI modules belong to the super admin only: checked here, not just hidden in the UI.
    if ((id === AI_STRATEGY || id === AI_LONG_STRATEGY) && accountOf(res).role !== 'SUPERADMIN') {
      res.status(403).json({ error: 'FORBIDDEN' });
      return;
    }
    // A pair other than the main one has its own switch (`symbol`); the AI modules trade gold only.
    const symbol = typeof req.body?.symbol === 'string' ? req.body.symbol : undefined;
    if (symbol !== undefined && (!INSTRUMENTS.some((x) => x.id === symbol) || ((id === AI_STRATEGY || id === AI_LONG_STRATEGY) && symbol !== env.instrument))) {
      res.status(400).json({ error: 'INVALID_REQUEST' });
      return;
    }
    await setActivation(accountOf(res).id, activationKey(id, symbol), enabled);
    res.json({ activation: await getActivationMap(accountOf(res).id) });
  }));

  /**
   * Super admin, for testing: switches Fibo QM on and plays it from a past date (`from`, ms) until now, writing this
   * account's trades as they would have happened. The live engine then continues from where the past ended.
   */
  app.post('/api/strategies/FIBO_QM/replay', requireSuperAdmin, route(async (req, res) => {
    const from = Number(req.body?.from);
    const now = Date.now();
    if (!Number.isFinite(from) || from >= now || now - from > FIBO_QM_REPLAY_MAX_DAYS * 86_400_000) {
      res.status(400).json({ error: 'INVALID_REQUEST' });
      return;
    }
    const symbol = typeof req.body?.symbol === 'string' ? req.body.symbol : env.instrument;
    const market = registry.get(symbol);
    if (!market) {
      res.status(400).json({ error: 'INVALID_REQUEST' });
      return;
    }
    const account = accountOf(res);
    await setActivation(account.id, activationKey(FIBO_QM_STRATEGY, symbol), true);
    try {
      const summary = await replayFiboQm(market.fiboQmRunner, market.fiboQmRunner.config, from, [account.id]);
      console.log(`[fibo-qm] Replay from ${new Date(from).toISOString()} for ${account.id}:`, summary);
      res.json({ summary, activation: await getActivationMap(account.id) });
    } catch (err) {
      if (err instanceof FiboQmReplayError) return void res.status(409).json({ error: err.code });
      throw err;
    }
  }));

  /** One trade with the candles around it, for its detail view. Own trades only (the super admin may open any). */
  app.get('/api/trades/:id/chart', route(async (req, res) => {
    const account = accountOf(res);
    const trade = await getTradeById(String(req.params.id));
    if (!trade || (trade.accountId !== account.id && account.role !== 'SUPERADMIN')) return void res.status(404).json({ error: 'NOT_FOUND' });
    const { granularity, count, endEpoch } = tradeWindow(trade.confirmationTime, trade.exitTime, trade.timeframe, Date.now());
    const candles = await fetchCandles(trade.symbol, granularity, count, endEpoch).catch((err) => {
      console.error('[trade-chart] candles failed:', err instanceof Error ? err.message : err);
      return null;
    });
    if (!candles) return void res.status(502).json({ error: 'NO_DATA' });
    res.json({ granularity, candles: candles.map((c) => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })) });
  }));

  /** Why it was opened: what the strategy saw at that moment. Same access rule as the chart. */
  app.get('/api/trades/:id/why', route(async (req, res) => {
    const account = accountOf(res);
    const trade = await getTradeById(String(req.params.id));
    if (!trade || (trade.accountId !== account.id && account.role !== 'SUPERADMIN')) return void res.status(404).json({ error: 'NOT_FOUND' });
    const reasons = await entryReasons(trade).catch((err) => {
      console.error('[trade-why] failed:', err instanceof Error ? err.message : err);
      return null;
    });
    if (!reasons) return void res.status(502).json({ error: 'NO_DATA' });
    res.json(reasons);
  }));

  app.get('/api/trades/open', route(async (req, res) => {
    // Without `symbol`: the open positions on every pair (the journal); with it: that pair only.
    res.json(await getOpenTrades(typeof req.query.symbol === 'string' ? req.query.symbol : undefined, accountOf(res).id, parseStrategy(req.query.strategy)));
  }));

  app.get('/api/trades', route(async (req, res) => {
    res.json(await listTrades({ ...parseTradeFilters(req.query as Record<string, unknown>), accountId: accountOf(res).id }));
  }));

  app.get('/api/trades/export.csv', route(async (req, res) => {
    const trades = await listTrades({ ...parseTradeFilters(req.query as Record<string, unknown>), accountId: accountOf(res).id });
    const csv = toCsv(
      trades.map((t) => ({
        Date: new Date(t.createdAt).toISOString().slice(0, 10),
        Time: new Date(t.createdAt).toISOString().slice(11, 19),
        Symbol: t.symbol,
        Direction: t.direction,
        Entry: t.entryPrice,
        Exit: t.exitPrice,
        StopLoss: t.stopLoss,
        PnL: t.pnlPoints,
        Result: t.result,
        Strategy: t.strategy,
        RangeStart: new Date(t.rangeStart).toISOString(),
        RangeEnd: new Date(t.rangeEnd).toISOString(),
      })),
    );
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="trade-history.csv"');
    res.send(csv);
  }));

  /** `strategies` (comma list) or legacy `strategy`; an invalid list answers 400. */
  const strategiesOf = (req: Request, res: Response): { ok: true; value: string[] | undefined } | { ok: false } => {
    const value = parseStrategies(req.query.strategies, req.query.strategy);
    if (value === null) {
      res.status(400).json({ error: 'INVALID_STRATEGIES' });
      return { ok: false };
    }
    return { ok: true, value };
  };

  /** Finite from <= to, else 400. */
  const rangeOf = (req: Request, res: Response): { from: number; to: number } | null => {
    const from = Number(req.query.from);
    const to = Number(req.query.to);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) {
      res.status(400).json({ error: 'INVALID_RANGE' });
      return null;
    }
    return { from, to };
  };

  /** The pair the statistics are about (default: the main one). Mixing pairs would add pips to dollars, so it is always one pair. */
  const statsSymbol = (req: Request) => marketOf(req.query.symbol).instrument;
  /** pnlPoints is stored as a price difference; statistics speak in the pair's points (1 for gold, a pip for forex). */
  const inPoints = (trades: TradeDTO[], pointSize: number): TradeDTO[] => (pointSize === 1 ? trades : trades.map((t) => ({ ...t, pnlPoints: t.pnlPoints === null ? null : t.pnlPoints / pointSize })));

  const closedInRange = async (req: Request, res: Response): Promise<TradeDTO[] | null> => {
    const strategies = strategiesOf(req, res);
    if (!strategies.ok) return null;
    const range = rangeOf(req, res);
    if (!range) return null;
    const instrument = statsSymbol(req);
    return inPoints(await getClosedTradesInRange(range.from, range.to, instrument.id, accountOf(res).id, strategies.value), instrument.pointSize);
  };

  app.get('/api/stats/summary', route(async (req, res) => {
    const trades = await closedInRange(req, res);
    if (trades) res.json(computeSummary(trades));
  }));

  app.get('/api/stats/by-direction', route(async (req, res) => {
    const trades = await closedInRange(req, res);
    if (trades) res.json(computeByDirection(trades));
  }));

  app.get('/api/stats/by-day', route(async (req, res) => {
    const { timezone } = req.query;
    const trades = await closedInRange(req, res);
    if (trades) res.json(computeByDayOfWeek(trades, typeof timezone === 'string' ? timezone : 'UTC'));
  }));

  app.get('/api/stats/stoploss', route(async (req, res) => {
    const trades = await closedInRange(req, res);
    if (trades) res.json(computeStopLossStats(trades));
  }));

  app.get('/api/stats/pnl-curve', route(async (req, res) => {
    const strategies = strategiesOf(req, res);
    if (!strategies.ok) return;
    // from/to are optional here: without them the curve covers all time, as before.
    const hasRange = req.query.from !== undefined || req.query.to !== undefined;
    const range = hasRange ? rangeOf(req, res) : undefined;
    if (range === null) return;
    const instrument = statsSymbol(req);
    res.json(computePnlCurve(inPoints(await getAllClosedTrades(instrument.id, accountOf(res).id, strategies.value, range), instrument.pointSize)));
  }));

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error(`[troyka] ${req.method} ${req.path} failed:`, err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Internal server error' });
  });

  const httpServer = createServer(app);
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    // Live market data is for signed-in accounts only: the browser sends the session cookie on the upgrade.
    verifyClient: (info, done) => {
      authenticate(info.req)
        .then(async (account) => done(account !== null && (await mayUseApp(account)), 401, 'Unauthorized'))
        .catch(() => done(false, 500, 'Internal server error'));
    },
  });
  const hub = new Hub(env.instrument);
  hub.attach(wss);
  hub.onSelect = (socket, symbol) => socket.send(JSON.stringify({ type: 'snapshot', ...snapshot(symbol) }));

  wss.on('connection', (socket) => {
    socket.send(JSON.stringify({ type: 'snapshot', ...snapshot() }));
  });

  return { httpServer, hub };
}
