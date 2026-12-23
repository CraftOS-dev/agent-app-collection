/**
 * The schedule week: rows are people grouped by role (open shifts on top),
 * columns are the seven days, and the labour strip sits at the bottom of
 * the grid, always in view: expected sales (the forecast, or a person's
 * own figure), scheduled hours, cost, and labour % or SPLH against the
 * target, per day and for the week.
 *
 * Drag a shift to another person or day: it lifts and follows the pointer
 * exactly, the cell it would land in makes room for it, and on release it
 * settles there (or back where it was). Hold Alt (Option) while dropping
 * to copy instead of move. Drag a shift's top or bottom edge to change its
 * start or end in 15 minute steps. Tap a shift to open it; tap an empty
 * cell to add one there. Rule warnings show as icons with their reason on
 * hover.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ArrowRight, Copy, Plus, Sparkle } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Segmented, Tag } from '../ui.tsx';
import { StaffAvatar } from './StaffPhoto.tsx';
import { fmtDay, weekday } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { Sparkline } from '../reports/charts.tsx';
import { moneyShort } from '../reports/format.ts';
import type { Person, Shift, StripDay, WeekData } from './types.ts';
import { STATUS_COLOUR, WarnIcon, dur, hhmm, hrs, mins, money, pct, span, targetText } from './util.tsx';

const STEP_PX = 6;

interface Drag {
  s: Shift;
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
  lifted: boolean;
  moved: boolean;
  timer: number | null;
  copy: boolean;
}

interface Resize {
  s: Shift;
  edge: 'start' | 'end';
  pointer: number;
  y0: number;
  steps: number;
}

interface Target {
  staff: string;
  day: string;
}

/** The slot a lifted shift would land in opens up (the cell makes room) instead of appearing at once. */
function makeRoom(el: HTMLDivElement | null): void {
  if (el === null || el.dataset['opened'] === '1') return;
  el.dataset['opened'] = '1';
  const h = el.style.height;
  el.animate([{ height: '0px', opacity: 0 }, { height: h, opacity: 1 }], { duration: 160, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
}

function cellKey(staff: string, day: string): string {
  return staff + '|' + day;
}

export interface WeekGridProps {
  data: WeekData;
  canEdit: boolean;
  onOpen: (s: Shift) => void;
  onAdd: (staff: string, day: string) => void;
  onPerson: (p: Person) => void;
  onMove: (s: Shift, to: Target, copy: boolean) => Promise<boolean>;
  onResize: (s: Shift, times: { start: string; end: string }) => Promise<boolean>;
  onSales: (day: StripDay) => void;
}

/** How a shift shows its state: dashed while a draft, a dot when changed since publishing, a stripe for its worst warning. */
function cardStyle(s: Shift): CSSProperties {
  const worst = s.warnings.some((w) => w.sev === 'bad') ? 'var(--ro-bad)' : s.warnings.length > 0 ? 'var(--ro-warn)' : null;
  return {
    borderStyle: s.status === 'draft' ? 'dashed' : 'solid',
    borderColor: s.status === 'draft' ? 'var(--ro-line-2)' : 'var(--ro-line-2)',
    boxShadow: worst !== null ? `inset 3px 0 0 ${worst}` : undefined,
  };
}

function ShiftCard({ s, person, data, lifted, live, onDown, onEdgeDown, onEnter, ghost }: { s: Shift; person: Person | null; data: WeekData; lifted: boolean; live: { start: string; end: string } | null; ghost?: boolean; onDown: (e: React.PointerEvent<HTMLDivElement>) => void; onEdgeDown: (e: React.PointerEvent<HTMLSpanElement>, edge: 'start' | 'end') => void; onEnter: () => void }): React.JSX.Element {
  const start = live?.start ?? s.start;
  const end = live?.end ?? s.end;
  const roleName = s.role !== '' && person !== null && person.role?.id !== s.role ? (data.roles.find((r) => r.id === s.role)?.name ?? '') : person === null ? (data.roles.find((r) => r.id === s.role)?.name ?? '') : '';
  const paid = live !== null ? Math.max(0, span(start, end) - s.break_min) : s.paid_min;
  const extra = live !== null ? (span(live.start, live.end) - span(s.start, s.end)) * (STEP_PX / 15) : 0;
  return (
    <div
      role="button"
      tabIndex={0}
      data-shift={ghost === true ? undefined : s.id}
      aria-label={`${start} ${t('format.to')} ${end}`}
      onPointerDown={onDown}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onEnter();
        }
      }}
      className={cn(
        'ro-focus group/card relative flex min-w-0 cursor-pointer select-none flex-col gap-0.5 rounded-[6px] border bg-[var(--ro-raised)] px-2 py-1 text-start transition-[background-color,opacity,border-color] duration-150 hover:bg-[var(--ro-hover)]',
        lifted && 'opacity-35',
      )}
      style={{ ...cardStyle(s), minHeight: 40 + Math.max(0, extra), touchAction: 'none' }}
    >
      {data.can.edit && <span aria-hidden data-edge="start" onPointerDown={(e) => onEdgeDown(e, 'start')} className="absolute inset-x-1 -top-0.5 h-1.5 cursor-ns-resize rounded-full group-hover/card:bg-[var(--ro-line-2)]" />}
      <span className="flex min-w-0 items-center gap-1">
        <span className="ro-mono ro-num inline-flex min-w-0 items-center gap-0.5 truncate text-[12px] font-medium text-[var(--ro-ink)]" data-times="">
          {start}
          <ArrowRight size={10} strokeWidth={2} aria-hidden className="shrink-0 text-[var(--ro-faint)] rtl:-scale-x-100" />
          {end}
        </span>
        <span className="ms-auto flex shrink-0 items-center gap-0.5">
          {s.made_by === 'agent' && s.status === 'draft' && <Sparkle size={11} strokeWidth={2} aria-label={t('tm.by_agent')} className="text-[var(--ro-ink)]" />}
          {s.changed && <span className="size-1.5 rounded-full bg-[var(--ro-warn)]" title={t('tm.changed_since')} aria-label={t('tm.changed_since')} />}
        </span>
      </span>
      <span className="flex min-w-0 items-center gap-1 text-[11.5px] leading-4 text-[var(--ro-muted)]">
        <span className="ro-num shrink-0">{hrs(paid)}</span>
        {(roleName !== '' || s.station !== '') && <span className="truncate">{[roleName, s.station].filter((x) => x !== '').join(' · ')}</span>}
        {s.warnings.length > 0 && (
          <span className="ms-auto flex shrink-0 items-center gap-0.5">
            {s.warnings.slice(0, 4).map((w, i) => (
              <WarnIcon key={w.code + i} w={w} size={11} />
            ))}
          </span>
        )}
      </span>
      {data.can.edit && <span aria-hidden data-edge="end" onPointerDown={(e) => onEdgeDown(e, 'end')} className="absolute inset-x-1 -bottom-0.5 h-1.5 cursor-ns-resize rounded-full group-hover/card:bg-[var(--ro-line-2)]" />}
    </div>
  );
}

