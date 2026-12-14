/**
 * Charts drawn as SVG that fit their panel: list growth with the issues sent
 * marked on it, a sparkline, opens and clicks hour by hour, and aligned
 * horizontal bars. Every chart shows the exact figure, with its noun, on
 * hover, and grows in once when it mounts.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from '../../kit/index.ts';
import { count, day, num } from '../lib/format.ts';

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** A number that counts up to its value when it first shows and when it changes. */
export function CountUp({ value, format = num }: { value: number; format?: (v: number) => string }): React.JSX.Element {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0));
  const cur = useRef(shown);
  useEffect(() => {
    const from = cur.current;
    if (from === value || reducedMotion()) {
      cur.current = value;
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number): void => {
      const k = Math.min(1, (t - t0) / 650);
      const v = k >= 1 ? value : from + (value - from) * (1 - (1 - k) ** 3);
      cur.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(Math.round(shown))}</>;
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Round axis ticks covering [lo, hi]. */
function ticks(lo: number, hi: number, n = 4): number[] {
  if (hi <= lo) return [lo, lo + 1];
  const raw = (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw);
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; out.length < 12; v += step) {
    out.push(Math.round(v));
    if (v >= hi) break;
  }
  return out;
}

function Tip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }): React.JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const [left, setLeft] = useState(x);
  useLayoutEffect(() => {
    const w = ref.current?.offsetWidth ?? 0;
    setLeft(Math.max(0, Math.min(width - w, x - w / 2)));
  }, [x, width]);
  return (
    <div ref={ref} style={{ left, top: Math.max(0, y - 10), transform: 'translateY(-100%)' }} className="pointer-events-none absolute z-10 max-w-[260px] rounded-[5px] bg-[var(--nl-ink)] px-2 py-1.5 text-[11.5px] leading-4 text-[var(--nl-page)] shadow-[var(--nl-shadow-lg)]">
      {children}
    </div>
  );
}

/* -------------------------------------------------------------- sparkline */

export function Sparkline({ values, width = 96, height = 28, color = 'var(--nl-ink-2)', className }: { values: number[]; width?: number; height?: number; color?: string; className?: string }): React.JSX.Element {
  if (values.length < 2) return <span style={{ width, height }} className={cn('inline-block', className)} />;
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  const x = (i: number): number => (i / (values.length - 1)) * (width - 2) + 1;
  const y = (v: number): number => height - 2 - ((v - lo) / (hi - lo)) * (height - 4);
  const line = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `M${x(0)},${height} L${values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' L')} L${x(values.length - 1)},${height} Z`;
  return (
    <svg width={width} height={height} className={cn('shrink-0 overflow-visible', className)} aria-hidden>
      <path d={area} fill={color} opacity={0.1} />
      <polyline points={line} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1] ?? 0)} r={2.2} fill={color} />
    </svg>
  );
}

/* ------------------------------------------------------------ list growth */

export interface Marker {
  id: string;
  date: string;
  subject: string;
  recipients: number;
}

/**
 * Subscribers day by day, with a flag under each day an issue went out.
 * Hover shows the day's count and the issue; a click on a flag opens it.
 */
