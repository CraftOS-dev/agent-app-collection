/**
 * The floor editor's canvas: the room on a grid, every layer a real object
 * you can grab. Click to select (shift adds), drag to move (every selected
 * layer moves together, snapped to the grid), pull a handle to resize, the
 * round handle above to turn it (15 degree steps; shift turns freely), drag
 * on empty floor to select with a box, and zoom with ctrl and the wheel or
 * two fingers; the wheel, space and drag, or one finger on empty floor pan.
 *
 * Dragging stays at 60 frames a second: the layers under the pointer are
 * moved straight in the DOM every frame and React hears of it once, on
 * release. A lifted layer casts a shadow and grows a little; it settles
 * back when you let go.
 */
import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, Ref } from 'react';
import { cn } from '../../../../kit/index.ts';
import { aabb, boundsOf, centre, clamp, intersects, snap, turn } from '../../../components/floor/geometry.ts';
import type { Pt } from '../../../components/floor/geometry.ts';
import { LayerArt } from '../../../components/floor/LayerArt.tsx';
import type { Layer } from '../../../components/floor/types.ts';
import { isSeating } from '../../../components/floor/types.ts';
import { t, tn } from '../../../lib/i18n.ts';
import { GRID } from './model.ts';

export interface View {
  z: number;
  x: number;
  y: number;
}

export interface CanvasApi {
  toWorld: (clientX: number, clientY: number) => Pt;
  over: (clientX: number, clientY: number) => boolean;
  /** The middle of what is on screen, in room units. */
  middle: () => Pt;
  fit: () => void;
  zoomBy: (factor: number) => void;
}

interface Props {
  room: { width: number; height: number };
  items: Layer[];
  selection: string[];
  view: View;
  setView: (v: View | ((v: View) => View)) => void;
  snapOn: boolean;
  touch: boolean;
  onSelect: (ids: string[]) => void;
  onCommit: (after: Layer[]) => void;
  apiRef: Ref<CanvasApi>;
}

const HANDLES: { key: string; sx: -1 | 0 | 1; sy: -1 | 0 | 1; cursor: string }[] = [
  { key: 'nw', sx: -1, sy: -1, cursor: 'nwse-resize' },
  { key: 'n', sx: 0, sy: -1, cursor: 'ns-resize' },
  { key: 'ne', sx: 1, sy: -1, cursor: 'nesw-resize' },
  { key: 'e', sx: 1, sy: 0, cursor: 'ew-resize' },
  { key: 'se', sx: 1, sy: 1, cursor: 'nwse-resize' },
  { key: 's', sx: 0, sy: 1, cursor: 'ns-resize' },
  { key: 'sw', sx: -1, sy: 1, cursor: 'nesw-resize' },
  { key: 'w', sx: -1, sy: 0, cursor: 'ew-resize' },
];

/** Round tables and stools keep a round top: resize both sides together. */
function keepsSquare(l: Layer): boolean {
  return l.kind === 'bar_seat' || (l.kind === 'table' && l.shape === 'round') || l.kind === 'door';
}

function minSide(l: Layer): number {
  return l.kind === 'wall' ? 4 : 20;
}

const Item = memo(function Item({ l }: { l: Layer }): React.JSX.Element {
  const seating = isSeating(l);
  const font = Math.max(9, Math.min(22, Math.min(l.w, l.h) * 0.26));
  return (
    <div data-id={l.id} className={cn('absolute', l.locked ? 'pointer-events-none' : 'cursor-move')} style={{ left: l.x, top: l.y, width: l.w, height: l.h, transform: l.rotation !== 0 ? `rotate(${l.rotation}deg)` : undefined }}>
      <LayerArt layer={l} s={1} fluid />
      {seating && (
        <span aria-hidden className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center leading-none text-[var(--ro-ink)]" style={{ fontSize: font }}>
          <span className="max-w-full truncate px-0.5 font-semibold">{l.label}</span>
          {l.kind === 'table' && Math.min(l.w, l.h) >= 60 && (
            <span className="mt-[0.2em] opacity-60" style={{ fontSize: font * 0.62 }}>
              {tn('service.seats_n', l.seats)}
            </span>
          )}
        </span>
      )}
    </div>
  );
});