export function WeekGrid({ data, canEdit, onOpen, onAdd, onPerson, onMove, onResize, onSales }: WeekGridProps): React.JSX.Element {
  const scroller = useRef<HTMLDivElement | null>(null);
  const ghost = useRef<HTMLDivElement | null>(null);
  const drag = useRef<Drag | null>(null);
  const resize = useRef<Resize | null>(null);
  const [lift, setLift] = useState<Drag | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [copying, setCopying] = useState(false);
  const [live, setLive] = useState<{ id: string; start: string; end: string } | null>(null);
  const [metric, setMetric] = useState<'pct' | 'splh'>(data.strip.target.kind);
  useEffect(() => setMetric(data.strip.target.kind), [data.strip.target.kind]);
  const cur = data.outlet.currency;
  const byId = useMemo(() => new Map(data.people.map((p) => [p.id, p])), [data.people]);

  /* Rows: open shifts, then each role's people (busiest first within a role). */
  const groups = useMemo(() => {
    const out: { key: string; name: string; people: Person[] }[] = [];
    const seen = new Set<string>();
    for (const r of data.roles) {
      const ps = data.people.filter((p) => p.role?.id === r.id);
      ps.forEach((p) => seen.add(p.id));
      if (ps.length > 0) out.push({ key: r.id, name: r.name, people: ps });
    }
    const rest = data.people.filter((p) => !seen.has(p.id));
    if (rest.length > 0) out.push({ key: 'other', name: t('tm.other_role'), people: rest });
    return out;
  }, [data.people, data.roles]);
  const cells = useMemo(() => {
    const m = new Map<string, Shift[]>();
    for (const s of data.shifts) {
      const k = cellKey(s.staff, s.day);
      const list = m.get(k) ?? [];
      list.push(s);
      m.set(k, list);
    }
    for (const list of m.values()) list.sort((a, b) => mins(a.start) - mins(b.start));
    return m;
  }, [data.shifts]);

  /* ------------------------------------------------------------- dragging */

  const targetAt = (cx: number, cy: number): Target | null => {
    const under = document.elementFromPoint(cx, cy) as HTMLElement | null;
    const el = under?.closest<HTMLElement>('[data-cell]');
    const k = el?.dataset['cell'];
    if (k === undefined) return null;
    const [staff, day] = k.split('|');
    return { staff: staff ?? '', day: day ?? '' };
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>, s: Shift): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).dataset['edge'] !== undefined) return;
    const r = e.currentTarget.getBoundingClientRect();
    const d: Drag = { s, pointer: e.pointerId, touch: e.pointerType !== 'mouse', dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height, x0: r.left, y0: r.top, sx: e.clientX, sy: e.clientY, lifted: false, moved: false, timer: null, copy: e.altKey };
    drag.current = d;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (canEdit && d.touch)
      d.timer = window.setTimeout(() => {
        if (drag.current === d && !d.moved) {
          d.lifted = true;
          setLift({ ...d });
        }
      }, 280);
  };

  const place = (cx: number, cy: number, d: Drag): void => {
    const g = ghost.current;
    if (g !== null) g.style.transform = `translate3d(${cx - d.dx}px, ${cy - d.dy}px, 0) scale(1.03)`;
  };

  const onMoveP = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (d === null || e.pointerId !== d.pointer) return;
    if (!d.lifted) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > (d.touch ? 8 : 4)) {
        d.moved = true;
        if (d.timer !== null) window.clearTimeout(d.timer);
        if (!d.touch && canEdit) {
          d.lifted = true;
          setLift({ ...d });
        }
      }
      if (!d.lifted) return;
    }
    place(e.clientX, e.clientY, d);
    d.copy = e.altKey;
    setCopying(e.altKey);
    const sc = scroller.current;
    if (sc !== null) {
      const r = sc.getBoundingClientRect();
      if (e.clientX > r.right - 32) sc.scrollLeft += 12;
      else if (e.clientX < r.left + 140) sc.scrollLeft -= 12;
      if (e.clientY > r.bottom - 150) sc.scrollTop += 10;
      else if (e.clientY < r.top + 50) sc.scrollTop -= 10;
    }
    const tg = targetAt(e.clientX, e.clientY);
    setTarget((c) => (c !== null && tg !== null && c.staff === tg.staff && c.day === tg.day ? c : tg));
  };

  const finish = (): void => {
    drag.current = null;
    setLift(null);
    setTarget(null);
    setCopying(false);
  };

  const settle = (to: DOMRect | null, d: Drag, done: () => void): void => {
    const g = ghost.current;
    if (g === null) return done();
    const xx = to !== null ? to.left : d.x0;
    const yy = to !== null ? to.top : d.y0;
    const anim = g.animate([{ transform: g.style.transform }, { transform: `translate3d(${xx}px, ${yy}px, 0) scale(1)` }], { duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' });
    anim.onfinish = done;
  };

  const onUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (d === null || e.pointerId !== d.pointer) return;
    if (d.timer !== null) window.clearTimeout(d.timer);
    if (!d.lifted) {
      drag.current = null;
      if (!d.moved) onOpen(d.s);
      return;
    }
    const tg = targetAt(e.clientX, e.clientY) ?? target;
    const copy = e.altKey || d.copy;
    const same = tg !== null && tg.staff === d.s.staff && tg.day === d.s.day;
    if (tg === null || same) {
      settle(null, d, finish);
      return;
    }
    const slot = scroller.current?.querySelector<HTMLElement>('[data-slot]');
    settle(slot?.getBoundingClientRect() ?? null, d, () => {
      finish();
      void onMove(d.s, tg, copy);
    });
  };

  const onCancel = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (d === null || e.pointerId !== d.pointer) return;
    if (d.timer !== null) window.clearTimeout(d.timer);
    if (d.lifted) settle(null, d, finish);
    else drag.current = null;
  };

  /* ------------------------------------------------------------- resizing */

  const onEdgeDown = (e: React.PointerEvent<HTMLSpanElement>, s: Shift, edge: 'start' | 'end'): void => {
    if (!canEdit || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    resize.current = { s, edge, pointer: e.pointerId, y0: e.clientY, steps: 0 };
    setLive({ id: s.id, start: s.start, end: s.end });
  };

  const timesFor = (r: Resize, steps: number): { start: string; end: string } => {
    const len = span(r.s.start, r.s.end);
    if (r.edge === 'end') {
      const next = Math.min(16 * 60, Math.max(15, len + steps * 15));
      return { start: r.s.start, end: hhmm(mins(r.s.start) + next) };
    }
    const next = Math.min(16 * 60, Math.max(15, len - steps * 15));
    return { start: hhmm(mins(r.s.end) - next), end: r.s.end };
  };

  const onEdgeMove = (e: React.PointerEvent<HTMLSpanElement>): void => {
    const r = resize.current;
    if (r === null || e.pointerId !== r.pointer) return;
    const steps = Math.round((e.clientY - r.y0) / STEP_PX);
    if (steps === r.steps) return;
    r.steps = steps;
    const tm = timesFor(r, steps);
    setLive({ id: r.s.id, start: tm.start, end: tm.end });
  };

  const onEdgeUp = (e: React.PointerEvent<HTMLSpanElement>): void => {
    const r = resize.current;
    if (r === null || e.pointerId !== r.pointer) return;
    resize.current = null;
    const tm = timesFor(r, r.steps);
    if (r.steps === 0) {
      setLive(null);
      return;
    }
    void onResize(r.s, tm).finally(() => setLive(null));
  };

  // A finger that lifted a shift must not scroll the grid under it.
  useEffect(() => {
    const el = scroller.current;
    if (el === null) return;
    const stop = (ev: TouchEvent): void => {
      if ((drag.current !== null && drag.current.lifted) || resize.current !== null) ev.preventDefault();
    };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => el.removeEventListener('touchmove', stop);
  }, []);

  /* --------------------------------------------------------------- render */

  const COLS = 'minmax(132px, 172px) repeat(7, minmax(120px, 1fr))';
  const offOn = (p: Person, day: string): string => {
    const off = p.time_off.find((o) => o.status === 'approved' && day >= o.from && day <= o.to);
    if (off !== undefined) return off.part === 'full' ? t('tm.cell.time_off') : t('tm.cell.time_off_' + off.part);
    if (p.availability !== null) {
      const dow = String(((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1);
      const list = p.availability[dow];
      if (Array.isArray(list) && list.length === 0) return t('tm.cell.unavailable');
    }
    return '';
  };

  const cell = (staff: string, day: string, p: Person | null): React.JSX.Element => {
    const list = cells.get(cellKey(staff, day)) ?? [];
    const isTarget = target !== null && target.staff === staff && target.day === day && lift !== null && (staff !== lift.s.staff || day !== lift.s.day);
    const off = p !== null ? offOn(p, day) : '';
    const today = day === data.today;
    return (
      <div
        key={day}
        data-cell={cellKey(staff, day)}
        onClick={() => canEdit && onAdd(staff, day)}
        className={cn(
          'group/cell relative flex min-h-[52px] min-w-0 flex-col gap-1 border-b border-s border-[var(--ro-hair)] p-1 transition-colors duration-150',
          today && 'bg-[color-mix(in_srgb,var(--ro-rh),transparent_95%)]',
          canEdit && 'cursor-pointer hover:bg-[var(--ro-hover)]',
          isTarget && '!bg-[var(--ro-rh-soft)] outline outline-2 -outline-offset-2 outline-[var(--ro-rh)]',
        )}
      >
        {list.map((s) => (
          <div key={s.id} onClick={(e) => e.stopPropagation()} onPointerMove={onMoveP} onPointerUp={onUp} onPointerCancel={onCancel}>
            <ShiftCard
              s={s}
              person={p}
              data={data}
              lifted={lift !== null && lift.s.id === s.id && !copying}
              live={live !== null && live.id === s.id ? live : null}
              onDown={(e) => onDown(e, s)}
              onEnter={() => onOpen(s)}
              onEdgeDown={(e, edge) => {
                onEdgeDown(e, s, edge);
                const el = e.currentTarget;
                el.onpointermove = (ev) => onEdgeMove(ev as unknown as React.PointerEvent<HTMLSpanElement>);
                el.onpointerup = (ev) => onEdgeUp(ev as unknown as React.PointerEvent<HTMLSpanElement>);
              }}
            />
          </div>
        ))}
        {isTarget && lift !== null && <div data-slot="" ref={makeRoom} className="rounded-[6px] border border-dashed border-[var(--ro-rh)] bg-[var(--ro-raised)]" style={{ height: lift.h }} />}
        {list.length === 0 && !isTarget && off !== '' && <span className="ro-label px-1 pt-1 !text-[var(--ro-faint)]">{off}</span>}
        {list.length === 0 && !isTarget && off === '' && canEdit && (
          <span aria-hidden className="flex flex-1 items-center justify-center text-[var(--ro-faint)] opacity-0 transition-opacity duration-150 group-hover/cell:opacity-100">
            <Plus size={14} strokeWidth={1.8} />
          </span>
        )}
      </div>
    );
  };

  const s = data.strip;
  const statusOf = (d: StripDay): string => (metric === s.target.kind ? d.status : 'none');
  const stripRow = (label: React.ReactNode, render: (d: StripDay) => React.ReactNode, key: string): React.JSX.Element => (
    <div className="contents" key={key}>
      <div className="sticky start-0 z-[2] flex min-w-0 items-center gap-1.5 border-t border-[var(--ro-hair)] bg-[var(--ro-sunk)] px-3 py-1.5">{label}</div>
      {s.days.map((d) => (
        <div key={d.day} className="flex min-w-0 items-center border-s border-t border-[var(--ro-hair)] bg-[var(--ro-sunk)] px-2 py-1.5">
          {render(d)}
        </div>
      ))}
    </div>
  );
  const metricValue = (d: { pct_bp?: number | null | undefined; splh_minor: number | null }): string => (metric === 'pct' ? (d.pct_bp !== null && d.pct_bp !== undefined ? pct(d.pct_bp) : '') : d.splh_minor !== null ? money(d.splh_minor, cur) : '');

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)]">
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto" data-grid="">
        <div className="grid w-full min-w-[980px]" style={{ gridTemplateColumns: COLS }}>
          {/* Header */}
          <div className="sticky start-0 top-0 z-[4] border-b border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2">
            <span className="ro-label">{t('tm.people')}</span>
          </div>
          {data.days.map((d, i) => (
            <div key={d} className="sticky top-0 z-[3] flex min-w-0 items-baseline gap-1.5 border-b border-s border-[var(--ro-line)] bg-[var(--ro-raised)] px-2 py-2">
              <span className={cn('ro-label', d === data.today && '!text-[var(--ro-ink)]')}>{weekday(d)}</span>
              <span className={cn('ro-mono ro-num text-[13px] font-semibold', d === data.today && 'rounded-[4px] bg-[var(--ro-ink)] px-1 text-[var(--ro-on-ink)]')}>{fmtDay(d, { year: 'never' })}</span>
              {s.days[i]?.holiday === true && <Tag tone="lh">{t('tm.holiday')}</Tag>}
            </div>
          ))}

          {/* Open shifts */}
          <div className="sticky start-0 z-[2] flex min-w-0 items-center border-b border-[var(--ro-hair)] bg-[var(--ro-raised)] px-3 py-2">
            <span className="text-[13px] font-medium text-[var(--ro-ink-2)]">{t('tm.open_shifts')}</span>
          </div>
          {data.days.map((d) => cell('', d, null))}

          {/* People by role */}
          {groups.map((g) => (
            <div className="contents" key={g.key}>
              <div className="sticky start-0 z-[2] col-span-1 flex items-center gap-2 border-b border-[var(--ro-hair)] bg-[var(--ro-sunk)] px-3 py-1">
                <span className="ro-label">{g.name}</span>
                <span className="ro-label !text-[var(--ro-faint)]">{'· ' + tn('tm.people_n', g.people.length)}</span>
              </div>
              <div className="col-span-7 border-b border-[var(--ro-hair)] bg-[var(--ro-sunk)]" />
              {g.people.map((p) => {
                const over = p.warnings.includes('overtime') || p.warnings.includes('max_week');
                return (
                  <div className="contents" key={p.id}>
                    <div className="sticky start-0 z-[2] flex min-w-0 items-center border-b border-[var(--ro-hair)] bg-[var(--ro-raised)] px-2 py-1">
                      <button type="button" onClick={() => onPerson(p)} className="ro-focus flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[var(--ro-radius-sm)] px-1 py-1 text-start transition-colors hover:bg-[var(--ro-hover)]" data-person={p.id}>
                        <StaffAvatar id={p.id} name={p.display_name} colour={p.colour} photo={p.photo} size={24} />
                        <span className="min-w-0 flex-1 leading-tight">
                          <span className="ro-wrap block text-[13px] font-medium">{p.display_name}</span>
                          <span className="flex flex-wrap items-center gap-x-1.5 text-[11.5px]">
                            <span className={cn('ro-num', over ? 'text-[var(--ro-bad)]' : 'text-[var(--ro-muted)]')} data-hours="">
                              {t('tm.grid.scheduled', { h: hrs(p.paid_min) })}
                            </span>
                            {p.cost_minor !== undefined && p.cost_minor > 0 && <span className="ro-num hidden truncate text-[var(--ro-faint)] xl:inline">{t('tm.grid.wages', { v: money(p.cost_minor, cur) })}</span>}
                            {p.minor && <Tag tone="warn">{t('tm.minor')}</Tag>}
                          </span>
                        </span>
                      </button>
                    </div>
                    {data.days.map((d) => cell(p.id, d, p))}
                  </div>
                );
              })}
            </div>
          ))}

          {/* The labour strip */}
          <div className="contents" data-strip="">
            <div className="start-0 z-[5] col-span-8 grid border-t border-[var(--ro-line)] md:sticky md:bottom-0" style={{ gridTemplateColumns: COLS }}>
              {stripRow(
                <span className="ro-label">{t('tm.strip.sales')}</span>,
                (d) => (
                  <button type="button" disabled={!canEdit} onClick={() => onSales(d)} title={money(d.sales_minor, cur)} className={cn('ro-focus flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-[4px] text-start', canEdit && 'cursor-pointer hover:bg-[var(--ro-hover)]')} data-sales={d.day}>
                    <span className="flex min-w-0 max-w-full items-baseline gap-1.5">
                      <span className="ro-mono ro-num truncate text-[12px] font-medium">{moneyShort(d.sales_minor, cur)}</span>
                      {d.source === 'override' && <span className="ro-label shrink-0 !text-[var(--ro-rh)]">{t('tm.strip.yours')}</span>}
                    </span>
                    {d.by_hour !== undefined && d.by_hour.some((v) => v > 0) && <Sparkline values={d.by_hour.slice(6)} width={72} height={14} color="var(--ro-rh)" label={t('tm.strip.by_hour')} />}
                  </button>
                ),
                'sales',
              )}
              {stripRow(
                <span className="ro-label">{data.can.cost ? t('tm.strip.hours_cost') : t('tm.strip.hours')}</span>,
                (d) => (
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5" data-hours-day={d.day}>
                    <span className="ro-mono ro-num text-[12px] font-medium">{hrs(d.hours_min)}</span>
                    {data.can.cost && <span className="ro-mono ro-num truncate text-[11.5px] text-[var(--ro-muted)]">{moneyShort(d.cost_minor ?? 0, cur)}</span>}
                  </span>
                ),
                'hours',
              )}
              {stripRow(
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="ro-label">{metric === 'pct' ? t('tm.strip.pct') : t('tm.strip.splh')}</span>
                  {metric === s.target.kind && <span className="ro-label ro-wrap !text-[var(--ro-faint)]">{t('tm.strip.target', { v: targetText(s.target, cur) })}</span>}
                </span>,
                (d) => (
                  <span className="ro-mono ro-num text-[13px] font-semibold" style={{ color: STATUS_COLOUR[statusOf(d)] }} data-metric={d.day}>
                    {metricValue(d)}
                  </span>
                ),
                'metric',
              )}
            </div>
          </div>
        </div>
      </div>
      {/* Week totals under the grid */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2" data-week-totals="">
        {data.can.cost && <Segmented<'pct' | 'splh'> size="sm" value={metric} onChange={setMetric} label={t('tm.strip.metric')} options={[{ value: 'pct', label: t('tm.strip.pct') }, { value: 'splh', label: t('tm.strip.splh') }]} />}
        <span className="inline-flex items-baseline gap-1.5">
          <span className="ro-label">{t('tm.strip.week_sales')}</span>
          <span className="ro-mono ro-num text-[13px] font-semibold">{money(s.week.sales_minor, cur)}</span>
        </span>
        <span className="inline-flex items-baseline gap-1.5">
          <span className="ro-label">{t('tm.strip.hours')}</span>
          <span className="ro-mono ro-num text-[13px] font-semibold">{dur(s.week.hours_min)}</span>
        </span>
        {s.week.cost_minor !== undefined && (
          <span className="inline-flex items-baseline gap-1.5">
            <span className="ro-label">{t('tm.strip.cost')}</span>
            <span className="ro-mono ro-num text-[13px] font-semibold">{money(s.week.cost_minor, cur)}</span>
          </span>
        )}
        <span className="inline-flex items-baseline gap-1.5">
          <span className="ro-label">{metric === 'pct' ? t('tm.strip.pct') : t('tm.strip.splh')}</span>
          <span className="ro-mono ro-num text-[15px] font-semibold" style={{ color: STATUS_COLOUR[metric === s.target.kind ? (s.week.status ?? 'none') : 'none'] }} data-week-metric="">
            {metricValue(s.week)}
          </span>
          {metric === s.target.kind && <span className="ro-label">{t('tm.strip.target', { v: targetText(s.target, cur) })}</span>}
        </span>
      </div>
      {lift !== null && (
        <div ref={ghost} data-ghost="" className="pointer-events-none fixed left-0 top-0 z-[80] rounded-[6px] shadow-[var(--ro-shadow-lg)]" style={{ width: lift.w, transform: `translate3d(${lift.sx - lift.dx}px, ${lift.sy - lift.dy}px, 0) scale(1.03)` }}>
          <ShiftCard s={lift.s} person={byId.get(lift.s.staff) ?? null} data={data} lifted={false} live={null} ghost onDown={() => undefined} onEdgeDown={() => undefined} onEnter={() => undefined} />
          {copying && (
            <span className="absolute -end-2 -top-2 flex size-5 items-center justify-center rounded-full bg-[var(--ro-ink)] text-[var(--ro-on-ink)]" aria-label={t('tm.copy')}>
              <Copy size={11} strokeWidth={2} />
            </span>
          )}
        </div>
      )}
    </div>
  );
}
