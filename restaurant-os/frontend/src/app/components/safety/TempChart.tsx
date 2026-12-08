/**
 * A temperature point's readings over a period: the safe band shaded green,
 * a line through the readings, out of range readings as red dots, a hairline
 * grid with mono ticks. Hover or focus a dot for the exact reading.
 */
import { useMemo, useState } from 'react';
import { fmtDay, time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { fmtTemp } from './bits.tsx';
import type { TempLog, Unit } from './types.ts';

const W = 640;
const PAD = { l: 48, r: 8, t: 8, b: 20 };

function ms(at: string): number {
  return Date.parse(at.replace(' ', 'T'));
}

export function TempChart({ logs, min, max, unit, from, to, height = 150, label }: { logs: TempLog[]; min: number | null; max: number | null; unit: Unit; from: string; to: string; height?: number | undefined; label: string }): React.JSX.Element {
  const [hover, setHover] = useState<TempLog | null>(null);
  const H = height;
  const geo = useMemo(() => {
    const t0 = Date.parse(`${from}T00:00:00Z`) - 14 * 3600000;
    const t1 = Date.parse(`${to}T00:00:00Z`) + 38 * 3600000;
    const span0 = logs.length > 0 ? Math.min(...logs.map((l) => ms(l.at))) : t0;
    const span1 = logs.length > 0 ? Math.max(...logs.map((l) => ms(l.at))) : t1;
    const x0 = Math.min(t0, span0);
    const x1 = Math.max(t1, span1);
    const vals = logs.map((l) => l.value).concat([min, max].filter((v): v is number => v !== null));
    let lo = vals.length > 0 ? Math.min(...vals) : 0;
    let hi = vals.length > 0 ? Math.max(...vals) : 10;
    if (hi - lo < 4) {
      lo -= 2;
      hi += 2;
    }
    const pad = (hi - lo) * 0.15;
    lo = Math.floor(lo - pad);
    hi = Math.ceil(hi + pad);
    const x = (v: number): number => PAD.l + ((v - x0) / Math.max(1, x1 - x0)) * (W - PAD.l - PAD.r);
    const y = (v: number): number => PAD.t + (1 - (v - lo) / Math.max(1e-9, hi - lo)) * (H - PAD.t - PAD.b);
    const step = Math.max(1, Math.round((hi - lo) / 4));
    const ticks: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
    const days: { x: number; label: string }[] = [];
    const nDays = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
    const every = Math.max(1, Math.ceil(nDays / 7));
    for (let i = 0; i < nDays; i += every) {
      const d = new Date(Date.parse(`${from}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10);
      days.push({ x: x(Date.parse(`${d}T12:00:00Z`)), label: fmtDay(d, { year: 'never' }) });
    }
    return { x, y, lo, hi, ticks, days };
  }, [logs, min, max, from, to, H]);
  const bandTop = max !== null ? geo.y(max) : PAD.t;
  const bandBottom = min !== null ? geo.y(min) : H - PAD.b;
  const path = logs.map((l, i) => `${i === 0 ? 'M' : 'L'}${geo.x(ms(l.at)).toFixed(1)},${geo.y(l.value).toFixed(1)}`).join(' ');
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={label}>
        <rect x={PAD.l} y={bandTop} width={W - PAD.l - PAD.r} height={Math.max(0, bandBottom - bandTop)} fill="var(--ro-good-soft)" />
        {max !== null && <line x1={PAD.l} x2={W - PAD.r} y1={geo.y(max)} y2={geo.y(max)} stroke="var(--ro-good)" strokeDasharray="3 3" strokeWidth={1} />}
        {min !== null && <line x1={PAD.l} x2={W - PAD.r} y1={geo.y(min)} y2={geo.y(min)} stroke="var(--ro-good)" strokeDasharray="3 3" strokeWidth={1} />}
        {geo.ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={geo.y(v)} y2={geo.y(v)} stroke="var(--ro-hair)" strokeWidth={1} />
            <text x={PAD.l - 6} y={geo.y(v) + 3.5} textAnchor="end" fontSize={10} fill="var(--ro-muted)" fontFamily="var(--ro-mono)">
              {`${v} °${String(unit).toUpperCase()}`}
            </text>
          </g>
        ))}
        {geo.days.map((d) => (
          <text key={d.label + d.x} x={d.x} y={H - 5} textAnchor="middle" fontSize={10} fill="var(--ro-muted)" fontFamily="var(--ro-mono)">
            {d.label}
          </text>
        ))}
        {logs.length > 1 && <path d={path} fill="none" stroke="var(--ro-ink-2)" strokeWidth={1.25} strokeLinejoin="round" />}
        {logs.map((l) => (
          <circle
            key={l.id}
            cx={geo.x(ms(l.at))}
            cy={geo.y(l.value)}
            r={hover?.id === l.id ? 5 : l.ok ? 3 : 4.5}
            fill={l.ok ? 'var(--ro-panel)' : 'var(--ro-bad)'}
            stroke={l.ok ? 'var(--ro-ink-2)' : 'var(--ro-bad)'}
            strokeWidth={1.5}
            tabIndex={0}
            onMouseEnter={() => setHover(l)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(l)}
            onBlur={() => setHover(null)}
            className="cursor-pointer outline-none transition-[r] duration-150"
          >
            <title>{`${fmtTemp(l.value, unit)} · ${fmtDay(l.day, { year: 'never' })} ${time(l.at)}`}</title>
          </circle>
        ))}
      </svg>
      <div aria-live="polite" className="pointer-events-none absolute end-2 top-1 text-[12px]">
        {hover !== null && (
          <span className="rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-1.5 py-0.5 shadow-[var(--ro-shadow)]">
            <span className={hover.ok ? 'ro-mono' : 'ro-mono text-[var(--ro-bad)]'}>{fmtTemp(hover.value, unit)}</span>
            <span className="ms-1.5 text-[var(--ro-muted)]">{`${fmtDay(hover.day, { year: 'never' })} ${time(hover.at)}`}</span>
          </span>
        )}
      </div>
      {logs.length === 0 && <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[12px] text-[var(--ro-muted)]">{t('safety.temps.no_readings')}</div>}
    </div>
  );
}
