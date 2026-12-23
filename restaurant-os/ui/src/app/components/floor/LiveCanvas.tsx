/**
 * The live floor of one area, drawn from floor.live and fitted to its box
 * (a 390 px handheld to a 27 inch screen): tables keep their proportions,
 * the readout inside each table stays upright and legible (it drops lines
 * before it shrinks under 11 px), and touch screens pinch or use the zoom
 * buttons; a zoomed floor pans with a drag.
 *
 * A table's face is its number (with the state's icon when both fit), on
 * the table top (a booth's between its benches). An occupied table or seat
 * always has a pill under it, one format everywhere: guests (people icon)
 * and minutes seated (clock); the pills are drawn in front of everything and
 * never overlap one another (Pills). The owner's initials sit on a badge in
 * the owner's colour; a green bell says food is ready. Courses, total and server read in words in the card a mouse shows
 * beside a table (TableFacts) and in the rail.
 *
 * Drag (manage mode): press an occupied table and drag it onto another; it
 * lifts off the floor and follows the pointer, the table under it lights
 * up, and on release it settles onto that table (onDrop decides: move,
 * merge or share) or back where it came from. A mouse drags at once; a
 * finger holds for a moment first, so a quick swipe still pans.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { BellRing, Clock3, Maximize, Minus, MousePointerClick, Plus, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { staffColour } from '../../lib/colours.ts';
import { initials, ms } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { IconButton } from '../ui.tsx';
import { CHAIR, boundsOf, centre, clamp, readoutBox } from './geometry.ts';
import type { Box } from './geometry.ts';
import { LayerArt, boxStyle } from './LayerArt.tsx';
import { STATE_ICON, elapsed, stateWord, swatchStyle } from './status.ts';
import { TableFacts } from './TableFacts.tsx';
import type { Area, LiveLayer, Section, StaffBadge, TableState } from './types.ts';
import { isSeating } from './types.ts';

export type Mark = 'target' | 'dim' | null;

export interface LiveCanvasProps {
  area: Area;
  items: LiveLayer[];
  staff: Record<string, StaffBadge>;
  sections: Section[];
  /** Colour every table's badge by its section's server (the sections switch). */
  bySection: boolean;
  selected: string | null;
  /** Pick mode of a move or merge: which tables can be picked. */
  mark?: ((l: LiveLayer) => Mark) | undefined;
  onTap: (l: LiveLayer) => void;
  /** Drag an occupied table onto another (manage mode). */
  onDrop?: ((from: LiveLayer, to: LiveLayer) => void) | undefined;
  /** Milliseconds now on the server's clock (ticks every 30 s). */
  now: number;
  currency: string;
  /** The Home miniature: names and badges only, no zoom. */
  compact?: boolean | undefined;
  /** Device screens: 48 px controls. */
  touch?: boolean | undefined;
  /** A sheet covers the lower part while a table is chosen (phones): bring the chosen table above it. */
  sheet?: boolean | undefined;
  /**
   * A floor inside a panel (the host stand, the register's tables): the whole area fits the panel when it
   * opens and whenever the panel changes size, until the person zooms or pans by hand (Fit starts it again).
   * On a phone (a screen under 640 px) where fitting would draw a typical table smaller than a fingertip, it starts legible and pans.
   */
  fit?: boolean | undefined;
  className?: string | undefined;
}

/** The smallest typical table, in px, a fitted floor may draw on a phone (smaller starts at the legible size). */
const FIT_MIN_TABLE = 30;

const PAD = 28;
const MIN_FONT = 11;

function ownerOf(l: LiveLayer, bySection: boolean, sections: Section[]): string {
  if (l.check !== null && l.check !== undefined && l.check.staff !== '') return l.check.staff;
  if (!bySection) return '';
  const s = sections.find((x) => x.active && x.tables.includes(l.id));
  return s?.staff ?? '';
}

/** Guests at a table: a people icon and the number. */
function Guests({ n, size }: { n: number; size: number }): React.JSX.Element {
  return (
    <span className="inline-flex items-center gap-0.5">
      <Users size={Math.round(size)} strokeWidth={2.1} aria-hidden />
      {n}
    </span>
  );
}

