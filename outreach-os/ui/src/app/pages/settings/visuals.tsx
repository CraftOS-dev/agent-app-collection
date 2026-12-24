/**
 * Settings drawn (REDESIGN R4):
 *
 *   <SendWindow>  a 24-hour bar per day of the week, the send hours shaded on
 *                 the send days; drag either end (or focus it and use the
 *                 arrow keys, 15 minutes a step) to change the hours; a day's
 *                 name turns it on or off
 *   <FollowPlan>  the first email and each follow-up on one line, spaced by
 *                 the business days between them; it moves as the numbers change
 */
import { useEffect, useRef, useState } from 'react';
import { cn } from '../../../kit/index.ts';
import { num, plural } from '../../lib/format.ts';
import type { DayCode } from '../../lib/types.ts';

const DAY_LIST: { value: DayCode; label: string }[] = [
  { value: 'mon', label: 'Mon' },
  { value: 'tue', label: 'Tue' },
  { value: 'wed', label: 'Wed' },
  { value: 'thu', label: 'Thu' },
  { value: 'fri', label: 'Fri' },
  { value: 'sat', label: 'Sat' },
  { value: 'sun', label: 'Sun' },
];

const STEP = 15;
const DAY_MIN = 24 * 60;

function toMin(hhmm: string): number {
  const [h = '0', m = '0'] = hhmm.split(':');
  return Math.max(0, Math.min(DAY_MIN, Number(h) * 60 + Number(m)));
}

