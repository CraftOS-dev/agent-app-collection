/**
 * The chart kit (home-reports), drawn by hand in SVG from data: bars, a line
 * over bars, stacked bars, diverging bars, a donut (only for shares of a
 * whole), a sparkline, a heat strip (weekday by hour) and a horizontal bar
 * list. Hairline grids, mono tick labels, colour only with meaning (blue
 * --ro-rh the primary series, teal --ro-lh the secondary, red bad, amber
 * warn, green good, else ink and grey). Hover or keyboard focus shows a
 * crosshair and the exact figures; a click (or Enter) on a column picks it
 * for a drill-down. No motion beyond a 150 ms fade. Light and dark follow
 * the theme tokens.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { cn } from '../../../kit/index.ts';
import { t } from '../../lib/i18n.ts';

/* ---------------------------------------------------------------- basics */

export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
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

/** A round number at or above v (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 times a power of ten). */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const step = n <= 1 ? 1 : n <= 1.5 ? 1.5 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 3 ? 3 : n <= 4 ? 4 : n <= 5 ? 5 : n <= 6 ? 6 : n <= 8 ? 8 : 10;
  return step * p;
}

export const C = {
  rh: 'var(--ro-rh)',
  lh: 'var(--ro-lh)',
  bad: 'var(--ro-bad)',
  warn: 'var(--ro-warn)',
  good: 'var(--ro-good)',
  ink: 'var(--ro-ink)',
  ink2: 'var(--ro-ink-2)',
  muted: 'var(--ro-muted)',
  grey: 'var(--ro-line-2)',
  faint: 'var(--ro-faint)',
};

/** The tooltip: mono figures in a raised box above the point, kept inside the chart. */
export function ChartTip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }): React.JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(150);
  useEffect(() => {
    if (ref.current !== null && ref.current.offsetWidth !== w) setW(ref.current.offsetWidth);
  });
  const left = Math.max(0, Math.min(width - w, x - w / 2));
  return (
    <div ref={ref} role="presentation" className="ro-mono ro-num pointer-events-none absolute z-10 whitespace-nowrap rounded-[4px] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-2 py-1 text-[12px] leading-[17px] text-[var(--ro-ink)] shadow-[var(--ro-shadow)] transition-opacity duration-150" style={{ left, top: Math.max(0, y - 8), transform: 'translateY(-100%)' }}>
      {children}
    </div>
  );
}

/** One line of a tooltip: a swatch, a label and the figure. */
export function TipRow({ color, label, value, line }: { color?: string | undefined; label: ReactNode; value: ReactNode; line?: boolean | undefined }): React.JSX.Element {
  return (
    <div className="flex items-center gap-1.5">
      {color !== undefined && (line === true ? <span className="h-[2px] w-2.5 shrink-0" style={{ background: color }} /> : <span className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />)}
      <span className="text-[var(--ro-muted)]">{label}</span>
      <span className="ms-auto ps-3">{value}</span>
    </div>
  );
}

export function Legend({ items, className }: { items: { label: string; color: string; line?: boolean | undefined; dashed?: boolean | undefined }[]; className?: string | undefined }): React.JSX.Element {
  return (
    <span className={cn('ro-label flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-1.5">
          {it.line === true ? <span className={cn('h-0 w-3 border-t-[1.5px]', it.dashed === true && 'border-dashed')} style={{ borderColor: it.color }} /> : <span className="h-2.5 w-1.5 rounded-[1px]" style={{ background: it.color }} />}
          {it.label}
        </span>
      ))}
    </span>
  );
}