/** Minutes since the party sat down: a clock icon and the time. */
function Seated({ text, size }: { text: string; size: number }): React.JSX.Element {
  return (
    <span className="inline-flex items-center gap-0.5">
      <Clock3 size={Math.round(size)} strokeWidth={2.1} aria-hidden />
      {text}
    </span>
  );
}

const PILL_H = 18;
const PILL_FONT = 11;

interface PillAt {
  l: LiveLayer;
  x: number;
  y: number;
  /** Where the pill would hang before it made way for another: a dropped pill keeps a line up to there. */
  y0: number;
  w: number;
  covers: number;
  seated: string;
}

/**
 * The pills of every occupied table and seat, one format everywhere: guests
 * (people icon) and minutes seated (clock), under the table's outer edge and
 * its chairs. They are laid out together, top to bottom: a pill that would
 * cover one already placed drops below it, so no two pills ever overlap, and
 * a thin line leads from its table down to it. A pill is part of its table
 * (data-table): a tap on it is a tap on the table.
 */
function Pills({ items, s, now, lifted, mark }: { items: LiveLayer[]; s: number; now: number; lifted: string | null; mark?: ((l: LiveLayer) => Mark) | undefined }): React.JSX.Element {
  const pills: PillAt[] = [];
  for (const l of items) {
    if (!isSeating(l) || l.check === null || l.check === undefined) continue;
    const c = centre(l);
    const turn = (l.rotation * Math.PI) / 180;
    const half = ((Math.abs(Math.cos(turn)) * l.h + Math.abs(Math.sin(turn)) * l.w) * s) / 2;
    const chairsBelow = l.kind === 'table' && l.shape !== 'booth' && l.seats > 2 && s >= 0.3 ? CHAIR.d * s : 0;
    const covers = l.covers ?? l.check.covers;
    const seated = elapsed(ms(l.check.opened_at), now);
    // Two icons, their figures in mono (about 0.62 em a character), the gaps, the padding and the border.
    const w = Math.ceil(2 * PILL_FONT + 0.62 * PILL_FONT * (String(covers).length + seated.length) + 6 + 2 * 2 + 12 + 2);
    const y = c.y * s + half + chairsBelow + 4;
    pills.push({ l, x: c.x * s, y, y0: y, w, covers, seated });
  }
  pills.sort((a, b) => a.y - b.y || a.x - b.x);
  const placed: PillAt[] = [];
  for (const p of pills) {
    for (let tries = 0; tries < 8; tries++) {
      const hit = placed.find((q) => Math.abs(q.x - p.x) < (q.w + p.w) / 2 + 3 && Math.abs(q.y - p.y) < PILL_H + 2);
      if (hit === undefined) break;
      p.y = hit.y + PILL_H + 3;
    }
    placed.push(p);
  }
  return (
    <>
      {placed
        .filter((p) => p.y > p.y0 + 1)
        .map((p) => (
          <span key={'lead-' + p.l.id} aria-hidden className="pointer-events-none absolute w-px bg-[var(--ro-line-2)]" style={{ left: p.x, top: p.y0 - 4, height: p.y - p.y0 + 4 }} />
        ))}
      {placed.map((p) => (
        <span
          key={p.l.id}
          data-table={p.l.id}
          aria-hidden
          className={cn('ro-mono ro-num absolute flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--ro-line)] bg-[var(--ro-raised)] px-1.5 text-[var(--ro-ink)] shadow-[var(--ro-shadow)] transition-opacity duration-150', (lifted === p.l.id || mark?.(p.l) === 'dim') && 'opacity-30')}
          style={{ left: p.x - p.w / 2, top: p.y, width: p.w, height: PILL_H, fontSize: PILL_FONT }}
        >
          <Guests n={p.covers} size={PILL_FONT} />
          <Seated text={p.seated} size={PILL_FONT} />
        </span>
      ))}
    </>
  );
}

