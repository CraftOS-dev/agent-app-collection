/**
 * The lead flow: where the leads came from, how they moved on and where the
 * ones who left went, as a Sankey in the track's line-art language. Sources on
 * the left flow into the total; the total splits into the steps; bands branch
 * off to the outcomes (an outcome collects bands from every step it took
 * people from). Thin ink bars, "Name: count" beside each, quiet low-opacity
 * bands from the theme tokens (the main path faint to stronger, green for
 * Interested and Meeting, warn and bad for drops, grey for In progress), slow
 * particles along the bands as on the track. Links draw in left to right once
 * and change width on live updates; hover highlights the paths; a click on a
 * node opens its people. Laid out by hand (depth columns, a few relaxation
 * passes), no chart library.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cn } from '../../../kit/index.ts';
import { num } from '../../lib/format.ts';
import type { LeadFlowData } from '../../lib/types.ts';
import { Panel, Segmented } from '../ui.tsx';

export type FlowNode = LeadFlowData['nodes'][number];
type FlowLink = LeadFlowData['links'][number];

const BAR = 5;
const PAD = 26;
const GAP_MIN = 120;
const MAX_LABEL = 150;
const MAX_SOURCE_LABEL = 190;
const FLOW_PX = 36;
/** In progress stays at its stage: a short stippled tail leaving the stage, never one band across the diagram. */
const STUB = 32;
/** Bands stop short of the bars and of each other, so they read as ribbons, not blocks. */
const GAP_X = 3;
const GAP_Y = 0.75;

/** The diagram without the shared In progress node: its links become stubs at their source stage ({ stage id: count }). */
function split(data: LeadFlowData): { main: LeadFlowData; stubs: Map<string, number> } {
  const progress = new Set(data.nodes.filter((n) => n.kind === 'progress').map((n) => n.id));
  const stubs = new Map<string, number>();
  for (const l of data.links) if (progress.has(l.target) && l.count > 0) stubs.set(l.source, (stubs.get(l.source) ?? 0) + l.count);
  return { main: { nodes: data.nodes.filter((n) => !progress.has(n.id)), links: data.links.filter((l) => !progress.has(l.target)) }, stubs };
}

/** "12 in progress" (mono 12 px). */
function stubText(n: number): string {
  return `${num(n)} in progress`;
}

/** The main path's ramp (faint to stronger to the right), the drops and the rest, as theme tokens. */
const MAIN: Record<string, string> = {
  leads: 'var(--oo-f1)',
  qualified: 'var(--oo-f2)',
  researched: 'var(--oo-f3)',
  contacted: 'var(--oo-f4)',
  replied: 'var(--oo-f6)',
  interested: 'var(--oo-fwin)',
  meeting: 'var(--oo-good)',
};
const STRONG_DROPS = ['bounced', 'opted_out'];

/** A band's colour and opacity, from its target node. */
function tone(n: FlowNode, sourceIndex: number): { fill: string; opacity: number } {
  if (n.kind === 'progress') return { fill: 'var(--oo-line-2)', opacity: 0.32 };
  // Meeting ends the path (an outcome), green like Interested.
  if (n.id === 'meeting' || n.id === 'interested') return { fill: MAIN[n.id] ?? 'var(--oo-good)', opacity: 0.34 };
  if (n.kind === 'outcome') return STRONG_DROPS.includes(n.id) ? { fill: 'var(--oo-bad)', opacity: 0.26 } : { fill: 'var(--oo-warn)', opacity: 0.16 };
  const main = MAIN[n.id];
  if (main !== undefined) return { fill: main, opacity: 0.3 };
  // Links into the total from the sources: subtle tints of ink.
  return { fill: 'var(--oo-ink)', opacity: [0.07, 0.11, 0.05, 0.09, 0.13][sourceIndex % 5] ?? 0.08 };
}

interface LNode extends FlowNode {
  depth: number;
  value: number;
  x: number;
  y0: number;
  y1: number;
}

interface LLink extends FlowLink {
  i: number;
  s: LNode;
  t: LNode;
  w: number;
  sy: number;
  ty: number;
}

/** A label's width: the name in 12 px Inter (about 6.4 px a character), the count in 12 px mono (7.3), capped. */
export function labelWidth(n: FlowNode): number {
  return Math.min(n.kind === 'source' ? MAX_SOURCE_LABEL : MAX_LABEL, (n.label.length + 1) * 6.4) + 6 + String(n.count).length * 7.3 + 8;
}

