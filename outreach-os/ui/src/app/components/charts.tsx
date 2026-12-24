/**
 * Charts drawn from data (copied from Venture OS, trimmed): pure SVG and
 * HTML on the theme tokens, a tooltip on hover, one movement on first draw
 * (bars rise once, a stage bar sweeps once), never again; nothing loops.
 *
 *   <BarChart labels={days} series={[{ key: 'sent', label: 'Emails sent', values, color: 'var(--oo-f4)' }]} />
 *   <StageBar parts={[{ key: 'added', label: 'Added', value: 3, color: COLUMN_COLOR.added }]} />
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from '../../kit/index.ts';
import { num } from '../lib/format.ts';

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

function reducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** False on the first paint, true right after: the one movement. */
export function useDrawn(): boolean {
  const [drawn, setDrawn] = useState(reducedMotion);
  useEffect(() => {
    if (drawn) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setDrawn(true)));
    return () => cancelAnimationFrame(id);
  }, [drawn]);
  return drawn;
}

export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) {
    if (min === 0) return [0, 1];
    return min > 0 ? [0, min] : [min, 0];
  }
  const span = max - min;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const err = raw / mag;
  const step = Math.max(1, (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.abs(v) < step / 1e6 ? 0 : v);
  return out;
}

function TipBox({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }): React.JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(160);
  useLayoutEffect(() => {
    if (ref.current !== null) setW(ref.current.offsetWidth);
  });
  const flip = x + 12 + w > width && x - 12 - w >= 0;
  const left = flip ? x - 12 - w : Math.min(Math.max(0, x + 12), Math.max(0, width - w));
  return (
    <div ref={ref} role="tooltip" style={{ left, top: Math.max(0, y) }} className="pointer-events-none absolute z-10 min-w-[120px] rounded-[4px] bg-[var(--oo-ink)] px-2.5 py-1.5 text-[12px] leading-[17px] text-[var(--oo-on-ink)] shadow-[var(--oo-shadow-lg)]">
      {children}
    </div>
  );
}

function TipRow({ color, label, value }: { color: string; label: string; value: string }): React.JSX.Element {
  return (
    <div className="flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden className="inline-block size-2 rounded-[2px]" style={{ background: color }} />
      <span className="min-w-0 flex-1 opacity-80">{label}</span>
      <span className="oo-mono oo-num">{value}</span>
    </div>
  );
}

/** A small legend: squares and 12px labels. */
export function Legend({ items, className }: { items: { label: string; color: string }[]; className?: string | undefined }): React.JSX.Element {
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12px] text-[var(--oo-muted)]', className)}>
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2 rounded-[2px]" style={{ background: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

export interface BarSeries {
  key: string;
  label: string;
  values: number[];
  color: string;
}

const AXIS = 'oo-mono fill-[var(--oo-muted)] text-[12px]';

/** Grouped bars per day; they rise once on first draw. */
/** A line over the bars on its own scale (0 to its maximum), drawn once: the cumulative reply rate. */
export interface BarLine {
  label: string;
  values: number[];
  color: string;
  format: (v: number) => string;
}

