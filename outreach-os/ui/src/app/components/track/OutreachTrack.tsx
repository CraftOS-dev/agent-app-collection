/**
 * The outreach track (REDESIGN R1), Home's hero and the Outreach page's
 * header: line art in ink on the page, the whole process at a glance.
 *
 *   - Eight stations on one gently curved ink line (Added, Research, Draft,
 *     Review, Sent, Follow-up, Replied, Interested): a hairline ring with its
 *     lucide icon, the stage name under it and, when above 0, the people there
 *     now. A station with nothing now is drawn lighter, never hidden.
 *   - People are filled ink dots idling in a small cluster around their
 *     station's ring (gentle drift); the two most recent per station carry
 *     their name. Hover a dot for name, company and stage; a click opens the
 *     person.
 *   - Your AI agent at work: a small sparkle orbits Research or Draft and the
 *     ring's stroke turns as a progress arc.
 *   - Realtime: a stage change moves that dot along the line (1.2 s); an
 *     email going out sends a small envelope out of Sent; a reply arriving is
 *     a dot travelling into Replied.
 *   - Outcomes: small hollow rings below their station on a dashed line, only
 *     when above 0. Scheduled people wait as hollow dots just before Sent.
 *   - `demo`: sample people travel the whole track in a loop (some peel off to
 *     No reply, most reach Interested), tagged "How it works": the first-run
 *     picture of the process (no captions: the drawing explains itself).
 *     `big` (the first-run Home): one step larger, 8 px dots with a short
 *     fading trail while they move, a soft ring spreading from a station as
 *     someone arrives, a wider sparkle orbit.
 *
 * Two layers, as Venture OS's constellation: what stands still is SVG, what
 * moves is a canvas above it. About 30 frames a second; paused while the
 * drawing is off screen or the tab hidden; a still frame with
 * prefers-reduced-motion. Narrower than 720 px the track runs top to bottom.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Clock, Eye, Filter, Handshake, MessageSquareReply, PenLine, Repeat, Search, Send, UserPlus } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { ago, num, when } from '../../lib/format.ts';
import { STAGE_LABEL } from '../../lib/stages.ts';
import { onThemeChange } from '../../lib/themeColors.ts';
import type { ColumnKey, FlowOutcome, Stage } from '../../lib/types.ts';
import { OUTCOME_R, pointAt, trackGeo, xy } from './geometry.ts';
import type { Pt, TrackGeo } from './geometry.ts';

export interface TrackStation {
  key: ColumnKey;
  label: string;
  now: number;
}

export interface TrackPerson {
  id: string;
  name: string;
  company: string;
  column: string;
  stage: string;
  stage_at: string;
  working: boolean;
}

export interface OutreachTrackProps {
  stations: TrackStation[];
  outcomes: FlowOutcome[];
  people: TrackPerson[];
  scheduled?: { count: number; next_at: string | null } | null | undefined;
  /** Your AI agent working now, per station (research, draft). */
  working?: Partial<Record<string, number>> | undefined;
  /** Emails sent and replies so far: a rise sends an envelope out of Sent or a dot into Replied. */
  sent?: number | undefined;
  replies?: number | undefined;
  demo?: boolean | undefined;
  /** The first-run hero: one step larger, with trails and arrival rings. */
  big?: boolean | undefined;
  compact?: boolean | undefined;
  height?: number | undefined;
  onPick?: ((key: string) => void) | undefined;
  onPerson?: ((id: string) => void) | undefined;
  className?: string | undefined;
  /** One figure under each station's name (numbers, TRACK T2). */
  figures?: Partial<Record<string, string>> | undefined;
  /** A shorter figure for a station when the full one does not fit between its neighbours. */
  figuresShort?: Partial<Record<string, string>> | undefined;
  /** Under Added while nobody is in the outreach: its action (Add people, New outreach). */
  addedAction?: React.ReactNode;
  /** Sent's progress arc: sent today over the daily limit (0 to 1), or null. */
  sentArc?: number | null | undefined;
  /** Per station: a count badge (Review, Replied) and your AI agent's state there. */
  badges?: Partial<Record<string, StationBadge>> | undefined;
  /** People who ever reached each station (the conversion between two stations on hover). */
  reached?: Partial<Record<string, number>> | undefined;
  /** A click on a station opens this popover anchored to it (Esc or a click outside closes it). */
  popover?: ((key: string, close: () => void) => React.ReactNode) | undefined;
  /** Top left: your AI agent's status chip. */
  chip?: React.ReactNode;
  /** Open a station's popover from outside (the chip): bump `at` to reopen. */
  openStation?: { key: string; at: number } | null | undefined;
  /** The ambient flow: particles on the segment leaving each station (a calm baseline, more where people moved). */
  flow?: Partial<Record<string, number>> | undefined;
}

/** A station's badges: a count waiting for the user, and your AI agent's state there. */
export interface StationBadge {
  count?: number | undefined;
  agent?: 'sent' | 'working' | 'waiting' | 'stopped' | undefined;
}

export const ICON: Record<string, LucideIcon> = {
  added: UserPlus,
  qualify: Filter,
  research: Search,
  draft: PenLine,
  review: Eye,
  sent: Send,
  followup: Repeat,
  replied: MessageSquareReply,
  interested: Handshake,
};

export const ALL_STATIONS: TrackStation[] = [
  { key: 'added', label: 'Added', now: 0 },
  { key: 'qualify', label: 'Qualify', now: 0 },
  { key: 'research', label: 'Research', now: 0 },
  { key: 'draft', label: 'Draft', now: 0 },
  { key: 'review', label: 'Review', now: 0 },
  { key: 'sent', label: 'Sent', now: 0 },
  { key: 'followup', label: 'Follow-up', now: 0 },
  { key: 'replied', label: 'Replied', now: 0 },
  { key: 'interested', label: 'Interested', now: 0 },
];

const SAMPLE = ['Aiko', 'Ben', 'Clara', 'Dev', 'Emma', 'Felix', 'Hana', 'Ivan', 'Julia', 'Kenji', 'Lena', 'Marco', 'Nora', 'Omar', 'Priya', 'Quinn', 'Rosa', 'Sami', 'Tara', 'Umar', 'Vera', 'Wen'];

