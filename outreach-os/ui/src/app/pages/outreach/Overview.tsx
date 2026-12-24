/**
 * The Outreach overview (`/outreach`, AUTOPILOT.md A5): every outreach's
 * status and data, not a table. A figure strip across all outreaches, then
 * one live card per outreach (running first): its state in words, your AI
 * agent's state for it, a mini track, the progress towards its lead target,
 * its figures, a 14-day sparkline, Pause or Resume and Open.
 */
import { ArrowRight, Pause, Play } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AskState } from '../../components/agent.tsx';
import type { AskPhase } from '../../components/agent.tsx';
import { MiniTrack } from '../../components/track/MiniTrack.tsx';
import { TASK } from '../../components/track/asks.tsx';
import type { TrackAsks } from '../../components/track/asks.tsx';
import { Button, Panel, StatusDot } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { num, pct } from '../../lib/format.ts';
import { act, patch } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { OUTREACH_STATUS } from '../../lib/stages.ts';
import type { Autopilot, OutreachList, OutreachRow } from '../../lib/types.ts';
import { Spark } from '../home/parts.tsx';

const READS = ['outreaches', 'people'];
const RANK: Record<AskPhase, number> = { stopped: 6, waiting: 5, working: 4, sent: 3, queued: 2, done: 1, idle: 0 };

/** What an outreach is doing now, in words: the autopilot's own words while it runs, else its status. */
export function stateWords(o: OutreachRow): string {
  if (o.autopilot.state !== '') return o.autopilot.label;
  return o.status === 'draft' ? 'Not started' : (OUTREACH_STATUS[o.status]?.label ?? o.status);
}

/** Kept leads towards the lead target, as a thin bar. */
export function TargetBar({ kept, target, className }: { kept: number; target: number; className?: string | undefined }): React.JSX.Element {
  return (
    <span data-oo-target-bar="" className={cn('flex min-w-0 items-center gap-2', className)} title={`${num(kept)} of ${num(target)} kept leads`}>
      <span className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--oo-sunk)]">
        <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--oo-ink)] transition-[width] duration-500" style={{ width: `${Math.min(100, (kept / Math.max(1, target)) * 100)}%` }} />
      </span>
      <span className="oo-mono oo-num shrink-0 text-[12px] text-[var(--oo-ink-2)]">{`${num(kept)} / ${num(target)}`}</span>
    </span>
  );
}

const BUSY: Record<string, boolean> = { planning: true, finding: true, working: true };

/** The outreach header's autopilot chip: "Autopilot: Finding people 12 / 50". */
export function AutopilotChip({ ap, className }: { ap: Autopilot; className?: string | undefined }): React.JSX.Element | null {
  if (ap.state === '') return null;
  return (
    <span data-oo-autopilot-chip={ap.state} className={cn('inline-flex h-[24px] min-w-0 max-w-full items-center gap-1.5 rounded-[4px] border border-[var(--oo-line)] bg-[var(--oo-raised)] px-2 text-[12px] font-normal leading-4', className)}>
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', BUSY[ap.state] ? 'bg-[var(--oo-good)]' : ap.state === 'exhausted' ? 'bg-[var(--oo-warn)]' : 'bg-[var(--oo-muted)]')} />
      <span className="shrink-0 text-[var(--oo-muted)]">Autopilot:</span>
      <span className="truncate text-[var(--oo-ink)]">{ap.label}</span>
    </span>
  );
}

function Figure({ k, v }: { k: string; v: string }): React.JSX.Element {
  return (
    <span className="min-w-0">
      <span className="block whitespace-nowrap text-[12px] leading-4 text-[var(--oo-muted)]">{k}</span>
      <span className="oo-mono oo-num block text-[15px] leading-5">{v}</span>
    </span>
  );
}