export function BarChart({ labels, tips, series, height = 140, label, line }: { labels: string[]; tips?: string[] | undefined; series: BarSeries[]; height?: number | undefined; label: string; line?: BarLine | undefined }): React.JSX.Element {
  const [ref, width] = useWidth<HTMLDivElement>();
  const drawn = useDrawn();
  const clip = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [hover, setHover] = useState<number | null>(null);
  const f = { left: 28, right: line !== undefined ? 40 : 4, top: 6, bottom: 20 };
  const n = labels.length;
  const hi = Math.max(1, ...series.flatMap((s) => s.values));
  const ticks = niceTicks(0, hi, 2);
  const y1 = ticks[ticks.length - 1] ?? hi;
  const pw = Math.max(10, width - f.left - f.right);
  const ph = Math.max(10, height - f.top - f.bottom);
  const band = n > 0 ? pw / n : pw;
  const Y = (v: number): number => f.top + ph - (v / (y1 || 1)) * ph;
  const zeroY = Y(0);
  const groups = Math.max(1, series.length);
  const barW = Math.max(2, Math.min(12, (band * 0.7) / groups));
  const cx = (i: number): number => f.left + band * i + band / 2;
  // A label needs about 64 px; the last one (Today) always shows and the ones crowding it step aside.
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 64))));
  return (
    <div ref={ref} className="relative w-full min-w-0" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const i = Math.floor((e.clientX - r.left - f.left) / band);
            setHover(i >= 0 && i < n ? i : null);
          }}
          onPointerLeave={() => setHover(null)}
          className="block touch-pan-y overflow-visible"
        >
          <defs>
            <clipPath id={clip}>
              <rect x={0} y={-4} width={width} height={zeroY + 4} />
            </clipPath>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={f.left} x2={f.left + pw} y1={Y(t)} y2={Y(t)} style={{ stroke: t === 0 ? 'var(--oo-line)' : 'var(--oo-hair)' }} strokeWidth={1} shapeRendering="crispEdges" />
              <text x={f.left - 8} y={Y(t)} dy="0.32em" textAnchor="end" className={AXIS}>
                {num(t)}
              </text>
            </g>
          ))}
          {hover !== null && <rect x={f.left + band * hover} y={f.top} width={band} height={ph} style={{ fill: 'var(--oo-hover)' }} />}
          <g clipPath={`url(#${clip})`}>
            <g style={{ transformOrigin: `0px ${zeroY}px`, transform: drawn ? 'scaleY(1)' : 'scaleY(0)', transition: 'transform 700ms cubic-bezier(0.2, 0.7, 0.2, 1)' }}>
              {labels.map((_, i) => (
                <g key={i}>
                  {series.map((s, si) => {
                    const v = s.values[i] ?? 0;
                    if (v <= 0) return null;
                    const x = cx(i) - (barW * groups) / 2 + si * barW;
                    return <rect key={s.key} x={x + 0.5} y={Y(v)} width={Math.max(1, barW - 1)} height={Math.max(1, zeroY - Y(v))} rx={1.5} style={{ fill: s.color }} />;
                  })}
                </g>
              ))}
            </g>
          </g>
          {line !== undefined &&
            (() => {
              const top = Math.max(1, ...line.values);
              const LY = (v: number): number => f.top + ph - (v / top) * ph;
              const d = line.values.map((v, i) => `${i === 0 ? 'M' : 'L'}${cx(i).toFixed(1)},${LY(v).toFixed(1)}`).join('');
              return (
                <g>
                  <path d={d} fill="none" style={{ stroke: line.color }} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="oo-draw" />
                  <text x={f.left + pw + 6} y={LY(top)} dy="0.32em" className={AXIS}>
                    {line.format(top)}
                  </text>
                  <text x={f.left + pw + 6} y={LY(0)} dy="0.32em" className={AXIS}>
                    {line.format(0)}
                  </text>
                </g>
              );
            })()}
          {labels.map((l, i) =>
            (n - 1 - i) % every === 0 ? (
              i !== n - 1 && (n - 1 - i) * band < 64 ? null : (
                <text key={i} x={cx(i)} y={height - 4} textAnchor={i === n - 1 ? 'end' : 'middle'} className={AXIS}>
                  {l}
                </text>
              )
            ) : null,
          )}
        </svg>
      )}
      {hover !== null && width > 0 && (
        <TipBox x={cx(hover)} y={f.top} width={width}>
          <div className="mb-0.5 font-medium">{tips?.[hover] ?? labels[hover]}</div>
          {series.map((s) => (
            <TipRow key={s.key} color={s.color} label={s.label} value={num(s.values[hover] ?? 0)} />
          ))}
          {line !== undefined && <TipRow color={line.color} label={line.label} value={line.format(line.values[hover] ?? 0)} />}
        </TipBox>
      )}
    </div>
  );
}

export interface StagePart {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** One outreach's people as a segmented bar (a segment per column, closed in grey); widths move with the data. */
export function StageBar({ parts, className }: { parts: StagePart[]; className?: string | undefined }): React.JSX.Element {
  const drawn = useDrawn();
  const total = parts.reduce((s, p) => s + p.value, 0);
  const title = parts
    .filter((p) => p.value > 0)
    .map((p) => `${p.label} ${num(p.value)}`)
    .join(', ');
  return (
    <span role="img" aria-label={title === '' ? 'No people yet' : title} title={title === '' ? 'No people yet' : title} className={cn('flex h-2 min-w-0 overflow-hidden rounded-full bg-[var(--oo-sunk)]', className)}>
      <span className="flex h-full min-w-0 gap-px transition-[width] duration-700 ease-out" style={{ width: drawn ? '100%' : '0%' }}>
        {total > 0 &&
          parts.map((p) =>
            p.value > 0 ? <span key={p.key} className="h-full min-w-[2px] transition-[flex-grow] duration-[400ms] ease-out" style={{ flexGrow: p.value, flexBasis: 0, background: p.color }} /> : null,
          )}
      </span>
    </span>
  );
}