/** One table's upright readout, sized to the room it has. */
function Readout({ l, s, compact, owner, staff }: { l: LiveLayer; s: number; compact: boolean; owner: string; staff: Record<string, StaffBadge> }): React.JSX.Element {
  const state: TableState = l.state ?? 'free';
  const rb = readoutBox(l.shape, l.w, l.h, l.rotation);
  const bw = rb.w * s;
  const bh = rb.h * s;
  const m = Math.min(bw, bh);
  const c = centre(l);
  const Icon = STATE_ICON[state];
  const check = l.check ?? null;
  const font = compact ? clamp(m * 0.3, 10.5, 13) : clamp(m * 0.26, MIN_FONT, 17);
  const small = clamp(font * 0.82, MIN_FONT, 13);
  const badge = compact ? clamp(m * 0.36, 13, 16) : clamp(m * 0.3, 16, 24);
  const out = m < 46 ? 0.7 : 0.4;
  const who = owner !== '' ? staff[owner] : undefined;
  // The face is the table's number, with its state's icon when both fit; guests and minutes are in the pill (Pills).
  const iconFits = state !== 'free' && m >= 30 && l.label.length * font * 0.62 + small + 8 <= bw;
  return (
    <div aria-hidden className="pointer-events-none absolute flex flex-col items-center justify-center overflow-visible text-center leading-tight" style={{ left: c.x * s - bw / 2, top: c.y * s - bh / 2, width: bw, height: bh, color: 'inherit' }}>
      <div className="flex min-w-0 max-w-full items-center justify-center gap-1">
        {iconFits && <Icon size={Math.round(small + 1)} strokeWidth={2} className="shrink-0 opacity-90" />}
        {(!compact || l.label.length * font * 0.68 <= bw) && (
          <span className="truncate font-semibold tracking-[-0.01em]" style={{ fontSize: font }}>
            {l.label}
          </span>
        )}
      </div>
      {who !== undefined && compact && m < 26 && <span className="absolute size-2 rounded-full shadow-[0_0_0_1.5px_var(--ro-page)]" style={{ insetInlineEnd: -3, top: -3, background: staffColour(who.colour, who.name) }} />}
      {who !== undefined && !(compact && m < 26) && (
        <span className="ro-mono absolute flex items-center justify-center rounded-full font-semibold text-white shadow-[0_0_0_2px_var(--ro-page)]" style={{ width: badge, height: badge, fontSize: Math.max(9, badge * 0.42), insetInlineEnd: -badge * out, top: -badge * out, background: staffColour(who.colour, who.name) }}>
          {initials(who.display_name)}
        </span>
      )}
      {check !== null && check.ready > 0 && !compact && (
        <span className="absolute flex items-center justify-center rounded-full bg-[var(--ro-good)] text-[var(--ro-page)] shadow-[0_0_0_2px_var(--ro-page)]" style={{ width: badge, height: badge, insetInlineStart: -badge * out, top: -badge * out }}>
          <BellRing size={Math.round(badge * 0.56)} strokeWidth={2.2} />
        </span>
      )}
      {(l.checks ?? 0) > 1 && !compact && (
        <span className="ro-mono absolute rounded-full bg-[var(--ro-raised)] px-1 text-[10.5px] font-semibold text-[var(--ro-ink)] shadow-[0_0_0_1px_var(--ro-line)]" style={{ insetInlineEnd: -6, bottom: -6 }}>
          {t('service.more_checks', { n: (l.checks ?? 1) - 1 })}
        </span>
      )}
    </div>
  );
}

/** The accessible name of a table: "T5, Seated, 4 covers, 42m". */
function tableName(l: LiveLayer, now: number): string {
  const state: TableState = l.state ?? 'free';
  const parts = [l.label, stateWord(state)];
  if (l.check) {
    if (l.check.covers > 0) parts.push(tn('service.covers_n', l.covers ?? l.check.covers));
    parts.push(elapsed(ms(l.check.opened_at), now));
  } else parts.push(tn('service.seats_n', l.seats));
  return parts.join(', ');
}

interface Drag {
  from: LiveLayer;
  pointer: number;
  dx: number;
  dy: number;
  x: number;
  y: number;
  w: number;
  h: number;
  over: string | null;
}