/** Keyboard on a chart: arrows move the focus, Home and End jump, Enter or Space picks. */
function useKeys(n: number, onPick: ((i: number) => void) | undefined): { focus: number | null; setFocus: (i: number | null) => void; onKeyDown: (e: KeyboardEvent) => void } {
  const [focus, setFocus] = useState<number | null>(null);
  const onKeyDown = (e: KeyboardEvent): void => {
    if (n === 0) return;
    const cur = focus ?? -1;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = Math.min(n - 1, cur + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = Math.max(0, cur < 0 ? n - 1 : cur - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    else if ((e.key === 'Enter' || e.key === ' ') && focus !== null && onPick !== undefined) {
      e.preventDefault();
      onPick(focus);
      return;
    } else if (e.key === 'Escape') {
      setFocus(null);
      return;
    }
    if (next !== null) {
      e.preventDefault();
      setFocus(next);
    }
  };
  return { focus, setFocus, onKeyDown };
}

/* ------------------------------------------------------------------ bars */

export interface BarSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
}

export interface BarLine {
  key: string;
  label: string;
  values: (number | null)[];
  color?: string | undefined;
  dashed?: boolean | undefined;
  /** Its own right axis (another unit than the bars). */
  axis?: 'right' | undefined;
  format?: ((v: number) => string) | undefined;
}

/**
 * Columns over a category axis: one series (bars), several (stacked), a
 * value below zero (diverging, with `colorOf`), a line over the bars (the
 * typical day, the compare period, or another unit on a right axis) and an
 * optional marker (now) at a fractional column. `onPick(i)` makes columns
 * clickable (drill-down).
 */
export function Bars({
  labels,
  series,
  line,
  format,
  tickFormat,
  height = 200,
  label,
  onPick,
  marker,
  markerLabel,
  tipTitle,
  colorOf,
  selected,
  minLabel = 34,
  floor = 1,
  className,
}: {
  labels: string[];
  series: BarSeries[];
  line?: BarLine | undefined;
  format: (v: number) => string;
  tickFormat?: ((v: number) => string) | undefined;
  height?: number | undefined;
  label: string;
  onPick?: ((i: number) => void) | undefined;
  marker?: number | null | undefined;
  markerLabel?: string | undefined;
  tipTitle?: ((i: number) => ReactNode) | undefined;
  colorOf?: ((i: number, v: number) => string) | undefined;
  selected?: number | null | undefined;
  minLabel?: number | undefined;
  /** The smallest top of the axis (an empty chart still shows a sensible scale). */
  floor?: number | undefined;
  className?: string | undefined;
}): React.JSX.Element {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const keys = useKeys(n, onPick);
  const live = useId();
  const at = hover ?? keys.focus;
  const right = line?.axis === 'right';
  const padL = 52;
  const padR = right ? 44 : 10;
  const padB = 22;
  const top = 12;
  const ih = Math.max(10, height - padB - top);
  const stackTop = labels.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.values[i] ?? 0), 0));
  const stackBot = labels.map((_, i) => series.reduce((a, s) => a + Math.min(0, s.values[i] ?? 0), 0));
  const lineVals = line !== undefined && !right ? line.values.map((v) => v ?? 0) : [];
  const hiRaw = Math.max(0, ...stackTop, ...lineVals) || (Math.min(0, ...stackBot) < 0 ? 0 : floor);
  const loRaw = Math.min(0, ...stackBot, ...lineVals);
  const span = niceMax(Math.max(hiRaw, -loRaw) * 1.12);
  const max = hiRaw > 0 ? (loRaw < 0 ? niceMax(hiRaw * 1.12) : span) : loRaw < 0 ? 0 : span;
  const min = loRaw < 0 ? -niceMax(-loRaw * 1.12) : 0;
  const rmax = right ? niceMax(Math.max(1, ...line.values.map((v) => v ?? 0)) * 1.12) : 1;
  const cw = n > 0 ? Math.max(0, (w - padL - padR) / n) : 0;
  const bx = (i: number): number => padL + i * cw;
  const y = (v: number): number => top + ih - ((v - min) / (max - min || 1)) * ih;
  const yr = (v: number): number => top + ih - (v / rmax) * ih;
  const ticks = (min < 0 ? [min, 0, max] : [0, max / 2, max]).filter((v, i, a) => a.findIndex((x) => (tickFormat ?? format)(x) === (tickFormat ?? format)(v)) === i);
  const every = Math.max(1, Math.ceil((n * minLabel) / Math.max(1, w - padL - padR)));
  const bw = Math.max(2, Math.min(cw * 0.62, 44));
  const pts = line !== undefined ? line.values.map((v, i) => (v === null ? null : ([bx(i) + cw / 2, right ? yr(v) : y(v)] as const))) : [];
  const segs: (readonly [number, number])[][] = [];
  let cur: (readonly [number, number])[] = [];
  for (const p of pts) {
    if (p === null) {
      if (cur.length > 0) segs.push(cur);
      cur = [];
    } else cur.push(p);
  }
  if (cur.length > 0) segs.push(cur);
  const tipY = (i: number): number => Math.min(y(stackTop[i] ?? 0), line !== undefined && line.values[i] !== null && line.values[i] !== undefined ? (right ? yr(line.values[i] ?? 0) : y(line.values[i] ?? 0)) : top + ih);
  return (
    <div
      ref={ref}
      tabIndex={0}
      role="group"
      aria-label={label}
      aria-describedby={live}
      onKeyDown={keys.onKeyDown}
      onBlur={() => keys.setFocus(null)}
      className={cn('ro-focus relative w-full min-w-0 rounded-[3px] outline-none', className)}
      style={{ height }}
      onMouseLeave={() => setHover(null)}
    >
      {w > 0 && (
        <svg width={w} height={height} className="block overflow-visible" aria-hidden>
          {ticks.map((tv, i) => (
            <g key={i}>
              <line x1={padL} x2={w - padR} y1={y(tv)} y2={y(tv)} stroke={tv === 0 && min < 0 ? 'var(--ro-line-2)' : 'var(--ro-hair)'} />
              <text x={padL - 6} y={y(tv) + 3.5} textAnchor="end" className="ro-mono" fontSize={10.5} fill="var(--ro-muted)">
                {(tickFormat ?? format)(tv)}
              </text>
            </g>
          ))}
          {min >= 0 && <line x1={padL} x2={w - padR} y1={y(0)} y2={y(0)} stroke="var(--ro-line)" />}
          {right && line !== undefined && (
            <>
              <text x={w - padR + 6} y={yr(rmax) + 3.5} className="ro-mono" fontSize={10.5} fill="var(--ro-ink-2)">
                {(line.format ?? format)(rmax)}
              </text>
              <text x={w - padR + 6} y={yr(0) + 3.5} className="ro-mono" fontSize={10.5} fill="var(--ro-ink-2)">
                {(line.format ?? format)(0)}
              </text>
            </>
          )}
          {selected !== null && selected !== undefined && selected >= 0 && selected < n && <rect x={bx(selected)} y={top} width={cw} height={ih} fill="var(--ro-active)" />}
          {at !== null && <line x1={bx(at) + cw / 2} x2={bx(at) + cw / 2} y1={top} y2={top + ih} stroke="var(--ro-ink)" opacity={0.16} />}
          {labels.map((lb, i) => {
            let up = 0;
            let down = 0;
            return (
              <g key={i + lb}>
                {series.map((s) => {
                  const v = s.values[i] ?? 0;
                  if (v === 0) return null;
                  const from = v > 0 ? up : down;
                  const to = from + v;
                  if (v > 0) up = to;
                  else down = to;
                  const y0 = y(Math.max(from, to));
                  const h = Math.abs(y(from) - y(to));
                  return <rect key={s.key} x={bx(i) + (cw - bw) / 2} y={y0} width={bw} height={Math.max(1.5, h)} rx={1.5} fill={colorOf !== undefined && series.length === 1 ? colorOf(i, v) : s.color} opacity={at === null || at === i ? 0.95 : 0.45} className="transition-opacity duration-150" />;
                })}
              </g>
            );
          })}
          {segs.map((sg, k) =>
            sg.length > 1 ? <polyline key={k} points={sg.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')} fill="none" stroke={line?.color ?? 'var(--ro-ink)'} strokeWidth={1.5} strokeDasharray={line?.dashed === true ? '4 3' : undefined} strokeLinejoin="round" strokeLinecap="round" /> : null,
          )}
          {pts.map((p, i) => (p !== null && (at === i || pts.length <= 31) ? <circle key={i} cx={p[0]} cy={p[1]} r={at === i ? 3 : 2} fill="var(--ro-panel)" stroke={line?.color ?? 'var(--ro-ink)'} strokeWidth={1.3} /> : null))}
          {marker !== null && marker !== undefined && marker >= 0 && marker <= n && (
            <g>
              <line x1={padL + marker * cw} x2={padL + marker * cw} y1={top - 2} y2={top + ih} stroke="var(--ro-ink-2)" strokeDasharray="2 3" />
              {markerLabel !== undefined && (
                <text x={padL + marker * cw + 4} y={top + 7} className="ro-mono" fontSize={10} fill="var(--ro-ink-2)">
                  {markerLabel}
                </text>
              )}
            </g>
          )}
          {labels.map((lb, i) =>
            (n - 1 - i) % every === 0 ? (
              <text key={'x' + i} x={bx(i) + cw / 2} y={height - 6} textAnchor="middle" className="ro-mono" fontSize={10.5} fill={selected === i ? 'var(--ro-ink)' : 'var(--ro-muted)'}>
                {lb}
              </text>
            ) : null,
          )}
          {labels.map((lb, i) => (
            <rect key={'h' + i} x={bx(i)} y={top} width={cw} height={ih + padB} fill="transparent" className={onPick !== undefined ? 'cursor-pointer' : undefined} onMouseEnter={() => setHover(i)} onClick={onPick !== undefined ? () => onPick(i) : undefined} />
          ))}
        </svg>
      )}
      {at !== null && w > 0 && at < n && (
        <ChartTip x={bx(at) + cw / 2} y={tipY(at)} width={w}>
          <div className="text-[var(--ro-muted)]">{tipTitle !== undefined ? tipTitle(at) : labels[at]}</div>
          {series.map((s) => (
            <TipRow key={s.key} color={colorOf !== undefined && series.length === 1 ? colorOf(at, s.values[at] ?? 0) : s.color} label={s.label} value={format(s.values[at] ?? 0)} />
          ))}
          {series.length > 1 && <TipRow label={t('rep.total')} value={format(stackTop[at] ?? 0)} />}
          {line !== undefined && line.values[at] !== null && line.values[at] !== undefined && <TipRow color={line.color ?? 'var(--ro-ink)'} line label={line.label} value={(line.format ?? format)(line.values[at] ?? 0)} />}
        </ChartTip>
      )}
      <span id={live} aria-live="polite" className="sr-only">
        {at !== null && at < n ? `${labels[at] ?? ''}: ${series.map((s) => s.label + ' ' + format(s.values[at] ?? 0)).join(', ')}${line !== undefined && line.values[at] !== null && line.values[at] !== undefined ? ', ' + line.label + ' ' + (line.format ?? format)(line.values[at] ?? 0) : ''}` : ''}
      </span>
    </div>
  );
}

