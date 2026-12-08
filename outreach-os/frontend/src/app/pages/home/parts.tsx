/**
 * Home's blocks (REDESIGN R3), each a picture first and a few words:
 *
 *   Figures   the key numbers as a column with hairlines, sparklines from `daily`
 *   Waiting   what needs you, a row each with its button; the next send when nothing does
 *   TodayAxis today on one time axis: the send window, emails sent, sends planned, replies, now
 *   Cards     every outreach as a card with its small track
 *   Recent    the last 14 days as bars beside the activity feed
 *
 * A block with nothing to show is left out by the page, never drawn empty.
 * `inert` (sample data, in the preview or under the first-run hero): buttons
 * call it instead of acting, so nothing is written. `sample` puts a small
 * "Sample" tag on every block's header.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, Archive, Ban, CalendarCheck, CheckCheck, CircleAlert, CircleCheck, Clock, Eye, FileText, FlaskConical, FolderPlus, Mail, MailX, MessageSquareReply, Octagon, Paperclip, Pause, PenLine, Pencil, Play, RotateCcw, Search, SearchX, Send, Settings2, SkipForward, Sparkle, Tag as TagIcon, Undo2, Upload, UserMinus, UserPlus, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { BarChart, Legend } from '../../components/charts.tsx';
import { Avatar, Button, Panel, StatusDot, Tag, toast } from '../../components/ui.tsx';
import { MiniTrack } from '../../components/track/MiniTrack.tsx';
import { TASK } from '../../components/track/asks.tsx';
import { research, researchTargets } from '../../components/track/research.tsx';
import type { TrackAsks } from '../../components/track/asks.tsx';
import { op } from '../../lib/api.ts';
import { addDays, ago, clockOf, fmtDay, num, pct, plural, time, today } from '../../lib/format.ts';
import { act } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { LABEL_TEXT, OUTREACH_STATUS } from '../../lib/stages.ts';
import type { FeedItem, HomePayload, HomeView, OutreachRow, TodayBlock } from '../../lib/types.ts';

/** In the sample preview, a button says what it does once an outreach runs. */
export function previewNote(): void {
  toast.info('This is sample data. Start your first outreach to use it.');
}

/** The "Sample" tag on a block's header. */
export function SampleTag(): React.JSX.Element {
  return (
    <Tag tone="faint" className="oo-mono">
      Sample
    </Tag>
  );
}

/** A block's header aside: the sample tag before what it already shows. */
function aside(sample: boolean, rest: React.ReactNode): React.ReactNode {
  if (!sample) return rest;
  return (
    <span className="flex items-center gap-2">
      {rest}
      <SampleTag />
    </span>
  );
}

/* --------------------------------------------------------------- figures */