/** One outreach as a live card. */
function Card({ o, asks }: { o: OutreachRow; asks: TrackAsks }): React.JSX.Element {
  const st = OUTREACH_STATUS[o.status] ?? { label: o.status, tone: 'faint' as const };
  const mine = asks.list.filter((a) => a.outreach === o.id && a.ask !== null && a.ask.phase !== 'idle' && a.ask.phase !== 'done');
  const top = mine.reduce<(typeof mine)[number] | null>((b, a) => (b === null || RANK[a.ask?.phase ?? 'idle'] > RANK[b.ask?.phase ?? 'idle'] ? a : b), null);
  const words = stateWords(o);
  const f = o.figures;
  const figs: [string, string][] = [
    ['Leads', num(f.leads)],
    ['Kept', num(f.kept)],
    ['Contacted', num(f.contacted)],
    ['Replied', num(f.replied)],
    ['Interested', num(f.interested)],
    ['Meetings', num(f.meetings)],
    ...(f.contacted > 0 ? ([['Reply rate', pct(f.reply_rate)]] as [string, string][]) : []),
  ];
  const run = (to: 'running' | 'paused'): void => void act([patch(o.id, { status: to })], () => op(to === 'paused' ? 'outreach.pause' : 'outreach.resume', { outreach: o.id }), READS);
  return (
    <li data-oo-outreach-card={o.id} className="oo-panel oo-in grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 p-4 @5xl:grid-cols-[minmax(200px,1fr)_minmax(160px,0.75fr)_minmax(0,2.1fr)_250px] @5xl:items-center">
      <div className="flex min-w-0 flex-col gap-1.5">
        <button type="button" onClick={() => navigate('/outreach/' + o.id)} className="hit oo-focus oo-link oo-wrap relative min-w-0 self-start rounded-[3px] text-left text-[14px] font-medium leading-5 hover:text-[var(--oo-ink)]">
          {o.name}
        </button>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <StatusDot tone={st.tone} label={words === st.label ? st.label : undefined} title={st.label} className="shrink-0" />
          <span data-oo-state-words="" className={cn('text-[13px] text-[var(--oo-ink-2)]', words === st.label && 'sr-only')}>
            {words}
          </span>
        </span>
        {top !== null && top.ask !== null && (
          <span data-oo-card-ask={top.trigger} className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-[12px] text-[var(--oo-ink-2)]">{(TASK[top.trigger] ?? 'Your AI agent') + (mine.length > 1 ? ` and ${num(mine.length - 1)} more` : '')}</span>
            <AskState ask={top.ask} onAgain={top.again ?? undefined} reads={READS} />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        {o.people > 0 ? <MiniTrack counts={o.by_column} scheduled={o.scheduled} /> : <span className="text-[12px] text-[var(--oo-muted)]">No leads yet</span>}
        <TargetBar kept={o.autopilot.kept} target={o.autopilot.lead_target} />
      </div>
      <div className="grid min-w-0 grid-cols-4 gap-x-4 gap-y-2 @xl:flex @xl:flex-wrap @xl:gap-x-4">
        {figs.map(([k, v]) => (
          <Figure key={k} k={k} v={v} />
        ))}
      </div>
      <div className="flex min-w-0 items-center gap-2 @5xl:justify-end">
        <Spark values={o.spark.map((d) => d.sent)} label="Emails sent per day, last 14 days" />
        {o.status === 'running' && (
          <Button size="sm" icon={Pause} onClick={() => run('paused')}>
            Pause
          </Button>
        )}
        {o.status === 'paused' && (
          <Button size="sm" variant="primary" icon={Play} onClick={() => run('running')}>
            Resume
          </Button>
        )}
        <Button size="sm" variant="ghost" iconRight={ArrowRight} onClick={() => navigate('/outreach/' + o.id)}>
          Open
        </Button>
      </div>
    </li>
  );
}

/** The strip across every outreach (not archived). */
function Strip({ v }: { v: OutreachList['overview'] }): React.JSX.Element {
  const cells: [string, string][] = [
    ['Running', `${num(v.running)} / ${num(v.total)}`],
    ['Leads', num(v.leads)],
    ['Kept', num(v.kept)],
    ['Contacted', num(v.contacted)],
    ...(v.contacted > 0 ? ([['Reply rate', pct(v.reply_rate)]] as [string, string][]) : []),
    ['Interested', num(v.interested)],
    ['Meetings', num(v.meetings)],
  ];
  return (
    <Panel>
      <div role="group" aria-label="All outreaches" data-oo-overview-strip="" className="grid min-w-0 grid-cols-3 gap-x-4 gap-y-3 @xl:grid-cols-4 @xl:gap-x-6 @5xl:grid-cols-7">
        {cells.map(([k, val]) => (
          <div key={k} className="min-w-0">
            <div className="truncate text-[12px] leading-4 text-[var(--oo-muted)]">{k}</div>
            <div className="oo-mono oo-num text-[26px] font-light leading-8 tracking-tight">{val}</div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/** outreach.list answers the rows running first (then paused, drafts, done); archived ones stay off the overview. */
export function OutreachOverview({ list, asks }: { list: OutreachList; asks: TrackAsks }): React.JSX.Element {
  const rows = list.outreaches.filter((o) => o.status !== 'archived');
  return (
    <div className="flex min-w-0 flex-col gap-[var(--oo-gap)]" data-oo-outreach-overview="">
      {/* The probes follow each request (the track renders them on the other views). */}
      {asks.probes}
      <Strip v={list.overview} />
      <ul aria-label="Outreaches" className="flex min-w-0 flex-col gap-[var(--oo-gap)]">
        {rows.map((o) => (
          <Card key={o.id} o={o} asks={asks} />
        ))}
      </ul>
    </div>
  );
}
