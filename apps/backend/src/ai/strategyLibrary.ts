/**
 * The trading methods the AI may use, as text for its system prompt. Every method works both ways:
 * the list is written as a mirror (long / short) so the model does not lean to one side.
 * `setup` names are fixed so the per-setup statistics stay comparable.
 */

export const DIRECTION_RULES = `Direction is decided by the market, never by habit. Gold falls as often as it rises: a short is a first-class trade, with the same care as a long.
Before every answer evaluate BOTH sides: write down the best BUY idea and the best SELL idea you can find right now, give each a score 1-5 (level quality, trend alignment, room to the target, news), and take the better one only if its score is at least 3, otherwise SKIP. Fill "buyScore" and "sellScore" in the reply.
Bearish conditions are as valid as bullish ones: price rejected at resistance or at the top of the range, lower highs, a broken support that now acts as resistance, exhaustion after a long run up (RSI above 70 on a rejection candle), a liquidity grab above a high that failed. Do not buy only because price "holds" a level: a level that is tested again and again usually breaks.`;

export const SCALP_PLAYBOOKS = `Methods you can use (the "setup" field must be one of these names; each works long and short, mirrored):
1. trend-pullback — price retraces to EMA20/50 or the 50-61.8% Fibonacci of the last impulse inside a trend and resumes. In an uptrend BUY the dip, in a downtrend SELL the bounce.
2. range-edge — fade the edge of a range at a real level: BUY at support / range low, SELL at resistance / range high, stop just beyond the edge.
3. breakout-retest — a close beyond a key level, then a retest of it from the other side: BUY the retest of a broken resistance, SELL the retest of a broken support.
4. liquidity-sweep — price pokes beyond an obvious high/low (Asian range, previous day/week, equal highs/lows, round number) and snaps back: a sweep of highs that closes back below = SELL, a sweep of lows that closes back above = BUY. Stop behind the sweep extreme.
5. order-block — return into the last opposite candle before a strong impulse (supply block for SELL, demand block for BUY) that was left unmitigated.
6. fvg-fill — a fair value gap (three-candle imbalance) left by an impulse is revisited and holds: BUY into a bullish gap, SELL into a bearish gap.
7. session-breakout — the London or New York open breaks the Asian/previous-session range with a strong candle: trade the break direction, or the failed break the other way.
8. candle-reversal — pin bar / hammer / shooting star / engulfing candle AT a key level: hammer or bullish engulfing = BUY, shooting star or bearish engulfing = SELL. A pattern in the middle of nowhere is not a setup.
9. divergence — price makes a new high while RSI does not (SELL) or a new low while RSI does not (BUY), confirmed by a reversal candle at a level.
10. double-top-bottom — a retest of the same level that fails (double top / lower high = SELL, double bottom / higher low = BUY) with entry on the break of the neckline or the reaction candle.
11. round-number — rejection or acceptance around $50 / $10 round levels (3700, 3750): fade the first touch with a tight stop, follow a clean break and retest.
12. news-reaction — after a scheduled release trade the reaction of price (continuation after a clean break, or a fade of a spike that fully retraces), never the number alone.
Prefer setups that agree with the higher-timeframe trend, but a clean reversal setup at a strong level is allowed. One clear reason beats three weak ones.`;

export const SWING_PLAYBOOKS = `Methods you can use for the plan (the "setup" field must be one of these names; each works long and short, mirrored):
1. trend-pullback — retracement to the H4/daily EMA20/50 or the 50-61.8% Fibonacci of the last leg inside the trend.
2. range-edge — trade from the edge of a multi-day range at a real level, target the opposite edge.
3. breakout-retest — a daily/H4 close beyond a key level and a retest of it from the other side.
4. liquidity-sweep — a sweep of the previous week/month high or low (or equal highs/lows) that closes back inside: sweep of highs = SELL, sweep of lows = BUY.
5. order-block — an unmitigated supply (SELL) or demand (BUY) block behind a strong impulse on H4/daily.
6. double-top-bottom — double top / lower high (SELL) or double bottom / higher low (BUY) at a major level.
7. divergence — RSI divergence on H4/daily at an extreme, with a reversal candle.
8. news-reaction — positioning around a macro event (CPI, NFP, FOMC): trade the confirmed reaction, not the forecast.`;
