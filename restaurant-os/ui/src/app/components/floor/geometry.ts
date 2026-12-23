/**
 * Geometry of floor layers: boxes turned about their centre, their bounds,
 * where the chairs of a table stand, and the space for the upright readout
 * inside a turned table.
 */
import type { Layer, TableShape } from './types.ts';

export interface Pt {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Turn a vector by deg degrees (clockwise on screen, as CSS rotate). */
export function turn(v: Pt, deg: number): Pt {
  const a = rad(deg);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

export function centre(l: Pick<Layer, 'x' | 'y' | 'w' | 'h'>): Pt {
  return { x: l.x + l.w / 2, y: l.y + l.h / 2 };
}

/** The four corners of a layer in room units (nw, ne, se, sw). */
export function corners(l: Pick<Layer, 'x' | 'y' | 'w' | 'h' | 'rotation'>): Pt[] {
  const c = centre(l);
  return [
    { x: -l.w / 2, y: -l.h / 2 },
    { x: l.w / 2, y: -l.h / 2 },
    { x: l.w / 2, y: l.h / 2 },
    { x: -l.w / 2, y: l.h / 2 },
  ].map((p) => {
    const r = turn(p, l.rotation);
    return { x: c.x + r.x, y: c.y + r.y };
  });
}

/** The upright bounding box of a turned layer. */
export function aabb(l: Pick<Layer, 'x' | 'y' | 'w' | 'h' | 'rotation'>): Box {
  if (l.rotation % 360 === 0) return { x: l.x, y: l.y, w: l.w, h: l.h };
  const cs = corners(l);
  const xs = cs.map((p) => p.x);
  const ys = cs.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The bounds of many layers (null when there are none), with a margin. */
export function boundsOf(list: Pick<Layer, 'x' | 'y' | 'w' | 'h' | 'rotation'>[], margin = 0): Box | null {
  if (list.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const l of list) {
    const b = aabb(l);
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0 - margin, y: y0 - margin, w: x1 - x0 + margin * 2, h: y1 - y0 + margin * 2 };
}

export function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** A point inside a turned layer? */
export function contains(l: Pick<Layer, 'x' | 'y' | 'w' | 'h' | 'rotation'>, p: Pt): boolean {
  const c = centre(l);
  const v = turn({ x: p.x - c.x, y: p.y - c.y }, -l.rotation);
  return Math.abs(v.x) <= l.w / 2 && Math.abs(v.y) <= l.h / 2;
}

export const CHAIR = { w: 20, d: 13, gap: 5 };

/** A chair: its centre in the layer's own box (unrotated, from the top left) and the way it faces (degrees). */
export interface Chair {
  x: number;
  y: number;
  a: number;
}

/**
 * Where the chairs of a table stand, around its box: evenly around a round
 * table; one per side for a square four; for longer tables one at each end
 * (five or more) and the rest along the long sides. Booths and bar seats have
 * none (a booth draws its benches).
 */
export function chairs(shape: TableShape | '', w: number, h: number, seats: number): Chair[] {
  const n = Math.max(0, Math.min(24, Math.round(seats)));
  if (n === 0 || shape === 'booth' || shape === '') return [];
  const off = CHAIR.d / 2 + CHAIR.gap;
  if (shape === 'round') {
    const out: Chair[] = [];
    for (let i = 0; i < n; i++) {
      const a = -90 + (360 * i) / n;
      out.push({ x: w / 2 + (w / 2 + off) * Math.cos(rad(a)), y: h / 2 + (h / 2 + off) * Math.sin(rad(a)), a: a + 90 });
    }
    return out;
  }
  const wide = w >= h;
  const along = (k: number, len: number): number[] => Array.from({ length: k }, (_, i) => ((i + 1) * len) / (k + 1));
  let ends = 0;
  if (n === 4 && Math.abs(w - h) < Math.min(w, h) * 0.25) ends = 2;
  else if (n >= 5) ends = 2;
  const long = n - ends;
  const a = Math.ceil(long / 2);
  const b = long - a;
  const out: Chair[] = [];
  if (wide) {
    for (const x of along(a, w)) out.push({ x, y: -off, a: 0 });
    for (const x of along(b, w)) out.push({ x, y: h + off, a: 180 });
    if (ends === 2) {
      out.push({ x: -off, y: h / 2, a: 270 });
      out.push({ x: w + off, y: h / 2, a: 90 });
    }
  } else {
    for (const y of along(a, h)) out.push({ x: w + off, y, a: 90 });
    for (const y of along(b, h)) out.push({ x: -off, y, a: 270 });
    if (ends === 2) {
      out.push({ x: w / 2, y: -off, a: 0 });
      out.push({ x: w / 2, y: h + off, a: 180 });
    }
  }
  return out;
}

/**
 * The upright rectangle a readout can use inside a turned table, in the
 * same units as w and h: the whole box when it is square to the room, a
 * quarter turn swaps the sides, other angles keep the inscribed square;
 * round tables keep the square inside the circle.
 */
export function readoutBox(shape: TableShape | '', w0: number, h0: number, rotation: number): { w: number; h: number } {
  const r = ((rotation % 180) + 180) % 180;
  let w = w0;
  let h = h0;
  // A booth's words sit on its table top, between the two benches (LayerArt: 24% of the short side each).
  if (shape === 'booth') {
    const benches = Math.min(w, h) * 0.24 * 2;
    if (w >= h) h -= benches;
    else w -= benches;
  }
  let bw = w;
  let bh = h;
  if (r === 90) {
    bw = h;
    bh = w;
  } else if (r !== 0) {
    const m = Math.min(w, h) * 0.8;
    bw = m;
    bh = m;
  }
  if (shape === 'round') return { w: bw * 0.78, h: bh * 0.78 };
  return { w: bw, h: bh };
}

export function snap(v: number, step: number): number {
  return step <= 1 ? Math.round(v) : Math.round(v / step) * step;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** A new id for a layer, the way PocketBase makes them (15 characters a to z and 0 to 9). */
export function newId(): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(15);
  crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += abc[b % abc.length];
  return s;
}
