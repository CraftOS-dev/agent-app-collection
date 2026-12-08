/**
 * The track's geometry (pure; OutreachTrack.tsx draws it).
 *
 * Coordinates are abstract: `f` runs along the track (left to right when
 * wide, top to bottom when narrow) and `c` across it. Stations sit on one
 * gently curved line; the line is a Catmull-Rom curve through them, sampled
 * into a polyline so a dot can travel any stretch of it at constant speed.
 *
 * Outcomes hang straight down from their own station (wide), stacked one
 * under the other on one dashed line, their words to the right; narrow, they
 * stand in a column at the right edge level with their station. Scheduled
 * people wait on the line just before Sent, their words hung straight down
 * from them and set to the left (toward Review, where nothing else hangs).
 */
import type { OutcomeKey } from '../../lib/types.ts';

export type Pt = [number, number];

export interface StationGeo {
  key: string;
  f: number;
  c: number;
  /** Distance along the track to this station. */
  s: number;
}

export interface OutcomeGeo {
  key: OutcomeKey;
  label: string;
  count: number;
  /** The station it hangs from. */
  from: string;
  f: number;
  c: number;
  /** Where its dashed segment starts (the station's words, or the ring above it in the same stack). */
  lead: Pt;
}

export interface TrackGeo {
  vertical: boolean;
  width: number;
  height: number;
  r: number;
  stations: StationGeo[];
  /** The whole line, sampled (abstract f, c) with the length so far at each point. */
  line: { p: Pt; s: number }[];
  /** SVG path of the line (screen coordinates). */
  path: string;
  outcomes: OutcomeGeo[];
  /** The scheduled people's words: their marker (f, c), where its dashed line starts, and whether the words take two lines. */
  scheduled: { f: number; c: number; lead: Pt; twoLines: boolean } | null;
  /** Where the station names sit, along c from the station (wide: below; narrow: to the right). */
  labelGap: number;
}

export function xy(p: Pt, vertical: boolean): Pt {
  return vertical ? [p[1], p[0]] : [p[0], p[1]];
}

/** Catmull-Rom through points, as cubic segments sampled into a polyline. */
function sample(points: Pt[], per = 28): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)] as Pt;
    const p1 = points[i] as Pt;
    const p2 = points[i + 1] as Pt;
    const p3 = points[Math.min(points.length - 1, i + 2)] as Pt;
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const c = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([f, c]);
    }
  }
  const last = points[points.length - 1];
  if (last !== undefined) out.push(last);
  return out;
}

/** The point at distance `s` along the sampled line (clamped). */
export function pointAt(line: { p: Pt; s: number }[], s: number): Pt {
  if (line.length === 0) return [0, 0];
  const first = line[0] as { p: Pt; s: number };
  if (s <= first.s) return first.p;
  let lo = 0;
  let hi = line.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((line[mid] as { s: number }).s < s) lo = mid;
    else hi = mid;
  }
  const a = line[lo] as { p: Pt; s: number };
  const b = line[hi] as { p: Pt; s: number };
  const t = b.s === a.s ? 0 : Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s)));
  return [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t];
}

/** Which station each outcome hangs from (BUILD REDESIGN R1). */
export const OUTCOME_STATION: Record<OutcomeKey, string> = {
  not_a_fit: 'qualify',
  skipped: 'research',
  bounced: 'sent',
  stopped: 'sent',
  no_reply: 'followup',
  not_interested: 'replied',
  later: 'replied',
  opted_out: 'replied',
};

export interface GeoInput {
  keys: string[];
  outcomes: { key: OutcomeKey; label: string; count: number }[];
  width: number;
  height: number;
  vertical: boolean;
  compact: boolean;
  /** The scheduled people's label (its text decides its room), or null. */
  scheduled?: string | null | undefined;
  /** Captions under the station names (the first-run hero): more room below. */
  captions?: boolean | undefined;
  /** The first-run hero: one step larger (rings about 80 px, a wider curve). */
  big?: boolean | undefined;
  /** A figure line under each station's name (TRACK T2): a little more room below. */
  figures?: boolean | undefined;
}

/** Room between rings in a stack, and the stack's ring radius. */
const STACK = 22;
export const OUTCOME_R = 6;

