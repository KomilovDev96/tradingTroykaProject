import { useEffect, useRef, useState } from 'react';
import { useT } from '../../shared/i18n';
import { useThemeStore } from '../../shared/theme';
import { CENTRES, centreStates, LAND, type CentreState } from './markets';
import './depth.css';

type Vec = [number, number, number];
const RAD = Math.PI / 180;
const TILT = 20 * RAD;
/** The globe is drawn on a canvas, so its colours live here rather than in CSS. */
const PAINT = {
  light: { ink: '19, 22, 27', red: '209, 31, 41', open: '31, 122, 85', top: '#ffffff', edge: '#dde0e5', rim: '255, 255, 255', shade: 'rgba(19, 22, 27, 0.18)', closed: '#8a919b' },
  dark: { ink: '238, 240, 243', red: '240, 54, 60', open: '79, 199, 154', top: '#242933', edge: '#0b0d11', rim: '7, 8, 10', shade: 'rgba(160, 180, 210, 0.22)', closed: '#6b7380' },
};

/** A point on the unit sphere; z points at the viewer when the longitude is zero. */
const toVec = (lon: number, lat: number): Vec => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];

/** Turns the globe by `spin` around its axis, then leans it towards the viewer. */
function turn([x, y, z]: Vec, spin: number): Vec {
  const cs = Math.cos(spin);
  const sn = Math.sin(spin);
  const x1 = x * cs + z * sn;
  const z1 = z * cs - x * sn;
  return [x1, y * Math.cos(TILT) - z1 * Math.sin(TILT), y * Math.sin(TILT) + z1 * Math.cos(TILT)];
}

