# Тройка — real-time scalping strategy dashboard

_yangi troyka strategiyasi boyicha loyiha_

Real-time market dashboard for gold (XAU/USD) with four strategies: the **«Тройка»** 5-minute scalping
strategy, the **H1 long-term Troika**, and two **AI strategies** (a scalper and a long-term planner) that
read market levels, the economic calendar and news. The app is analysis-only — **it never places a real
order**. Positions are virtual: the app tracks entry, stop loss, targets and P&L.

Live at https://brokerkillers.uz.

📖 **How each strategy works, why, and where to tune it (in Russian): [docs/STRATEGIES.md](docs/STRATEGIES.md).**

## Status

- ✅ **Phase 1 — real-time engine + dashboard**: `strategyEngine` (pure, framework-free, 23 unit
  tests), a live market-data backend, live dashboard (price, 5M chart, 3H range, signal panel, manual close).
- ✅ **Phase 2 — trade journal & analytics**: PostgreSQL + Prisma, every confirmed signal persisted
  as a `Trade`, Open Trades / Trade History / Daily & Weekly statistics / BUY vs SELL breakdown /
  Stop Loss stats / P&L curve / CSV export / restart-safe open positions. Sections 27–50 of the spec.

- ✅ **Phase 3 — accounts**: sign-up / login, per-account positions, super-admin panel, password reset
  requests, three languages ([§9](#9-accounts-super-admin-languages)).
- ✅ **Phase 4 — long-term H1 Troika** ([§10](#10-long-term-h1-troika)).
- ✅ **Phase 5 — AI strategies, market context, news** ([§11](#11-ai-strategies-market-context-and-news)):
  AI scalper, AI long-term plans, key levels computed in code, free economic calendar and headlines,
  an AI «briefing of the day», safety guards, editable AI key / API from the super-admin UI.

Phase 1–2 are covered in §1–§7; the later phases in §9–§11.

## 1. Market data source — research and decision

The spec requires **real real-time data — no mocks, no hidden delay**. The instrument is
**Gold (XAU/USD)**, which ruled out most "free real-time" advertising:

| Source | Real-time? | WebSocket/stream? | XAU/USD? | Free tier reality |
|---|---|---|---|---|
| **Deriv public API** (chosen) | **Yes** — verified live during development, ticks arriving ~0.2–0.3s after their own timestamp | Genuine `wss://` WebSocket, public, no auth | `frxXAUUSD` — confirmed via `active_symbols` as real Gold/USD, not a synthetic index | **No API key, no account, no signup at all.** Documented soft limits (~220 req/min for non-tick calls); the persistent tick subscription isn't a polled "request". |
| OANDA fxTrade Practice | Yes — live broker pricing | HTTP chunked streaming, not literally `wss://` | Yes, native instrument | Needs a real account signup + personal access token before anything works — a hard blocker to just running the app. |
| Twelve Data (free Basic) | No — forex/metals mid-price on WS is throttled to ~1 update/min | WebSocket exists but is "trial" on the free plan | Yes | Not real-time enough for a 1-minute movement rule. |
| Finnhub (free) | N/A | WS is paid-tier | Gold/forex barely covered on free plan | Rejected — no real gold coverage. |
| GoldAPI.io / goldprice.dev / XAUS | No — aggregated spot quote polled every 15–60s | REST polling only, no OHLCV | Yes (spot only) | No candle history, can't build a real 5M chart from it. |
| Commodities-API / CommodityPriceAPI | No | REST only | Yes | Explicitly documents delayed data on free/lite plans. |

**Decision: Deriv's public market-data WebSocket** (`wss://api.derivws.com/trading/v1/options/ws/public`,
symbol `frxXAUUSD`, [docs](https://developers.deriv.com/docs/options/ws-public/)). It's an
unauthenticated, public endpoint — no signup, no key, nothing to configure. It gives:

- `{ ticks: "frxXAUUSD", subscribe: 1 }` — a live tick subscription over a real WebSocket; every
  message is pushed the instant Deriv publishes a new quote (verified: ~0.2–0.3s old on arrival).
- `{ ticks_history: "frxXAUUSD", style: "candles", granularity: 300 }` — real 5-minute OHLC history.
- OANDA was implemented first and worked (a real practice-account token streamed real prices), but
  was replaced for exactly one reason: it requires a real account and a personal access token
  before it does anything, which is a hard blocker to running the app at all without external
  setup. Deriv's public feed needed zero setup and was verified working end-to-end (live ticks
  flowing into the engine, a real BUY movement building in real time) during development. The
  market-data layer is isolated behind a small `fetchCandles`/`streamPrices` interface
  ([`marketdata/derivClient.ts`](apps/backend/src/marketdata/derivClient.ts)), so swapping in OANDA
  or another provider later — e.g. if you want an account-tied instrument, or Deriv's quote
  diverges from your broker — only touches that one module.

**Why a backend is still used**: Deriv's feed itself needs no secret, but the trade journal does
need one process to own the single server-side `strategyEngine` instance (so open positions
survive a frontend reload — and, via Postgres, a backend restart) and to talk to the database.
`apps/backend` runs that engine, persists trades, and relays ticks/engine output to the frontend
over its own WebSocket (`ws://.../ws`).

**Documented limitations**: Deriv publishes ticks as it sees them — this is "every tick this feed
emits", not a guarantee that it mirrors every tick every liquidity provider or broker sees. There's
no published SLA on this public endpoint, and Deriv can change availability/limits without notice.
For a personal scalping-strategy dashboard this is an acceptable, clearly-documented trade-off for
getting genuinely real-time, zero-setup data; it would not be an appropriate foundation for a
funded trading operation without also validating against your actual broker's feed.

## 2. Architecture

```
apps/
  backend/          Node + Express + ws + Prisma. Runs the ONE server-side strategyEngine
                     instance, persists confirmed signals, streams updates.
    prisma/schema.prisma  User / TradingSession / Trade — see §7
    src/
      env.ts             env var loading
      marketdata/derivClient.ts  Deriv public WS client: candle history + live tick stream, UTC time parsing
      marketdata/candleStore.ts  rolling 5M OHLCV: Deriv candle history + live tick aggregation
      db/                 Prisma repositories: user, trading session, trade (create/close/list/filter)
      stats/computeStats.ts  pure aggregation functions over Trade rows (summary, by-direction,
                          by-day, stop-loss, P&L curve) — no I/O, unit-testable like the engine
      engine/runner.ts    owns engine state across ticks, persists Trade rows on engine events,
                          restores an open position from Postgres on boot (§7.4)
      server.ts / index.ts  Express REST + WebSocket wiring, bootstrap

  frontend/         Vite + React + TypeScript, Ant Design, Zustand, TanStack Query, react-router.
    src/  (Feature-Sliced Design)
      app/                    App shell, router, top navigation (Dashboard/Trades/Analytics/Settings)
      entities/market          live engine-output/candle types + the Zustand store (WS-fed)
      entities/strategy        re-exported strategyEngine types shared with the backend
      entities/trade           Trade/stats DTOs + TanStack Query hooks (DB-backed, not WS-fed)
      features/market-data      WebSocket connection hook (also invalidates trade/stats queries)
      features/close-position   "Закрыть анализ" mutation (never sends a real order)
      features/export-trades    Trade History → CSV download
      widgets/                MarketHeader, TradingChart, StrategyPanel, SignalPanel, OpenTrades,
                              TradeHistoryTable, stats cards, day-of-week table, P&L curve
      pages/                  dashboard, trades, analytics, settings

packages/
  strategy-engine/  Pure TypeScript, zero dependencies, zero React. `step(state, input)` is a
                     pure function: same inputs always produce the same outputs. This is what
                     sections 15 and 23 of the spec ask for, and it's unit-tested in isolation.
```

Since Phase 3–5 the backend also contains (all under `apps/backend/src`):

```
engine/longTermRunner.ts   H1 Troika runner          engine/aiRunner.ts       AI scalper
engine/aiLongRunner.ts     AI long-term plans         ai/claudeClient.ts       one LLM call (Anthropic or OpenAI-style)
ai/aiConfig.ts             AI key / URL / model       ai/marketContext.ts      levels, session, ATR (pure)
ai/briefing.ts             news briefing of the day   ai/indicators.ts         EMA / RSI / ATR
marketdata/calendar.ts     economic calendar (free)   marketdata/news.ts       RSS headlines (free)
db/aiRepository.ts, db/aiLongRepository.ts            auth/, admin/            accounts and super-admin API
```

Data flow on every tick: Deriv stream → backend normalizes to UTC → `CandleStore` updates the
live 5M candle → `strategyEngine.step()` recomputes the 3H range/levels, advances 15-minute
movement tracking, and (if applicable) confirms a signal or hits a stop loss → the backend
broadcasts `{ output, candles }` over WebSocket → the frontend's Zustand store updates → every
widget re-renders. No page reload, ever.

## 3. How `strategyEngine` works

`packages/strategy-engine/src/engine.ts` — a pure module, testable with plain unit tests, with
no knowledge of React, HTTP, or the market-data provider.

- **3H range** (`computeRangeAndLevels`): `rangeStart = currentTime - 3h`, `rangeEnd = currentTime`,
  recalculated on *every* tick — a true rolling window, not fixed clock blocks. `highDemand` /
  `lowDemand` are the max high / min low of all 5M candles inside that window. `rangePoints =
  highDemand - lowDemand`; `upperLevel = currentPrice + rangePoints`; `lowerLevel = currentPrice -
  rangePoints` — exactly the spec's worked example (4669/4674/4638 → 36 → 4705/4633 → 72), which is
  pinned as a unit test.
- **3-candle entry rule** (`step`): evaluated on **closed 5-minute candles**, not raw ticks or
  minutes. A candle's own direction is `close > open` = up, `close < open` = down (standard
  candlestick coloring). 3 **consecutive** closed candles in the same direction = 15 minutes of
  continuous movement, and the signal fires the instant the 3rd candle closes — no extra waiting
  tick. Any reversal (or a flat/doji candle) before the 3rd resets the streak. `BUY_READY`/
  `SELL_READY` means 2 of 3 candles are in. **Stop Loss = the OPEN price of the 1st candle in the
  3-candle run** (never a percentage or ATR); **Entry = the live price at the instant of
  confirmation**. This is pinned by dedicated unit tests, including the "does NOT signal after 1
  or 2 candles" cases and a reversal-on-the-3rd-candle case.
- **Stop Loss** is checked on *every* tick (not just per-minute), per section 29.
- **Duplicate-signal protection** (section 21/47): while a position from a movement is active, no
  new movement is tracked at all — structurally impossible to double-signal the same leg. A new
  signal is only possible after `STOP_LOSS_HIT` or a manual close resets the engine.
- Every state transition (`SIGNAL_CONFIRMED`, `STOP_LOSS_HIT`, `MANUAL_CLOSE`) is emitted as an
  explicit `event`, ready for Phase 2 to persist as `Trade` rows without re-deriving them from
  diffed state.

## 4. Setup

### Prerequisites
- Node.js 20+, Docker (for the local Postgres — see `docker-compose.yml`)
- That's it — the market data source (Deriv's public API) needs no signup, no key, no account.

### Install
```bash
npm install
```

### Start Postgres and run migrations
```bash
npm run db:up        # docker compose up -d — Postgres on localhost:5433
npm run db:migrate    # prisma migrate dev — creates User/TradingSession/Trade tables
```

### Configure the backend
```bash
cp apps/backend/.env.example apps/backend/.env
# defaults already work: no credentials to fill in, DATABASE_URL matches db:up
```

### Run
```bash
npm run dev:backend    # http://localhost:4000, streams Deriv + runs the engine + persists trades
npm run dev:frontend   # http://localhost:5173, the dashboard (Dashboard/Trades/Analytics/Settings)
```

### Test the engine
```bash
npm test
```
Covers: 3H range math, HIGH/LOW/range/upper/lower (including the exact spec example), 15-minute
up/down detection, BUY/SELL confirmation, Stop Loss for both directions, rolling-window rollover,
duplicate-signal protection, manual close, and pause/resume — 23 tests, all green.

`apps/backend/src/stats/computeStats.ts` is likewise a pure module (trades in, aggregates out) —
it and the DB read/write path were exercised with a scripted integration run (Express + WebSocket +
Prisma, a simulated 16-minute BUY confirming, persisting, and being stopped out) during development;
that script was a throwaway check, not a committed test suite.

## 5. Environment variables

`apps/backend/.env` (see `.env.example`):

| Variable | Meaning |
|---|---|
| `INSTRUMENT` | Deriv symbol notation, e.g. `frxXAUUSD` (Gold/USD). No API key required. |
| `PORT` | Backend HTTP/WS port (default 4000). |
| `FRONTEND_ORIGIN` | Primary CORS origin for the dashboard (default `http://localhost:5173`); any `http://localhost:<port>` is also accepted, since Vite falls back to a random port when 5173 is taken. |
| `DATABASE_URL` | Postgres connection string. Default matches `docker-compose.yml` (port 5433, to avoid clashing with any Postgres you already run on 5432). |
| `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` | Super-admin login (created or promoted on startup; the password is only used when the account is first created). The login does not have to be an email — a plain username such as `admin` works. |
| `ANTHROPIC_API_KEY` | Optional default AI key. The key, API address, model and request format are normally set in the super-admin UI (AI page, «Настройки ИИ») and stored in Postgres, where they override this value. |
| `AI_MODEL` | Default model name (`claude-sonnet-5-5`); overridden by the UI setting. |
| `AI_INTERVAL_SEC` | Minimum pause between two scalper requests (default 60, min 20). Requests are additionally gated by a closed 5M candle or a key-level touch. |
| `AI_SPREAD_POINTS` | Spread/slippage in points deducted from every closed AI trade (default 0.3). |
| `AI_PRICE_IN` / `AI_PRICE_OUT` | USD per million tokens, to show the cost for models missing from the built-in price table. |

`apps/frontend/.env` (optional, see `.env.example`): `VITE_BACKEND_HTTP_URL`, `VITE_BACKEND_WS_URL`.

## 6. Timezone

All engine timestamps are UTC ms-epoch. The dashboard's timezone selector (top right, and on
Settings) lets you pick any display timezone; it defaults to your browser's detected timezone.
Statistics periods (Today/This Week/...) are computed as day/week boundaries **in that timezone**,
and the Statistics-by-Day table groups by weekday in that same timezone.

## 7. Trade Journal & Statistics (Phase 2)

### 7.1 Data model (`apps/backend/prisma/schema.prisma`)

- **`User`** — the single system owner: the backend upserts one default row on first boot and every
  trade belongs to it (§39 minimum entity). People who sign in are separate `Account` rows, see
  [§9](#9-accounts-super-admin-languages).
- **`TradingSession`** — the 3H demand range is a continuously-rolling window (recalculated every
  tick, §2/§17), so there's no natural fixed "session boundary" to key off. Instead, the exact
  range/levels in effect are frozen into a new `TradingSession` row **at the moment a signal is
  confirmed** (§42), and the `Trade` links to it — so history stays legible even as the live window
  keeps moving.
- **`Trade`** — one row per confirmed signal (§27), created directly from the engine's
  `SIGNAL_CONFIRMED` event. Price fields are `Decimal` (§40), not floating point.

### 7.2 Duplicate protection (§47)

`Trade.signalId` (`strategy|symbol|movementStartTime|direction`) has a DB unique constraint.
`createTradeFromSignal` catches the unique-violation and returns the existing row instead of
erroring — so a WebSocket reconnect or a duplicate tick can never create a second trade for the
same movement. This is enforced at the database level, on top of the engine's own in-memory guard
(§21: no new movement is tracked at all while a position is active).

### 7.3 Result classification — a spec ambiguity, resolved explicitly

§30 says a manual close is booked as `MANUAL_CLOSE`. But §31's own example table shows a
manually-exited winning trade labeled `PROFIT`, and §32 counts `Profit` / `Stop Loss` /
`Manual Close` as three mutually-exclusive buckets that must sum to total trades. Taking both
literally: a **stop-loss exit is always `STOP_LOSS`**; a **manual close is `PROFIT` if it closed
with positive P&L, otherwise `MANUAL_CLOSE`**. This is implemented in
[`closeTradeManually`](apps/backend/src/db/tradeRepository.ts). Flag it if your intent was
different — it's a one-line change.

### 7.4 Restart safety (§46)

On boot, `index.ts` queries Postgres for an open trade on the configured instrument. If one
exists, `EngineRunner.hydrateFromOpenTrade` rebuilds the engine's in-memory `activePosition`
directly from that row — so Stop Loss monitoring resumes immediately after a backend restart,
without needing to replay the original 15-minute movement. Postgres is the source of truth;
Zustand/browser state is not.

### 7.5 Statistics are computed live, not cached (§49)

`apps/backend/src/stats/computeStats.ts` aggregates whatever `Trade` rows match a query, on every
request. There is no `DailyStatistics`/`StrategyStatistics` cache table — §39 explicitly says one
is optional ("если это действительно улучшает производительность") and that trades must stay the
source of truth regardless. At realistic scalping volumes (tens to low hundreds of trades/day) a
live aggregation over an indexed table is not a performance problem, and skipping the cache avoids
an entire class of "stats drifted from trades" bugs.

### 7.6 REST API

| Endpoint | Purpose |
|---|---|
| `GET /api/trades/open` | Open trades (§28) — never included in stats until closed (§45). |
| `GET /api/trades?from&to&symbol&direction&result&status&strategy` | Trade History with filters (§31). |
| `GET /api/trades/export.csv?...same filters` | CSV export (§44). |
| `GET /api/stats/summary?from&to` | Daily/Weekly summary (§32/§33): trades, profit, stop loss, manual close, win rate, profit/loss points, net. |
| `GET /api/stats/by-direction?from&to` | BUY vs SELL breakdown (§37). |
| `GET /api/stats/by-day?from&to&timezone` | Per-weekday table (§34). |
| `GET /api/stats/stoploss?from&to` | Stop Loss stats: total/BUY/SELL/avg/max (§38). |
| `GET /api/stats/pnl-curve` | Cumulative P&L over all closed trades (§36). |
| `POST /api/close-position` | Manual close (§30) — closes the DB trade too. |
| `POST /api/analysis/pause` · `POST /api/analysis/resume` | «Остановить / Продолжить анализ»: while paused no new movement is tracked (candles closing meanwhile are never replayed), but an open position's Stop Loss is still monitored. Stored as `User.analysisPaused`, so it survives backend restarts. |

Trade and stats endpoints, `/api/close-position` and `/api/snapshot` take a `strategy` (`TROYKA`,
`TROYKA_H1`, `AI`, `AI_LONG`); the AI endpoints are in [§11.7](#117-api). Over the WebSocket the
messages are `snapshot`, `update` (scalping), `update-long-term` and `trades-changed`.

The WebSocket also emits `{ type: 'trades-changed' }` whenever the engine confirms/closes a trade,
which the frontend uses to invalidate its trade/stat queries — no manual refresh needed (§41).

## 8. Production deploy (CI/CD)

`docker-compose.prod.yml` runs Postgres, the backend, the built frontend (nginx) and Caddy, which
serves everything on one domain with automatic Let's Encrypt HTTPS: `/api/*` and `/ws` go to the
backend, everything else to the frontend; `www.` redirects to the bare domain.

`.github/workflows/deploy.yml`: every push to `main` runs the engine tests, the backend type-check
and the frontend build; if they pass, the source is rsynced to `/opt/troyka` on the server and
`docker compose -f docker-compose.prod.yml up -d --build` restarts the stack. Pull requests run the
checks only.

**One-time server setup** (Docker, `docker-compose-v2` and rsync installed, a 2 GB swap file on a
2 GB machine, ports 80/443 free, DNS `@` and `www` pointing at the server), then
`/opt/troyka/.env` (never committed, never overwritten by deploys):
```
POSTGRES_PASSWORD=<long random string>
DOMAIN=brokerkillers.uz
SUPERADMIN_EMAIL=admin            # a plain username is fine
SUPERADMIN_PASSWORD=<password>    # only read when the account is first created
ANTHROPIC_API_KEY=                # optional: normally set in the UI instead
```
The backend container runs `prisma migrate deploy` on start, so new migrations apply with every deploy.
Caddy obtains and renews the Let's Encrypt certificate itself once DNS points at the server.

**GitHub → Settings → Secrets and variables → Actions:** `DEPLOY_HOST` (server IP),
`DEPLOY_USER` (SSH user), `DEPLOY_SSH_KEY` (private key whose public half is in that user's
`~/.ssh/authorized_keys` on the server). Create a dedicated key for this
(`ssh-keygen -t ed25519 -f troyka_deploy`), put the `.pub` on the server and the private key in the secret.

**Moving to a new server:** point DNS at it, prepare it as above, update `DEPLOY_HOST`, and push to `main`
(or run the workflow manually). The database is not migrated automatically — dump and restore Postgres if
the old data is needed.

## 9. Accounts, super admin, languages

- **Sign-up** (`/register`): name in Latin letters, email, phone, password (8+). Login by email +
  password (the login field accepts any text, so the super admin can use a plain username). Sessions are an httpOnly cookie (30 days) backed by `AuthSession` rows (only a SHA-256
  of the token is stored); passwords are scrypt hashes. 10 failed logins / 15 min per IP+email are
  blocked. Everything except `/api/health` and `/api/auth/*` — including the `/ws` socket — needs a
  session.
- **Forgot password**: the user leaves their phone number (`POST /api/auth/forgot`); the request
  shows up in the admin panel, where the super admin sets a new password (which signs that user out
  everywhere). `SUPPORT_TELEGRAM_URL` in `apps/frontend/src/shared/config/support.ts` adds a
  "write to Telegram" button once set.
- **Per-account positions**: the strategy signal is shared, but each confirmed signal opens one
  `Trade` per non-paused `USER` account. A stop loss closes everyone's; «Закрыть позицию» closes only
  the caller's (its own exit price / P&L). The engine is released for the next signal once nobody
  holds the position. «Остановить анализ» is per account (`Account.analysisPaused`).
- **Super admin** (`SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` env, created or promoted on startup):
  lands on `/admin` — overview (users, in profit / in loss, open positions, total P&L), users
  table with search and filters, per-user stats and trades, create / edit / delete users, password
  reset requests. API under `/api/admin/*`.
- **Languages**: Русский (default), Ўзбекча (кирилл), Oʻzbekcha (lotin) — `apps/frontend/src/shared/i18n`.
  Every key in `ru.ts` must exist in the Uzbek dictionaries (enforced by the `Dictionary` type).

## 10. Long-term H1 Troika

`packages/strategy-engine/src/longTerm.ts` (tests in `tests/longTerm.test.ts`), run by
`engine/longTermRunner.ts`; page `/long-term`. From the guide «The Troika Mathematical Price Action Strategy»:

- Three consecutive **closed H1 candles of the same colour** → entry at the **open of the 4th** candle.
  Stop = the troika's low − 1 point (BUY) / high + 1 point (SELL). «Only the first troika»: further
  same-colour candles are ignored until a candle of the other colour closes. One active trade at a time.
- **Speedometer**: ADR of the last 8 completed, midnight-aligned daily candles; Step = ADR / 3;
  TP1 / TP2 / TP3 = 1 / 2 / 3 × ADR.
- Reaching Step 1 moves the stop to entry, Step 2 moves it to the Step 1 price, TP3 closes the trade
  (TP1 and TP2 are only marked, there is no partial close).
- Positions are opened per account like the scalper ([§9](#9-accounts-super-admin-languages)).

## 11. AI strategies, market context and news

Both AI strategies are **super-admin only** and **off by default**; the on/off switch survives restarts
(Postgres). They never trade for real: positions are virtual `Trade` rows for the super admins
(`strategy` = `AI` or `AI_LONG`), so the journal and analytics show them with a strategy filter.

### 11.1 Connection settings
AI page → «Настройки ИИ»: the key (write-only — the API only returns a mask), plus a test request. The
address, model and request format are stored in Postgres (`AppSetting`) and override `.env`.
Two wire formats are supported by `ai/claudeClient.ts`: Anthropic Messages (`POST <base>/v1/messages`) and
OpenAI-style chat (`POST <base>/chat`, `Authorization: Bearer`, used for the doppitech.uz gateway, model
`auto`). Both AI strategies share one key. Removing the key switches both strategies off.

### 11.2 Market context (computed in code, interpreted by the model)
`ai/marketContext.ts` is pure: previous day high / low / close, today's high / low / open, week open /
high / low, previous week high / low, the Asian range, the three nearest H1 swing highs and lows, round
numbers ($50 and $10), the trading session (Asia / London / overlap / New York / late low-liquidity, UTC),
the daily ATR and how much of it today's range has used. Every level is given with its distance from the
price. The model is told to use these levels and not invent its own.

### 11.3 Economic calendar and news (free, no keys)
- `marketdata/calendar.ts`: the free ForexFactory-style JSON feed, USD / worldwide events of High and
  Medium impact, refreshed every 30 minutes. **No new entries from 20 minutes before to 15 minutes after a
  high-impact USD release.**
- `marketdata/news.ts`: RSS from FXStreet, Investing (commodities), Google News (gold / Fed / dollar /
  yields) and CNBC, filtered for gold-relevant headlines, deduplicated, refreshed every 20 minutes.
- `ai/briefing.ts` — **briefing of the day**: the model reads the headlines, the calendar and a market
  snapshot and returns the gold bias (bullish / bearish / neutral, −2…+2), an advice
  (`normal` / `cautious` / `no-trade`), a short summary and the main drivers. It is refreshed every 3 hours
  and right after a high-impact USD release while an AI strategy is on, and by the «Обновить» button.
  Both strategies read it; a fresh `no-trade` blocks new scalper entries. If a feed is unreachable the app
  just runs without it.

**News page and Telegram bot** (`/news`, super admin only): the briefing, filterable headlines and the USD
calendar, plus `notify/telegram.ts` — a bot that posts to a Telegram group: every new briefing, a reminder
30 minutes before a high-impact USD event and (optionally) an hourly digest of gold headlines. Setup: create a
bot in @BotFather, add it to the group, write any message there, then «Найти чат» picks the group. The bot token
is stored in Postgres and is write-only (the API returns a mask). Buttons send a test message, the current
briefing or the latest headlines at once.

### 11.4 AI scalper (`engine/aiRunner.ts`, page `/ai`)
- Asks the model **once per closed 5-minute candle, or when the price touches a key level** (15-minute
  cooldown per level), never more often than `AI_INTERVAL_SEC`.
- The prompt has 5M and H1 candles, indicators (EMA 20/50, RSI, ATR), the market context, the calendar,
  the briefing, its own last 10 answers, recent closed trades, **lessons** it wrote after earlier trades
  and its **results by setup** (trades, win rate, average points).
- The answer is JSON: `decision` (BUY / SELL / SKIP), `setup`, `confidence` 1–5, `analysis`, entry, stop,
  target. Code validates it: stop 2–15 points, reward/risk ≥ 1, the live price within 2 points of the entry,
  a price fresher than 60 s. A rejected answer is stored with the reason.
- Management in code: at +1R the stop goes to breakeven, then trails 1R behind the best price; stop / target
  exits. After each close the model writes a short **post-mortem** (stored with decision `NOTE`).
- **Guards** (checked before the request, so a blocked period costs no tokens): news blackout, a fresh
  `no-trade` briefing, 3 losing trades in a row (90-minute pause), a daily loss of −30 points (pause until
  the next UTC day).
- Booked P&L is **net of the spread** (`AI_SPREAD_POINTS`, default 0.3).

### 11.5 AI long-term plans (`engine/aiLongRunner.ts`, page `/ai-long`)
A separate module (own runner, tables, page and API) for swing trades of hours to days; for now the
positions go to super admins only (one function, `recipients()`, decides who receives them).
- It owns H4 and daily history and reviews on **every H4 candle close** (and on «Проверить сейчас»).
- A **plan** is a pending **limit entry** at a level (valid 4–72 h), a stop behind structure, three targets
  and an invalidation price. States: `PENDING` → `OPEN` → `CLOSED`, or `CANCELLED` / `EXPIRED`. The entry
  fills on the live tick; a pending plan is cancelled when the invalidation price is crossed.
- After TP1 the stop moves to breakeven, after TP2 to TP1, TP3 closes the trade. On each review of an open
  position the model answers `HOLD`, `TIGHTEN` (only in the trade's favour) or `EXIT`; for a pending plan
  `KEEP`, `CANCEL` or `REPLACE`.
- Code validation: stop ≥ 15 points and ≤ max(40, 2.5 × daily ATR), TP1 ≥ 0.8R, TP3 ≥ 2R, targets in the
  right order, an entry that is a pullback (not worse than the price) and not farther than the daily ATR.
- Each plan keeps its **thesis** (why gold now), risks, a timeline of events and, after it closes, the
  model's **post-mortem «plan vs what actually happened»**. Two losing plans in a row pause new plans for
  12 hours; no new plan is built around high-impact news. A request may take up to 150 s.

### 11.6 Honest limits
There is **no evidence yet that the AI has an edge**: collect at least ~100 virtual trades per strategy and
compare with a simple rule before trusting it. P&L is virtual (spread is modelled, real slippage and
liquidity are not). The briefing quality depends on the model behind the gateway.

### 11.7 API
All under `/api`, super admin only:

| Endpoint | Purpose |
|---|---|
| `GET /ai/status`, `POST /ai/enable`, `POST /ai/disable`, `POST /ai/close-position` | AI scalper state and control. |
| `GET /ai/analyses?page&pageSize&decision`, `GET /ai/stats?from&to` | Stored answers and period statistics. |
| `GET /ai/config`, `PUT /ai/config`, `DELETE /ai/config/key`, `POST /ai/test` | Key / address / model; test request. |
| `GET /ai/briefing`, `POST /ai/briefing/refresh` | Briefing of the day. |
| `GET /news` | Briefing, headlines and calendar for the news page. |
| `GET/PUT /news/telegram`, `DELETE /news/telegram/token`, `GET /news/telegram/chats`, `POST /news/telegram/test` · `send-briefing` · `send-headlines` | Telegram bot settings and sending. |
| `GET /ai-long/status`, `POST /ai-long/enable` · `disable` · `analyze-now` · `cancel-plan` | AI long-term control. |
| `GET /ai-long/plans?page&pageSize`, `GET /ai-long/analyses?page&pageSize` | Plan history (with post-mortems) and answers. |