/** The depth of every node: the longest chain of links from a source (an outcome one column after its deepest source). */
function depths(data: LeadFlowData): Map<string, number> {
  const depth = new Map<string, number>();
  for (let k = 0; k < data.nodes.length; k++) for (const l of data.links) if (l.count > 0) depth.set(l.target, Math.max(depth.get(l.target) ?? 0, (depth.get(l.source) ?? 0) + 1));
  return depth;
}

/** Each column's room (its bar and its widest label or in-progress tail) and the natural width: below it the diagram scrolls, never squashes. */
function columnsOf(data: LeadFlowData, stubs: Map<string, number> = new Map()): { need: number[]; natural: number } {
  const depth = depths(data);
  const cols = Math.max(1, ...data.nodes.map((n) => (depth.get(n.id) ?? 0) + 1));
  const need = Array.from({ length: cols }, () => 0);
  for (const n of data.nodes) {
    const d = depth.get(n.id) ?? 0;
    const stub = stubs.get(n.id);
    need[d] = Math.max(need[d] ?? 0, BAR + labelWidth(n) + 18, stub !== undefined ? BAR + STUB + 6 + stubText(stub).length * 7.3 + 18 : 0);
  }
  return { need: need.map((x) => Math.max(GAP_MIN, x)), natural: need.reduce((a, x) => a + Math.max(GAP_MIN, x), 0) };
}

interface LStub {
  node: LNode;
  count: number;
  y0: number;
  y1: number;
}

