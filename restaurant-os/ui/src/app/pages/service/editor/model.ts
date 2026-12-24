/**
 * The floor editor's model: layers by id, a history of steps (each step is
 * a list of changes with the layer before and after, so undo puts back the
 * before and redo the after), the edits floor.save takes for what changed
 * since the last save, new layers from the palette, and align and
 * distribute over the upright bounds of the selection.
 */
import { aabb, newId, snap } from '../../../components/floor/geometry.ts';
import type { Layer, LayerKind, TableShape } from '../../../components/floor/types.ts';

export type Items = Record<string, Layer>;

export interface Change {
  id: string;
  before: Layer | null;
  after: Layer | null;
}

export interface Step {
  changes: Change[];
  /** Steps with the same key close together merge (a burst of arrow nudges, typing a name). */
  key?: string | undefined;
  at: number;
}

export const GRID = 10;
export const MERGE_MS = 900;

/** The fields floor.save takes for a layer. */
export const FIELDS = ['kind', 'label', 'shape', 'seats', 'seats_min', 'x', 'y', 'w', 'h', 'rotation', 'z', 'locked', 'hidden', 'combinable', 'availability'] as const;
type Field = (typeof FIELDS)[number];

export function apply(items: Items, changes: Change[], dir: 'before' | 'after'): Items {
  const out = { ...items };
  const list = dir === 'after' ? changes : [...changes].reverse();
  for (const c of list) {
    const v = dir === 'after' ? c.after : c.before;
    if (v === null) delete out[c.id];
    else out[c.id] = v;
  }
  return out;
}

/** Fold a new step into the last one when they share a key and follow quickly. */
export function merge(last: Step | undefined, next: Step): Step | null {
  if (last === undefined || next.key === undefined || last.key !== next.key || next.at - last.at > MERGE_MS) return null;
  const byId = new Map(last.changes.map((c) => [c.id, { ...c }]));
  for (const c of next.changes) {
    const prev = byId.get(c.id);
    if (prev !== undefined) prev.after = c.after;
    else byId.set(c.id, { ...c });
  }
  return { changes: [...byId.values()], key: next.key, at: next.at };
}

function same(a: Layer, b: Layer, f: Field): boolean {
  return a[f] === b[f];
}

/** The edits that bring the saved layers to the current ones, for the ids that changed. */
export function editsFor(ids: Iterable<string>, current: Items, saved: Items): { edits: Record<string, unknown>[]; sent: Record<string, Layer | null> } {
  const edits: Record<string, unknown>[] = [];
  const sent: Record<string, Layer | null> = {};
  for (const id of ids) {
    const a = current[id] ?? null;
    const b = saved[id] ?? null;
    if (a === null && b === null) continue;
    sent[id] = a;
    if (a !== null && b === null) {
      const e: Record<string, unknown> = { op: 'add', id };
      for (const f of FIELDS) e[f] = a[f];
      edits.push(e);
    } else if (a === null) edits.push({ op: 'delete', id });
    else if (b !== null) {
      const e: Record<string, unknown> = { op: 'update', id };
      let n = 0;
      for (const f of FIELDS) {
        if (f === 'kind' || same(a, b, f)) continue;
        e[f] = a[f];
        n++;
      }
      if (n > 0) edits.push(e);
    }
  }
  return { edits, sent };
}

export const SIZES: Record<LayerKind, { w: number; h: number; seats: number; shape: TableShape | '' }> = {
  table: { w: 90, h: 90, seats: 4, shape: 'square' },
  bar_seat: { w: 50, h: 50, seats: 1, shape: 'round' },
  wall: { w: 300, h: 12, seats: 0, shape: '' },
  label: { w: 160, h: 40, seats: 0, shape: '' },
  zone: { w: 400, h: 300, seats: 0, shape: '' },
  door: { w: 90, h: 90, seats: 0, shape: '' },
};

/** What the palette offers: tables in four shapes, a bar seat, and the room's parts. */
export interface PaletteEntry {
  key: string;
  kind: LayerKind;
  shape: TableShape | '';
  w: number;
  h: number;
  seats: number;
}

export const PALETTE: PaletteEntry[] = [
  { key: 'round', kind: 'table', shape: 'round', w: 90, h: 90, seats: 4 },
  { key: 'square', kind: 'table', shape: 'square', w: 90, h: 90, seats: 4 },
  { key: 'rect', kind: 'table', shape: 'rect', w: 160, h: 90, seats: 6 },
  { key: 'booth', kind: 'table', shape: 'booth', w: 140, h: 120, seats: 4 },
  { key: 'bar_seat', kind: 'bar_seat', shape: 'round', w: 50, h: 50, seats: 1 },
  { key: 'wall', kind: 'wall', shape: '', w: 300, h: 12, seats: 0 },
  { key: 'label', kind: 'label', shape: '', w: 160, h: 40, seats: 0 },
  { key: 'zone', kind: 'zone', shape: '', w: 400, h: 300, seats: 0 },
  { key: 'door', kind: 'door', shape: '', w: 90, h: 90, seats: 0 },
];

