/**
 * The day timeline: rows are tables grouped by area, columns are 15-minute
 * slots, bookings are bars from their time to their end. Above the rows,
 * the pacing bar of each slot: covers booked to start then against the
 * shift's pacing (amber when full, red over it).
 *
 * Drag a bar (a booking still to come) to move it to another table or time:
 * it lifts off the grid and follows the pointer exactly, the cell it would
 * land in is outlined (red when the table is taken, blocked or too small),
 * and on release it settles into that cell (or back where it was). A mouse
 * lifts after a few pixels; a finger holds a moment first so a swipe still
 * scrolls. Tap a bar to open it; tap an empty cell to book there.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Armchair, Cake, Link2, Sparkle, TriangleAlert, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { time } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import type { BTable, Booking, DayData } from './types.ts';
import { WAITING } from './types.ts';
import { STATUS_ICON, blockSpan, holdOf, hhmm, mins, statusWord } from './util.tsx';

export interface TimelineProps {
  data: DayData;
  nowMin: number;
  touch?: boolean | undefined;
  /** The host stand: start half an hour before now. */
  compact?: boolean | undefined;
  /** A booking picked (to seat it on the floor). */
  selected?: string | null | undefined;
  canEdit: boolean;
  onOpen: (b: Booking) => void;
  onEmpty?: ((table: BTable | null, time: string) => void) | undefined;
  onMove?: ((b: Booking, to: { time: string; tables: string[] }) => Promise<boolean>) | undefined;
  className?: string | undefined;
}

type Row = { kind: 'area'; id: string; name: string } | { kind: 'table'; table: BTable } | { kind: 'unassigned' };

interface Drag {
  b: Booking;
  row: string;
  pointer: number;
  touch: boolean;
  dx: number;
  dy: number;
  w: number;
  h: number;
  x0: number;
  y0: number;
  sx: number;
  sy: number;
  px: number;
  py: number;
  lifted: boolean;
  moved: boolean;
  timer: number | null;
}

interface Target {
  table: string;
  minute: number;
  ok: boolean;
}

const SHOWN = new Set(['booked', 'confirmed', 'late', 'seated', 'finished']);
const SEATED_FILL = 'color-mix(in srgb, var(--ro-ink-2) 64%, var(--ro-page))';

function barStyle(b: Booking): CSSProperties {
  const dashed = b.source === 'walk_in';
  switch (b.status) {
    case 'late':
      return { background: 'var(--ro-warn-soft)', color: 'var(--ro-warn)', border: '1.5px solid var(--ro-warn)' };
    case 'seated':
      return { background: SEATED_FILL, color: 'var(--ro-page)', border: `1.5px ${dashed ? 'dashed' : 'solid'} ${SEATED_FILL}` };
    case 'finished':
      return { background: 'var(--ro-sunk)', color: 'var(--ro-muted)', border: '1px solid var(--ro-line)' };
    case 'confirmed':
      return { background: 'var(--ro-raised)', color: 'var(--ro-ink)', border: '1.5px solid var(--ro-ink)' };
    default:
      return { background: 'var(--ro-raised)', color: 'var(--ro-ink)', border: `1.5px ${dashed ? 'dashed' : 'solid'} var(--ro-line-2)` };
  }
}

function rangeOf(d: DayData, compact: boolean, nowMin: number): [number, number] {
  let a = Infinity;
  let b = -Infinity;
  for (const s of d.shifts) {
    a = Math.min(a, mins(s.from));
    b = Math.max(b, mins(s.to) + (s.turn['3-4'] ?? 90));
  }
  for (const bk of d.bookings) {
    if (!SHOWN.has(bk.status)) continue;
    const [s, e] = holdOf(bk);
    a = Math.min(a, s);
    b = Math.max(b, e);
  }
  if (!Number.isFinite(a)) {
    a = 11 * 60;
    b = 23 * 60;
  }
  a = Math.floor(a / 60) * 60;
  b = Math.ceil(b / 60) * 60;
  if (compact && d.day === d.today) {
    a = Math.max(a, Math.floor((nowMin - 30) / 15) * 15);
    b = Math.max(b, a + 180);
  }
  return [a, Math.max(b, a + 120)];
}