const NARROW = 720;
/** The ambient flow's speed along the line. */
const FLOW_PX = 36;
const FRAME_MS = 33;
const TRAVEL_MS = 1200;
const SPARKLE_MS = 5200;
const SANS = "'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif";

/* The demo loop: a person dwells at a station, then travels to the next. */
const DWELL = 2600;
const TRAVEL = 1600;
const CYCLE = ALL_STATIONS.length * DWELL + (ALL_STATIONS.length - 1) * TRAVEL + 1400;

function reducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

interface Ink {
  ink: string;
  ink2: string;
  muted: string;
  page: string;
  line: string;
  good: string;
}

function readInk(probe: HTMLElement | null): Ink {
  if (probe === null) return { ink: '#111', ink2: '#333', muted: '#666', page: '#fff', line: '#ccc', good: '#15803d' };
  const get = (v: string): string => {
    probe.style.color = `var(${v})`;
    return getComputedStyle(probe).color;
  };
  return { ink: get('--oo-ink'), ink2: get('--oo-ink-2'), muted: get('--oo-muted'), page: get('--oo-page'), line: get('--oo-line-2'), good: get('--oo-good') };
}

const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** A slot in a station's cluster, on the side away from its name (abstract: smaller c), in layers. */
function slotOffset(j: number, r: number): { df: number; dc: number; ring: number } {
  const caps = [7, 9, 11, 13];
  let layer = 0;
  let k = j;
  while (layer < caps.length - 1 && k >= (caps[layer] ?? 7)) {
    k -= caps[layer] ?? 7;
    layer++;
  }
  const cap = caps[layer] ?? 13;
  // The two newest people take the top of the first layer; the rest spread out.
  const order = layer === 0 ? [3, 2, 4, 1, 5, 0, 6][k] ?? k : k;
  const a = (Math.PI * (15 + (150 * order) / Math.max(1, cap - 1))) / 180;
  const ring = r + 10 + layer * 9;
  return { df: ring * Math.cos(a), dc: -ring * Math.sin(a), ring: layer };
}

function sparkle(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.beginPath();
  g.moveTo(x, y - s);
  g.quadraticCurveTo(x, y, x + s, y);
  g.quadraticCurveTo(x, y, x, y + s);
  g.quadraticCurveTo(x, y, x - s, y);
  g.quadraticCurveTo(x, y, x, y - s);
  g.closePath();
  g.fill();
}

/** Lucide's mail glyph at about 12 px: a rounded box and its flap. */
function envelope(g: CanvasRenderingContext2D, x: number, y: number, page: string): void {
  g.beginPath();
  g.roundRect(x - 6, y - 4.5, 12, 9, 1.5);
  g.fillStyle = page;
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(x - 6, y - 3);
  g.lineTo(x, y + 0.8);
  g.lineTo(x + 6, y - 3);
  g.stroke();
}

interface Spot {
  id: string;
  x: number;
  y: number;
}

interface Travel {
  from: number;
  to: number;
  toKey: string;
  start: number;
}

interface Pulse {
  key: string;
  start: number;
}

/** A soft ring spreading from a station as someone arrives (900 ms). */
const PULSE_MS = 900;
/** The trail behind a moving dot: earlier positions, this far apart. */
const TRAIL_STEP = 45;
const TRAIL = 5;

interface Burst {
  kind: 'mail' | 'reply';
  start: number;
}

