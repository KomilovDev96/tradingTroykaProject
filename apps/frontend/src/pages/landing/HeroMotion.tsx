import { useEffect, useRef } from 'react';

/** A price-like line that is the same on every visit. */
function line(seed: number, base: number, swing: number): string {
  let y = base;
  let n = seed;
  return Array.from({ length: 61 }, (_, i) => {
    n = (n * 9301 + 49297) % 233280;
    y += (n / 233280 - 0.5) * swing;
    y += (base - y) * 0.12;
    return `${i ? 'L' : 'M'}${i * 20} ${y.toFixed(1)}`;
  }).join(' ');
}

const LINES = [line(7, 70, 34), line(91, 120, 26), line(233, 160, 18)];

/** Quiet price lines behind the opening, with a spark travelling along each. */
export function FlowLines() {
  return (
    <svg className="lp-flow" viewBox="0 0 1200 200" preserveAspectRatio="none" aria-hidden>
      {LINES.map((d, i) => (
        <g key={i} className={`lp-flow__${i + 1}`}>
          <path d={d} pathLength={1000} className="lp-flow__line" />
          <path d={d} pathLength={1000} className="lp-flow__spark" />
        </g>
      ))}
    </svg>
  );
}

/** A hair line under the top edge: how far down the page the visitor is. */
export function ScrollLine() {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const draw = () => {
      const room = document.documentElement.scrollHeight - window.innerHeight;
      if (bar.current) bar.current.style.transform = `scaleX(${room > 0 ? Math.min(1, window.scrollY / room) : 0})`;
    };
    draw();
    window.addEventListener('scroll', draw, { passive: true });
    window.addEventListener('resize', draw);
    return () => {
      window.removeEventListener('scroll', draw);
      window.removeEventListener('resize', draw);
    };
  }, []);
  return <span ref={bar} className="lp-progress" aria-hidden />;
}