export function GrowthChart({ points, markers, height = 230, onMarker }: { points: { date: string; subscribers: number }[]; markers: Marker[]; height?: number; onMarker?: (id: string) => void }): React.JSX.Element {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padL = 44;
  const padR = 14;
  const padT = 14;
  const padB = 30;
  const w = Math.max(0, width - padL - padR);
  const h = height - padT - padB;
  const vals = points.map((p) => p.subscribers);
  const hi0 = Math.max(...vals, 1);
  const lo0 = Math.min(...vals, hi0);
  const lo1 = lo0 > hi0 * 0.6 ? Math.floor(lo0 * 0.9) : 0;
  const tk = ticks(lo1, hi0 + Math.max(1, (hi0 - lo1) * 0.05));
  const lo = tk[0] ?? 0;
  const hi = tk[tk.length - 1] ?? hi0;
  const x = (i: number): number => padL + (points.length <= 1 ? 0 : (i / (points.length - 1)) * w);
  const y = (v: number): number => padT + h - ((v - lo) / (hi - lo || 1)) * h;
  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.subscribers).toFixed(1)}`).join(' L');
  const gid = useMemo(() => 'g' + Math.random().toString(36).slice(2, 8), []);
  const byDate = useMemo(() => {
    const m = new Map<string, Marker[]>();
    for (const k of markers) m.set(k.date, [...(m.get(k.date) ?? []), k]);
    return m;
  }, [markers]);
  // Month starts, the first day and Today, minus any that would run into the next (narrow screens).
  const labels = useMemo(() => {
    const all = points.map((p, i) => ({ i, d: p.date })).filter((p, k) => k === 0 || p.d.endsWith('-01') || k === points.length - 1);
    if (width <= 0 || points.length < 2) return all;
    const px = (i: number): number => (i / (points.length - 1)) * width;
    const kept: typeof all = [];
    const last = all[all.length - 1];
    for (const l of all) {
      if (l === last) break;
      if (kept.length > 0 && px(l.i) - px(kept[kept.length - 1]?.i ?? 0) < 64) continue;
      if (last !== undefined && px(last.i) - px(l.i) < 64) continue;
      kept.push(l);
    }
    if (last !== undefined) kept.push(last);
    return kept;
  }, [points, width]);
  const hp = hover !== null ? points[hover] : undefined;
  const hm = hp !== undefined ? byDate.get(hp.date) : undefined;
  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }}>
      {width > 0 && points.length > 1 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label="Subscribers over the last 90 days"
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const i = Math.round(((e.clientX - r.left - padL) / (w || 1)) * (points.length - 1));
            setHover(Math.max(0, Math.min(points.length - 1, i)));
          }}
          onMouseLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--nl-accent)" stopOpacity={0.2} />
              <stop offset="100%" stopColor="var(--nl-accent)" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          {tk.map((t) => (
            <g key={t}>
              <line x1={padL} x2={padL + w} y1={y(t)} y2={y(t)} stroke="var(--nl-hair)" />
              <text x={padL - 8} y={y(t) + 3.5} textAnchor="end" fontSize="10.5" fill="var(--nl-muted)" className="nl-num">
                {num(t)}
              </text>
            </g>
          ))}
          {labels.map((m, k) => (
            <text key={m.d + k} x={x(m.i)} y={height - 6} textAnchor={k === 0 ? 'start' : m.i === points.length - 1 ? 'end' : 'middle'} fontSize="10.5" fill="var(--nl-muted)">
              {m.i === points.length - 1 ? 'Today' : day(m.d)}
            </text>
          ))}
          <path d={`M${x(0)},${y(lo)} L${line} L${x(points.length - 1)},${y(lo)} Z`} fill={`url(#${gid})`} />
          <path d={`M${line}`} fill="none" stroke="var(--nl-accent)" strokeWidth={2} strokeLinejoin="round" pathLength={2000} className="nl-draw" style={{ ['--len' as string]: 2000 }} />
          {points.map((p, i) =>
            byDate.has(p.date) ? (
              <g key={p.date} onClick={() => onMarker?.(byDate.get(p.date)?.[0]?.id ?? '')} style={{ cursor: onMarker ? 'pointer' : undefined }}>
                <line x1={x(i)} x2={x(i)} y1={y(p.subscribers) + 4} y2={padT + h} stroke="var(--nl-ink)" strokeOpacity={0.25} strokeDasharray="2 3" />
                <circle cx={x(i)} cy={padT + h} r={5} fill="var(--nl-page)" stroke="var(--nl-ink)" strokeWidth={1.6} />
                <circle cx={x(i)} cy={y(p.subscribers)} r={3} fill="var(--nl-ink)" />
              </g>
            ) : null,
          )}
          {hp !== undefined && hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + h} stroke="var(--nl-line)" strokeDasharray="3 3" />
              <circle cx={x(hover)} cy={y(hp.subscribers)} r={4} fill="var(--nl-page)" stroke="var(--nl-accent)" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
      {hp !== undefined && hover !== null && (
        <Tip x={x(hover)} y={y(hp.subscribers)} width={width}>
          <span className="block text-[10.5px] opacity-75">{day(hp.date)}</span>
          <span className="nl-num font-semibold">{count(hp.subscribers, 'subscriber')}</span>
          {hm?.map((m) => (
            <span key={m.id} className="mt-1 block truncate">
              Sent: {m.subject} ({count(m.recipients, 'person', 'people')})
            </span>
          ))}
        </Tip>
      )}
    </div>
  );
}

/* --------------------------------------------- opens and clicks by hour */