/** Columns by depth, node heights by value, a few relaxation passes; In progress as stubs at their stages. */
function layout(all: LeadFlowData, width: number, height: number): { nodes: LNode[]; links: LLink[]; stubs: LStub[]; cols: number } {
  const { main: data, stubs: stubCounts } = split(all);
  const byId = new Map<string, LNode>();
  for (const n of data.nodes) byId.set(n.id, { ...n, depth: 0, value: n.count, x: 0, y0: 0, y1: 0 });
  const links0 = data.links.filter((l) => l.count > 0 && byId.has(l.source) && byId.has(l.target));
  for (let k = 0; k < data.nodes.length; k++)
    for (const l of links0) {
      const s = byId.get(l.source) as LNode;
      const t = byId.get(l.target) as LNode;
      if (t.depth < s.depth + 1) t.depth = s.depth + 1;
    }
  const nodes = [...byId.values()].filter((n) => n.count > 0 || links0.some((l) => l.source === n.id || l.target === n.id));
  for (const n of nodes) {
    const inn = links0.filter((l) => l.target === n.id).reduce((a, l) => a + l.count, 0);
    const out = links0.filter((l) => l.source === n.id).reduce((a, l) => a + l.count, 0);
    n.value = Math.max(n.count, inn, out);
  }
  const cols = Math.max(1, ...nodes.map((n) => n.depth + 1));
  // Each column gets its labels' room; what is left over spreads evenly between the columns.
  const { need, natural } = columnsOf(data, stubCounts);
  // A short flow keeps its bands at a readable length instead of stretching into blocks across the panel.
  const extra = cols > 1 ? Math.min(140, Math.max(0, width - natural) / (cols - 1)) : 0;
  const xs: number[] = [0];
  for (let d = 1; d < cols; d++) xs.push((xs[d - 1] ?? 0) + (need[d - 1] ?? GAP_MIN) + extra);
  for (const n of nodes) n.x = xs[n.depth] ?? 0;
  const columns: LNode[][] = Array.from({ length: cols }, () => []);
  const rank = (n: LNode): number => (n.kind === 'source' ? 0 : n.kind === 'stage' ? 1 : n.kind === 'progress' ? 2 : 3);
  for (const n of nodes) columns[n.depth]?.push(n);
  for (const c of columns) c.sort((a, b) => rank(a) - rank(b));
  const ky = Math.min(...columns.filter((c) => c.length > 0).map((c) => (height - PAD * (c.length - 1)) / Math.max(1, c.reduce((a, n) => a + n.value, 0))));
  for (const c of columns) {
    const total = c.reduce((a, n) => a + n.value * ky, 0) + PAD * (c.length - 1);
    let y = (height - total) / 2;
    for (const n of c) {
      n.y0 = y;
      n.y1 = y + n.value * ky;
      y = n.y1 + PAD;
    }
  }
  const links: LLink[] = links0.map((l, i) => ({ ...l, i, s: byId.get(l.source) as LNode, t: byId.get(l.target) as LNode, w: l.count * ky, sy: 0, ty: 0 }));
  const centre = (n: LNode): number => (n.y0 + n.y1) / 2;
  const settle = (c: LNode[]): void => {
    c.sort((a, b) => a.y0 - b.y0);
    let y = 0;
    for (const n of c) {
      const dy = y - n.y0;
      if (dy > 0) {
        n.y0 += dy;
        n.y1 += dy;
      }
      y = n.y1 + PAD;
    }
    let over = y - PAD - height;
    for (let k = c.length - 1; k >= 0 && over > 0; k--) {
      const n = c[k] as LNode;
      n.y0 -= over;
      n.y1 -= over;
      const prev = c[k - 1];
      over = prev !== undefined ? prev.y1 + PAD - n.y0 : 0;
    }
  };
  for (let it = 0, alpha = 0.9; it < 8; it++, alpha *= 0.8) {
    for (const c of columns.slice(1)) {
      for (const n of c) {
        const inn = links.filter((l) => l.t === n);
        const w = inn.reduce((a, l) => a + l.count, 0);
        if (w === 0) continue;
        const target = inn.reduce((a, l) => a + centre(l.s) * l.count, 0) / w;
        const dy = (target - centre(n)) * alpha;
        n.y0 += dy;
        n.y1 += dy;
      }
      settle(c);
    }
    for (const c of columns.slice(0, -1).reverse()) {
      for (const n of c) {
        const out = links.filter((l) => l.s === n);
        const w = out.reduce((a, l) => a + l.count, 0);
        if (w === 0) continue;
        const target = out.reduce((a, l) => a + centre(l.t) * l.count, 0) / w;
        const dy = (target - centre(n)) * alpha;
        n.y0 += dy;
        n.y1 += dy;
      }
      settle(c);
    }
  }
  // Where each band leaves and enters its nodes: in the order of the other end, top to bottom; the stage's
  // In progress tail last, below its bands (the node keeps everyone who reached it).
  const stubs: LStub[] = [];
  for (const n of nodes) {
    let y = n.y0;
    for (const l of links.filter((x) => x.s === n).sort((a, b) => centre(a.t) - centre(b.t))) {
      l.sy = y + l.w / 2;
      y += l.w;
    }
    const sc = stubCounts.get(n.id);
    if (sc !== undefined) stubs.push({ node: n, count: sc, y0: y, y1: Math.min(n.y1, y + sc * ky) });
    y = n.y0;
    for (const l of links.filter((x) => x.t === n).sort((a, b) => centre(a.s) - centre(b.s))) {
      l.ty = y + l.w / 2;
      y += l.w;
    }
  }
  return { nodes, links, stubs, cols };
}

/** A band as a filled shape: two curves between the nodes' edges. */
function bandPath(l: LLink): string {
  const x0 = l.s.x + BAR + GAP_X;
  const x1 = l.t.x - GAP_X;
  const xm = (x0 + x1) / 2;
  const h = Math.max(0.5, l.w / 2 - (l.w > 3 ? GAP_Y : 0));
  return `M${x0},${l.sy - h} C${xm},${l.sy - h} ${xm},${l.ty - h} ${x1},${l.ty - h} L${x1},${l.ty + h} C${xm},${l.ty + h} ${xm},${l.sy + h} ${x0},${l.sy + h} Z`;
}

/** A point on a band's centre line (for the particles). */
function along(l: LLink, p: number): [number, number] {
  const x0 = l.s.x + BAR;
  const x1 = l.t.x;
  const xm = (x0 + x1) / 2;
  const u = 1 - p;
  const x = u * u * u * x0 + 3 * u * u * p * xm + 3 * u * p * p * xm + p * p * p * x1;
  const y = u * u * u * l.sy + 3 * u * u * p * l.sy + 3 * u * p * p * l.ty + p * p * p * l.ty;
  return [x, y];
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** The leads in a flow: the total node's count (or the sources' when there is no total). */
export function leadsOf(d: LeadFlowData | undefined): number {
  if (d === undefined) return 0;
  return d.nodes.filter((n) => n.kind === 'source').reduce((a, n) => a + n.count, 0);
}