export function OutreachTrack({ stations, outcomes, people, scheduled = null, working = {}, sent, replies, demo = false, big = false, compact = false, height, onPick, onPerson, className, figures = {}, figuresShort = {}, addedAction, sentArc = null, badges = {}, reached = {}, popover, chip, openStation = null, flow = {} }: OutreachTrackProps): React.JSX.Element {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const vertical = width > 0 && width < NARROW;
  const still = useMemo(reducedMotion, []);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const probeRef = useRef<HTMLSpanElement | null>(null);
  const ink = useRef<Ink | null>(null);
  const spots = useRef<Spot[]>([]);
  const travels = useRef(new Map<string, Travel>());
  const bursts = useRef<Burst[]>([]);
  const pulses = useRef<Pulse[]>([]);
  const clock = useRef(0);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [seg, setSeg] = useState<{ i: number; x: number; y: number } | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const pop = useRef<HTMLDivElement | null>(null);
  const close = (refocus = true): void => {
    const k = open;
    setOpen(null);
    if (refocus && k !== null) buttons.current.get(k)?.focus();
  };
  // The chip opens a station from outside.
  useEffect(() => {
    if (openStation != null) setOpen(openStation.key);
  }, [openStation?.key, openStation?.at]);
  // The popover: focus inside on open; Esc or a click outside closes it.
  useEffect(() => {
    if (open === null) return;
    pop.current?.focus();
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    const down = (e: PointerEvent): void => {
      const t = e.target as Node;
      if (pop.current?.contains(t) === true) return;
      if ([...buttons.current.values()].some((b) => b.contains(t))) return;
      if ((t as HTMLElement).closest?.('[role="dialog"], [data-oo-chip]') != null) return;
      close(false);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', down);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', down);
    };
  }, [open]);

  const list = demo ? ALL_STATIONS : stations;
  const keys = list.map((s) => s.key as string);
  const shownOutcomes = useMemo(
    () => (demo ? [{ key: 'not_a_fit' as const, label: 'Not a fit', count: 1 }, { key: 'no_reply' as const, label: 'No reply', count: 1 }] : outcomes.map((o) => ({ key: o.key, label: o.label, count: o.count }))),
    [demo, outcomes],
  );
  const schedCount = demo ? 0 : (scheduled?.count ?? 0);
  const schedAt = scheduled?.next_at != null && scheduled.next_at !== '' ? when(scheduled.next_at) : '';
  const schedText = schedCount > 0 ? `${num(schedCount)} scheduled${schedAt !== '' ? ', ' + schedAt : ''}` : null;
  const geo: TrackGeo | null = useMemo(() => (width > 0 ? trackGeo({ keys, outcomes: shownOutcomes, width, height: height ?? (compact ? 200 : 300), vertical, compact, scheduled: schedText, captions: false, figures: !demo, big }) : null), [keys.join(','), shownOutcomes, width, height, vertical, compact, schedText, demo, big]);
  const geoRef = useRef(geo);
  geoRef.current = geo;

  // People by station, newest first, a slot each.
  const seats = useMemo(() => {
    const by = new Map<string, TrackPerson[]>();
    for (const p of people) {
      if (!keys.includes(p.column)) continue;
      const l = by.get(p.column) ?? [];
      l.push(p);
      by.set(p.column, l);
    }
    const out: { p: TrackPerson; station: string; slot: number }[] = [];
    for (const [k, l] of by) {
      l.sort((a, b) => (a.stage_at < b.stage_at ? 1 : -1));
      l.slice(0, 40).forEach((p, j) => out.push({ p, station: k, slot: j }));
    }
    return out;
  }, [people, keys.join(',')]);
  // Your AI agent's sparkle orbits a station it works on: people marked working there, or a claimed ask there.
  const orbit: Partial<Record<string, number>> = { ...working };
  for (const [k, b] of Object.entries(badges)) if (b?.agent === 'working') orbit[k] = Math.max(1, orbit[k] ?? 0);
  const live = useRef({ seats, working: orbit, demo, big, still, flow, scheduledCount: scheduled?.count ?? 0 });
  live.current = { seats, working: orbit, demo, big, still, flow, scheduledCount: scheduled?.count ?? 0 };

  // A stage change moves the dot along the line; more sent emails or replies start a burst.
  const prev = useRef<{ cols: Map<string, string>; sent: number | undefined; replies: number | undefined } | null>(null);
  useEffect(() => {
    const g = geoRef.current;
    const before = prev.current;
    prev.current = { cols: new Map(people.map((p) => [p.id, p.column])), sent, replies };
    if (before === null || g === null || still || demo) return;
    const sOf = (k: string): number | undefined => g.stations.find((x) => x.key === k)?.s;
    for (const p of people) {
      const was = before.cols.get(p.id);
      if (was === undefined || was === p.column) continue;
      const from = sOf(was);
      const to = sOf(p.column);
      if (from !== undefined && to !== undefined) travels.current.set(p.id, { from, to, toKey: p.column, start: clock.current });
    }
    if (sent !== undefined && before.sent !== undefined && sent > before.sent) for (let i = 0; i < Math.min(3, sent - before.sent); i++) bursts.current.push({ kind: 'mail', start: clock.current + i * 280 });
    if (replies !== undefined && before.replies !== undefined && replies > before.replies) for (let i = 0; i < Math.min(3, replies - before.replies); i++) bursts.current.push({ kind: 'reply', start: clock.current + i * 320 });
  }, [people, sent, replies, still, demo]);

  /* -------------------------------------------------------------- frame */

  const draw = useRef((): void => {
    const cv = canvasRef.current;
    const g = geoRef.current;
    const ctx = cv?.getContext('2d') ?? null;
    if (cv === null || g === null || ctx === null) return;
    if (ink.current === null) ink.current = readInk(probeRef.current);
    const c = ink.current;
    const t = clock.current;
    const { seats: list2, working: busy, demo: isDemo, big: isBig, still: frozen, flow: flows } = live.current;
    const dotR = isBig ? 4 : 3;
    const orbit = isBig ? 10 : 7;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const V = g.vertical;
    const P = (f: number, cc: number): Pt => xy([f, cc], V);
    const st = (k: string): { f: number; c: number; s: number } | undefined => g.stations.find((x) => x.key === k);
    // A travelling dot passes behind a ring (the line runs through it): hidden while inside one.
    const inRing = (x: number, y: number): boolean =>
      g.stations.some((q) => {
        const [qx, qy] = P(q.f, q.c);
        return Math.hypot(qx - x, qy - y) < g.r + 1.5;
      });
    // No names on the track (owner): the dots alone; hovering one shows who it is.
    const hit: Spot[] = [];
    const dot = (x: number, y: number, alpha: number, hollow = false, rad = dotR): void => {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      if (hollow) {
        ctx.fillStyle = c.page;
        ctx.fill();
        ctx.strokeStyle = c.ink;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.fillStyle = c.ink;
        ctx.strokeStyle = c.page;
        ctx.lineWidth = 1.5;
        ctx.fill();
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    // Your AI agent at work: an orbiting sparkle and a turning arc on the ring.
    const agentAt = (k: string): void => {
      const s = st(k);
      if (s === undefined) return;
      const [x, y] = P(s.f, s.c);
      const a = frozen ? -Math.PI / 4 : (t / SPARKLE_MS) * Math.PI * 2 - Math.PI / 2;
      // The orbit: a dashed hairline circle the sparkle runs on.
      ctx.strokeStyle = c.ink;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.arc(x, y, g.r + orbit, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.lineWidth = isBig ? 3 : 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(x, y, g.r, a - 1.5, a);
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.fillStyle = c.ink;
      sparkle(ctx, x + (g.r + orbit) * Math.cos(a), y + (g.r + orbit) * Math.sin(a), isBig ? 7.5 : 5.5);
    };
    // A soft ring spreading from a station as someone arrives.
    const ripple = (k: string, p: number): void => {
      const s = st(k);
      if (s === undefined || frozen) return;
      const [x, y] = P(s.f, s.c);
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.45 * (1 - p);
      ctx.beginPath();
      ctx.arc(x, y, g.r + 3 + 16 * ease(p), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    };
    // A short fading trail behind a moving dot (earlier positions).
    const trail = (at: (dt: number) => Pt | null, alpha: number): void => {
      if (frozen) return;
      for (let j = TRAIL; j >= 1; j--) {
        const q = at(j * TRAIL_STEP);
        if (q === null || inRing(q[0], q[1])) continue;
        ctx.globalAlpha = alpha * (0.34 - j * 0.055);
        ctx.fillStyle = c.ink;
        ctx.beginPath();
        ctx.arc(q[0], q[1], dotR * (1 - j * 0.11), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    // Live arrivals (a travel that ended) ring their station once.
    pulses.current = pulses.current.filter((pl) => t - pl.start < PULSE_MS);
    for (const pl of pulses.current) ripple(pl.key, (t - pl.start) / PULSE_MS);

    // Bursts: an envelope out of Sent, a reply into Replied.
    const keep: Burst[] = [];
    for (const b of bursts.current) {
      const p = (t - b.start) / 1500;
      if (p < 0) {
        keep.push(b);
        continue;
      }
      if (p >= 1) continue;
      keep.push(b);
      const s = st(b.kind === 'mail' ? 'sent' : 'replied');
      if (s === undefined) continue;
      const [x, y] = P(s.f, s.c);
      const dirX = V ? 0.55 : 0.62;
      const dirY = V ? -0.83 : -0.78;
      const reach = V ? 28 : 40;
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 1.1;
      if (b.kind === 'mail') {
        const d = g.r + 6 + reach * ease(p);
        // The short outward line it travels, fading with it.
        ctx.globalAlpha = 0.4 * (1 - p);
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(x + dirX * (g.r + 3), y + dirY * (g.r + 3));
        ctx.lineTo(x + dirX * (g.r + reach + 10), y + dirY * (g.r + reach + 10));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1 - p * p;
        envelope(ctx, x + dirX * d, y + dirY * d, c.page);
      } else {
        const d = g.r + 4 + reach * (1 - ease(p));
        ctx.globalAlpha = Math.min(1, p * 3);
        dot(x + dirX * d, y + dirY * d, Math.min(1, p * 3));
      }
      ctx.globalAlpha = 1;
    }
    // A demo burst is pushed every frame while its dot leaves Sent: keep one per departure.
    bursts.current = keep.filter((b, i) => keep.findIndex((x) => x.kind === b.kind && Math.abs(x.start - b.start) < 40) === i);
    if (isDemo) {
      agentAt('qualify');
      agentAt('research');
      agentAt('draft');
      const n = g.stations.length;
      // Some sample people are screened out at Qualify (Not a fit), some get no reply after the follow-ups.
      const exits: Record<string, (typeof g.outcomes)[number] | undefined> = { qualify: g.outcomes.find((o) => o.key === 'not_a_fit'), followup: g.outcomes.find((o) => o.key === 'no_reply') };
      // Where sample person i is at clock time tt: on a station (dwelling, how long), on the line, or peeling off.
      const at = (i: number, tt: number): { pos: Pt | null; alpha: number; dwelling: boolean; k: number; rest: number; leaving: string } => {
        const u = ((frozen ? i * (CYCLE / SAMPLE.length) : tt + (i * CYCLE) / SAMPLE.length) % CYCLE + CYCLE) % CYCLE;
        let k = 0;
        let rest = u;
        let pos: Pt | null = null;
        let alpha = 1;
        let dwelling = false;
        let leaving = '';
        const peel = i % 4 === 3 ? 'followup' : i % 4 === 1 ? 'qualify' : '';
        while (k < n) {
          if (rest < DWELL) {
            dwelling = true;
            break;
          }
          rest -= DWELL;
          if (k === n - 1) break;
          const exit = peel !== '' && g.stations[k]?.key === peel ? exits[peel] : undefined;
          if (peel !== '' && g.stations[k]?.key === peel) {
            // Off to its outcome straight down the dashed line, then gone until the next lap.
            if (exit !== undefined && rest < TRAVEL) {
              const p = ease(rest / TRAVEL);
              const a2 = P(exit.lead[0], exit.lead[1]);
              const b2 = P(exit.f, exit.c - OUTCOME_R);
              pos = [a2[0] + (b2[0] - a2[0]) * p, a2[1] + (b2[1] - a2[1]) * p];
              alpha = 1 - 0.6 * p;
            } else alpha = 0;
            return { pos, alpha, dwelling: false, k: -1, rest, leaving: '' };
          }
          if (rest < TRAVEL) {
            const a2 = g.stations[k];
            const b2 = g.stations[k + 1];
            if (a2 !== undefined && b2 !== undefined) {
              const [f0, c0] = pointAt(g.line, a2.s + (b2.s - a2.s) * ease(rest / TRAVEL));
              pos = P(f0, c0);
              leaving = a2.key;
            }
            break;
          }
          rest -= TRAVEL;
          k++;
        }
        if (pos === null) {
          const s2 = g.stations[Math.min(k, n - 1)];
          if (s2 === undefined) return { pos: null, alpha: 0, dwelling, k, rest, leaving };
          const o = slotOffset(i % 5, g.r);
          const drift = frozen ? 0 : Math.sin(tt / 1700 + i) * 1.6;
          pos = P(s2.f + o.df + drift, s2.c + o.dc + Math.cos(tt / 2100 + i * 2) * 1.2);
          if (k === 0 && u < 600) alpha = u / 600;
          if (k >= n - 1) alpha = Math.max(0, Math.min(1, (CYCLE - u) / 900));
        }
        return { pos, alpha, dwelling, k, rest, leaving };
      };
      // Arrivals first, so the ring sits under the dots.
      const ripples = new Map<string, number>();
      SAMPLE.forEach((_, i) => {
        const now = at(i, t);
        if (now.dwelling && now.k > 0 && now.rest < PULSE_MS && now.alpha > 0) {
          const key = g.stations[now.k]?.key;
          if (key !== undefined) ripples.set(key, Math.min(ripples.get(key) ?? 1, now.rest / PULSE_MS));
        }
      });
      for (const [key, p] of ripples) ripple(key, p);
      SAMPLE.forEach((_, i) => {
        const now = at(i, t);
        const pos = now.pos;
        if (pos === null || now.alpha <= 0) return;
        // An email leaves Sent as the dot sets off for Follow-up.
        if (now.leaving === 'sent' && now.rest < TRAVEL * 0.9) bursts.current.push({ kind: 'mail', start: t - now.rest });
        if (!now.dwelling) {
          if (isBig)
            trail((dt) => {
              const q = at(i, t - dt);
              return q.dwelling || q.pos === null ? null : q.pos;
            }, now.alpha);
          if (inRing(pos[0], pos[1])) return;
        }
        dot(pos[0], pos[1], now.alpha);
      });
    } else {
      for (const k of Object.keys(busy)) if ((busy[k] ?? 0) > 0) agentAt(k);
      // The ambient flow: particles travel every segment left to right (more where people moved or sit).
      ctx.fillStyle = c.ink;
      for (let i = 0; i < g.stations.length - 1; i++) {
        const a = g.stations[i];
        const b = g.stations[i + 1];
        if (a === undefined || b === undefined) continue;
        const s0 = a.s + g.r + 4;
        const s1 = b.s - g.r - 4;
        const len = s1 - s0;
        if (len <= 8) continue;
        const n = Math.max(1, Math.min(8, flows[a.key] ?? 1));
        const run = (t * FLOW_PX) / 1000;
        for (let k = 0; k < n; k++) {
          const at = s0 + ((((run + (k * len) / n + i * 37) % len) + len) % len);
          const edge = Math.min(1, (at - s0) / 16, (s1 - at) / 16);
          const [px, py] = P(...pointAt(g.line, at));
          ctx.globalAlpha = 0.5 * Math.max(0, edge);
          ctx.beginPath();
          ctx.arc(px, py, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      for (const s of list2) {
        const geoS = st(s.station);
        if (geoS === undefined) continue;
        const o0 = slotOffset(s.slot, g.r);
        const seed = s.slot * 1.7 + s.p.id.length;
        // Each person sways round their station on its ring and breathes in and out: visible, calm.
        const th = frozen ? 0 : 0.26 * Math.sin(t / 3400 + seed);
        const k2 = frozen ? 1 : 1 + 0.07 * Math.sin(t / 2600 + seed * 1.3);
        const o = { df: (o0.df * Math.cos(th) - o0.dc * Math.sin(th)) * k2, dc: (o0.df * Math.sin(th) + o0.dc * Math.cos(th)) * k2 };
        const drift = frozen ? 0 : Math.sin(t / 2300 + seed) * 1.5;
        let [x, y] = P(geoS.f + o.df + drift, geoS.c + o.dc + (frozen ? 0 : Math.cos(t / 1900 + seed) * 1.1));
        const tr = travels.current.get(s.p.id);
        if (tr !== undefined) {
          const p = (t - tr.start) / TRAVEL_MS;
          if (p >= 1) {
            travels.current.delete(s.p.id);
            pulses.current.push({ key: tr.toKey, start: t });
          } else {
            const along = (pp: number): Pt => {
              const [f0, c0] = pointAt(g.line, tr.from + (tr.to - tr.from) * ease(Math.max(0, Math.min(1, pp))));
              return P(f0, c0);
            };
            const [tx, ty] = along(p);
            const blend = p > 0.8 ? (p - 0.8) / 0.2 : 0;
            if (p < 0.8) trail((dt) => (p - dt / TRAVEL_MS > 0 ? along(p - dt / TRAVEL_MS) : null), 1);
            x = tx + (x - tx) * blend;
            y = ty + (y - ty) * blend;
          }
        }
        if (tr !== undefined && inRing(x, y)) continue;
        dot(x, y, 1);
        hit.push({ id: s.p.id, x, y });
      }
    }

    spots.current = hit;
  }).current;

  // The canvas follows the box and the screen's pixel ratio.
  useLayoutEffect(() => {
    const cv = canvasRef.current;
    if (cv === null || geo === null) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.max(1, Math.round(geo.width * dpr));
    cv.height = Math.max(1, Math.round(geo.height * dpr));
    cv.style.width = `${geo.width}px`;
    cv.style.height = `${geo.height}px`;
    draw();
  }, [geo, draw]);

  useLayoutEffect(() => {
    draw();
  }, [seats, working, demo, draw]);

  // Colours follow the theme.
  useEffect(() => {
    const again = (): void => {
      ink.current = null;
      draw();
    };
    const off = onThemeChange(again);
    void document.fonts?.ready.then(again);
    return off;
  }, [draw]);

  // The loop: about 30 frames a second, paused off screen or in a hidden tab, never with reduced motion.
  useEffect(() => {
    const el = wrap.current;
    if (still || el === null) return;
    let raf = 0;
    let last = performance.now();
    let drawnAt = 0;
    let seen = true;
    const io = new IntersectionObserver((e) => {
      const x = e[e.length - 1];
      if (x !== undefined) seen = x.isIntersecting;
    });
    io.observe(el);
    const step = (now: number): void => {
      const dt = Math.min(100, Math.max(0, now - last));
      last = now;
      if (seen && !document.hidden) {
        clock.current += dt;
        if (now - drawnAt >= FRAME_MS) {
          drawnAt = now;
          draw();
        }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [still, draw, wrap]);

  /* ------------------------------------------------------------- static */

  const g = geo;
  const V = vertical;
  const hovered = hover !== null ? (people.find((p) => p.id === hover.id) ?? null) : null;
  const nowOf = (k: string): number => list.find((s) => s.key === k)?.now ?? 0;
  const dotsAt = (k: string): number => seats.filter((s) => s.station === k).length;
  const light = (k: string): boolean => !demo && nowOf(k) === 0 && dotsAt(k) === 0 && !(k === 'sent' && (scheduled?.count ?? 0) > 0);
  const summary = demo ? 'How it works: you add people, your AI agent checks each one and drops poor fits, researches and writes for the rest, you approve, emails go from your Gmail, follow-ups are automatic, your AI agent reads the replies.' : `Pipeline: ${list.map((s) => `${s.label} ${s.now}`).join(', ')}`;

  return (
    <div
      ref={wrap}
      data-oo-track={demo ? 'demo' : 'live'}
      data-oo-motion={still ? 'still' : 'on'}
      className={cn('relative w-full min-w-0 select-none', className)}
      style={{ height: g?.height ?? (compact ? 200 : 300) }}
      onPointerMove={(e) => {
        const box = wrap.current?.getBoundingClientRect();
        if (box === undefined) return;
        if ((e.target as HTMLElement).closest('[data-oo-popover], [data-oo-chip], button') !== null) {
          if (hover !== null) setHover(null);
          return;
        }
        const x = e.clientX - box.left;
        const y = e.clientY - box.top;
        let best: Spot | null = null;
        let bd = 9;
        for (const s of spots.current) {
          const d = Math.hypot(s.x - x, s.y - y);
          if (d < bd) {
            bd = d;
            best = s;
          }
        }
        if (wrap.current !== null) wrap.current.style.cursor = best !== null && onPerson !== undefined ? 'pointer' : '';
        setHover(best === null ? null : { id: best.id, x: best.x, y: best.y });
      }}
      onPointerLeave={() => setHover(null)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('[data-oo-popover], [data-oo-chip], button') !== null) return;
        if (hover !== null && onPerson !== undefined) onPerson(hover.id);
      }}
    >
      <span ref={probeRef} aria-hidden className="hidden" />
      {g !== null && (
        <>
          <svg width={g.width} height={g.height} role="img" aria-label={summary} className="absolute left-0 top-0 block overflow-visible" style={{ fontFamily: SANS }}>
            <path d={g.path} fill="none" stroke="var(--oo-ink)" strokeWidth={big ? 1.75 : 1.25} opacity={big ? 0.6 : 0.5} />
            {(() => {
              const first = g.line[0]?.p;
              const last = g.line[g.line.length - 1]?.p;
              if (first === undefined || last === undefined) return null;
              const [x0, y0] = xy(first, V);
              const [x1, y1] = xy(last, V);
              return (
                <g fill="var(--oo-page)" stroke="var(--oo-ink)" strokeWidth={1.1} opacity={0.6}>
                  <circle cx={x0} cy={y0} r={3} />
                  <circle cx={x1} cy={y1} r={3} />
                </g>
              );
            })()}
            {/* Outcomes: straight dashed lines from below the station's words to small hollow rings, stacked per station. */}
            {g.outcomes.map((o) => {
              const [ax, ay] = xy(o.lead, V);
              const [bx, by] = xy([o.f, o.c], V);
              const d = Math.hypot(bx - ax, by - ay) || 1;
              const ex = bx - ((bx - ax) / d) * OUTCOME_R;
              const ey = by - ((by - ay) / d) * OUTCOME_R;
              const tone = o.key === 'bounced' ? 'var(--oo-warn)' : o.key === 'opted_out' ? 'var(--oo-bad)' : 'var(--oo-ink)';
              return (
                <g key={o.key}>
                  <path d={`M${ax},${ay}L${ex},${ey}`} fill="none" stroke="var(--oo-ink)" strokeWidth={1} strokeDasharray="3 4" opacity={0.45} />
                  <circle cx={bx} cy={by} r={OUTCOME_R} fill="var(--oo-page)" stroke={tone} strokeWidth={1.3} />
                </g>
              );
            })}
            {/* Between two stations: hover for how many moved on. */}
            {!demo &&
              g.stations.slice(0, -1).map((a, i) => {
                const b2 = g.stations[i + 1];
                if (b2 === undefined) return null;
                const from = reached[a.key] ?? 0;
                if (from <= 0) return null;
                const s0 = a.s + g.r + 3;
                const s1 = b2.s - g.r - 3;
                if (s1 <= s0) return null;
                const pts: string[] = [];
                for (let t = s0; t <= s1; t += 6) {
                  const [px, py] = xy(pointAt(g.line, t), V);
                  pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
                }
                const [mx, my] = xy(pointAt(g.line, (s0 + s1) / 2), V);
                return (
                  <path
                    key={'seg' + a.key}
                    data-oo-segment={a.key}
                    d={'M' + pts.join('L')}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    style={{ pointerEvents: 'stroke' }}
                    onPointerEnter={() => setSeg({ i, x: mx, y: my })}
                    onPointerLeave={() => setSeg(null)}
                  />
                );
              })}
            {/* Scheduled people wait as hollow dots just before Sent, their words hung below the track. */}
            {g.scheduled !== null &&
              (() => {
                const k = g.stations.findIndex((x) => x.key === 'sent');
                const s = g.stations[k];
                if (s === undefined) return null;
                const prev = g.stations[k - 1];
                const room = prev !== undefined ? s.s - prev.s - 2 * g.r - 10 : 60;
                const n = Math.max(1, Math.min(6, schedCount, Math.floor(room / 8)));
                const sc = g.scheduled;
                const [ax, ay] = xy(sc.lead, V);
                const [bx, by] = xy([sc.f, sc.c], V);
                const d = Math.hypot(bx - ax, by - ay) || 1;
                return (
                  <g>
                    <path d={`M${ax},${ay}L${bx - ((bx - ax) / d) * 4},${by - ((by - ay) / d) * 4}`} fill="none" stroke="var(--oo-ink)" strokeWidth={1} strokeDasharray="3 4" opacity={0.45} />
                    <circle cx={bx} cy={by} r={4} fill="var(--oo-page)" stroke="var(--oo-ink)" strokeWidth={1.2} />
                    <g fill="var(--oo-page)" stroke="var(--oo-ink)" strokeWidth={1.2}>
                      {Array.from({ length: n }, (_, j) => {
                        const [x, y] = xy(pointAt(g.line, s.s - (g.r + 7 + j * 8)), V);
                        return <circle key={j} cx={x} cy={y} r={3} />;
                      })}
                    </g>
                  </g>
                );
              })()}
            {g.stations.map((s) => {
              const [x, y] = xy([s.f, s.c], V);
              const Icon = ICON[s.key] ?? UserPlus;
              const is = big ? (V ? 19 : 26) : V || compact ? 16 : 19;
              const dim = light(s.key);
              const b = badges[s.key];
              const halo = b?.agent === 'stopped' ? 'var(--oo-bad)' : b?.agent === 'waiting' ? 'var(--oo-warn)' : null;
              const arc = s.key === 'sent' && sentArc !== null && sentArc > 0 ? Math.min(1, sentArc) : 0;
              const ar = g.r + 4;
              const a1 = -Math.PI / 2 + arc * Math.PI * 2 * 0.9999;
              return (
                <g key={s.key}>
                  {halo !== null && <circle cx={x} cy={y} r={g.r + 4} fill="none" stroke={halo} strokeWidth={1.5} />}
                  {arc > 0 && (
                    <>
                      <circle cx={x} cy={y} r={ar} fill="none" stroke="var(--oo-line)" strokeWidth={2.5} data-oo-arc="" />
                      <path d={`M${x},${y - ar}A${ar},${ar} 0 ${arc > 0.5 ? 1 : 0} 1 ${x + ar * Math.cos(a1)},${y + ar * Math.sin(a1)}`} fill="none" stroke="var(--oo-ink)" strokeWidth={2.5} strokeLinecap="round" />
                    </>
                  )}
                  <circle cx={x} cy={y} r={g.r} fill="var(--oo-page)" stroke={dim ? 'var(--oo-line-2)' : 'var(--oo-ink)'} strokeWidth={big ? 1.6 : 1.25} />
                  <g transform={`translate(${x - is / 2},${y - is / 2})`} color={dim ? 'var(--oo-muted)' : 'var(--oo-ink)'}>
                    <Icon size={is} strokeWidth={1.6} />
                  </g>
                </g>
              );
            })}
          </svg>

          <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute left-0 top-0" />

          {/* Names, counts and captions (HTML: crisp, themed, read by screen readers through the buttons). */}
          {g.stations.map((s, si) => {
            // The room between this station and its neighbours: a figure longer than it (mono 12 px, about 7.3 px a
            // character) gives way to its short form, so it never runs into the next station's.
            const near = [g.stations[si - 1], g.stations[si + 1]].filter((q): q is (typeof g.stations)[number] => q !== undefined).map((q) => Math.abs(xy([q.f, q.c], V)[0] - xy([s.f, s.c], V)[0]));
            const span = near.length > 0 ? Math.min(...near) : 160;
            const [x, y] = xy([s.f, s.c], V);
            const st2 = list.find((q) => q.key === s.key);
            const n = st2?.now ?? 0;
            const dim = light(s.key);
            const full = figures[s.key];
            const short = figuresShort[s.key];
            const fig = !V && full !== undefined && short !== undefined && full.length * 7.3 > span - 8 ? short : full;
            const action = s.key === 'added' && addedAction != null ? addedAction : null;
            const words = (
              <>
                <span className={cn('whitespace-nowrap text-[13px] leading-4', dim ? 'text-[var(--oo-muted)]' : 'text-[var(--oo-ink)]')}>
                  {st2?.label ?? s.key}
                  {!demo && n > 0 && <span className="oo-mono oo-num ml-1.5 text-[13px]">{num(n)}</span>}
                </span>
                {fig !== undefined && fig !== '' && <span data-oo-figure={s.key} className="oo-mono oo-num whitespace-nowrap text-[12px] leading-4 text-[var(--oo-muted)]">{fig}</span>}
                {action !== null && <span className="pointer-events-auto mt-1">{action}</span>}
              </>
            );
            const pos: React.CSSProperties = V ? { left: x + g.r + 12, top: y - (fig !== undefined && fig !== '' ? 16 : 8) } : { left: x, top: y + g.r + 13, transform: 'translateX(-50%)' };
            return (
              <div key={s.key} className={cn('pointer-events-none absolute flex flex-col', V ? 'items-start' : 'items-center')} style={pos}>
                {words}
              </div>
            );
          })}
          {/* Outcome words: name and count beside the small ring. */}
          {g.outcomes.map((o) => {
            const [x, y] = xy([o.f, o.c], V);
            const tone = o.key === 'bounced' ? 'text-[var(--oo-warn)]' : o.key === 'opted_out' ? 'text-[var(--oo-bad)]' : 'text-[var(--oo-ink-2)]';
            const style: React.CSSProperties = { left: x + OUTCOME_R + 4, top: y - 8 };
            const ringStyle: React.CSSProperties = { left: x - OUTCOME_R - 3, top: y - OUTCOME_R - 3, width: OUTCOME_R * 2 + 6, height: OUTCOME_R * 2 + 6 };
            const body = (
              <>
                <span className={tone}>{o.label}</span>
                {!demo && <span className="oo-mono oo-num ml-1.5 text-[var(--oo-ink)]">{num(o.count)}</span>}
              </>
            );
            return onPick !== undefined && !demo ? (
              <span key={o.key} className="contents">
                <button type="button" tabIndex={-1} aria-hidden onClick={() => onPick(o.key)} className="hit absolute rounded-full transition-shadow duration-150 hover:shadow-[0_0_0_3px_var(--oo-active)]" style={ringStyle} />
                <button type="button" onClick={() => onPick(o.key)} aria-label={`${o.label}: ${o.count}`} className="oo-focus hit absolute whitespace-nowrap rounded-[4px] px-1 text-[12px] leading-4 transition-colors duration-150 hover:bg-[var(--oo-hover)]" style={style}>
                  {body}
                </button>
              </span>
            ) : (
              <span key={o.key} className="pointer-events-none absolute whitespace-nowrap px-1 text-[12px] leading-4" style={style}>
                {body}
              </span>
            );
          })}
          {/* The scheduled people's words. */}
          {g.scheduled !== null &&
            schedText !== null &&
            (() => {
              const [x, y] = xy([g.scheduled.f, g.scheduled.c], V);
              const two = g.scheduled.twoLines;
              // Wide: set to the left of its marker (toward Review, where nothing else hangs); narrow: to its right.
              const style: React.CSSProperties = V ? { left: x + 8, top: y - 8 } : { right: g.width - x + 7, top: y - 8 };
              return (
                <span data-oo-scheduled="" className={cn('pointer-events-none absolute whitespace-nowrap px-1 text-[12px] leading-4 text-[var(--oo-ink-2)]', two && 'flex flex-col', two && !V && 'items-end')} style={style}>
                  {`${num(schedCount)} scheduled${schedAt !== '' && !two ? ',' : ''}`}
                  {schedAt !== '' && <span className={cn('oo-mono oo-num text-[var(--oo-muted)]', !two && 'ml-1.5')}>{schedAt}</span>}
                </span>
              );
            })()}
          {/* The stations as buttons: a click opens the station's popover (or its people), Enter too. */}
          {(onPick !== undefined || popover !== undefined) &&
            !demo &&
            g.stations.map((s) => {
              const [x, y] = xy([s.f, s.c], V);
              const st2 = list.find((q) => q.key === s.key);
              const pad = 6;
              return (
                <button
                  key={s.key}
                  ref={(el) => {
                    if (el !== null) buttons.current.set(s.key, el);
                    else buttons.current.delete(s.key);
                  }}
                  type="button"
                  data-oo-station={s.key}
                  aria-label={`${st2?.label ?? s.key}: ${st2?.now ?? 0} now`}
                  aria-haspopup={popover !== undefined ? 'dialog' : undefined}
                  aria-expanded={popover !== undefined ? open === s.key : undefined}
                  title={`${st2?.label ?? s.key}: ${num(st2?.now ?? 0)} now`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (popover !== undefined) setOpen((cur) => (cur === s.key ? null : s.key));
                    else onPick?.(s.key);
                  }}
                  className={cn('oo-focus absolute rounded-full transition-shadow duration-150 hover:shadow-[0_0_0_4px_var(--oo-active)]', open === s.key && 'shadow-[0_0_0_4px_var(--oo-active)]')}
                  style={{ left: x - g.r - pad, top: y - g.r - pad, width: (g.r + pad) * 2, height: (g.r + pad) * 2 }}
                />
              );
            })}
          {/* Badges: a count waiting for the user (top right), your AI agent's state (top left). */}
          {!demo &&
            g.stations.map((s) => {
              const b = badges[s.key];
              if (b === undefined) return null;
              const [x, y] = xy([s.f, s.c], V);
              const k = g.r * 0.72;
              return (
                <span key={'b' + s.key} className="contents">
                  {b.count !== undefined && b.count > 0 && (
                    <span data-oo-badge={s.key} className="oo-mono oo-num pointer-events-none absolute flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--oo-warn)] px-1 text-[11px] font-medium leading-none text-[var(--oo-page)]" style={{ left: x + k - 6, top: y - k - 12 }}>
                      {num(b.count)}
                    </span>
                  )}
                  {b.agent === 'sent' && (
                    <span data-oo-agent-badge="sent" title="Sent to your AI agent" className="pointer-events-none absolute flex size-[18px] items-center justify-center rounded-full border border-[var(--oo-line-2)] bg-[var(--oo-raised)] text-[var(--oo-ink-2)]" style={{ left: x - k - 12, top: y - k - 12 }}>
                      <Clock size={11} strokeWidth={2} aria-hidden />
                    </span>
                  )}
                  {(b.agent === 'waiting' || b.agent === 'stopped') && (
                    <span data-oo-agent-badge={b.agent} className={cn('pointer-events-none absolute flex size-[18px] items-center justify-center rounded-full text-[12px] font-semibold leading-none text-[var(--oo-page)]', b.agent === 'stopped' ? 'bg-[var(--oo-bad)]' : 'bg-[var(--oo-warn)]')} style={{ left: x - k - 12, top: y - k - 12 }}>
                      !
                    </span>
                  )}
                </span>
              );
            })}
          {chip != null && !demo && <div className="absolute left-0 top-0 z-[5]">{chip}</div>}
          {seg !== null &&
            (() => {
              const a = g.stations[seg.i];
              const b2 = g.stations[seg.i + 1];
              if (a === undefined || b2 === undefined) return null;
              const from = reached[a.key] ?? 0;
              const to = reached[b2.key] ?? 0;
              return (
                <div role="tooltip" data-oo-segment-tip="" className="pointer-events-none absolute z-10 w-max rounded-[4px] bg-[var(--oo-ink)] px-2.5 py-1.5 text-[12px] leading-[17px] text-[var(--oo-on-ink)] shadow-[var(--oo-shadow-lg)]" style={{ left: Math.max(0, Math.min(seg.x - 70, g.width - 180)), top: Math.max(0, seg.y - 40) }}>
                  <span className="oo-mono oo-num">{`${num(to)} of ${num(from)} moved on, ${Math.round((to / Math.max(1, from)) * 100)}%`}</span>
                </div>
              );
            })()}
          {popover !== undefined &&
            open !== null &&
            (() => {
              const s = g.stations.find((q) => q.key === open);
              if (s === undefined) return null;
              const [x, y] = xy([s.f, s.c], V);
              const w = Math.min(320, g.width);
              const style: React.CSSProperties = V ? { left: 0, top: y + g.r + 8, width: w } : { left: Math.max(0, Math.min(x - w / 2, g.width - w)), top: y + g.r + 10, width: w };
              return (
                <div ref={pop} role="dialog" aria-label={list.find((q) => q.key === open)?.label ?? open} tabIndex={-1} data-oo-popover={open} className="oo-fade absolute z-20 rounded-[var(--oo-radius)] border border-[var(--oo-line)] bg-[var(--oo-raised)] shadow-[var(--oo-shadow-lg)] outline-none" style={style}>
                  {popover(open, () => close())}
                </div>
              );
            })()}
          {demo && <span className={cn('oo-label pointer-events-none absolute top-0', V ? 'right-0' : 'left-0')}>How it works</span>}
          {hovered !== null && hover !== null && (
            <div role="tooltip" className="pointer-events-none absolute z-10 w-max max-w-[240px] rounded-[4px] bg-[var(--oo-ink)] px-2.5 py-1.5 text-[12px] leading-[17px] text-[var(--oo-on-ink)] shadow-[var(--oo-shadow-lg)]" style={{ left: Math.max(0, Math.min(hover.x + 12, g.width - 240)), top: Math.max(0, hover.y - 52) }}>
              <div className="font-medium">{hovered.name}</div>
              <div className="opacity-80">{[hovered.company, STAGE_LABEL[hovered.stage as Stage] ?? hovered.stage, hovered.stage_at !== '' ? ago(hovered.stage_at) : ''].filter((x) => x !== '').join(', ')}</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