export function HourChart({ hours, height = 160 }: { hours: { hour: number; opened: number; clicked: number }[]; height?: number }): React.JSX.Element {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padL = 32;
  const padB = 22;
  const padT = 10;
  const w = Math.max(0, width - padL - 6);
  const h = height - padT - padB;
  const hi = Math.max(1, ...hours.map((x) => x.opened));
  const tk = ticks(0, hi, 3);
  const top = tk[tk.length - 1] ?? hi;
  const bw = hours.length > 0 ? w / hours.length : 0;
  const y = (v: number): number => padT + h - (v / (top || 1)) * h;
  const hv = hover !== null ? hours[hover] : undefined;
  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Opens and clicks in the first 48 hours" onMouseLeave={() => setHover(null)}>
          {tk.map((t) => (
            <g key={t}>
              <line x1={padL} x2={padL + w} y1={y(t)} y2={y(t)} stroke="var(--nl-hair)" />
              <text x={padL - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="var(--nl-muted)" className="nl-num">
                {num(t)}
              </text>
            </g>
          ))}
          {hours.map((b, i) => (
            <g key={b.hour} onMouseEnter={() => setHover(i)}>
              <rect x={padL + i * bw} y={padT} width={bw} height={h} fill="transparent" />
              <rect x={padL + i * bw + bw * 0.15} y={y(b.opened)} width={bw * 0.7} height={padT + h - y(b.opened)} rx={1.5} fill="var(--nl-ink)" opacity={hover === i ? 0.45 : 0.22} className="nl-grow" />
              <rect x={padL + i * bw + bw * 0.15} y={y(b.clicked)} width={bw * 0.7} height={padT + h - y(b.clicked)} rx={1.5} fill="var(--nl-accent)" className="nl-grow" />
            </g>
          ))}
          {[0, 12, 24, 36, 48].map((hr) => (
            <text key={hr} x={padL + hr * bw + bw / 2} y={height - 6} textAnchor="middle" fontSize="10" fill="var(--nl-muted)">
              {hr === 0 ? 'Sent' : `${hr} h`}
            </text>
          ))}
        </svg>
      )}
      {hv !== undefined && hover !== null && (
        <Tip x={padL + hover * bw + bw / 2} y={y(hv.opened)} width={width}>
          <span className="block text-[10.5px] opacity-75">{hv.hour === 0 ? 'First hour' : `Hour ${hv.hour + 1}`}</span>
          <span className="block">{count(hv.opened, 'open')}</span>
          <span className="block">{count(hv.clicked, 'click')}</span>
        </Tip>
      )}
    </div>
  );
}

/* ------------------------------------------------------ horizontal bars */

/** Aligned bars: label, bar, and the figure with its noun. */
export function HBars({ items, noun, className, onPick, picked }: { items: { label: ReactNode; value: number; title?: string }[]; noun: [string, string]; className?: string; onPick?: (index: number) => void; picked?: number }): React.JSX.Element {
  const hi = Math.max(1, ...items.map((i) => i.value));
  return (
    // One grid for every row, so the bars line up whatever the width of each count.
    <ul className={cn('grid grid-cols-[minmax(0,1fr)_minmax(60px,38%)_auto] items-center gap-x-3 gap-y-2 text-[12.5px]', className)}>
      {items.map((it, k) => (
        <li key={k} className="contents">
          {onPick !== undefined ? (
            <button type="button" title={it.title} onClick={() => onPick(k)} className={cn('nl-focus min-w-0 truncate text-left underline-offset-2 hover:text-[var(--nl-ink)] hover:underline', picked === k ? 'font-medium text-[var(--nl-ink)] underline' : 'text-[var(--nl-ink-2)]')}>
              {it.label}
            </button>
          ) : (
            <span title={it.title} className="min-w-0 truncate text-[var(--nl-ink-2)]">{it.label}</span>
          )}
          <span className="h-1.5 overflow-hidden rounded-full bg-[var(--nl-sunken)]">
            <span className="block h-full rounded-full bg-[var(--nl-ink)] opacity-70 transition-[width] duration-500" style={{ width: `${(it.value / hi) * 100}%` }} />
          </span>
          <span className="nl-num whitespace-nowrap text-right text-[var(--nl-ink-2)]">{count(it.value, noun[0], noun[1])}</span>
        </li>
      ))}
    </ul>
  );
}