/** The Lead flow panel: the diagram with a segmented choice of how the sources are cut; hidden while there are no leads. */
export function LeadFlowPanel<K extends string>({ modes, onNode, label = 'Lead flow' }: { modes: { value: K; label: string; data: LeadFlowData | undefined }[]; onNode?: ((n: FlowNode, mode: K) => void) | undefined; label?: string | undefined }): React.JSX.Element | null {
  const [mode, setMode] = useState<K | null>(null);
  const first = modes[0];
  if (first === undefined || modes.every((m) => leadsOf(m.data) === 0)) return null;
  const cur = modes.find((m) => m.value === (mode ?? first.value)) ?? first;
  return (
    <Panel divided label={label} aside={modes.length > 1 ? <Segmented size="sm" label={`${label} by`} value={mode ?? first.value} onChange={(v) => setMode(v)} options={modes.map((m) => ({ value: m.value, label: m.label }))} /> : undefined}>
      {cur.data !== undefined && leadsOf(cur.data) > 0 && <LeadFlow data={cur.data} onNode={onNode !== undefined ? (n) => onNode(n, cur.value) : undefined} label={`${label} by ${cur.label.toLowerCase()}`} />}
    </Panel>
  );
}

export function LeadFlow({ data, height: fixed, onNode, label }: { data: LeadFlowData; height?: number | undefined; onNode?: ((n: FlowNode) => void) | undefined; label: string }): React.JSX.Element {
  const box = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const probe = useRef<HTMLSpanElement | null>(null);
  const [width, setWidth] = useState(0);
  const [drawn, setDrawn] = useState(reducedMotion);
  const [hover, setHover] = useState<{ link?: number | undefined; node?: string | undefined; stub?: string | undefined; x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (drawn || width === 0) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setDrawn(true)));
    return () => cancelAnimationFrame(id);
  }, [drawn, width]);
  const natural = useMemo(() => {
    const sp = split(data);
    return columnsOf(sp.main, sp.stubs).natural;
  }, [data]);
  // Never squashed: below its natural width the diagram scrolls inside its panel.
  const inner = Math.max(width, natural);
  // Tall enough for the busiest column's labels (a node and its gap each).
  const height = useMemo(() => {
    if (fixed !== undefined) return fixed;
    const main = split(data).main;
    const depth = depths(main);
    const per = new Map<number, number>();
    for (const n of main.nodes) per.set(depth.get(n.id) ?? 0, (per.get(depth.get(n.id) ?? 0) ?? 0) + 1);
    return Math.max(160, Math.min(480, Math.max(...per.values()) * 46));
  }, [data, fixed]);
  const L = useMemo(() => (inner > 0 ? layout(data, inner, height) : null), [data, inner, height]);
  const sourceIndex = useMemo(() => new Map((L?.nodes ?? []).filter((n) => n.kind === 'source').map((n, i) => [n.id, i])), [L]);
  const live = useRef(L);
  live.current = L;

  // The particles: slow dots along every band, as on the track (paused off screen, in a hidden tab, and with reduced motion).
  useEffect(() => {
    const cv = canvas.current;
    if (cv === null || reducedMotion()) return;
    let raf = 0;
    let visible = true;
    let ink = '#111';
    let frame = 0;
    const io = new IntersectionObserver((e) => {
      visible = e.some((x) => x.isIntersecting);
    });
    io.observe(cv);
    const draw = (t: number): void => {
      raf = requestAnimationFrame(draw);
      const g = live.current;
      if (g === null || !visible || document.hidden) return;
      if (frame++ % 60 === 0 && probe.current !== null) ink = getComputedStyle(probe.current).color;
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext('2d');
      if (ctx === null) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = ink;
      for (const l of g.links) {
        const len = Math.max(1, l.t.x - l.s.x - BAR);
        const n = Math.max(1, Math.min(4, Math.round(l.w / 10)));
        const run = (t * FLOW_PX) / 1000;
        for (let k = 0; k < n; k++) {
          const at = (((run + (k * len) / n + l.i * 37) % len) + len) % len;
          const p = at / len;
          const edge = Math.min(1, at / 16, (len - at) / 16);
          const [x, y] = along(l, p);
          // Spread across the band's width, calm.
          const off = ((k % 3) - 1) * Math.min(l.w * 0.25, 4);
          ctx.globalAlpha = 0.5 * Math.max(0, edge);
          ctx.beginPath();
          ctx.arc(x, y + off, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  const on = (l: LLink): boolean => hover === null || hover.stub !== undefined || (hover.link !== undefined ? hover.link === l.i : hover.node === l.source || hover.node === l.target);
  const tipStub = hover?.stub !== undefined ? L?.stubs.find((x) => x.node.id === hover.stub) : undefined;
  const tipLink = hover?.link !== undefined ? L?.links.find((l) => l.i === hover.link) : undefined;
  const tipNode = hover?.node !== undefined ? L?.nodes.find((n) => n.id === hover.node) : undefined;
  const point = (e: React.PointerEvent): { x: number; y: number } => {
    const r = (e.currentTarget as Element).closest('[data-oo-flow-canvas]')?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };
  return (
    <div ref={box} className="oo-scroll min-w-0 overflow-x-auto overflow-y-hidden" data-oo-lead-flow="">
      <span ref={probe} aria-hidden className="hidden text-[var(--oo-ink)]" />
      {L !== null && (
        <div data-oo-flow-canvas="" className="relative" style={{ width: inner, height: height + 8 }} onPointerLeave={() => setHover(null)}>
          <svg width={inner} height={height + 8} role="img" aria-label={label} className="absolute left-0 top-1 block overflow-visible">
            <defs>
              <pattern id="oo-flow-stipple" width={4} height={4} patternUnits="userSpaceOnUse">
                <circle cx={1} cy={1} r={0.8} fill="var(--oo-ink)" fillOpacity={0.45} />
                <circle cx={3} cy={3} r={0.8} fill="var(--oo-ink)" fillOpacity={0.45} />
              </pattern>
              <linearGradient id="oo-flow-fade-grad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#fff" stopOpacity={1} />
                <stop offset="1" stopColor="#fff" stopOpacity={0} />
              </linearGradient>
              <mask id="oo-flow-fade" maskContentUnits="objectBoundingBox">
                <rect width={1} height={1} fill="url(#oo-flow-fade-grad)" />
              </mask>
              <clipPath id="oo-flow-draw">
                <rect x={0} y={-20} height={height + 40} width={inner} style={{ transformOrigin: '0 0', transform: drawn ? 'scaleX(1)' : 'scaleX(0)', transition: 'transform 1400ms cubic-bezier(.4,0,.2,1)' }} />
              </clipPath>
            </defs>
            <g clipPath="url(#oo-flow-draw)">
              {L.links.map((l) => {
                // From a source: its own tint of ink; otherwise the target's colour.
                const t0 = tone(l.s.kind === 'source' ? l.s : l.t, sourceIndex.get(l.source) ?? 0);
                const tint = l.s.depth <= 1 ? { ...t0, opacity: t0.opacity * 0.7 } : t0;
                const lit = on(l);
                return (
                  <path
                    key={l.source + '>' + l.target}
                    data-oo-flow-link={`${l.source}>${l.target}`}
                    d={bandPath(l)}
                    fill={tint.fill}
                    fillOpacity={lit ? (hover !== null ? Math.min(0.6, tint.opacity * 1.8) : tint.opacity) : tint.opacity * 0.4}
                    stroke={tint.fill}
                    strokeOpacity={lit ? 0.35 : 0.12}
                    strokeWidth={0.5}
                    className="cursor-pointer"
                    style={{ d: `path('${bandPath(l)}')`, transition: 'd 600ms ease, fill-opacity 150ms, stroke-opacity 150ms' } as React.CSSProperties}
                    onPointerMove={(e) => setHover({ link: l.i, ...point(e) })}
                  />
                );
              })}
            </g>
            {L.stubs.map((st) => (
              <rect
                key={'stub' + st.node.id}
                data-oo-flow-stub={st.node.id}
                x={st.node.x + BAR + GAP_X}
                y={st.y0 + (st.y1 - st.y0 > 3 ? GAP_Y : 0)}
                width={STUB}
                height={Math.max(1, st.y1 - st.y0 - (st.y1 - st.y0 > 3 ? 2 * GAP_Y : 0))}
                fill="url(#oo-flow-stipple)"
                mask="url(#oo-flow-fade)"
                opacity={hover === null || hover.stub === st.node.id || hover.node === st.node.id ? 1 : 0.4}
                className="cursor-default"
                style={{ transition: 'y 600ms ease, height 600ms ease, opacity 150ms' }}
                onPointerMove={(e) => setHover({ stub: st.node.id, ...point(e) })}
              />
            ))}
            {L.nodes.map((n) => (
              <rect
                key={n.id}
                x={n.x}
                y={n.y0}
                width={BAR}
                height={Math.max(1, n.y1 - n.y0)}
                rx={2}
                fill="var(--oo-ink)"
                fillOpacity={hover === null || hover.node === n.id || (tipLink !== undefined && (tipLink.source === n.id || tipLink.target === n.id)) ? 0.9 : 0.35}
                style={{ transition: 'y 600ms ease, height 600ms ease, fill-opacity 150ms' }}
              />
            ))}
          </svg>
          <canvas ref={canvas} aria-hidden className="pointer-events-none absolute left-0 top-1" style={{ width: inner, height: height + 8 }} />
          {/* Labels and the node targets (HTML: crisp, themed, read by screen readers and the keyboard). */}
          {L.stubs.map((st) => {
            const own = L.nodes.find((n) => n.id === st.node.id) as LNode;
            const nodeY = own.y0 + 4 + 4;
            const y = Math.max((st.y0 + st.y1) / 2 + 4, nodeY + 18);
            return (
              <span key={'sl' + st.node.id} data-oo-flow-stub-label={st.node.id} className="oo-mono oo-num pointer-events-none absolute -translate-y-1/2 whitespace-nowrap text-[12px] leading-4 text-[var(--oo-muted)]" style={{ left: own.x + BAR + GAP_X + STUB + 4, top: y }}>
                {stubText(st.count)}
              </span>
            );
          })}
          {L.nodes.map((n) => {
            // A stage with an In progress tail names itself at the top of its bar (the tail's count sits below).
            const cy = L.stubs.some((st) => st.node.id === n.id) ? n.y0 + 8 : (n.y0 + n.y1) / 2 + 4;
            return (
              <button
                key={n.id}
                type="button"
                data-oo-flow-node={n.id}
                aria-label={`${n.label}: ${n.count}`}
                onClick={() => onNode?.(n)}
                onPointerMove={(e) => setHover({ node: n.id, ...point(e) })}
                onFocus={() => setHover({ node: n.id, x: n.x + BAR + 8, y: cy })}
                onBlur={() => setHover(null)}
                className={cn('oo-focus hit absolute flex -translate-y-1/2 items-baseline gap-1 whitespace-nowrap rounded-[3px] px-1 text-[12px] leading-4 transition-colors duration-150 hover:bg-[var(--oo-hover)]', onNode === undefined && 'cursor-default')}
                title={n.label}
                style={{ left: n.x + BAR + 4, top: cy }}
              >
                <span className="truncate text-[var(--oo-ink-2)]" style={{ maxWidth: n.kind === 'source' ? MAX_SOURCE_LABEL : MAX_LABEL }}>{`${n.label}:`}</span>
                <span className="oo-mono oo-num text-[var(--oo-ink)]">{num(n.count)}</span>
              </button>
            );
          })}
          {hover !== null && (tipLink !== undefined || tipNode !== undefined || tipStub !== undefined) && (
            <div role="tooltip" className="oo-mono oo-num pointer-events-none absolute z-10 w-max max-w-[260px] rounded-[4px] bg-[var(--oo-ink)] px-2.5 py-1.5 text-[12px] leading-[17px] text-[var(--oo-on-ink)] shadow-[var(--oo-shadow-lg)]" style={{ left: Math.max(0, Math.min(hover.x + 12, inner - 260)), top: Math.max(0, hover.y - 40) }}>
              {tipLink !== undefined ? `${num(tipLink.count)} ${tipLink.count === 1 ? 'person' : 'people'}, ${tipLink.s.label} to ${tipLink.t.label}` : tipStub !== undefined ? `${num(tipStub.count)} ${tipStub.count === 1 ? 'person' : 'people'} in progress at ${tipStub.node.label}` : tipNode !== undefined ? `${num(tipNode.count)} ${tipNode.count === 1 ? 'person' : 'people'}, ${tipNode.label}` : ''}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
