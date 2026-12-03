/**
 * Stock charts drawn from data in SVG, in the reports kit's look (hairline
 * grid, mono ticks, a crosshair with the exact figures): a line over time
 * (stock value, unit cost) and the menu engineering scatter (popularity
 * against contribution margin with the two threshold lines and the four
 * quadrants named). Colour only with meaning.
 */
import { useId, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from '../../../kit/index.ts';
import { ChartTip, C, niceMax, TipRow, useWidth } from '../reports/charts.tsx';
import { t } from '../../lib/i18n.ts';
import { CLASS_COLOR } from './bits.tsx';
import type { EngClass } from './types.ts';

/** A line (with a soft area) over points in time. */
export function TrendLine({ points, format, tick, label, height = 180, color = C.rh, area = true, tipTitle, step }: { points: { x: string; y: number }[]; format: (v: number) => string; tick?: ((v: number) => string) | undefined; label: string; height?: number | undefined; color?: string | undefined; area?: boolean | undefined; tipTitle: (i: number) => ReactNode; step?: boolean | undefined }): React.JSX.Element {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const gid = useId().replace(/:/g, '');
  const padR = 10;
  const padT = 10;
  const padB = 22;
  const ih = height - padT - padB;
  const n = points.length;
  const ys = points.map((p) => p.y);
  const hiRaw = Math.max(0, ...ys);
  const loRaw = Math.min(0, ...ys);
  const hi = niceMax(hiRaw * 1.08 || 1);
  const lo = loRaw < 0 ? -niceMax(-loRaw * 1.08) : 0;
  const padL = Math.max(36, Math.max(...[lo, (lo + hi) / 2, hi].map((v) => (tick ?? format)(v).length)) * 6.6 + 12);
  const iw = Math.max(10, w - padL - padR);
  const X = (i: number): number => padL + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const Y = (v: number): number => padT + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const path = useMemo(() => {
    if (n === 0) return '';
    let d = 'M' + X(0) + ',' + Y(points[0]?.y ?? 0);
    for (let i = 1; i < n; i++) {
      const p = points[i];
      if (p === undefined) continue;
      if (step === true) d += ' H' + X(i) + ' V' + Y(p.y);
      else d += ' L' + X(i) + ',' + Y(p.y);
    }
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, w, hi, lo, step]);
  const ticks = [lo, lo + (hi - lo) / 2, hi];
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(iw / 64))));
  const cur = at !== null ? points[at] : undefined;
  return (
    <div ref={ref} className="relative w-full select-none" role="img" aria-label={label}>
      {w > 0 && (
        <svg width={w} height={height} className="block" onMouseLeave={() => setAt(null)}>
          <defs>
            <linearGradient id={'g' + gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.18" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((v, i) => (
            <g key={i}>
              <line x1={padL} x2={w - padR} y1={Y(v)} y2={Y(v)} stroke="var(--ro-hair)" />
              <text x={padL - 6} y={Y(v) + 3.5} textAnchor="end" className="ro-mono fill-[var(--ro-muted)] text-[10.5px]">
                {(tick ?? format)(v)}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            (i % every === 0 && (i === n - 1 || n - 1 - i >= every * 0.7)) || i === n - 1 ? (
              <text key={p.x + i} x={X(i)} y={height - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} className="ro-mono fill-[var(--ro-muted)] text-[10.5px]">
                {p.x}
              </text>
            ) : null,
          )}
          {area === true && n > 1 && <path d={path + ' V' + Y(lo) + ' H' + X(0) + ' Z'} fill={'url(#g' + gid + ')'} />}
          <path d={path} fill="none" stroke={color} strokeWidth={1.6} />
          {n === 1 && <circle cx={X(0)} cy={Y(points[0]?.y ?? 0)} r={3} fill={color} />}
          {cur !== undefined && at !== null && (
            <g>
              <line x1={X(at)} x2={X(at)} y1={padT} y2={padT + ih} stroke="var(--ro-line-2)" />
              <circle cx={X(at)} cy={Y(cur.y)} r={3.5} fill="var(--ro-raised)" stroke={color} strokeWidth={1.6} />
            </g>
          )}
          <rect
            x={padL}
            y={padT}
            width={iw}
            height={ih}
            fill="transparent"
            onMouseMove={(e) => {
              const r = (e.currentTarget as SVGRectElement).getBoundingClientRect();
              const f = (e.clientX - r.left) / Math.max(1, r.width);
              setAt(Math.max(0, Math.min(n - 1, Math.round(f * (n - 1)))));
            }}
          />
        </svg>
      )}
      {cur !== undefined && at !== null && (
        <ChartTip x={X(at)} y={Y(cur.y)} width={w}>
          <div className="mb-0.5 text-[var(--ro-muted)]">{tipTitle(at)}</div>
          <TipRow color={color} label={label} value={format(cur.y)} line />
        </ChartTip>
      )}
    </div>
  );
}

export interface Dot {
  key: string;
  name: string;
  x: number;
  y: number;
  cls: EngClass | null;
  size: number;
}

/**
 * Menu engineering: popularity (mix share, x) against contribution margin
 * (y), the popularity threshold and the average margin as dashed lines,
 * the four quadrants named in their corners. A dot opens the dish.
 */