export function LiveCanvas({ area, items, staff, sections, bySection, selected, mark, onTap, onDrop, now, currency, compact = false, touch = false, sheet = false, fit: fitFirst = false, className }: LiveCanvasProps): React.JSX.Element {
  const box = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [view, setView] = useState<{ z: number; x: number; y: number }>({ z: 1, x: 0, y: 0 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const ghost = useRef<HTMLDivElement | null>(null);
  const [settling, setSettling] = useState<string | null>(null);
  // The table under a mouse (its box in the canvas): its card shows beside it.
  const [hover, setHover] = useState<{ id: string; x: number; y: number; w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const sorted = useMemo(() => [...items].sort((a, b) => a.z - b.z), [items]);
  const bounds: Box = useMemo(() => boundsOf(items, 36) ?? { x: 0, y: 0, w: area.width, h: area.height }, [items, area.width, area.height]);
  const pad = compact ? 10 : PAD;
  // The scale that shows everything, and the scale at which a typical table stays legible (about 48 px):
  // a floor drawn smaller than that (a phone) starts at the legible size and pans.
  const median = useMemo(() => {
    const sides = items.filter(isSeating).map((l) => Math.min(l.w, l.h)).sort((a, b) => a - b);
    return sides.length > 0 ? (sides[Math.floor(sides.length / 2)] ?? 90) : 90;
  }, [items]);
  const fit = size.w > 0 && size.h > 0 ? clamp(Math.min((size.w - pad * 2) / bounds.w, (size.h - pad * 2) / bounds.h), 0.08, 2.4) : 0;
  const base = compact ? fit : Math.max(fit, clamp((size.w < 640 ? 52 : 46) / median, 0.1, 1.4));
  const ox = bounds.w * base <= size.w - pad * 2 ? (size.w - bounds.w * base) / 2 - bounds.x * base : pad - bounds.x * base;
  const oy = bounds.h * base <= size.h - pad * 2 ? (size.h - bounds.h * base) / 2 - bounds.y * base : pad - bounds.y * base;
  const minZ = base > 0 ? Math.min(1, fit / base) : 1;
  // While a sheet covers the lower part (a phone with a table chosen), the floor fits in the part above it.
  const roomH = sheet && selected !== null ? size.h * 0.4 : size.h;
  const geo = useRef({ bounds, base, ox, oy, size, pad, minZ, roomH });
  geo.current = { bounds, base, ox, oy, size, pad, minZ, roomH };

  /** Keep the floor on screen: an axis that fits stays centred, a larger one pans no further than its edges. */
  const clampView = useCallback((v: { z: number; x: number; y: number }) => {
    const g = geo.current;
    const z = clamp(v.z, g.minZ, 6);
    const axis = (pos: number, start: number, len: number, room: number): number => {
      const lo = start * z;
      const span = len * z;
      if (span <= room) return (room - span) / 2 - lo;
      return clamp(pos, room - span - g.pad - lo, g.pad - lo);
    };
    return { z, x: axis(v.x, g.bounds.x * g.base + g.ox, g.bounds.w * g.base, g.size.w), y: axis(v.y, g.bounds.y * g.base + g.oy, g.bounds.h * g.base, g.roomH) };
  }, []);
  // The person zoomed or panned by hand: a fitted floor keeps their view until Fit (or another area).
  const manual = useRef(false);
  const move = useCallback((fn: (v: { z: number; x: number; y: number }) => { z: number; x: number; y: number }) => setView((v) => clampView(fn(v))), [clampView]);

  // A new area starts at the legible size again (a fitted floor: fitted again, below).
  useEffect(() => {
    manual.current = false;
    if (!fitFirst) setView({ z: 1, x: 0, y: 0 });
  }, [area.id, fitFirst]);

  // A floor in a panel fits it on opening and whenever the panel's size changes, unless the person took over.
  // A phone (a screen under 640 px, one view at a time) starts legible instead when fitting would shrink its tables under a fingertip.
  const phone = typeof window !== 'undefined' && window.innerWidth < 640;
  const startZ = phone && median * fit < FIT_MIN_TABLE ? 1 : minZ;
  useEffect(() => {
    if (!fitFirst || compact || base <= 0 || manual.current) return;
    setView(clampView({ z: startZ, x: 0, y: 0 }));
  }, [fitFirst, compact, base, startZ, size.w, size.h, area.id, clampView]);

  const fitNow = (): void => {
    manual.current = false;
    setView(clampView({ z: fitFirst ? startZ : minZ, x: 0, y: 0 }));
  };

  const zoomAt = useCallback(
    (factor: number, cx: number, cy: number) => {
      manual.current = true;
      move((v) => {
        const z = clamp(v.z * factor, geo.current.minZ, 6);
        const k = z / v.z;
        return { z, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
      });
    },
    [move],
  );

  // A chosen table out of sight (a link, a phone) pans into view; above the sheet when one rises.
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (selected === null) {
      if (focused.current !== null && sheet) setView((v) => clampView(v));
      focused.current = null;
      return;
    }
    if (compact || base <= 0 || selected === focused.current) return;
    const l = items.find((x) => x.id === selected);
    if (l === undefined) return;
    focused.current = selected;
    const c = centre(l);
    setView((v) => {
      const sx = v.x + (c.x * base + ox) * v.z;
      const sy = v.y + (c.y * base + oy) * v.z;
      const bottom = sheet ? size.h * 0.36 : size.h - 48;
      if (sx > 48 && sx < size.w - 48 && sy > 48 && sy < bottom) return v;
      return clampView({ ...v, x: v.x + (size.w / 2 - sx), y: v.y + ((sheet ? size.h * 0.2 : size.h / 2) - sy) });
    });
  }, [selected, items, base, ox, oy, size, sheet, compact, clampView]);

  // Gestures: tap, pan, pinch, wheel, drag a table.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ kind: 'none' | 'tap' | 'pan' | 'pinch' | 'drag'; id: string | null; sx: number; sy: number; vx: number; vy: number; dist: number; z: number; timer: number | null; moved: boolean }>({ kind: 'none', id: null, sx: 0, sy: 0, vx: 0, vy: 0, dist: 0, z: 1, timer: null, moved: false });
  const itemsById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const startDrag = useCallback(
    (l: LiveLayer, pointer: number, px: number, py: number) => {
      const el = box.current?.querySelector<HTMLElement>(`[data-table="${l.id}"] [data-top]`) ?? box.current?.querySelector<HTMLElement>(`[data-table="${l.id}"]`);
      const r = el?.getBoundingClientRect();
      if (r === undefined) return;
      gesture.current.kind = 'drag';
      setDrag({ from: l, pointer, dx: px - r.left, dy: py - r.top, x: r.left, y: r.top, w: r.width, h: r.height, over: null });
    },
    [],
  );

  const draggable = (l: LiveLayer | undefined): boolean => onDrop !== undefined && l !== undefined && l.check !== null && l.check !== undefined && mark === undefined;

  /** A mouse over a table (no button down): remember its box for the card. */
  const hoverAt = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (compact || e.pointerType !== 'mouse') return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-table]');
    const id = el?.dataset['table'] ?? null;
    if (id === null || el === null) {
      if (hover !== null) setHover(null);
      return;
    }
    if (hover !== null && hover.id === id) return;
    // The table's own button (the pointer may be on its pill).
    const r = box.current?.querySelector<HTMLElement>(`[data-table="${id}"] button`)?.getBoundingClientRect();
    const b = box.current?.getBoundingClientRect();
    if (r === undefined || b === undefined) return;
    setHover({ id, x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    setHover(null);
    if (compact && e.pointerType === 'mouse' && e.button !== 0) return;
    const el = e.target as HTMLElement;
    if (el.closest('[data-zoom]') !== null) return;
    box.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (pointers.current.size === 2 && !compact) {
      if (g.timer !== null) window.clearTimeout(g.timer);
      const [a, b] = [...pointers.current.values()];
      g.kind = 'pinch';
      g.dist = Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0));
      g.z = view.z;
      g.vx = view.x;
      g.vy = view.y;
      return;
    }
    const id = el.closest<HTMLElement>('[data-table]')?.dataset['table'] ?? null;
    g.kind = 'tap';
    g.id = id;
    g.sx = e.clientX;
    g.sy = e.clientY;
    g.vx = view.x;
    g.vy = view.y;
    g.moved = false;
    if (g.timer !== null) window.clearTimeout(g.timer);
    g.timer = null;
    const l = id !== null ? itemsById.get(id) : undefined;
    if (l !== undefined && draggable(l) && e.pointerType !== 'mouse') {
      const pid = e.pointerId;
      g.timer = window.setTimeout(() => {
        if (gesture.current.kind === 'tap' && !gesture.current.moved) startDrag(l, pid, gesture.current.sx, gesture.current.sy);
      }, 320);
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!pointers.current.has(e.pointerId)) {
      hoverAt(e);
      return;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (g.kind === 'pinch') {
      const [a, b] = [...pointers.current.values()];
      if (a === undefined || b === undefined) return;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = box.current?.getBoundingClientRect();
      const cx = (a.x + b.x) / 2 - (r?.left ?? 0);
      const cy = (a.y + b.y) / 2 - (r?.top ?? 0);
      const z = clamp(g.z * (d / Math.max(1, g.dist)), geo.current.minZ, 6);
      const k = z / g.z;
      manual.current = true;
      setView(clampView({ z, x: cx - (cx - g.vx) * k, y: cy - (cy - g.vy) * k }));
      return;
    }
    if (g.kind === 'drag') {
      if (drag === null || e.pointerId !== drag.pointer) return;
      const gh = ghost.current;
      if (gh !== null) {
        const tilt = clamp((e.movementX || 0) * 0.6, -6, 6);
        gh.style.transform = `translate3d(${e.clientX - drag.dx}px, ${e.clientY - drag.dy}px, 0) rotate(${tilt.toFixed(2)}deg) scale(1.06)`;
      }
      const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const over = under?.closest<HTMLElement>('[data-table]')?.dataset['table'] ?? null;
      const target = over !== null && over !== drag.from.id ? over : null;
      if (target !== drag.over) setDrag({ ...drag, over: target });
      return;
    }
    const dist = Math.hypot(e.clientX - g.sx, e.clientY - g.sy);
    if (g.kind === 'tap' && dist > 6) {
      g.moved = true;
      if (g.timer !== null) window.clearTimeout(g.timer);
      g.timer = null;
      const l = g.id !== null ? itemsById.get(g.id) : undefined;
      if (e.pointerType === 'mouse' && draggable(l) && l !== undefined) {
        startDrag(l, e.pointerId, g.sx, g.sy);
        return;
      }
      g.kind = compact ? 'none' : 'pan';
    }
    if (g.kind === 'pan') {
      manual.current = true;
      move((v) => ({ ...v, x: g.vx + (e.clientX - g.sx), y: g.vy + (e.clientY - g.sy) }));
    }
  };

  const settle = (to: DOMRect | null, done: () => void): void => {
    const gh = ghost.current;
    if (gh === null || drag === null) return done();
    const x = to !== null ? to.left + to.width / 2 - drag.w / 2 : drag.x;
    const y = to !== null ? to.top + to.height / 2 - drag.h / 2 : drag.y;
    const anim = gh.animate([{ transform: gh.style.transform }, { transform: `translate3d(${x}px, ${y}px, 0) rotate(0deg) scale(${to !== null ? 0.92 : 1})`, opacity: to !== null ? 0.4 : 1 }], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' });
    anim.onfinish = done;
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (g.timer !== null) window.clearTimeout(g.timer);
    g.timer = null;
    if (g.kind === 'pinch') {
      if (pointers.current.size === 0) g.kind = 'none';
      return;
    }
    if (g.kind === 'drag' && drag !== null) {
      const from = drag.from;
      const over = drag.over !== null ? itemsById.get(drag.over) : undefined;
      const target = over !== undefined ? box.current?.querySelector<HTMLElement>(`[data-table="${over.id}"] [data-top]`)?.getBoundingClientRect() ?? null : null;
      g.kind = 'none';
      setSettling(from.id);
      settle(target, () => {
        setDrag(null);
        setSettling(null);
        if (over !== undefined && onDrop !== undefined) onDrop(from, over);
      });
      return;
    }
    if (g.kind === 'tap' && !g.moved && g.id !== null) {
      const l = itemsById.get(g.id);
      if (l !== undefined) onTap(l);
    }
    g.kind = 'none';
  };

  const onWheel = (e: React.WheelEvent<HTMLDivElement>): void => {
    if (compact) return;
    setHover(null);
    const r = box.current?.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - (r?.left ?? 0), e.clientY - (r?.top ?? 0));
    } else {
      manual.current = true;
      move((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    }
  };

  // Ctrl + wheel must not zoom the page.
  useEffect(() => {
    const el = box.current;
    if (el === null || compact) return;
    const stop = (e: WheelEvent): void => {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    };
    el.addEventListener('wheel', stop, { passive: false });
    return () => el.removeEventListener('wheel', stop);
  }, [compact]);

  const btn = touch ? 48 : 34;
  const world: CSSProperties = { transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, transformOrigin: '0 0' };

  return (
    <div
      ref={box}
      role="group"
      aria-label={t('service.floor_map', { area: area.name })}
      className={cn('relative h-full w-full touch-none select-none overflow-hidden', compact ? '' : 'ro-grid', className)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => setHover(null)}
      onWheel={onWheel}
    >
      {base > 0 && (
        <div className="absolute inset-0" style={world}>
          <div className="absolute" style={{ left: ox, top: oy, width: 0, height: 0 }}>
            {sorted.map((l) => {
              if (!isSeating(l))
                return (
                  <div key={l.id} aria-hidden className="pointer-events-none" style={boxStyle(l, base)}>
                    <LayerArt layer={l} s={base} faint quiet={compact} />
                  </div>
                );
              const mk = mark?.(l) ?? null;
              const owner = ownerOf(l, bySection, sections);
              const sel = selected === l.id;
              const lifted = (drag !== null && drag.from.id === l.id) || settling === l.id;
              const over = drag !== null && drag.over === l.id;
              return (
                <div key={l.id} data-table={l.id} className="contents">
                  <button
                    type="button"
                    aria-label={tableName(l, now)}
                    aria-pressed={sel}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onTap(l);
                      }
                    }}
                    className={cn('ro-focus group absolute cursor-pointer rounded-[6px] outline-none transition-opacity duration-150', mk === 'dim' && 'opacity-35', lifted && 'opacity-30')}
                    style={boxStyle(l, base)}
                  >
                    <span data-top="" className="absolute inset-0" />
                    <LayerArt layer={l} s={base} state={l.state ?? 'free'} chairsOn={!compact} />
                    <span
                      aria-hidden
                      className={cn('pointer-events-none absolute -inset-[5px] rounded-[10px] transition-[box-shadow,opacity] duration-150', l.shape === 'round' || l.kind === 'bar_seat' ? '!rounded-full' : '', sel || over || mk === 'target' ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}
                      style={{ boxShadow: sel || over ? '0 0 0 2.5px var(--ro-rh)' : mk === 'target' ? '0 0 0 2px var(--ro-rh)' : '0 0 0 1.5px var(--ro-line-2)' }}
                    />
                  </button>
                  <div className="pointer-events-none absolute" style={{ left: 0, top: 0, color: stateInk(l.state ?? 'free') }}>
                    <Readout l={l} s={base} compact={compact} owner={owner} staff={staff} />
                  </div>
                </div>
              );
            })}
            {/* Drawn last, so every pill is in front of every table, chair, badge and label. */}
            {!compact && <Pills items={sorted} s={base} now={now} lifted={drag !== null ? drag.from.id : settling} mark={mark} />}
          </div>
        </div>
      )}
      {!compact && base > 0 && (
        <div data-zoom="" className="absolute bottom-3 end-3 z-10 flex items-center gap-0.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-0.5 shadow-[var(--ro-shadow)]">
          <IconButton icon={Minus} label={t('service.zoom_out')} size={btn} disabled={view.z <= minZ + 0.001} onClick={() => zoomAt(1 / 1.3, size.w / 2, size.h / 2)} />
          <IconButton icon={Maximize} label={t('service.fit')} size={btn} onClick={fitNow} />
          <IconButton icon={Plus} label={t('service.zoom_in')} size={btn} disabled={view.z >= 6} onClick={() => zoomAt(1.3, size.w / 2, size.h / 2)} />
        </div>
      )}
      {hover !== null && drag === null && itemsById.get(hover.id) !== undefined && <HoverCard l={itemsById.get(hover.id) as LiveLayer} at={hover} room={size} staff={staff} owner={ownerOf(itemsById.get(hover.id) as LiveLayer, bySection, sections)} now={now} currency={currency} />}
      {drag !== null && (
        <div ref={ghost} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[90]" style={{ width: drag.w, height: drag.h, transform: `translate3d(${drag.x}px, ${drag.y}px, 0) scale(1.06)`, transformOrigin: `${drag.dx}px ${drag.dy}px`, color: stateInk(drag.from.state ?? 'free') }}>
          <div className="absolute inset-0" style={{ borderRadius: drag.from.shape === 'round' || drag.from.kind === 'bar_seat' ? '50%' : 8, boxShadow: 'var(--ro-shadow-lg)' }}>
            <div className="absolute" style={{ left: 0, top: 0, width: drag.w, height: drag.h }}>
              <LayerArt layer={{ ...drag.from, x: 0, y: 0, rotation: 0, w: drag.w / base / view.z, h: drag.h / base / view.z }} s={base * view.z} state={drag.from.state ?? 'free'} chairsOn={false} />
              <Readout l={{ ...drag.from, x: 0, y: 0, rotation: 0, w: drag.w / base / view.z, h: drag.h / base / view.z }} s={base * view.z} compact={false} owner={ownerOf(drag.from, bySection, sections)} staff={staff} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const CARD_W = 260;

/** The table under the mouse in words, beside it (the side with room), never under the pointer. */
function HoverCard({ l, at, room, staff, owner, now, currency }: { l: LiveLayer; at: { x: number; y: number; w: number; h: number }; room: { w: number; h: number }; staff: Record<string, StaffBadge>; owner: string; now: number; currency: string }): React.JSX.Element {
  const state: TableState = l.state ?? 'free';
  const Icon = STATE_ICON[state];
  const right = at.x + at.w + 12 + CARD_W <= room.w - 8;
  const left = right ? at.x + at.w + 12 : Math.max(8, at.x - 12 - CARD_W);
  const top = clamp(at.y + at.h / 2 - 90, 8, Math.max(8, room.h - 220));
  return (
    <div role="tooltip" className="ro-up pointer-events-none absolute z-20 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-3 shadow-[var(--ro-shadow-lg)]" style={{ left, top, width: CARD_W }}>
      <div className="flex items-center gap-2">
        <span className="text-[15px] font-semibold leading-6">{l.label}</span>
        <span className="ms-auto inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--ro-ink-2)]">
          <span aria-hidden className="size-2.5 rounded-[3px]" style={swatchStyle(state)} />
          <Icon size={13} strokeWidth={1.9} aria-hidden />
          {stateWord(state)}
        </span>
      </div>
      <TableFacts l={l} staff={staff} now={now} currency={currency} owner={owner} className="mt-1.5 border-t border-[var(--ro-hair)] pt-1.5" />
      <div className="mt-1.5 flex items-center gap-1.5 border-t border-[var(--ro-hair)] pt-2 text-[12px] text-[var(--ro-muted)]">
        <MousePointerClick size={13} aria-hidden />
        {t('service.click_for_more')}
      </div>
    </div>
  );
}

/** The ink of a table's readout in a state (every fill is a soft one: ink reads on all of them). */
function stateInk(s: TableState): string {
  if (s === 'blocked') return 'var(--ro-ink-2)';
  return 'var(--ro-ink)';
}