/* ----------------------------------------------------------------- donut */

export interface Part {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** A donut for shares of a whole, with the parts as a list beside it (the figures stay readable). */
export function Donut({ parts, format, label, center, size = 132, onPick }: { parts: Part[]; format: (v: number) => string; label: string; center?: ReactNode; size?: number | undefined; onPick?: ((key: string) => void) | undefined }): React.JSX.Element {
  const shown = parts.filter((p) => p.value > 0);
  const total = shown.reduce((a, p) => a + p.value, 0);
  const keys = useKeys(shown.length, onPick !== undefined ? (i) => onPick(shown[i]?.key ?? '') : undefined);
  const [hover, setHover] = useState<number | null>(null);
  const at = hover ?? keys.focus;
  const live = useId();
  const sw = 14;
  const r = size / 2 - sw / 2 - 1;
  const circ = 2 * Math.PI * r;
  let acc = 0;
  const gap = shown.length > 1 ? 1.5 : 0;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
      <div tabIndex={0} role="group" aria-label={label} aria-describedby={live} onKeyDown={keys.onKeyDown} onBlur={() => keys.setFocus(null)} onMouseLeave={() => setHover(null)} className="ro-focus relative shrink-0 rounded-full outline-none" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ro-sunk)" strokeWidth={sw} />
          {total > 0 &&
            shown.map((p, i) => {
              const len = (p.value / total) * circ;
              const el = <circle key={p.key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={at === i ? sw + 3 : sw} strokeDasharray={`${Math.max(0.5, len - gap)} ${circ - Math.max(0.5, len - gap)}`} strokeDashoffset={-acc} opacity={at === null || at === i ? 1 : 0.45} className={cn('transition-opacity duration-150', onPick !== undefined && 'cursor-pointer')} onMouseEnter={() => setHover(i)} onClick={onPick !== undefined ? () => onPick(p.key) : undefined} />;
              acc += len;
              return el;
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
          {at !== null && shown[at] !== undefined ? (
            <>
              <span className="ro-label max-w-full truncate">{shown[at]?.label}</span>
              <span className="ro-mono ro-num text-[13px]">{Math.round(((shown[at]?.value ?? 0) / Math.max(1, total)) * 100)}%</span>
            </>
          ) : (
            center
          )}
        </div>
        <span id={live} aria-live="polite" className="sr-only">
          {at !== null && shown[at] !== undefined ? `${shown[at]?.label ?? ''} ${format(shown[at]?.value ?? 0)}, ${Math.round(((shown[at]?.value ?? 0) / Math.max(1, total)) * 100)}%` : ''}
        </span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- horizontal */

export interface ListBar {
  key: string;
  label: string;
  value: number;
  /** Words or a figure after the value ("42 sold", "18%"). */
  sub?: string | undefined;
  color?: string | undefined;
  /** The compare period's value: a tick on the track. */
  compare?: number | null | undefined;
}

const ROW = 'col-span-full grid min-h-8 min-w-0 grid-cols-subgrid items-center rounded-[3px] px-1 py-1 text-start';

function ListRowBody({ r, top, color, format, subs }: { r: ListBar; top: number; color: string; format: (v: number) => string; subs: boolean }): React.JSX.Element {
  return (
    <>
      <span className="ro-wrap min-w-0 text-[12px] leading-4 text-[var(--ro-ink-2)]" title={r.label}>
        {r.label}
      </span>
      <span className="relative h-2.5 min-w-0 rounded-[2px] bg-[var(--ro-sunk)]">
        {r.value > 0 && <span className="block h-full rounded-[2px]" style={{ width: `${Math.max(1.5, Math.min(100, (r.value / top) * 100))}%`, background: r.color ?? color }} />}
        {r.compare !== null && r.compare !== undefined && r.compare > 0 && <span aria-hidden className="absolute -top-0.5 h-3.5 w-[2px] rounded-full bg-[var(--ro-ink)]" style={{ insetInlineStart: `calc(${Math.min(100, (r.compare / top) * 100)}% - 1px)` }} />}
      </span>
      <span className="ro-mono ro-num min-w-[3rem] whitespace-nowrap text-end text-[12px]">{format(r.value)}</span>
      {subs && <span className="ro-num whitespace-nowrap text-end text-[12px] text-[var(--ro-muted)]">{r.sub ?? ''}</span>}
    </>
  );
}

/**
 * Horizontal bars, one labelled row per value (items, categories, servers,
 * tenders). Rows are buttons when `onPick` is given. A compare value shows
 * as an ink tick on the track.
 */
export function BarList({ rows, format, label, onPick, color = C.rh, max, selected, empty }: { rows: ListBar[]; format: (v: number) => string; label: string; onPick?: ((key: string) => void) | undefined; color?: string | undefined; max?: number | undefined; selected?: string | undefined; empty?: number | undefined }): React.JSX.Element {
  const top = max ?? Math.max(1, ...rows.map((r) => Math.max(r.value, r.compare ?? 0)));
  const subs = rows.some((r) => r.sub !== undefined);
  const fill = rows.length === 0 ? (empty ?? 0) : 0;
  const cols = subs ? 'grid-cols-[minmax(84px,34%)_minmax(0,1fr)_auto_auto]' : 'grid-cols-[minmax(84px,34%)_minmax(0,1fr)_auto]';
  return (
    <ul aria-label={label} className={cn('grid min-w-0 items-center gap-x-2.5', cols)}>
      {rows.map((r) => (
        <li key={r.key} className={cn('col-span-full grid min-w-0 grid-cols-subgrid items-center')}>
          {onPick !== undefined ? (
            <button type="button" onClick={() => onPick(r.key)} className={cn(ROW, 'ro-focus cursor-pointer transition-colors hover:bg-[var(--ro-hover)]', selected === r.key && 'bg-[var(--ro-active)]')}>
              <ListRowBody r={r} top={top} color={color} format={format} subs={subs} />
            </button>
          ) : (
            <div className={ROW}>
              <ListRowBody r={r} top={top} color={color} format={format} subs={subs} />
            </div>
          )}
        </li>
      ))}
      {Array.from({ length: fill }, (_, i) => (
        <li key={'e' + i} aria-hidden className="col-span-full grid min-h-8 min-w-0 grid-cols-subgrid items-center px-1 py-1">
          <span className="h-2 w-16 rounded-[2px] bg-[var(--ro-sunk)]" />
          <span className="h-2.5 min-w-0 rounded-[2px] bg-[var(--ro-sunk)]" />
          <span className="ro-mono ro-num min-w-[3rem] text-end text-[12px] text-[var(--ro-faint)]">{format(0)}</span>
          {subs && <span />}
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------ sparkline */

export function Sparkline({ values, width = 84, height = 24, color = 'var(--ro-ink-2)', className, label }: { values: number[]; width?: number | undefined; height?: number | undefined; color?: string | undefined; className?: string | undefined; label?: string | undefined }): React.JSX.Element {
  if (values.length < 2) return <svg width={width} height={height} className={className} aria-hidden />;
  let lo = Math.min(0, ...values);
  let hi = Math.max(...values);
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  const x = (i: number): number => (i / (values.length - 1)) * (width - 4) + 2;
  const y = (v: number): number => height - 3 - ((v - lo) / (hi - lo)) * (height - 6);
  return (
    <svg width={width} height={height} className={cn('shrink-0 overflow-visible', className)} role={label !== undefined ? 'img' : undefined} aria-label={label} aria-hidden={label === undefined}>
      <polyline points={values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} fill="none" stroke={color} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1] ?? 0)} r={2.2} fill={color} />
    </svg>
  );
}

/* ----------------------------------------------------------- heat strip */

/**
 * A heat strip: weekdays down, local hours across; the cell's blue deepens
 * with the value. Hover or arrows show the figure; a click picks the cell.
 */
export function HeatStrip({ rows, hours, cells, format, label, hourLabel, onPick }: { rows: { key: number; label: string }[]; hours: number[]; cells: { row: number; hour: number; value: number }[]; format: (v: number) => string; label: string; hourLabel: (h: number) => string; onPick?: ((row: number, hour: number) => void) | undefined }): React.JSX.Element {
  const [ref, w] = useWidth<HTMLDivElement>();
  const by = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cells) m.set(c.row + ':' + c.hour, c.value);
    return m;
  }, [cells]);
  const max = Math.max(1, ...cells.map((c) => c.value));
  const n = rows.length * hours.length;
  const keys = useKeys(n, onPick !== undefined ? (i) => onPick(rows[Math.floor(i / hours.length)]?.key ?? 0, hours[i % hours.length] ?? 0) : undefined);
  const [hover, setHover] = useState<number | null>(null);
  const at = hover ?? keys.focus;
  const live = useId();
  const padL = 40;
  const ch = 18;
  const top = 4;
  const cw = hours.length > 0 ? Math.max(4, (w - padL) / hours.length) : 0;
  const height = top + rows.length * ch + 20;
  const every = Math.max(1, Math.ceil((hours.length * 30) / Math.max(1, w - padL)));
  const val = (i: number): number => by.get((rows[Math.floor(i / hours.length)]?.key ?? 0) + ':' + (hours[i % hours.length] ?? 0)) ?? 0;
  return (
    <div ref={ref} tabIndex={0} role="group" aria-label={label} aria-describedby={live} onKeyDown={keys.onKeyDown} onBlur={() => keys.setFocus(null)} onMouseLeave={() => setHover(null)} className="ro-focus relative w-full min-w-0 rounded-[3px] outline-none" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} className="block" aria-hidden>
          {rows.map((r, ri) => (
            <g key={r.key}>
              <text x={padL - 8} y={top + ri * ch + ch / 2 + 3.5} textAnchor="end" className="ro-mono" fontSize={10.5} fill="var(--ro-muted)">
                {r.label}
              </text>
              {hours.map((h, hi) => {
                const v = by.get(r.key + ':' + h) ?? 0;
                const i = ri * hours.length + hi;
                return <rect key={h} x={padL + hi * cw + 1} y={top + ri * ch + 1} width={Math.max(1, cw - 2)} height={ch - 2} rx={2} fill={v > 0 ? 'var(--ro-rh)' : 'var(--ro-sunk)'} fillOpacity={v > 0 ? 0.1 + 0.9 * (v / max) : 1} stroke={at === i ? 'var(--ro-ink)' : 'none'} strokeWidth={1.2} className={onPick !== undefined ? 'cursor-pointer' : undefined} onMouseEnter={() => setHover(i)} onClick={onPick !== undefined ? () => onPick(r.key, h) : undefined} />;
              })}
            </g>
          ))}
          {hours.map((h, hi) =>
            (hours.length - 1 - hi) % every === 0 ? (
              <text key={'t' + h} x={padL + hi * cw + cw / 2} y={height - 5} textAnchor="middle" className="ro-mono" fontSize={10.5} fill="var(--ro-muted)">
                {hourLabel(h)}
              </text>
            ) : null,
          )}
        </svg>
      )}
      {at !== null && w > 0 && at < n && (
        <ChartTip x={padL + (at % hours.length) * cw + cw / 2} y={top + Math.floor(at / hours.length) * ch} width={w}>
          <div className="text-[var(--ro-muted)]">
            {rows[Math.floor(at / hours.length)]?.label} {hourLabel(hours[at % hours.length] ?? 0)}
          </div>
          <div>{format(val(at))}</div>
        </ChartTip>
      )}
      <span id={live} aria-live="polite" className="sr-only">
        {at !== null && at < n ? `${rows[Math.floor(at / hours.length)]?.label ?? ''} ${hourLabel(hours[at % hours.length] ?? 0)}: ${format(val(at))}` : ''}
      </span>
    </div>
  );
}