function toHhmm(min: number): string {
  const m = Math.max(0, Math.min(DAY_MIN - 1, Math.round(min)));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function SendWindow({ start, end, days, onHours, onDays }: { start: string; end: string; days: DayCode[]; onHours: (start: string, end: string) => void; onDays: (days: DayCode[]) => void }): React.JSX.Element {
  const [win, setWin] = useState({ a: toMin(start), b: toMin(end) });
  const drag = useRef<{ end: 'a' | 'b'; bar: HTMLElement } | null>(null);
  useEffect(() => {
    if (drag.current === null) setWin({ a: toMin(start), b: toMin(end) });
  }, [start, end]);
  const commit = (w: { a: number; b: number }): void => {
    const s = toHhmm(w.a);
    const e = toHhmm(w.b);
    if (s !== start || e !== end) onHours(s, e);
  };
  const at = (x: number, bar: HTMLElement): number => {
    const r = bar.getBoundingClientRect();
    return Math.round((((x - r.left) / Math.max(1, r.width)) * DAY_MIN) / STEP) * STEP;
  };
  const move = (which: 'a' | 'b', v: number, w = win): { a: number; b: number } => (which === 'a' ? { a: Math.max(0, Math.min(w.b - 30, v)), b: w.b } : { a: w.a, b: Math.min(DAY_MIN - 1, Math.max(w.a + 30, v)) });
  const pct = (m: number): string => `${(m / DAY_MIN) * 100}%`;
  const toggle = (d: DayCode): void => {
    const on = days.includes(d);
    if (on && days.length === 1) return;
    onDays(DAY_LIST.map((x) => x.value).filter((x) => (x === d ? !on : days.includes(x))));
  };
  const handle = (which: 'a' | 'b', label: string, row: string): React.JSX.Element => (
    <span
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={DAY_MIN}
      aria-valuenow={win[which]}
      aria-valuetext={toHhmm(win[which])}
      data-oo-handle={which}
      data-row={row}
      onPointerDown={(e) => {
        const bar = (e.currentTarget.parentElement as HTMLElement | null) ?? null;
        if (bar === null) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { end: which, bar };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d === null) return;
        setWin((w) => move(d.end, at(e.clientX, d.bar), w));
      }}
      onPointerUp={() => {
        if (drag.current === null) return;
        drag.current = null;
        setWin((w) => {
          commit(w);
          return w;
        });
      }}
      onKeyDown={(e) => {
        const k = e.key;
        const dv = k === 'ArrowLeft' || k === 'ArrowDown' ? -STEP : k === 'ArrowRight' || k === 'ArrowUp' ? STEP : k === 'PageDown' ? -60 : k === 'PageUp' ? 60 : 0;
        if (dv === 0) return;
        e.preventDefault();
        const w = move(which, win[which] + dv);
        setWin(w);
        commit(w);
      }}
      className="oo-focus group absolute top-1/2 z-[1] flex h-7 w-4 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center rounded-[4px] transition-colors duration-150 hover:bg-[var(--oo-hover)]"
      style={{ left: pct(win[which]) }}
    >
      <span aria-hidden className="h-[18px] w-[5px] rounded-[2px] border border-[var(--oo-ink)] bg-[var(--oo-page)] transition-[background-color] duration-150 group-hover:bg-[var(--oo-ink)]" />
    </span>
  );
  return (
    <div data-oo-window="" className="flex min-w-0 flex-col gap-1.5">
      <div className="grid grid-cols-[40px_minmax(0,1fr)] gap-x-3">
        <span />
        <div aria-hidden className="relative h-4">
          {[0, 6, 12, 18, 24].map((h) => (
            <span key={h} className={cn('oo-mono oo-num absolute top-0 text-[12px] leading-4 text-[var(--oo-muted)]', h === 0 ? '' : h === 24 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: `${(h / 24) * 100}%` }}>
              {String(h).padStart(2, '0')}
            </span>
          ))}
        </div>
      </div>
      {DAY_LIST.map((d) => {
        const on = days.includes(d.value);
        return (
          <div key={d.value} className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-3">
            <button type="button" aria-pressed={on} onClick={() => toggle(d.value)} title={on ? `Stop sending on ${d.label}` : `Send on ${d.label}`} className={cn('oo-focus oo-tap rounded-[4px] px-1 py-0.5 text-left text-[12px] font-medium transition-colors duration-150 hover:bg-[var(--oo-hover)]', on ? 'text-[var(--oo-ink)]' : 'text-[var(--oo-muted)] line-through decoration-[var(--oo-line-2)]')}>
              {d.label}
            </button>
            <div className="relative h-6">
              <span aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-[var(--oo-line-2)]" />
              {[6, 12, 18].map((h) => (
                <span key={h} aria-hidden className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-[var(--oo-line)]" style={{ left: `${(h / 24) * 100}%` }} />
              ))}
              {on && (
                <>
                  <span aria-hidden className="absolute top-1/2 h-3.5 -translate-y-1/2 rounded-[3px] bg-[var(--oo-active)] ring-1 ring-inset ring-[var(--oo-line-2)]" style={{ left: pct(win.a), width: `${((win.b - win.a) / DAY_MIN) * 100}%` }} />
                  {handle('a', `Send from, ${d.label}`, d.value)}
                  {handle('b', `Send until, ${d.label}`, d.value)}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function FollowPlan({ followups, wait }: { followups: number; wait: number }): React.JSX.Element {
  const total = Math.max(1, followups * wait);
  const marks = [{ day: 0, text: 'First email' }, ...Array.from({ length: followups }, (_, i) => ({ day: (i + 1) * wait, text: `Follow-up ${i + 1}` }))];
  const pos = (day: number): string => (followups === 0 ? '6px' : `calc(6px + (100% - 200px) * ${day / total})`);
  const label = followups === 0 ? 'One email, no follow-ups' : `First email, then ${plural(followups, 'follow-up')} ${plural(wait, 'business day')} apart; it stops when anyone replies`;
  const dot = (i: number): React.JSX.Element => <span aria-hidden className={cn('size-[11px] shrink-0 rounded-full border border-[var(--oo-ink)]', i === 0 ? 'bg-[var(--oo-ink)]' : 'bg-[var(--oo-page)]')} />;
  const stop = <span aria-hidden className="size-[11px] shrink-0 rounded-[2px] border border-[var(--oo-ink)] bg-[var(--oo-page)]" />;
  return (
    <div data-oo-followplan="" role="img" aria-label={label} className="min-w-0">
      {/* Wide: one line, each email at its day. */}
      <div className="relative hidden h-[64px] min-w-0 @xl:block">
        <span aria-hidden className="absolute left-[6px] right-[6px] top-[11px] h-px bg-[var(--oo-line-2)]" />
        {marks.map((m, i) => (
          <span key={i} className="absolute top-[6px] flex -translate-x-[5px] flex-col items-start gap-1.5 transition-[left] duration-300 ease-out" style={{ left: pos(m.day) }}>
            {dot(i)}
            <span className="whitespace-nowrap text-[12px] leading-4 text-[var(--oo-ink-2)]">{m.text}</span>
            <span className="oo-mono oo-num whitespace-nowrap text-[12px] leading-4 text-[var(--oo-muted)]">{`Day ${num(m.day)}`}</span>
          </span>
        ))}
        <span className="absolute right-0 top-[6px] flex flex-col items-end gap-1.5">
          {stop}
          <span className="whitespace-nowrap text-right text-[12px] leading-4 text-[var(--oo-ink-2)]">Stops on a reply</span>
        </span>
      </div>
      {/* Narrow: top to bottom. */}
      <ol className="relative flex flex-col gap-2.5 @xl:hidden">
        <span aria-hidden className="absolute bottom-[6px] left-[5px] top-[6px] w-px bg-[var(--oo-line-2)]" />
        {marks.map((m, i) => (
          <li key={i} className="relative flex items-center gap-3">
            {dot(i)}
            <span className="text-[12px] leading-4 text-[var(--oo-ink-2)]">{m.text}</span>
            <span className="oo-mono oo-num text-[12px] leading-4 text-[var(--oo-muted)]">{`Day ${num(m.day)}`}</span>
          </li>
        ))}
        <li className="relative flex items-center gap-3">
          {stop}
          <span className="text-[12px] leading-4 text-[var(--oo-ink-2)]">Stops on a reply</span>
        </li>
      </ol>
    </div>
  );
}