/** The next free number for a table (T) or bar seat (B), given every label in use. */
export function nextLabel(kind: LayerKind, taken: Iterable<string>): string {
  const prefix = kind === 'bar_seat' ? 'B' : 'T';
  const re = new RegExp(`^${prefix}(\\d+)$`, 'i');
  let max = 0;
  for (const l of taken) {
    const m = re.exec(l);
    if (m !== null) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${max + 1}`;
}

/** A new layer from the palette, centred on a point of the room. */
export function fromPalette(p: PaletteEntry, area: string, cx: number, cy: number, z: number, taken: Iterable<string>, words: { label: string; zone: string }, step: number): Layer {
  const seating = p.kind === 'table' || p.kind === 'bar_seat';
  return {
    id: newId(),
    area,
    kind: p.kind,
    label: seating ? nextLabel(p.kind, taken) : p.kind === 'label' ? words.label : p.kind === 'zone' ? words.zone : '',
    shape: p.shape,
    seats: p.seats,
    seats_min: 0,
    x: snap(cx - p.w / 2, step),
    y: snap(cy - p.h / 2, step),
    w: p.w,
    h: p.h,
    rotation: 0,
    z,
    locked: false,
    hidden: false,
    combinable: false,
    availability: '',
    ...(seating ? { status: 'free' as const } : {}),
  };
}

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** Line the selection up on the edge or centre of its bounds. */
export function align(list: Layer[], how: Align): Layer[] {
  if (list.length < 2) return list;
  const boxes = list.map(aabb);
  const x0 = Math.min(...boxes.map((b) => b.x));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return list.map((l, i) => {
    const b = boxes[i] ?? aabb(l);
    let dx = 0;
    let dy = 0;
    if (how === 'left') dx = x0 - b.x;
    if (how === 'right') dx = x1 - (b.x + b.w);
    if (how === 'center') dx = (x0 + x1) / 2 - (b.x + b.w / 2);
    if (how === 'top') dy = y0 - b.y;
    if (how === 'bottom') dy = y1 - (b.y + b.h);
    if (how === 'middle') dy = (y0 + y1) / 2 - (b.y + b.h / 2);
    return dx === 0 && dy === 0 ? l : { ...l, x: Math.round(l.x + dx), y: Math.round(l.y + dy) };
  });
}

/** Even gaps between the selection, across (h) or down (v); the first and last stay. */
export function distribute(list: Layer[], dir: 'h' | 'v'): Layer[] {
  if (list.length < 3) return list;
  const withBox = list.map((l) => ({ l, b: aabb(l) }));
  withBox.sort((a, b) => (dir === 'h' ? a.b.x - b.b.x : a.b.y - b.b.y));
  const first = withBox[0];
  const last = withBox[withBox.length - 1];
  if (first === undefined || last === undefined) return list;
  const span = dir === 'h' ? last.b.x + last.b.w - first.b.x : last.b.y + last.b.h - first.b.y;
  const total = withBox.reduce((n, x) => n + (dir === 'h' ? x.b.w : x.b.h), 0);
  const gap = (span - total) / (withBox.length - 1);
  let at = dir === 'h' ? first.b.x : first.b.y;
  const moved = new Map<string, Layer>();
  for (const { l, b } of withBox) {
    const d = at - (dir === 'h' ? b.x : b.y);
    moved.set(l.id, d === 0 ? l : dir === 'h' ? { ...l, x: Math.round(l.x + d) } : { ...l, y: Math.round(l.y + d) });
    at += (dir === 'h' ? b.w : b.h) + gap;
  }
  return list.map((l) => moved.get(l.id) ?? l);
}

/** The layers of an area from top to bottom (the Layers list order). */
export function stack(items: Items): Layer[] {
  return Object.values(items).sort((a, b) => b.z - a.z || a.id.localeCompare(b.id));
}

/** New z values for an order (top first): only the layers whose z changes. */
export function restack(order: Layer[]): Layer[] {
  const n = order.length;
  const out: Layer[] = [];
  order.forEach((l, i) => {
    const z = n - i;
    if (l.z !== z) out.push({ ...l, z });
  });
  return out;
}