export function Timeline({ data, nowMin, touch = false, compact = false, selected, canEdit, onOpen, onEmpty, onMove, className }: TimelineProps): React.JSX.Element {
  const W = touch ? 44 : compact ? 38 : 36;
  const H = touch ? 52 : 40;
  const LABEL = touch ? 76 : 72;
  const HEAD = 30;
  const PACE = 34;
  const [start, end] = useMemo(() => rangeOf(data, compact, nowMin), [data, compact, nowMin]);
  const cols = Math.round((end - start) / 15);
  const today = data.day === data.today;
  const scroller = useRef<HTMLDivElement | null>(null);
  const ghost = useRef<HTMLDivElement | null>(null);
  const drag = useRef<Drag | null>(null);
  const [lift, setLift] = useState<Drag | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [settling, setSettling] = useState<string | null>(null);

  const visible = useMemo(() => data.bookings.filter((b) => SHOWN.has(b.status)), [data.bookings]);
  const unassigned = visible.filter((b) => b.tables.length === 0);
  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    if (unassigned.length > 0) out.push({ kind: 'unassigned' });
    for (const a of data.areas) {
      out.push({ kind: 'area', id: a.id, name: a.name });
      for (const tb of data.tables) if (tb.area === a.id) out.push({ kind: 'table', table: tb });
    }
    return out;
  }, [data.areas, data.tables, unassigned.length]);
  const tableById = useMemo(() => new Map(data.tables.map((x) => [x.id, x])), [data.tables]);

  const pacing = useMemo(() => {
    const out = new Map<string, { pacing: number | null; booked: number }>();
    for (const s of data.shifts) for (const sl of s.slots) out.set(sl.time, { pacing: sl.pacing, booked: sl.booked });
    return out;
  }, [data.shifts]);
  const closed = useMemo(() => {
    const open: [number, number][] = data.shifts.map((s) => [mins(s.from), mins(s.to) + 15]);
    const out: [number, number][] = [];
    let cur = start;
    for (const [a, b] of open.sort((x, y) => x[0] - y[0])) {
      if (a > cur) out.push([cur, Math.min(a, end)]);
      cur = Math.max(cur, b);
    }
    if (cur < end) out.push([cur, end]);
    return data.shifts.length === 0 ? [] : out;
  }, [data.shifts, start, end]);

  const x = (m: number): number => ((m - start) / 15) * W;

  // Open on now (today) or on the first shift.
  const opened = useRef<string>('');
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el === null || opened.current === data.day + ':' + start) return;
    opened.current = data.day + ':' + start;
    const focus = today ? nowMin - 45 : data.shifts.length > 0 ? mins(data.shifts[0]?.from ?? '00:00') - 15 : start;
    el.scrollLeft = Math.max(0, x(focus));
  });

  /* ------------------------------------------------------------ dragging */

  const movable = (b: Booking): boolean => canEdit && onMove !== undefined && WAITING.includes(b.status);

  const fits = useCallback(
    (b: Booking, table: string, minute: number): boolean => {
      const [s, e] = holdOf(b);
      const dur = e - s;
      const tables = b.tables.includes(table) ? b.tables : [table];
      if (table === '') return false;
      let seats = 0;
      for (const tb of tables) {
        const def = tableById.get(tb);
        if (def === undefined) return false;
        seats += def.seats;
        for (const o of data.bookings) {
          if (o.id === b.id || !['booked', 'confirmed', 'late', 'seated'].includes(o.status) || !o.tables.includes(tb)) continue;
          const [os, oe] = holdOf(o);
          if (os < minute + dur && minute < oe) return false;
        }
        for (const bl of data.blocks) {
          if (bl.tables.length > 0 && !bl.tables.includes(tb)) continue;
          const [ba, bb] = blockSpan(bl);
          if (ba < minute + dur && minute < bb) return false;
        }
      }
      return seats >= b.party;
    },
    [data.bookings, data.blocks, tableById],
  );

  const targetAt = (cx: number, cy: number, d: Drag): Target | null => {
    const sc = scroller.current;
    if (sc === null) return null;
    const r = sc.getBoundingClientRect();
    const [s, e] = holdOf(d.b);
    const left = cx - d.dx - r.left + sc.scrollLeft - LABEL;
    let minute = start + Math.round(left / W) * 15;
    minute = Math.max(start, Math.min(minute, end - (e - s)));
    const under = document.elementFromPoint(cx, cy) as HTMLElement | null;
    const row = under?.closest<HTMLElement>('[data-row]')?.dataset['row'];
    if (row === undefined) return null;
    return { table: row, minute, ok: fits(d.b, row, minute) };
  };

  const lifted = (d: Drag): void => {
    d.lifted = true;
    setLift({ ...d });
  };

  const onDown = (e: React.PointerEvent<HTMLButtonElement>, b: Booking, row: string): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const d: Drag = { b, row, pointer: e.pointerId, touch: e.pointerType !== 'mouse', dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height, x0: r.left, y0: r.top, sx: e.clientX, sy: e.clientY, px: e.clientX, py: e.clientY, lifted: false, moved: false, timer: null };
    drag.current = d;
    if (!movable(b)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (d.touch)
      d.timer = window.setTimeout(() => {
        if (drag.current === d && !d.moved) lifted(d);
      }, 280);
  };

  const onMoveP = (e: React.PointerEvent<HTMLButtonElement>): void => {
    const d = drag.current;
    if (d === null || e.pointerId !== d.pointer) return;
    const dist = Math.hypot(e.clientX - d.sx, e.clientY - d.sy);
    d.px = e.clientX;
    d.py = e.clientY;
    if (!d.lifted) {
      if (dist > (d.touch ? 8 : 4)) {
        d.moved = true;
        if (d.timer !== null) window.clearTimeout(d.timer);
        if (!d.touch && movable(d.b)) lifted(d);
      }
      if (!d.lifted) return;
    }
    const g = ghost.current;
    if (g !== null) g.style.transform = `translate3d(${e.clientX - d.dx}px, ${e.clientY - d.dy}px, 0) scale(1.03)`;
    const sc = scroller.current;
    if (sc !== null) {
      const r = sc.getBoundingClientRect();
      if (e.clientX > r.right - 36) sc.scrollLeft += 12;
      else if (e.clientX < r.left + LABEL + 24) sc.scrollLeft -= 12;
      if (e.clientY > r.bottom - 28) sc.scrollTop += 10;
      else if (e.clientY < r.top + HEAD + PACE + 12) sc.scrollTop -= 10;
    }
    const tg = targetAt(e.clientX, e.clientY, d);
    setTarget((cur) => (cur !== null && tg !== null && cur.table === tg.table && cur.minute === tg.minute && cur.ok === tg.ok ? cur : tg));
  };

  const finish = (): void => {
    drag.current = null;
    setLift(null);
    setTarget(null);
    setSettling(null);
  };

  const settle = (to: { x: number; y: number } | null, d: Drag, done: () => void): void => {
    const g = ghost.current;
    if (g === null) return done();
    const xx = to !== null ? to.x : d.x0;
    const yy = to !== null ? to.y : d.y0;
    setSettling(d.b.id);
    const anim = g.animate([{ transform: g.style.transform }, { transform: `translate3d(${xx}px, ${yy}px, 0) scale(1)` }], { duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' });
    anim.onfinish = done;
  };

  const onUp = (e: React.PointerEvent<HTMLButtonElement>): void => {
    const d = drag.current;
    if (d === null || e.pointerId !== d.pointer) return;
    if (d.timer !== null) window.clearTimeout(d.timer);
    if (!d.lifted) {
      drag.current = null;
      if (!d.moved) onOpen(d.b);
      return;
    }
    const tg = targetAt(e.clientX, e.clientY, d) ?? target;
    const same = tg !== null && tg.minute === mins(d.b.time) && d.b.tables.includes(tg.table);
    if (tg === null || !tg.ok || same || onMove === undefined) {
      settle(null, d, finish);
      return;
    }
    const sc = scroller.current;
    const rowEl = sc?.querySelector<HTMLElement>(`[data-row="${tg.table}"]`);
    const rr = rowEl?.getBoundingClientRect();
    const sr = sc?.getBoundingClientRect();
    const to = rr !== undefined && sr !== undefined && sc !== null && sc !== undefined ? { x: sr.left - sc.scrollLeft + LABEL + x(tg.minute) + 1, y: rr.top + 4 } : null;
    const tables = d.b.tables.includes(tg.table) ? d.b.tables : [tg.table];
    settle(to, d, () => {
      finish();
      void onMove(d.b, { time: hhmm(tg.minute), tables });
    });
  };

  const onCancel = (e: React.PointerEvent<HTMLButtonElement>): void => {
    const d = drag.current;
    if (d === null || e.pointerId !== d.pointer) return;
    if (d.timer !== null) window.clearTimeout(d.timer);
    if (d.lifted) settle(null, d, finish);
    else drag.current = null;
  };

  // A finger that lifted a bar must not scroll the timeline under it.
  useEffect(() => {
    const el = scroller.current;
    if (el === null) return;
    const stop = (ev: TouchEvent): void => {
      if (drag.current !== null && drag.current.lifted) ev.preventDefault();
    };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => el.removeEventListener('touchmove', stop);
  }, []);

  /* -------------------------------------------------------------- render */

  const barOf = (b: Booking, row: string, link: boolean): React.JSX.Element => {
    const [s, e] = holdOf(b);
    const left = x(s) + 1;
    const width = Math.max(18, ((e - s) / 15) * W - 3);
    const Icon = STATUS_ICON[b.status];
    const narrow = width < 76;
    const sel = selected === b.id;
    const hidden = (lift !== null && lift.b.id === b.id) || settling === b.id;
    const allergic = b.allergies.codes.length > 0 || b.allergies.note !== '';
    return (
      <button
        key={b.id + ':' + row}
        type="button"
        data-booking={b.id}
        aria-label={`${b.name}, ${b.party}, ${time(b.time)}, ${statusWord(b.status)}`}
        aria-pressed={sel}
        onPointerDown={(ev) => onDown(ev, b, row)}
        onPointerMove={onMoveP}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            onOpen(b);
          }
        }}
        className={cn('ro-focus absolute top-1 flex cursor-pointer select-none items-center gap-1 overflow-hidden rounded-[5px] px-1.5 text-start text-[12px] font-medium leading-4 transition-[opacity,box-shadow] duration-150 hover:brightness-[0.97] dark:hover:brightness-110', hidden && 'opacity-30', movable(b) && 'touch-pan-x touch-pan-y', sel && 'shadow-[0_0_0_2.5px_var(--ro-rh)]')}
        style={{ ...barStyle(b), left, width, height: H - 8 }}
      >
        {link ? <Link2 size={12} strokeWidth={2} aria-hidden className="shrink-0 opacity-80" /> : <Icon size={12} strokeWidth={2} aria-hidden className="shrink-0 opacity-90" />}
        {b.source === 'agent' && <Sparkle size={11} strokeWidth={2} aria-hidden className="shrink-0" />}
        {!narrow && <span className="min-w-0 truncate">{b.name}</span>}
        <span className="ro-mono ro-num ms-auto flex shrink-0 items-center gap-0.5 text-[11px] opacity-90">
          {allergic && <TriangleAlert size={11} strokeWidth={2.2} aria-hidden className="text-[var(--ro-bad)]" />}
          {b.occasion !== '' && !narrow && <Cake size={11} strokeWidth={2} aria-hidden />}
          <Users size={11} strokeWidth={2} aria-hidden />
          {b.party}
        </span>
      </button>
    );
  };

  const nowX = today ? x(nowMin) : -1;
  const hours: number[] = [];
  for (let m = Math.ceil(start / 60) * 60; m < end; m += 60) hours.push(m);
  const grid: CSSProperties = {
    backgroundImage: `linear-gradient(to right, var(--ro-line) 1px, transparent 1px), linear-gradient(to right, var(--ro-hair) 1px, transparent 1px)`,
    backgroundSize: `${W * 4}px 100%, ${W}px 100%`,
    backgroundPosition: `${x(Math.ceil(start / 60) * 60)}px 0, 0 0`,
  };

  const blocksOn = (table: string): { from: number; to: number; reason: string }[] => data.blocks.filter((bl) => bl.tables.includes(table)).map((bl) => ({ from: Math.max(start, blockSpan(bl)[0]), to: Math.min(end, blockSpan(bl)[1]), reason: bl.reason }));
  const wide = data.blocks.filter((bl) => bl.tables.length === 0);

  return (
    // A chart of the day: time runs left to right in every language (the bars are placed by x), its words still read in theirs.
    <div ref={scroller} dir="ltr" className={cn('ro-scroll relative h-full min-h-0 overflow-auto overscroll-contain bg-[var(--ro-raised)]', className)} data-timeline="">
      <div className="relative" style={{ width: LABEL + cols * W, minHeight: '100%' }}>
        {/* Hours */}
        <div className="sticky top-0 z-20 flex border-b border-[var(--ro-line)] bg-[var(--ro-panel)]" style={{ height: HEAD }}>
          <div className="sticky start-0 z-30 shrink-0 border-e border-[var(--ro-line)] bg-[var(--ro-panel)]" style={{ width: LABEL }} />
          <div className="relative shrink-0" style={{ width: cols * W }}>
            {hours.map((m) => (
              <span key={m} className="ro-mono ro-num absolute top-0 flex h-full items-center ps-1.5 text-[11px] text-[var(--ro-ink-2)]" style={{ left: x(m) }}>
                {time(hhmm(m))}
              </span>
            ))}
            {today && nowX >= 0 && nowX <= cols * W && <span aria-hidden className="absolute bottom-0 h-2 w-2 -translate-x-1/2 rounded-full bg-[var(--ro-rh)]" style={{ left: nowX }} />}
          </div>
        </div>
        {/* Pacing */}
        <div className="sticky z-20 flex border-b border-[var(--ro-line)] bg-[var(--ro-panel)]" style={{ top: HEAD, height: PACE }}>
          <div className="ro-label sticky start-0 z-30 flex shrink-0 items-center border-e border-[var(--ro-line)] bg-[var(--ro-panel)] ps-2.5 !text-[var(--ro-muted)]" style={{ width: LABEL }}>
            {t('bk.pacing')}
          </div>
          <div className="relative shrink-0" style={{ width: cols * W }}>
            {Array.from({ length: cols }, (_, i) => {
              const tm = hhmm(start + i * 15);
              const p = pacing.get(tm);
              if (p === undefined) return null;
              const cap = p.pacing;
              const ratio = cap === null ? (p.booked > 0 ? 0.35 : 0) : cap === 0 ? (p.booked > 0 ? 1 : 0) : Math.min(1, p.booked / cap);
              const tone = cap !== null && p.booked > cap ? 'var(--ro-bad)' : cap !== null && p.booked === cap && cap > 0 ? 'var(--ro-warn)' : 'var(--ro-rh)';
              return (
                <div key={tm} data-pace={tm} title={cap === null ? t('bk.pace_open', { n: p.booked }) : t('bk.pace_of', { n: p.booked, cap })} className="absolute top-0 flex h-full flex-col items-center justify-end pb-0.5" style={{ left: i * W, width: W }}>
                  <div className="relative w-[60%] overflow-hidden rounded-[2px] bg-[var(--ro-sunk)]" style={{ height: 12 }}>
                    <div className="absolute inset-x-0 bottom-0 rounded-[2px] transition-[height] duration-150" style={{ height: `${Math.round(ratio * 100)}%`, background: tone }} />
                  </div>
                  <span className="ro-mono ro-num text-[10.5px] leading-[14px]" style={{ color: tone === 'var(--ro-rh)' ? 'var(--ro-ink-2)' : tone }}>
                    {p.booked === 0 ? '' : cap === null ? p.booked : `${p.booked}/${cap}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        {/* Rows */}
        <div className="relative">
          {rows.map((r) => {
            if (r.kind === 'area')
              return (
                <div key={'a:' + r.id} className="flex border-b border-[var(--ro-hair)] bg-[var(--ro-sunk)]" style={{ height: 24 }}>
                  <div className="ro-label sticky start-0 z-10 flex shrink-0 items-center bg-[var(--ro-sunk)] ps-2.5" style={{ width: LABEL }}>
                    <span className="truncate">{r.name}</span>
                  </div>
                </div>
              );
            const table = r.kind === 'table' ? r.table : null;
            const id = table !== null ? table.id : '';
            const list = table !== null ? visible.filter((b) => b.tables.includes(table.id)) : unassigned;
            return (
              <div key={'r:' + id} data-row={id} className="flex border-b border-[var(--ro-hair)]" style={{ height: H }}>
                <div className="sticky start-0 z-10 flex shrink-0 items-center gap-1.5 border-e border-[var(--ro-line)] bg-[var(--ro-raised)] px-2.5" style={{ width: LABEL }}>
                  {table !== null ? (
                    <>
                      <span className="truncate text-[13px] font-semibold">{table.label}</span>
                      <span className="ro-num ms-auto inline-flex shrink-0 items-center gap-0.5 text-[11px] text-[var(--ro-muted)]" title={tn('service.seats_n', table.seats)}>
                        <Armchair size={10} aria-hidden />
                        {table.seats}
                      </span>
                    </>
                  ) : (
                    <span className="truncate text-[12px] font-medium text-[var(--ro-warn)]">{t('bk.unassigned')}</span>
                  )}
                </div>
                <div
                  className={cn('relative shrink-0', onEmpty !== undefined && 'cursor-pointer')}
                  style={{ width: cols * W, ...grid }}
                  onClick={(ev) => {
                    if (onEmpty === undefined || ev.target !== ev.currentTarget) return;
                    const r0 = ev.currentTarget.getBoundingClientRect();
                    onEmpty(table, hhmm(start + Math.floor((ev.clientX - r0.left) / W) * 15));
                  }}
                >
                  {closed.map(([a, b]) => (
                    <div key={a} aria-hidden className="pointer-events-none absolute inset-y-0 bg-[color-mix(in_srgb,var(--ro-sunk),transparent_25%)]" style={{ left: x(a), width: x(b) - x(a) }} />
                  ))}
                  {table !== null &&
                    blocksOn(table.id).map((bl) => (
                      <div key={bl.from} title={bl.reason} aria-hidden className="pointer-events-none absolute inset-y-1 rounded-[4px] border border-dashed border-[var(--ro-line-2)]" style={{ left: x(bl.from), width: x(bl.to) - x(bl.from), background: 'repeating-linear-gradient(-45deg, var(--ro-active) 0 6px, transparent 6px 12px)' }} />
                    ))}
                  {target !== null && target.table === id && lift !== null && (
                    <div aria-hidden data-target={target.ok ? 'ok' : 'bad'} className="pointer-events-none absolute top-1 rounded-[5px]" style={{ left: x(target.minute) + 1, width: lift.w, height: H - 8, boxShadow: `0 0 0 2px ${target.ok ? 'var(--ro-rh)' : 'var(--ro-bad)'}`, background: target.ok ? 'var(--ro-rh-soft)' : 'var(--ro-bad-soft)' }} />
                  )}
                  {list.map((b) => barOf(b, id, table !== null && b.tables.length > 1 && b.tables[0] !== id))}
                </div>
              </div>
            );
          })}
          {wide.map((bl) => (
            <div key={bl.id} title={bl.reason} aria-hidden className="pointer-events-none absolute inset-y-0 z-[5]" style={{ left: LABEL + x(Math.max(start, blockSpan(bl)[0])), width: x(Math.min(end, blockSpan(bl)[1])) - x(Math.max(start, blockSpan(bl)[0])), background: 'repeating-linear-gradient(-45deg, color-mix(in srgb, var(--ro-active), transparent 30%) 0 8px, transparent 8px 16px)' }} />
          ))}
          {today && nowX >= 0 && nowX <= cols * W && <div aria-hidden className="pointer-events-none absolute inset-y-0 z-[6] w-[2px] bg-[var(--ro-rh)]" style={{ left: LABEL + nowX - 1 }} />}
        </div>
      </div>
      {lift !== null && (
        <div ref={ghost} aria-hidden data-ghost="" className="pointer-events-none fixed left-0 top-0 z-[90] flex items-center gap-1 overflow-hidden rounded-[5px] px-1.5 text-[12px] font-medium shadow-[var(--ro-shadow-lg)]" style={{ ...barStyle(lift.b), width: lift.w, height: lift.h, transform: `translate3d(${lift.px - lift.dx}px, ${lift.py - lift.dy}px, 0) scale(1.03)` }}>
          <span className="min-w-0 truncate">{lift.b.name}</span>
          <span className="ro-mono ro-num ms-auto flex shrink-0 items-center gap-0.5 text-[11px]">
            <Users size={11} strokeWidth={2} aria-hidden />
            {lift.b.party}
          </span>
        </div>
      )}
    </div>
  );
}