function inside(lon: number, lat: number, shape: [number, number][]): boolean {
  let hit = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [xi, yi] = shape[i]!;
    const [xj, yj] = shape[j]!;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

let landDots: Vec[] | null = null;
/** Evenly spaced dots over the land, worked out once. */
function land(): Vec[] {
  if (landDots) return landDots;
  const step = 2.4;
  landDots = [];
  for (let lat = -56; lat <= 82; lat += step) {
    const gap = step / Math.max(0.15, Math.cos(lat * RAD));
    for (let lon = -180; lon < 180; lon += gap) {
      if (LAND.some((shape) => inside(lon, lat, shape))) landDots.push(toVec(lon, lat));
    }
  }
  return landDots;
}

/** Points of the great circle between two centres, lifted off the surface in the middle. */
function arc(a: Vec, b: Vec, parts = 48): Vec[] {
  const angle = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  return Array.from({ length: parts + 1 }, (_, i) => {
    const t = i / parts;
    const p = Math.sin((1 - t) * angle) / Math.sin(angle);
    const q = Math.sin(t * angle) / Math.sin(angle);
    const lift = 1 + 0.16 * Math.sin(Math.PI * t) * (angle / 2);
    return [(a[0] * p + b[0] * q) * lift, (a[1] * p + b[1] * q) * lift, (a[2] * p + b[2] * q) * lift];
  });
}

const ARCS = CENTRES.map((c, i) => {
  const next = CENTRES[(i + 1) % CENTRES.length]!;
  return { from: i, to: (i + 1) % CENTRES.length, points: arc(toVec(c.lon, c.lat), toVec(next.lon, next.lat)) };
});

/** The centres with their clocks, refreshed twice a minute. */
export function useCentres(): CentreState[] {
  const [states, setStates] = useState(() => centreStates());
  useEffect(() => {
    const timer = window.setInterval(() => setStates(centreStates()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return states;
}

/** «London 14:05 · open» for the four centres. */
export function SessionList({ states }: { states: CentreState[] }) {
  const t = useT();
  return (
    <ul className="gl-sessions">
      {states.map((s) => (
        <li key={s.id} className={s.open ? 'gl-session gl-session--open' : 'gl-session'}>
          <span className="gl-session__city">{t(`globe.${s.id}`)}</span>
          <b>{s.time}</b>
          <small>{t(s.open ? 'globe.open' : 'globe.closed')}</small>
        </li>
      ))}
    </ul>
  );
}

/**
 * A globe of dots with the market centres on it: open sessions pulse and send a red spark along the arcs between them.
 * Drawn on a canvas, no 3D library. It turns by itself, follows a drag and stands still for «reduce motion».
 */
export function MarketGlobe({ states }: { states: CentreState[] }) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const spin = useRef(-45 * RAD);
  const info = useRef<{ open: boolean[]; names: string[] }>({ open: [], names: [] });
  const redraw = useRef<() => void>(() => {});
  const themeName = useThemeStore((s) => s.name);

  useEffect(() => {
    info.current = { open: states.map((s) => s.open), names: states.map((s) => t(`globe.${s.id}`)) };
    redraw.current();
  }, [states, t]);

  useEffect(() => redraw.current(), [themeName]);

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext('2d');
    if (!el || !g) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let size = 0;
    let frame = 0;
    let last = 0;
    let dragX: number | null = null;
    let seen = true;

    const draw = (time: number) => {
      if (!size) return;
      const c = size / 2;
      const r = size * 0.4;
      const { open, names } = info.current;
      const paint = PAINT[useThemeStore.getState().name];
      g.clearRect(0, 0, size, size);

      // a thin dial around the globe, marked like an instrument
      g.strokeStyle = `rgba(${paint.ink}, 0.14)`;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(c, c, r * 1.17, 0, Math.PI * 2);
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const inner = r * (i % 6 === 0 ? 1.12 : 1.145);
        g.moveTo(c + Math.cos(a) * inner, c + Math.sin(a) * inner);
        g.lineTo(c + Math.cos(a) * r * 1.17, c + Math.sin(a) * r * 1.17);
      }
      g.stroke();

      const body = g.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.1, c, c, r);
      body.addColorStop(0, paint.top);
      body.addColorStop(1, paint.edge);
      g.shadowColor = paint.shade;
      g.shadowBlur = size / 16;
      g.shadowOffsetY = size / 40;
      g.fillStyle = body;
      g.beginPath();
      g.arc(c, c, r, 0, Math.PI * 2);
      g.fill();
      g.shadowColor = 'transparent';
      g.shadowBlur = 0;
      g.shadowOffsetY = 0;
      g.strokeStyle = `rgba(${paint.ink}, 0.12)`;
      g.stroke();

      const dot = Math.max(1, size / 300);
      for (const v of land()) {
        const [x, y, z] = turn(v, spin.current);
        if (z <= 0) continue;
        g.fillStyle = `rgba(${paint.ink}, ${0.14 + z * 0.56})`;
        g.fillRect(c + x * r - dot / 2, c - y * r - dot / 2, dot, dot);
      }

      // a point is visible in front of the globe, or above it where it sticks out past the edge
      const shows = ([x, y, z]: Vec) => z > 0 || x * x + y * y > 1;
      for (const [i, line] of ARCS.entries()) {
        const live = open[line.from] || open[line.to];
        const points = line.points.map((p) => turn(p, spin.current));
        g.strokeStyle = `rgba(${paint.ink}, ${live ? 0.6 : 0.18})`;
        g.lineWidth = live ? 1.4 : 1;
        g.beginPath();
        let drawing = false;
        for (const p of points) {
          if (!shows(p)) {
            drawing = false;
            continue;
          }
          if (drawing) g.lineTo(c + p[0] * r, c - p[1] * r);
          else g.moveTo(c + p[0] * r, c - p[1] * r);
          drawing = true;
        }
        g.stroke();
        const light = points[Math.floor((((time / 2600 + i * 0.27) % 1) * (points.length - 1)))]!;
        if (live && !still && shows(light)) {
          g.fillStyle = `rgb(${paint.red})`;
          g.shadowColor = `rgb(${paint.red})`;
          g.shadowBlur = 10;
          g.beginPath();
          g.arc(c + light[0] * r, c - light[1] * r, size / 190, 0, Math.PI * 2);
          g.fill();
          g.shadowBlur = 0;
        }
      }

      g.font = `600 ${Math.max(11, size / 36)}px Onest, system-ui, sans-serif`;
      g.textBaseline = 'middle';
      CENTRES.forEach((city, i) => {
        const [x, y, z] = turn(toVec(city.lon, city.lat), spin.current);
        if (z <= 0.05) return;
        const px = c + x * r;
        const py = c - y * r;
        if (open[i]) {
          const beat = still ? 0.5 : (time / 1800 + i * 0.3) % 1;
          g.strokeStyle = `rgba(${paint.open}, ${0.85 * (1 - beat)})`;
          g.lineWidth = 1.5;
          g.beginPath();
          g.arc(px, py, size / 110 + beat * (size / 30), 0, Math.PI * 2);
          g.stroke();
        }
        g.fillStyle = open[i] ? `rgb(${paint.open})` : paint.closed;
        g.beginPath();
        g.arc(px, py, size / 120, 0, Math.PI * 2);
        g.fill();
        // a rim in the background colour keeps the name readable over the dots
        const label = names[i] ?? '';
        g.strokeStyle = `rgba(${paint.rim}, ${0.5 + z * 0.4})`;
        g.lineWidth = 3;
        g.lineJoin = 'round';
        g.strokeText(label, px + size / 70, py - size / 60);
        g.fillStyle = `rgba(${paint.ink}, ${0.45 + z * 0.55})`;
        g.fillText(label, px + size / 70, py - size / 60);
      });
    };

    const tick = (time: number) => {
      const passed = Math.min(60, time - (last || time));
      last = time;
      if (dragX === null && !still) spin.current += passed * 0.000075;
      draw(time);
      frame = seen && !still ? requestAnimationFrame(tick) : 0;
    };
    const run = () => {
      last = 0;
      if (!frame && seen && !still) frame = requestAnimationFrame(tick);
    };
    redraw.current = () => draw(performance.now());

    const resize = new ResizeObserver(() => {
      size = el.clientWidth;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      el.width = size * ratio;
      el.height = size * ratio;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      redraw.current();
    });
    resize.observe(el);
    const watch = new IntersectionObserver(([entry]) => {
      seen = entry?.isIntersecting ?? true;
      run();
    });
    watch.observe(el);

    const down = (e: PointerEvent) => {
      dragX = e.clientX;
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (dragX === null || !size) return;
      spin.current += ((e.clientX - dragX) / size) * 3;
      dragX = e.clientX;
      redraw.current();
    };
    const up = () => {
      dragX = null;
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    run();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      watch.disconnect();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      redraw.current = () => {};
    };
  }, []);

  return <canvas ref={canvas} className="gl-globe" role="img" aria-label={t('globe.label')} />;
}