export function Spark({ values, label }: { values: number[]; label: string }): React.JSX.Element | null {
  if (values.length < 2 || values.every((v) => v === 0)) return null;
  const W = 64;
  const H = 18;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * W).toFixed(1)},${(H - 1 - (v / max) * (H - 3)).toFixed(1)}`);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="shrink-0 overflow-visible">
      <polyline points={pts.join(' ')} fill="none" stroke="var(--oo-ink)" strokeWidth={1.2} strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="oo-draw" />
    </svg>
  );
}

export function Figures({ data, row = false }: { data: HomeView; row?: boolean | undefined }): React.JSX.Element {
  const t = data.totals;
  const days = data.daily;
  const items: { key: string; label: string; value: string; spark?: { values: number[]; label: string } | undefined; to?: () => void }[] = [
    { key: 'people', label: 'People', value: num(t.people) },
    { key: 'sent', label: 'Emails sent', value: num(t.sent), spark: { values: days.map((d) => d.sent), label: 'Emails sent per day, last 14 days' } },
    { key: 'rate', label: 'Reply rate', value: t.contacted > 0 ? pct(t.reply_rate) : '', spark: { values: days.map((d) => d.replies), label: 'Replies per day, last 14 days' } },
    { key: 'interested', label: 'Interested', value: num(t.interested) },
    { key: 'meetings', label: 'Meetings', value: num(t.meetings) },
  ];
  return (
    <div
      role="group"
      aria-label="Key numbers"
      data-oo-figures=""
      // The row spreads its figures over the whole card in equal columns (it was
      // packed to the left, leaving most of a wide card empty).
      className={row ? 'grid min-w-0 grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-x-6 gap-y-3' : 'flex min-w-0 flex-wrap gap-x-10 gap-y-3 @5xl:flex-col @5xl:flex-nowrap @5xl:gap-0'}
    >
      {items
        .filter((f) => f.value !== '')
        .map((f) => (
          <div key={f.key} className={row ? 'min-w-0' : 'min-w-0 @5xl:border-b @5xl:border-[var(--oo-line)] @5xl:py-2.5 @5xl:first:pt-0 @5xl:last:border-b-0'}>
            <div className="truncate text-[12px] leading-4 text-[var(--oo-muted)]">{f.label}</div>
            <div className={row ? 'mt-0.5 flex min-w-0 items-end gap-3' : 'mt-0.5 flex min-w-0 items-end gap-3 @5xl:justify-between'}>
              {/* The figure is never cut; the sparkline gives way in a narrow cell. */}
              <span className="oo-mono oo-num shrink-0 text-[26px] font-light leading-8 tracking-tight">{f.value}</span>
              {f.spark !== undefined && (
                <span className="flex min-w-0 overflow-hidden">
                  <Spark values={f.spark.values} label={f.spark.label} />
                </span>
              )}
            </div>
          </div>
        ))}
    </div>
  );
}

/** Home's figure column: leads, outreaches running of all (archived left out), the reply rate with its sparkline. */
export function HomeFigures({ data }: { data: HomeView }): React.JSX.Element {
  const t = data.totals;
  const o = data.outreach_counts;
  const items: { key: string; label: string; value: string; spark?: { values: number[]; label: string } | undefined }[] = [
    { key: 'leads', label: 'Leads', value: num(t.people) },
    ...(o !== undefined ? [{ key: 'running', label: 'Running', value: num(o.running) + '/' + num(o.total) }] : []),
    { key: 'rate', label: 'Reply rate', value: t.contacted > 0 ? pct(t.reply_rate) : '', spark: { values: data.daily.map((d) => d.replies), label: 'Replies per day, last 14 days' } },
  ];
  return (
    <div role="group" aria-label="Key numbers" data-oo-figures="" className="flex min-w-0 flex-wrap gap-x-10 gap-y-3 @5xl:flex-col @5xl:flex-nowrap @5xl:gap-0">
      {items
        .filter((f) => f.value !== '')
        .map((f) => (
          <div key={f.key} data-oo-figure-key={f.key} className="min-w-0 @5xl:border-b @5xl:border-[var(--oo-line)] @5xl:py-2.5 @5xl:first:pt-0 @5xl:last:border-b-0">
            <div className="truncate text-[12px] leading-4 text-[var(--oo-muted)]">{f.label}</div>
            <div className="mt-0.5 flex min-w-0 items-end gap-3 @5xl:justify-between">
              <span className="oo-mono oo-num truncate text-[26px] font-light leading-8 tracking-tight">{f.value}</span>
              {f.spark !== undefined && <Spark values={f.spark.values} label={f.spark.label} />}
            </div>
          </div>
        ))}
    </div>
  );
}

/* --------------------------------------------------------------- waiting */

interface WaitRow {
  key: string;
  icon: LucideIcon;
  text: string;
  /** A few words on hover (a stopped ask's error). */
  title?: string | undefined;
  figure?: string | undefined;
  button: string;
  run: () => void | Promise<unknown>;
  tone?: 'bad' | 'warn' | undefined;
}

function WaitLine({ row, inert }: { row: WaitRow; inert: (() => void) | null }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const Icon = row.icon;
  const go = (): void => {
    if (inert !== null) return inert();
    const r = row.run();
    if (r instanceof Promise) {
      setBusy(true);
      void r.finally(() => setBusy(false));
    }
  };
  return (
    <li className="flex min-h-11 min-w-0 items-center gap-3 border-b border-[var(--oo-hair)] px-1 py-1.5 last:border-b-0">
      <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-[6px] border bg-[var(--oo-sunk)]', row.tone === 'bad' ? 'border-[var(--oo-bad)] text-[var(--oo-bad)]' : row.tone === 'warn' ? 'border-[var(--oo-warn)] text-[var(--oo-warn)]' : 'border-[var(--oo-line)] text-[var(--oo-ink-2)]')}>
        <Icon size={13} strokeWidth={1.9} aria-hidden />
      </span>
      <span className="oo-wrap min-w-0 flex-1 text-[13px] font-medium leading-[18px]" title={row.title}>
        {row.text}
      </span>
      {row.figure !== undefined && <span className="oo-mono oo-num hidden shrink-0 text-[12px] text-[var(--oo-muted)] sm:inline">{row.figure}</span>}
      <Button size="sm" busy={busy} onClick={go}>
        {row.button}
      </Button>
    </li>
  );
}

export function Waiting({ data, failed, inert, asks = null, sample = false, className }: { data: HomePayload; failed: number; inert: (() => void) | null; asks?: TrackAsks | null | undefined; sample?: boolean | undefined; className?: string | undefined }): React.JSX.Element {
  const s = data.steps;
  const rows: WaitRow[] = [];
  // Your AI agent's asks that stopped or have not started (followed live): first, with Ask again.
  if (asks !== null)
    for (const a of asks.list) {
      const ph = a.ask?.phase;
      if (ph !== 'stopped' && ph !== 'waiting') continue;
      const task = TASK[a.trigger] ?? a.trigger;
      const again = a.again;
      rows.push({
        key: 'ask-' + a.key,
        icon: Sparkle,
        tone: ph === 'stopped' ? 'bad' : 'warn',
        text: ph === 'stopped' ? `Your AI agent stopped on ${task} for ${a.outreachName}` : `Your AI agent has not started ${task} for ${a.outreachName}`,
        title: ph === 'stopped' ? a.ask?.error : undefined,
        button: again !== null ? 'Ask again' : 'Open',
        run: again !== null ? () => act([], again, ['outreaches', 'people', 'replies']) : () => navigate(a.open ?? '/'),
      });
    }
  // People waiting in Added with nothing working on them (an outreach whose ask stopped or has not started is listed above).
  if (asks !== null)
    for (const t of researchTargets(data.outreaches, asks)) {
      if (rows.some((r) => r.key.startsWith('ask-prepare_people') && r.text.endsWith(' for ' + t.name))) continue;
      rows.push({ key: 'research-' + t.id, icon: Search, text: `${plural(t.n, 'person', 'people')} waiting for research, ${t.name}`, button: 'Research', run: () => research(t) });
    }
  const people = s.review.people;
  const answers = s.review.answers;
  if (people + answers > 0) {
    const what = people > 0 && answers > 0 ? `${plural(people, 'person', 'people')} and ${plural(answers, 'answer')} to review` : people > 0 ? `${plural(people, 'person', 'people')} to review` : `${plural(answers, 'answer')} to review`;
    rows.push({ key: 'review', icon: Eye, text: what, button: 'Review', run: () => navigate('/review') });
  }
  if (s.replied.needs_you > 0) rows.push({ key: 'replies', icon: MessageSquareReply, text: `${plural(s.replied.needs_you, 'reply', 'replies')} to answer`, button: 'Open', run: () => navigate('/replies') });
  if (failed > 0) rows.push({ key: 'failed', icon: AlertTriangle, tone: 'bad', text: `${plural(failed, 'email')} failed to send`, button: 'Retry', run: () => navigate('/review') });
  // app.home's attention: an outreach out of people to find (Keep looking forgets the empty finds and finding
  // starts again), or a brief your AI agent could not fill (Open, on the Brief tab).
  for (const a of data.attention ?? [])
    rows.push(
      a.action === 'keep_looking'
        ? { key: 'attention-' + a.kind + '-' + a.outreach, icon: SearchX, tone: 'warn', text: a.text, button: 'Keep looking', run: () => act([], () => op('outreach.keep-looking', { outreach: a.outreach }), ['outreaches', 'people']) }
        : { key: 'attention-' + a.kind + '-' + a.outreach, icon: FileText, text: a.text, button: 'Open', run: () => navigate('/outreach/' + a.outreach, { tab: 'brief' }) },
    );
  for (const o of data.outreaches) if (o.status === 'draft' && o.people === 0) rows.push({ key: 'empty-' + o.id, icon: Users, text: `${o.name} has no people yet`, button: 'Add people', run: () => navigate('/outreach/' + o.id) });
  return (
    <Panel divided label="Waiting for you" flush className={className} aside={aside(sample, rows.length > 0 ? <span className="oo-mono oo-num text-[12px] text-[var(--oo-muted)]">{num(rows.length)}</span> : undefined)}>
      {rows.length === 0 ? (
        <div className="flex min-h-[88px] items-center gap-3 px-4 py-4">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-[var(--oo-line)] text-[var(--oo-ink-2)]">
            <CheckCheck size={13} strokeWidth={1.9} aria-hidden />
          </span>
          <span className="oo-wrap text-[13px] leading-[18px] text-[var(--oo-ink-2)]">Nothing needs you</span>
        </div>
      ) : (
        <ul className="px-3 pb-1.5 pt-1">
          {rows.map((r) => (
            <WaitLine key={r.key} row={r} inert={inert} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ----------------------------------------------------------------- today */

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

function useNowMin(): number {
  const [now, setNow] = useState(() => clockOf().min);
  useEffect(() => {
    const t = window.setInterval(() => setNow(clockOf().min), 60000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

/** Whether today has anything to draw: a send window or any mark. */
export function todayHasMarks(t: TodayBlock | undefined): boolean {
  return t !== undefined && (t.window !== null || t.sent.length + t.scheduled.length + t.replies.length > 0);
}

interface Mark {
  kind: 'sent' | 'scheduled' | 'reply';
  min: number;
  name: string;
  at: string;
  label: string;
}

export function TodayAxis({ t, sample = false, className }: { t: TodayBlock; sample?: boolean | undefined; className?: string | undefined }): React.JSX.Element {
  const [ref, width] = useWidth<HTMLDivElement>();
  const now = useNowMin();
  const [hover, setHover] = useState<{ marks: Mark[]; x: number } | null>(null);
  const minOf = (at: string): number => {
    const c = clockOf(at);
    return c.day === t.day ? c.min : c.day < t.day ? 0 : 24 * 60;
  };
  const marks: Mark[] = [
    ...t.sent.map((x) => ({ kind: 'sent' as const, min: minOf(x.at), name: x.name, at: x.at, label: '' })),
    ...t.scheduled.map((x) => ({ kind: 'scheduled' as const, min: minOf(x.at), name: x.name, at: x.at, label: '' })),
    ...t.replies.map((x) => ({ kind: 'reply' as const, min: minOf(x.at), name: x.name, at: x.at, label: x.label })),
  ];
  const win = t.window !== null ? { a: minOf(t.window.start_at), b: minOf(t.window.end_at) } : null;
  const all = [...marks.map((m) => m.min), ...(win !== null ? [win.a, win.b] : []), now];
  let from = Math.min(8, Math.floor(Math.min(...all) / 60));
  let to = Math.max(19, Math.ceil(Math.max(...all) / 60));
  if (width > 0 && width < 520) {
    from = Math.max(0, Math.floor(Math.min(...all) / 60));
    to = Math.min(24, Math.max(from + 6, Math.ceil(Math.max(...all) / 60)));
  }
  const span = Math.max(1, to - from) * 60;
  const long = (width - 40) / Math.max(1, to - from) >= 46;
  const pad = long ? 20 : 10;
  const X = (min: number): number => pad + ((Math.max(from * 60, Math.min(to * 60, min)) - from * 60) / span) * Math.max(10, width - pad * 2);
  const hours: number[] = [];
  for (let h = from; h <= to; h++) hours.push(h);
  const AX = 18;
  const LANE = 40;
  const H = AX + LANE + 12;
  const mid = AX + LANE / 2 + 4;
  const showNow = now >= from * 60 && now <= to * 60;
  const label = `Today: ${plural(t.sent.length, 'email')} sent, ${num(t.scheduled.length)} planned, ${plural(t.replies.length, 'reply', 'replies')}`;
  const pick = (x: number): void => {
    const near = marks.filter((m) => Math.abs(X(m.min) - x) <= 6);
    setHover(near.length > 0 ? { marks: near.slice(0, 4), x: X(near[0]?.min ?? 0) } : null);
  };
  return (
    <Panel divided label="Today" className={className} aside={aside(sample, <span className="text-[12px] text-[var(--oo-muted)]">{fmtDay(t.day, { weekday: true })}</span>)}>
      <div ref={ref} className="relative w-full min-w-0" style={{ height: H }} onPointerMove={(e) => pick(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerLeave={() => setHover(null)}>
        {width > 0 && (
          <svg width={width} height={H} role="img" aria-label={label} className="absolute inset-0 block overflow-visible">
            {win !== null && win.b > win.a && <rect x={X(win.a)} y={AX + 4} width={Math.max(2, X(win.b) - X(win.a))} height={LANE} fill="var(--oo-active)" opacity={0.7} rx={3} />}
            {hours.map((h) => (
              <line key={h} x1={X(h * 60)} x2={X(h * 60)} y1={AX} y2={AX + LANE + 8} stroke="var(--oo-hair)" strokeWidth={1} />
            ))}
            <line x1={pad} x2={width - pad} y1={mid} y2={mid} stroke="var(--oo-ink)" strokeWidth={1} opacity={0.3} />
            {marks
              .filter((m) => m.kind === 'scheduled')
              .map((m, i) => (
                <rect key={'s' + i} x={X(m.min) - 2} y={mid - 8} width={4} height={16} rx={1.5} fill="var(--oo-page)" stroke="var(--oo-ink)" strokeWidth={1.1} />
              ))}
            {marks
              .filter((m) => m.kind === 'sent')
              .map((m, i) => (
                <rect key={'t' + i} x={X(m.min) - 1.25} y={mid - 8} width={2.5} height={16} rx={1} fill="var(--oo-ink)" />
              ))}
            {marks
              .filter((m) => m.kind === 'reply')
              .map((m, i) => (
                <circle key={'r' + i} cx={X(m.min)} cy={mid - 15} r={3.5} fill="var(--oo-a)" stroke="var(--oo-page)" strokeWidth={1.5} />
              ))}
            {showNow && (
              <g>
                <line x1={X(now)} x2={X(now)} y1={AX - 2} y2={AX + LANE + 8} stroke="var(--oo-ink)" strokeWidth={1.25} />
                <circle cx={X(now)} cy={AX - 2} r={3} fill="var(--oo-ink)" />
              </g>
            )}
          </svg>
        )}
        {width > 0 &&
          (() => {
            const half = long ? 19 : 8;
            let end = -Infinity;
            return hours.map((h) => {
              const x = Math.max(0, Math.min(width - half * 2, X(h * 60) - half));
              if (x < end + 6) return null;
              end = x + half * 2;
              return (
                <span key={'l' + h} aria-hidden className="oo-mono oo-num pointer-events-none absolute top-0 text-center text-[12px] leading-4 text-[var(--oo-muted)]" style={{ left: x, width: half * 2 }}>
                  {String(h % 24).padStart(2, '0') + (long ? ':00' : '')}
                </span>
              );
            });
          })()}
        {hover !== null && (
          <div role="tooltip" className="pointer-events-none absolute z-10 w-max max-w-[260px] rounded-[4px] bg-[var(--oo-ink)] px-2.5 py-1.5 text-[12px] leading-[17px] text-[var(--oo-on-ink)] shadow-[var(--oo-shadow-lg)]" style={{ left: Math.max(0, Math.min(hover.x + 10, width - 260)), top: AX + LANE + 4 }}>
            {hover.marks.map((m, i) => (
              <div key={i} className="oo-wrap">
                <span className="oo-mono oo-num mr-1.5 opacity-80">{time(m.at)}</span>
                {m.kind === 'sent' ? `Sent to ${m.name}` : m.kind === 'scheduled' ? `Goes to ${m.name}` : `Reply from ${m.name}${m.label !== '' ? `: ${LABEL_TEXT[m.label as keyof typeof LABEL_TEXT] ?? m.label}` : ''}`}
              </div>
            ))}
          </div>
        )}
      </div>
      <div aria-hidden className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--oo-ink-2)]">
          {t.sent.length > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-[2.5px] rounded-[1px] bg-[var(--oo-ink)]" />
              Sent <span className="oo-mono oo-num">{num(t.sent.length)}</span>
            </span>
          )}
          {t.scheduled.length > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-1 rounded-[1.5px] border border-[var(--oo-ink)]" />
              Planned <span className="oo-mono oo-num">{num(t.scheduled.length)}</span>
            </span>
          )}
          {t.replies.length > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="size-[7px] rounded-full bg-[var(--oo-a)]" />
              Replies <span className="oo-mono oo-num">{num(t.replies.length)}</span>
            </span>
          )}
          {win !== null && (
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[2px] bg-[var(--oo-active)]" />
              Send window
            </span>
          )}
      </div>
    </Panel>
  );
}

/* ----------------------------------------------------------------- cards */

export function Cards({ rows, inert, sample = false, className }: { rows: OutreachRow[]; inert: (() => void) | null; sample?: boolean | undefined; className?: string | undefined }): React.JSX.Element {
  return (
    <section aria-label="Outreaches" className={cn('oo-in min-w-0', className)}>
      <h2 className="mb-2 flex items-center gap-2 px-0.5 text-[13px] font-semibold leading-5">
        Outreaches
        {sample && <SampleTag />}
      </h2>
      <ul className="grid min-w-0 grid-cols-1 gap-[var(--oo-gap)] @2xl:grid-cols-2 @6xl:grid-cols-3">
        {rows.map((o) => {
          const st = OUTREACH_STATUS[o.status] ?? { label: o.status, tone: 'faint' as const };
          const figs: [string, number][] = [
            ['Sent', o.sent],
            ['Replied', o.replied],
            ['Interested', o.interested],
          ];
          return (
            <li key={o.id} className="min-w-0">
              <button type="button" onClick={() => (inert !== null ? inert() : navigate('/outreach/' + o.id))} className="oo-focus oo-panel flex h-full w-full min-w-0 flex-col gap-3 p-4 text-left transition-colors duration-150 hover:border-[var(--oo-line-2)] hover:bg-[var(--oo-hover)]">
                <span className="flex w-full min-w-0 items-start gap-2">
                  <span className="oo-wrap min-w-0 flex-1 text-[14px] font-medium leading-5">{o.name}</span>
                  <StatusDot tone={st.tone} label={st.label} className="mt-0.5 shrink-0" />
                </span>
                {o.people > 0 ? <MiniTrack counts={o.by_column} scheduled={o.scheduled} /> : <span className="text-[12px] text-[var(--oo-muted)]">No people yet</span>}
                {o.people > 0 && o.sent === 0 && <span className="text-[12px] text-[var(--oo-ink-2)]">{`${plural(o.people, 'person', 'people')}, ${o.status === 'draft' ? 'not started yet' : 'no email sent yet'}`}</span>}
                {o.sent > 0 && (
                <span className="grid w-full grid-cols-3 gap-2">
                  {figs.map(([k, v]) => (
                    <span key={k} className="min-w-0">
                      <span className="block truncate text-[12px] leading-4 text-[var(--oo-muted)]">{k}</span>
                      <span className="oo-mono oo-num block text-[15px] leading-5">{num(v)}</span>
                    </span>
                  ))}
                </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------------------------------------------------------------- recent */

/** One icon per kind of event (the activity verb), never per actor. */
const VERB_ICON: Record<string, LucideIcon> = {
  created: FolderPlus,
  started: Play,
  resumed: Play,
  paused: Pause,
  archived: Archive,
  done: CircleCheck,
  renamed: Pencil,
  added: UserPlus,
  imported: Upload,
  found: UserPlus,
  asked: Sparkle,
  retried: RotateCcw,
  researched: Search,
  drafted: PenLine,
  redraft: PenLine,
  answer_drafted: PenLine,
  edited: Pencil,
  approved: CheckCheck,
  scheduled: Clock,
  sent: Send,
  followup_sent: Send,
  answer_sent: Send,
  answered: Send,
  test_sent: FlaskConical,
  replied: MessageSquareReply,
  auto_reply: Mail,
  labelled: TagIcon,
  marked: CalendarCheck,
  bounced: MailX,
  failed: AlertTriangle,
  no_reply: Clock,
  skipped: SkipForward,
  stopped: Octagon,
  opted_out: Ban,
  dnc: Ban,
  cannot: CircleAlert,
  removed: UserMinus,
  changed: Settings2,
  change_undone: Undo2,
  exhausted: SearchX,
  keep_looking: Search,
  attached: Paperclip,
  detached: Paperclip,
};

function Feed({ items, names, inert }: { items: FeedItem[]; names: Map<string, string>; inert: (() => void) | null }): React.JSX.Element {
  // Rows that arrive after the first answer slide in once.
  const seen = useRef<Set<string> | null>(null);
  const fresh = new Set<string>();
  if (seen.current !== null) for (const f of items) if (!seen.current.has(f.id)) fresh.add(f.id);
  useEffect(() => {
    seen.current = new Set(items.map((f) => f.id));
  }, [items]);
  return (
    <ul aria-label="Latest activity" className="min-w-0">
      {items.map((f) => {
        const Icon = VERB_ICON[f.verb] ?? Mail;
        // The person's letter avatar when the line is about someone on the track, else the event's icon.
        const who = f.person !== '' ? (names.get(f.person) ?? '') : '';
        const open = f.outreach !== '' && inert === null ? () => navigate('/outreach/' + f.outreach, f.person !== '' ? { person: f.person } : undefined) : undefined;
        const body = (
          <>
            <span className="relative mt-px">
              {who !== '' ? (
                <>
                  <Avatar name={who} size={24} />
                  <span aria-hidden className="absolute -bottom-1 -right-1 flex size-[15px] items-center justify-center rounded-full border border-[var(--oo-line)] bg-[var(--oo-raised)] text-[var(--oo-ink-2)]">
                    <Icon size={9} strokeWidth={2.2} />
                  </span>
                </>
              ) : (
                <span aria-hidden className="flex size-6 items-center justify-center rounded-full border border-[var(--oo-line)] text-[var(--oo-ink-2)]">
                  <Icon size={12} strokeWidth={1.9} />
                </span>
              )}
            </span>
            <span className="oo-wrap min-w-0 text-[13px] leading-[18px] text-[var(--oo-ink)]">{f.text}</span>
            <span className="oo-mono oo-num whitespace-nowrap text-[12px] leading-[18px] text-[var(--oo-muted)]">{ago(f.at)}</span>
          </>
        );
        const row = 'grid w-full grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-x-2.5 px-4 py-2 text-left';
        return (
          <li key={f.id} className={cn('border-b border-[var(--oo-hair)] last:border-b-0', fresh.has(f.id) && 'oo-feed-in')}>
            {open !== undefined ? (
              <button type="button" onClick={open} className={cn(row, 'oo-focus transition-colors duration-150 hover:bg-[var(--oo-hover)]')}>
                {body}
              </button>
            ) : (
              <div className={row}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Recent({ data, inert, sample = false, feed = true, chart = true, className }: { data: HomeView; inert: (() => void) | null; sample?: boolean | undefined; feed?: boolean | undefined; chart?: boolean | undefined; className?: string | undefined }): React.JSX.Element | null {
  const days = data.daily;
  const any = chart && days.some((d) => d.sent > 0 || d.replies > 0);
  const withFeed = feed && data.feed.length > 0;
  if (!any && !withFeed) return null;
  const end = today();
  return (
    <div className={cn('grid min-w-0 grid-cols-1 items-start gap-[var(--oo-gap)]', any && withFeed && '@5xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]', className)}>
      {any && (
        <Panel divided label="Last 14 days" aside={aside(sample, <Legend items={[{ label: 'Sent', color: 'var(--oo-ink)' }, { label: 'Replies', color: 'var(--oo-a)' }]} />)}>
          <BarChart
            labels={days.map((d) => (d.day === end ? 'Today' : fmtDay(d.day)))}
            tips={days.map((d) => (d.day === end ? 'Today' : d.day === addDays(end, -1) ? 'Yesterday' : fmtDay(d.day, { weekday: true })))}
            series={[
              { key: 'sent', label: 'Emails sent', values: days.map((d) => d.sent), color: 'var(--oo-ink)' },
              { key: 'replies', label: 'Replies', values: days.map((d) => d.replies), color: 'var(--oo-a)' },
            ]}
            label="Emails sent and replies, last 14 days"
          />
        </Panel>
      )}
      {withFeed && (
        <Panel divided label="Activity" flush>
          <div className="oo-scroll @5xl:max-h-[380px] @5xl:overflow-y-auto">
            <Feed items={data.feed} names={new Map(data.people.map((p) => [p.id, p.name]))} inert={inert} />
          </div>
        </Panel>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- banner */

export function PreviewBanner({ onExit }: { onExit: () => void }): React.JSX.Element {
  return (
    <div role="status" data-oo-preview="" className="flex min-w-0 items-center gap-3 rounded-[var(--oo-radius-sm)] border border-[var(--oo-line)] bg-[var(--oo-sunk)] px-3 py-1.5">
      <span className="oo-wrap min-w-0 flex-1 text-[13px] leading-[18px] text-[var(--oo-ink-2)]">Sample data</span>
      <Button size="sm" onClick={onExit}>
        Exit preview
      </Button>
    </div>
  );
}