export function Scatter({ dots, xLine, yLine, formatX, formatY, label, onPick, selected, height = 300 }: { dots: Dot[]; xLine: number; yLine: number | null; formatX: (v: number) => string; formatY: (v: number) => string; label: string; onPick: (key: string) => void; selected?: string | undefined; height?: number | undefined }): React.JSX.Element {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const padL = 76;
  const padR = 14;
  const padT = 14;
  const padB = 30;
  const iw = Math.max(10, w - padL - padR);
  const ih = height - padT - padB;
  const xs = dots.map((d) => d.x).concat([xLine]);
  const ysAll = dots.map((d) => d.y).concat(yLine !== null ? [yLine] : []);
  const xHi = Math.max(0.0001, ...xs) * 1.15;
  const yHiRaw = Math.max(0, ...ysAll);
  const yLoRaw = Math.min(0, ...ysAll);
  const yHi = niceMax(yHiRaw * 1.15 || 1);
  const yLo = yLoRaw < 0 ? -niceMax(-yLoRaw * 1.15) : 0;
  const X = (v: number): number => padL + (v / xHi) * iw;
  const Y = (v: number): number => padT + ih - ((v - yLo) / (yHi - yLo || 1)) * ih;
  const xT = X(xLine);
  const yT = yLine !== null ? Y(yLine) : null;
  const corner = (k: EngClass, x: number, y: number, anchor: 'start' | 'end'): React.JSX.Element => (
    <text x={x} y={y} textAnchor={anchor} className="ro-mono text-[10.5px] uppercase tracking-wider" fill={CLASS_COLOR[k]}>
      {t('stock.eng.' + k)}
    </text>
  );
  const hot = dots.find((d) => d.key === (hover ?? ''));
  return (
    <div ref={ref} className="relative w-full select-none">
      {w > 0 && (
        <svg width={w} height={height} className="block" role="group" aria-label={label}>
          <line x1={padL} x2={w - padR} y1={padT + ih} y2={padT + ih} stroke="var(--ro-line)" />
          <line x1={padL} x2={padL} y1={padT} y2={padT + ih} stroke="var(--ro-line)" />
          {[yLo, (yLo + yHi) / 2, yHi].map((v, i) => (
            <text key={i} x={padL - 6} y={Y(v) + 3.5} textAnchor="end" className="ro-mono fill-[var(--ro-muted)] text-[10.5px]">
              {formatY(v)}
            </text>
          ))}
          {[0, xHi / 2, xHi].map((v, i) => (
            <text key={i} x={X(v)} y={height - 14} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'} className="ro-mono fill-[var(--ro-muted)] text-[10.5px]">
              {formatX(v)}
            </text>
          ))}
          <text x={w - padR} y={height - 2} textAnchor="end" className="ro-mono fill-[var(--ro-faint)] text-[10px] uppercase">
            {t('stock.eng.axis_x')}
          </text>
          <text transform={`translate(10 ${padT + ih / 2}) rotate(-90)`} textAnchor="middle" className="ro-mono fill-[var(--ro-faint)] text-[10px] uppercase">
            {t('stock.eng.axis_y')}
          </text>
          <line x1={xT} x2={xT} y1={padT} y2={padT + ih} stroke="var(--ro-line-2)" strokeDasharray="4 3" />
          {yT !== null && <line x1={padL} x2={w - padR} y1={yT} y2={yT} stroke="var(--ro-line-2)" strokeDasharray="4 3" />}
          {corner('star', w - padR - 4, padT + 12, 'end')}
          {corner('puzzle', padL + 6, padT + 12, 'start')}
          {corner('plowhorse', w - padR - 4, padT + ih - 6, 'end')}
          {corner('dog', padL + 6, padT + ih - 6, 'start')}
          {dots.map((d) => {
            const on = d.key === selected || d.key === hover;
            return (
              <g
                key={d.key}
                role="button"
                tabIndex={0}
                aria-label={d.name + ': ' + (d.cls !== null ? t('stock.eng.' + d.cls) : t('stock.eng.unknown'))}
                className="ro-focus cursor-pointer outline-none"
                onMouseEnter={() => setHover(d.key)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(d.key)}
                onBlur={() => setHover(null)}
                onClick={() => onPick(d.key)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPick(d.key);
                  }
                }}
              >
                <circle cx={X(d.x)} cy={Y(d.y)} r={Math.max(5, Math.min(13, d.size))} fill={d.cls !== null ? CLASS_COLOR[d.cls] : 'var(--ro-faint)'} fillOpacity={on ? 0.95 : 0.7} stroke={on ? 'var(--ro-ink)' : 'var(--ro-raised)'} strokeWidth={on ? 2 : 1} className="transition-[fill-opacity] duration-150" />
              </g>
            );
          })}
        </svg>
      )}
      {hot !== undefined && (
        <ChartTip x={X(hot.x)} y={Y(hot.y) - 8} width={w}>
          <div className={cn('mb-0.5 font-sans font-medium text-[var(--ro-ink)]')}>{hot.name}</div>
          <TipRow label={t('stock.eng.mix')} value={formatX(hot.x)} />
          <TipRow label={t('stock.eng.cm')} value={formatY(hot.y)} />
        </ChartTip>
      )}
    </div>
  );
}
