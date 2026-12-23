import { createElement, useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode, type RefObject } from 'react';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** True from the moment the element first comes into view (at once for «reduce motion»). */
export function useInView(ref: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(() => still() || !('IntersectionObserver' in window));
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setSeen(true);
      },
      { rootMargin: '0px 0px -40px 0px' },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref, seen]);
  return seen;
}

/** Rises into place when scrolled to; `delay` staggers neighbours. */
export function Reveal({ as = 'div', delay = 0, className = '', children, ...rest }: HTMLAttributes<HTMLElement> & { as?: 'div' | 'li' | 'section'; delay?: number; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const seen = useInView(ref);
  return createElement(as, { ...rest, ref, className: `${className} rv${seen ? ' rv--in' : ''}`.trim(), style: { '--rv-delay': `${delay}ms` } as CSSProperties }, children);
}

/** A number that runs up to its value once it is on screen. With `run` false it simply shows the value. */
export function CountUp({ value, run = true, signed = false }: { value: number; run?: boolean; signed?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref);
  const go = run && seen;
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!go || still()) {
      setNow(null);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (time: number) => {
      const k = Math.min(1, (time - start) / 1400);
      setNow(value * (1 - (1 - k) ** 3));
      if (k < 1) frame = requestAnimationFrame(step);
    };
    setNow(0);
    frame = requestAnimationFrame(step);
    // frames stop in a hidden tab: the true number must be there all the same
    const done = window.setTimeout(() => setNow(null), 1600);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(done);
    };
  }, [go, value]);

  const digits = String(value).split('.')[1]?.length ?? 0;
  const shown = now ?? (run && !seen ? 0 : value);
  return (
    <span ref={ref}>
      {signed && value > 0 ? '+' : ''}
      {shown.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits })}
    </span>
  );
}

/** Cards that light up under the pointer: the position is handed to CSS. Started once, for devices with a mouse. */
const GLOW = '.lp-card, .ld-card, .stat, .home-tile, .start-step, .gl-session, .ant-card, .mh-card, .mh-cta, .mh-row, .ms-card, .mt-row, .ma-tile, .lp-faq details';

export function startSpotlight() {
  if (!window.matchMedia('(hover: hover)').matches) return;
  document.addEventListener(
    'pointermove',
    (e) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>(GLOW);
      if (!el) return;
      const box = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - box.left}px`);
      el.style.setProperty('--my', `${e.clientY - box.top}px`);
    },
    { passive: true },
  );
}
