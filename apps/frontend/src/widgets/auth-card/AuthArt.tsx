import { useMemo } from 'react';
import { useT } from '../../shared/i18n';

interface Candle {
  open: number;
  close: number;
  high: number;
  low: number;
}

/** Deterministic pseudo-random walk with an upward drift: a decorative picture, not data. */
function makeCandles(n: number): Candle[] {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const out: Candle[] = [];
  let price = 0.2;
  for (let i = 0; i < n; i++) {
    const open = price;
    const close = open + (rnd() - 0.38) * 0.12;
    out.push({ open, close, high: Math.max(open, close) + rnd() * 0.05, low: Math.min(open, close) - rnd() * 0.05 });
    price = close;
  }
  return out;
}

const W = 600;
const H = 360;

/** Left half of the login/register screens: animated candles + price line with the accent glow, floating chips, headline. */
export function AuthArt() {
  const t = useT();
  const candles = useMemo(() => makeCandles(30), []);
  const lo = Math.min(...candles.map((c) => c.low));
  const hi = Math.max(...candles.map((c) => c.high));
  const y = (v: number) => H - 30 - ((v - lo) / (hi - lo)) * (H - 90);
  const step = W / candles.length;
  const line = candles.map((c, i) => `${i === 0 ? 'M' : 'L'} ${i * step + step / 2} ${y(c.close)}`).join(' ');

  return (
    <div className="auth-art" aria-hidden>
      <div className="auth-art__glow" />
      <svg className="auth-art__chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="art-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--art-line)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--art-line)" stopOpacity="0" />
          </linearGradient>
          <filter id="art-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {[0.2, 0.4, 0.6, 0.8].map((f) => (
          <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="var(--art-grid)" strokeWidth="1" />
        ))}
        <path className="art-area" d={`${line} L ${W - step / 2} ${H} L ${step / 2} ${H} Z`} fill="url(#art-area)" />
        {candles.map((c, i) => {
          const up = c.close >= c.open;
          const x = i * step + step / 2;
          const col = up ? 'var(--art-up)' : 'var(--art-down)';
          return (
            <g key={i} className="art-candle" style={{ animationDelay: `${i * 45}ms` }}>
              <line x1={x} x2={x} y1={y(c.high)} y2={y(c.low)} stroke={col} strokeWidth="1.5" />
              <rect x={x - step * 0.28} width={step * 0.56} y={Math.min(y(c.open), y(c.close))} height={Math.max(3, Math.abs(y(c.open) - y(c.close)))} rx="2" fill={col} />
            </g>
          );
        })}
        <path className="art-line" pathLength={1} d={line} fill="none" stroke="var(--art-line)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" filter="url(#art-glow)" />
      </svg>

      <span className="art-chip art-chip--a">XAUUSD BUY ▲</span>
      <span className="art-chip art-chip--b">TAKE PROFIT ✓</span>
      <span className="art-chip art-chip--c art-chip--neg">STOP LOSS</span>

      <div className="auth-art__copy">
        <h2 className="display-font">{t('auth.heroTitle')}</h2>
        <p>{t('auth.heroText')}</p>
      </div>
    </div>
  );
}