type Gesture =
  | { k: 'none' }
  | { k: 'press'; id: string; sx: number; sy: number; ids: string[]; additive: boolean; wasSelected: boolean; multi: boolean }
  | { k: 'move'; id: string; sx: number; sy: number; ids: string[]; base: Map<string, Layer>; els: HTMLElement[]; adx: number; ady: number }
  | { k: 'resize'; base: Layer; cur: Layer; h: { sx: -1 | 0 | 1; sy: -1 | 0 | 1 }; el: HTMLElement | null }
  | { k: 'rotate'; base: Layer; cur: Layer; el: HTMLElement | null }
  | { k: 'box'; sx: number; sy: number; additive: boolean; moved: boolean }
  | { k: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { k: 'pinch'; dist: number; z: number; vx: number; vy: number };

export function Canvas({ room, items, selection, view, setView, snapOn, touch, onSelect, onCommit, apiRef }: Props): React.JSX.Element {
  const box = useRef<HTMLDivElement | null>(null);
  const world = useRef<HTMLDivElement | null>(null);
  const selLayer = useRef<HTMLDivElement | null>(null);
  const boxSel = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const g = useRef<Gesture>({ k: 'none' });
  const pointers = useRef(new Map<number, Pt>());
  const [space, setSpace] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });

  const visible = useMemo(() => items.filter((l) => !l.hidden).sort((a, b) => a.z - b.z), [items]);
  const byId = useMemo(() => new Map(items.map((l) => [l.id, l])), [items]);
  const selected = useMemo(() => selection.map((id) => byId.get(id)).filter((l): l is Layer => l !== undefined && !l.hidden), [selection, byId]);

  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const toWorld = useCallback((cx: number, cy: number): Pt => {
    const r = box.current?.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (cx - (r?.left ?? 0) - v.x) / v.z, y: (cy - (r?.top ?? 0) - v.y) / v.z };
  }, []);

  const fit = useCallback(() => {
    const el = box.current;
    if (el === null || el.clientWidth === 0) return;
    const b = boundsOf(items.filter((l) => !l.hidden), 60) ?? { x: -40, y: -40, w: room.width + 80, h: room.height + 80 };
    const W = el.clientWidth;
    const H = el.clientHeight;
    const whole = clamp(Math.min((W - 32) / b.w, (H - 32) / b.h), 0.1, 3);
    // A small screen starts where a typical table is about 46 px across, at the top left of the floor.
    const sides = items.filter((l) => isSeating(l) && !l.hidden).map((l) => Math.min(l.w, l.h)).sort((p, q) => p - q);
    const median = sides.length > 0 ? (sides[Math.floor(sides.length / 2)] ?? 90) : 90;
    const z = W < 640 ? Math.max(whole, clamp(46 / median, 0.1, 1.5)) : whole;
    const x = b.w * z <= W ? (W - b.w * z) / 2 - b.x * z : 16 - b.x * z;
    const y = b.h * z <= H ? (H - b.h * z) / 2 - b.y * z : 16 - b.y * z;
    setView({ z, x, y });
  }, [items, room.width, room.height, setView]);

  const zoomAt = useCallback(
    (factor: number, cx: number, cy: number) => {
      setView((v) => {
        const z = clamp(v.z * factor, 0.1, 4);
        const k = z / v.z;
        return { z, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
      });
    },
    [setView],
  );

  useImperativeHandle(
    apiRef,
    () => ({
      toWorld,
      over: (cx, cy) => {
        const r = box.current?.getBoundingClientRect();
        return r !== undefined && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
      },
      middle: () => {
        const v = viewRef.current;
        return { x: (size.w / 2 - v.x) / v.z, y: (size.h / 2 - v.y) / v.z };
      },
      fit,
      zoomBy: (f) => zoomAt(f, size.w / 2, size.h / 2),
    }),
    [toWorld, fit, zoomAt, size],
  );

  // Space held: drag pans.
  useEffect(() => {
    const down = (e: KeyboardEvent): void => {
      const tg = e.target as HTMLElement;
      if (e.code === 'Space' && !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(tg.tagName)) {
        e.preventDefault();
        setSpace(true);
      }
    };
    const up = (e: KeyboardEvent): void => {
      if (e.code === 'Space') setSpace(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Ctrl + wheel zooms the floor, never the page.
  useEffect(() => {
    const el = box.current;
    if (el === null) return;
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [zoomAt, setView]);

  const outlineOf = (id: string): HTMLElement | null => selLayer.current?.querySelector<HTMLElement>(`[data-outline="${id}"]`) ?? null;

  /** Put a layer's box straight into the DOM (and its outline) during a resize or turn. */
  const paint = (l: Layer, el: HTMLElement | null): void => {
    if (el !== null) {
      el.style.left = `${l.x}px`;
      el.style.top = `${l.y}px`;
      el.style.width = `${l.w}px`;
      el.style.height = `${l.h}px`;
      el.style.transform = l.rotation !== 0 ? `rotate(${l.rotation}deg)` : '';
    }
    const o = outlineOf(l.id);
    if (o !== null) Object.assign(o.style, outlineBox(l, viewRef.current));
  };

  const lift = (els: HTMLElement[], on: boolean): void => {
    for (const el of els) {
      el.style.transition = 'filter 180ms ease, scale 180ms ease';
      el.style.filter = on ? 'drop-shadow(0 10px 14px rgb(15 20 25 / 0.24))' : '';
      el.style.scale = on ? '1.02' : '';
      el.style.zIndex = on ? '5' : '';
      if (!on) window.setTimeout(() => (el.style.transition = ''), 200);
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    const el = e.target as HTMLElement;
    if (el.closest('[data-zoom]') !== null) return;
    box.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      cancel();
      const [a, b] = [...pointers.current.values()];
      g.current = { k: 'pinch', dist: Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0)), z: view.z, vx: view.x, vy: view.y };
      return;
    }
    if (pointers.current.size > 2) return;
    if (e.button === 1 || space) {
      g.current = { k: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
      return;
    }
    const handle = el.closest<HTMLElement>('[data-handle]')?.dataset['handle'];
    if (handle !== undefined && selected.length === 1) {
      const base = selected[0];
      if (base === undefined || base.locked) return;
      const itemEl = world.current?.querySelector<HTMLElement>(`[data-id="${base.id}"]`) ?? null;
      if (handle === 'rot') g.current = { k: 'rotate', base, cur: base, el: itemEl };
      else {
        const h = HANDLES.find((x) => x.key === handle);
        if (h !== undefined) g.current = { k: 'resize', base, cur: base, h: { sx: h.sx, sy: h.sy }, el: itemEl };
      }
      return;
    }
    const id = el.closest<HTMLElement>('[data-id]')?.dataset['id'] ?? el.closest<HTMLElement>('[data-outline]')?.dataset['outline'];
    const l = id !== undefined ? byId.get(id) : undefined;
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    if (l !== undefined && !l.locked) {
      const was = selection.includes(l.id);
      const next = additive ? (was ? selection.filter((x) => x !== l.id) : [...selection, l.id]) : was ? selection : [l.id];
      if (next !== selection) onSelect(next);
      const ids = next.filter((x) => {
        const it = byId.get(x);
        return it !== undefined && !it.locked && !it.hidden;
      });
      if (next.includes(l.id)) g.current = { k: 'press', id: l.id, sx: e.clientX, sy: e.clientY, ids, additive, wasSelected: was, multi: selection.length > 1 };
      else g.current = { k: 'none' };
      return;
    }
    if (e.pointerType === 'touch') {
      g.current = { k: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
      return;
    }
    g.current = { k: 'box', sx: e.clientX, sy: e.clientY, additive, moved: false };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = g.current;
    const v = viewRef.current;
    const step = snapOn && !e.altKey ? GRID : 1;
    if (s.k === 'pinch') {
      const [a, b] = [...pointers.current.values()];
      if (a === undefined || b === undefined) return;
      const r = box.current?.getBoundingClientRect();
      const cx = (a.x + b.x) / 2 - (r?.left ?? 0);
      const cy = (a.y + b.y) / 2 - (r?.top ?? 0);
      const z = clamp(s.z * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, s.dist)), 0.1, 4);
      const k = z / s.z;
      setView({ z, x: cx - (cx - s.vx) * k, y: cy - (cy - s.vy) * k });
      return;
    }
    if (s.k === 'pan') {
      setView((cur) => ({ ...cur, x: s.vx + (e.clientX - s.sx), y: s.vy + (e.clientY - s.sy) }));
      return;
    }
    if (s.k === 'press') {
      if (Math.hypot(e.clientX - s.sx, e.clientY - s.sy) < 3) return;
      const base = new Map<string, Layer>();
      const els: HTMLElement[] = [];
      for (const id of s.ids) {
        const it = byId.get(id);
        const el = world.current?.querySelector<HTMLElement>(`[data-id="${id}"]`);
        if (it !== undefined && el !== null && el !== undefined) {
          base.set(id, it);
          els.push(el);
        }
      }
      lift(els, true);
      g.current = { k: 'move', id: s.id, sx: s.sx, sy: s.sy, ids: s.ids, base, els, adx: 0, ady: 0 };
    }
    const m = g.current;
    if (m.k === 'move') {
      const p = m.base.get(m.id);
      if (p === undefined) return;
      const dx = (e.clientX - m.sx) / v.z;
      const dy = (e.clientY - m.sy) / v.z;
      const nx = snap(p.x + dx, step);
      const ny = snap(p.y + dy, step);
      m.adx = nx - p.x;
      m.ady = ny - p.y;
      for (const el of m.els) el.style.translate = `${m.adx}px ${m.ady}px`;
      if (selLayer.current !== null) selLayer.current.style.translate = `${m.adx * v.z}px ${m.ady * v.z}px`;
      return;
    }
    if (m.k === 'resize') {
      const b = m.base;
      const q = toWorld(e.clientX, e.clientY);
      const c = centre(b);
      const fixedLocal = { x: (-m.h.sx * b.w) / 2, y: (-m.h.sy * b.h) / 2 };
      const fr = turn(fixedLocal, b.rotation);
      const fixed = { x: c.x + fr.x, y: c.y + fr.y };
      const d = turn({ x: q.x - fixed.x, y: q.y - fixed.y }, -b.rotation);
      const lo = minSide(b);
      let w = m.h.sx !== 0 ? Math.max(lo, snap(m.h.sx * d.x, step)) : b.w;
      let h = m.h.sy !== 0 ? Math.max(lo, snap(m.h.sy * d.y, step)) : b.h;
      if (keepsSquare(b)) {
        const side = m.h.sx !== 0 && m.h.sy !== 0 ? Math.max(w, h) : m.h.sx !== 0 ? w : h;
        w = side;
        h = side;
      }
      const off = turn({ x: (m.h.sx * w) / 2, y: (m.h.sy * h) / 2 }, b.rotation);
      const nc: Pt = { x: fixed.x + off.x, y: fixed.y + off.y };
      const cur = { ...b, w: Math.round(w), h: Math.round(h), x: Math.round(nc.x - w / 2), y: Math.round(nc.y - h / 2) };
      m.cur = cur;
      paint(cur, m.el);
      return;
    }
    if (m.k === 'rotate') {
      const b = m.base;
      const q = toWorld(e.clientX, e.clientY);
      const c = centre(b);
      let a = (Math.atan2(q.y - c.y, q.x - c.x) * 180) / Math.PI + 90;
      a = e.shiftKey || !snapOn ? Math.round(a) : Math.round(a / 15) * 15;
      a = ((a % 360) + 360) % 360;
      m.cur = { ...b, rotation: a };
      paint(m.cur, m.el);
      return;
    }
    if (m.k === 'box') {
      const r = box.current?.getBoundingClientRect();
      const el = boxSel.current;
      if (r === undefined || el === null) return;
      if (!m.moved && Math.hypot(e.clientX - m.sx, e.clientY - m.sy) < 3) return;
      m.moved = true;
      const x0 = Math.min(m.sx, e.clientX) - r.left;
      const y0 = Math.min(m.sy, e.clientY) - r.top;
      el.style.display = 'block';
      el.style.left = `${x0}px`;
      el.style.top = `${y0}px`;
      el.style.width = `${Math.abs(e.clientX - m.sx)}px`;
      el.style.height = `${Math.abs(e.clientY - m.sy)}px`;
    }
  };

  const cancel = (): void => {
    const s = g.current;
    if (s.k === 'move') {
      for (const el of s.els) el.style.translate = '';
      lift(s.els, false);
      if (selLayer.current !== null) selLayer.current.style.translate = '';
    }
    if (s.k === 'resize' || s.k === 'rotate') paint(s.base, s.el);
    if (boxSel.current !== null) boxSel.current.style.display = 'none';
    g.current = { k: 'none' };
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    pointers.current.delete(e.pointerId);
    const s = g.current;
    if (s.k === 'pinch') {
      if (pointers.current.size === 0) g.current = { k: 'none' };
      return;
    }
    g.current = { k: 'none' };
    if (s.k === 'press') {
      if (!s.additive && s.wasSelected && s.multi) onSelect([s.id]);
      return;
    }
    if (s.k === 'move') {
      for (const el of s.els) el.style.translate = '';
      if (selLayer.current !== null) selLayer.current.style.translate = '';
      lift(s.els, false);
      if (s.adx !== 0 || s.ady !== 0) onCommit([...s.base.values()].map((l) => ({ ...l, x: l.x + s.adx, y: l.y + s.ady })));
      return;
    }
    if (s.k === 'resize' || s.k === 'rotate') {
      const changed = s.cur.x !== s.base.x || s.cur.y !== s.base.y || s.cur.w !== s.base.w || s.cur.h !== s.base.h || s.cur.rotation !== s.base.rotation;
      if (changed) onCommit([s.cur]);
      return;
    }
    if (s.k === 'box') {
      if (boxSel.current !== null) boxSel.current.style.display = 'none';
      if (!s.moved) {
        if (!s.additive) onSelect([]);
        return;
      }
      const a = toWorld(Math.min(s.sx, e.clientX), Math.min(s.sy, e.clientY));
      const b = toWorld(Math.max(s.sx, e.clientX), Math.max(s.sy, e.clientY));
      const rect = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
      const hit = visible.filter((l) => !l.locked && intersects(rect, aabb(l))).map((l) => l.id);
      onSelect(s.additive ? [...new Set([...selection, ...hit])] : hit);
    }
  };

  // The room's grid, one screen pixel wide at any zoom: every 20 cm when that is at least 7 px apart, and every metre.
  const lw = 1 / view.z;
  const minor = 20 * view.z >= 7;
  const major = `linear-gradient(to right, color-mix(in srgb, var(--ro-line-2), transparent 45%) ${lw}px, transparent ${lw}px), linear-gradient(to bottom, color-mix(in srgb, var(--ro-line-2), transparent 45%) ${lw}px, transparent ${lw}px)`;
  const fine = `linear-gradient(to right, color-mix(in srgb, var(--ro-line), transparent 65%) ${lw}px, transparent ${lw}px), linear-gradient(to bottom, color-mix(in srgb, var(--ro-line), transparent 65%) ${lw}px, transparent ${lw}px)`;
  const roomStyle: CSSProperties = {
    left: 0,
    top: 0,
    width: room.width,
    height: room.height,
    background: 'var(--ro-raised)',
    backgroundImage: minor ? `${major}, ${fine}` : major,
    backgroundSize: minor ? '100px 100px, 100px 100px, 20px 20px, 20px 20px' : '100px 100px, 100px 100px',
    boxShadow: `0 0 0 ${lw}px var(--ro-line-2)`,
  };
  const single = selected.length === 1 ? selected[0] : undefined;
  const group = selected.length > 1 ? boundsOf(selected) : null;
  const hs = touch ? 14 : 9;

  return (
    <div
      ref={box}
      role="application"
      aria-label={t('editor.canvas')}
      tabIndex={-1}
      className={cn('relative h-full w-full touch-none select-none overflow-hidden bg-[var(--ro-sunk)] outline-none', space && 'cursor-grab')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e) => {
        pointers.current.delete(e.pointerId);
        cancel();
      }}
    >
      <div ref={world} className="absolute left-0 top-0" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, transformOrigin: '0 0' }}>
        <div aria-hidden className="absolute rounded-[2px]" style={roomStyle} />
        {visible.map((l) => (
          <Item key={l.id} l={l} />
        ))}
      </div>
      <div className="pointer-events-none absolute inset-0">
        <div ref={selLayer} className="absolute inset-0">
          {selected.map((l) => (
            <div key={l.id} data-outline={l.id} className="absolute" style={{ ...outlineBox(l, view), border: `1.5px ${l.locked ? 'dashed' : 'solid'} var(--ro-rh)`, borderRadius: l.shape === 'round' || l.kind === 'bar_seat' ? '50%' : 3 }}>
              {single !== undefined && single.id === l.id && !l.locked && (
                <>
                  {HANDLES.filter((h) => (h.sx !== 0 && h.sy !== 0) || Math.min(l.w, l.h) * view.z >= 48).map((h) => (
                    <span
                      key={h.key}
                      data-handle={h.key}
                      className="pointer-events-auto absolute flex items-center justify-center"
                      style={{ width: hs * 2.4, height: hs * 2.4, left: `calc(${((h.sx + 1) / 2) * 100}% - ${hs * 1.2}px)`, top: `calc(${((h.sy + 1) / 2) * 100}% - ${hs * 1.2}px)`, cursor: h.cursor }}
                    >
                      <span className="block rounded-[2px] border-[1.5px] border-[var(--ro-rh)] bg-[var(--ro-raised)]" style={{ width: hs, height: hs }} />
                    </span>
                  ))}
                  <span aria-hidden className="absolute w-px bg-[var(--ro-rh)]" style={{ left: '50%', transform: 'translateX(-50%)', top: -(touch ? 34 : 24), height: touch ? 34 : 24 }} />
                  <span data-handle="rot" className="pointer-events-auto absolute flex items-center justify-center" style={{ left: '50%', transform: 'translateX(-50%)', top: -(touch ? 34 : 24) - hs * 1.4, width: hs * 2.8, height: hs * 2.8, cursor: 'grab' }}>
                    <span className="block rounded-full border-[1.5px] border-[var(--ro-rh)] bg-[var(--ro-raised)]" style={{ width: hs + 3, height: hs + 3 }} />
                  </span>
                </>
              )}
            </div>
          ))}
          {group !== null && <div aria-hidden className="absolute border border-dashed border-[var(--ro-rh)] opacity-70" style={{ left: group.x * view.z + view.x - 4, top: group.y * view.z + view.y - 4, width: group.w * view.z + 8, height: group.h * view.z + 8 }} />}
        </div>
        <div ref={boxSel} aria-hidden className="absolute hidden border border-[var(--ro-rh)]" style={{ background: 'var(--ro-rh-soft)' }} />
      </div>
    </div>
  );
}

/** Where a layer's outline sits on screen (centred, turned like the layer). */
function outlineBox(l: Layer, v: View): CSSProperties {
  const c = centre(l);
  const w = l.w * v.z;
  const h = l.h * v.z;
  return { left: `${c.x * v.z + v.x - w / 2}px`, top: `${c.y * v.z + v.y - h / 2}px`, width: `${w}px`, height: `${h}px`, transform: l.rotation !== 0 ? `rotate(${l.rotation}deg)` : '' };
}
