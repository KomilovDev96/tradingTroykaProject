import { useRef, type PointerEvent, type ReactNode } from 'react';
import './depth.css';

/** Heights (px) and colour of the decorative candles behind the hero: a picture, not market data. */
const CANDLES = [
  [46, true], [70, true], [52, false], [88, true], [64, false], [104, true], [126, true], [92, false], [140, true], [170, true],
] as const;

/** Depth behind the hero: a floor grid running to the horizon and a row of solid candles. */
export function CandleStage() {
  return (
    <div className="lp-stage" aria-hidden>
      <div className="lp-floor" />
      <div className="lp-candles">
        {CANDLES.map(([height, up], i) => (
          <i key={i} className={up ? 'lp-candle' : 'lp-candle lp-candle--down'} style={{ height, animationDelay: `${i * 0.12}s` }} />
        ))}
      </div>
    </div>
  );
}

/** A turning gold coin, only for the eye. */
export function Coin() {
  return (
    <span className="lp-coin" aria-hidden>
      <span>Au</span>
    </span>
  );
}

/** A card that turns after the mouse and floats a little; its parts stand at different depths. Touch screens only float. */
export function Tilt({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.pointerType !== 'mouse') return;
    const box = el.getBoundingClientRect();
    el.style.setProperty('--ry', `${(((e.clientX - box.left) / box.width - 0.5) * 18).toFixed(2)}deg`);
    el.style.setProperty('--rx', `${(((e.clientY - box.top) / box.height - 0.5) * -14).toFixed(2)}deg`);
  };
  const rest = () => {
    ref.current?.style.removeProperty('--rx');
    ref.current?.style.removeProperty('--ry');
  };
  return (
    <div className="lp-tilt" ref={ref} onPointerMove={move} onPointerLeave={rest}>
      <div className="lp-tilt__body">
        {children}
        <Coin />
      </div>
    </div>
  );
}