export function trackGeo(o: GeoInput): TrackGeo {
  const n = Math.max(1, o.keys.length);
  const V = o.vertical;
  const big = o.big === true;
  const r = V ? (big ? 25 : 21) : o.compact ? 22 : big ? (o.width >= 900 ? 40 : 34) : o.width >= 900 ? 31 : 28;
  let fs: number[];
  let base: number;
  let amp: number;
  if (V) {
    const step = o.compact ? 66 : big ? 86 : 74;
    const top = r + 30;
    fs = o.keys.map((_, i) => top + i * step);
    base = r + 32;
    amp = big ? 9 : 7;
  } else {
    const padL = r + 26;
    const padR = r + 56;
    const span = Math.max(1, o.width - padL - padR);
    fs = o.keys.map((_, i) => padL + (n === 1 ? 0 : (i / (n - 1)) * span));
    base = o.compact ? 74 : r + (big ? 100 : 86);
    amp = o.compact ? 7 : big ? 20 : 15;
  }
  const cOf = (i: number): number => base + amp * Math.sin(Math.PI * (0.2 + (1.65 * i) / Math.max(1, n - 1)));
  const pts: Pt[] = o.keys.map((_, i) => [fs[i] ?? 0, cOf(i)]);
  const lastF = fs[n - 1] ?? 0;
  const lead: Pt = [V ? 8 : 6, cOf(-0.6)];
  const tail: Pt = [V ? lastF + r + 24 : o.width - 6, cOf(n - 0.4)];
  const sampled = sample([lead, ...pts, tail]);
  const line: { p: Pt; s: number }[] = [];
  let s = 0;
  sampled.forEach((p, i) => {
    if (i > 0) {
      const q = sampled[i - 1] as Pt;
      s += Math.hypot(p[0] - q[0], p[1] - q[1]);
    }
    line.push({ p, s });
  });
  // Each station's distance along the line: the nearest sample to it.
  const stations: StationGeo[] = o.keys.map((key, i) => {
    const p = pts[i] as Pt;
    let best = 0;
    let bd = Infinity;
    line.forEach((q, j) => {
      const d = Math.abs(q.p[0] - p[0]) + Math.abs(q.p[1] - p[1]);
      if (d < bd) {
        bd = d;
        best = j;
      }
    });
    return { key, f: p[0], c: p[1], s: line[best]?.s ?? 0 };
  });
  const path = sampled
    .map((p, i) => {
      const [x, y] = xy(p, V);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join('');

  const labelGap = V ? r + 12 : r + 24;
  const captions = o.captions === true;
  // The outcomes by station, in the order given.
  const groups = stations
    .map((st) => ({ st, items: o.outcomes.filter((x) => x.count > 0 && OUTCOME_STATION[x.key] === st.key) }))
    .filter((gr) => gr.items.length > 0);
  // The scheduled people wait on the line just before Sent.
  const sentSt = stations.find((q) => q.key === 'sent');
  const sentAt = stations.findIndex((q) => q.key === 'sent');
  const dot = o.scheduled != null && o.scheduled !== '' && sentSt !== undefined ? pointAt(line, sentSt.s - (r + 18)) : null;
  const step = n > 1 ? (stations[1]?.f ?? 0) - (stations[0]?.f ?? 0) : 200;

  const outcomes: OutcomeGeo[] = [];
  let scheduled: TrackGeo['scheduled'] = null;
  let height: number;
  if (V) {
    // Narrow: a column at the right edge, each stack level with its station (pushed down past the one above).
    const ringC = o.width - (captions ? 100 : 136);
    const from = (c: number): number => Math.min(ringC - 24, c + labelGap + (captions ? 134 : 96));
    let cursor = -Infinity;
    const entries: { f: number; kind: 'sched' | 'group'; gr?: (typeof groups)[number] }[] = groups.map((gr) => ({ f: gr.st.f, kind: 'group' as const, gr }));
    if (dot !== null) entries.push({ f: dot[0], kind: 'sched' });
    entries.sort((a, b) => a.f - b.f);
    for (const e of entries) {
      const f0 = Math.max(e.f, cursor + STACK);
      if (e.kind === 'sched' && dot !== null) {
        scheduled = { f: f0, c: ringC, lead: [dot[0], dot[1] + 6], twoLines: true };
        cursor = f0 + 16;
        continue;
      }
      const gr = e.gr;
      if (gr === undefined) continue;
      gr.items.forEach((x, j) => {
        const f = f0 + j * STACK;
        outcomes.push({ key: x.key, label: x.label, count: x.count, from: gr.st.key, f, c: ringC, lead: j === 0 ? [gr.st.f, from(gr.st.c)] : [f - STACK + OUTCOME_R, ringC] });
        cursor = f;
      });
    }
    height = fs[n - 1] !== undefined ? (fs[n - 1] ?? 0) + r + 34 : 0;
    height = Math.max(height, cursor + 24);
  } else {
    // Wide: each stack straight down from its station, below the names (and the captions).
    const cMax = base + amp;
    const fig = o.figures === true;
    const words = captions ? 64 : fig ? 48 : 32;
    const top = cMax + r + (captions ? 82 : fig ? 64 : 48);
    let bottom = cMax + r + (captions ? 78 : fig ? 62 : 40);
    for (const gr of groups) {
      gr.items.forEach((x, j) => {
        const c = top + j * STACK;
        outcomes.push({ key: x.key, label: x.label, count: x.count, from: gr.st.key, f: gr.st.f, c, lead: j === 0 ? [gr.st.f, gr.st.c + r + words] : [gr.st.f, c - STACK + OUTCOME_R] });
        bottom = Math.max(bottom, c + 18);
      });
    }
    if (dot !== null) {
      // Two lines when the room toward Review is short.
      const prev = stations[sentAt - 1];
      const twoLines = step < 100 || (prev !== undefined && groups.some((gr) => gr.st.key === prev.key));
      scheduled = { f: dot[0], c: top, lead: [dot[0], dot[1] + 6], twoLines };
      bottom = Math.max(bottom, top + (twoLines ? 32 : 18));
    }
    height = bottom;
  }
  return { vertical: V, width: o.width, height, r, stations, line, path, outcomes, scheduled, labelGap };
}
