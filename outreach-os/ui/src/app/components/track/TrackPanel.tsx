/**
 * The track as a working control (TRACK T1 to T4), for Home (every outreach
 * that is not archived) or one outreach (`scope`):
 *
 *   - real people only (the sample loop is the first run's alone); with
 *     nobody, the stations stand empty and Added carries its action;
 *   - a figure under each station from `steps`, Sent's progress arc,
 *     Review's and Replied's count badges, the conversion between stations
 *     on hover;
 *   - a click on a station (or Enter) opens its popover: the people there
 *     and the station's real action; a person dot opens the person; an
 *     outcome opens its people;
 *   - your AI agent's chip (the most urgent state in scope) and a badge on
 *     each station an ask sits on, with Ask again.
 */
import { useState } from 'react';
import { CalendarCheck, CheckCheck, Filter, MessageSquareReply, Pause, Play, Plus, Search, UserPlus, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AskState } from '../agent.tsx';
import type { AskPhase } from '../agent.tsx';
import { Avatar, Button, Skeleton, confirmAsk, toast } from '../ui.tsx';
import { op } from '../../lib/api.ts';
import { ago, num, when } from '../../lib/format.ts';
import { act, patch, useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import type { HomePayload, Outreach, OutreachRow, PeopleList, PersonRow, Steps } from '../../lib/types.ts';
import { OutreachTrack } from './OutreachTrack.tsx';
import type { StationBadge } from './OutreachTrack.tsx';
import { TASK, offTrack } from './asks.tsx';
import type { TrackAsks } from './asks.tsx';
import { ResearchButton, researchTargets, targetOf } from './research.tsx';
import type { ResearchTarget } from './research.tsx';

const READS = ['people', 'emails', 'replies', 'outreaches'];

/** The Qualify station's figure: "7 kept, 3 dropped"; while nothing is decided, who is being checked or not checked yet. */
function qualifyFigure(st: Steps): string {
  const q = st.qualify;
  if (q === undefined) return '';
  if (q.kept + q.dropped > 0) return `${num(q.kept)} kept, ${num(q.dropped)} dropped`;
  if (q.working > 0) return `${num(q.working)} checking`;
  if (q.not_checked > 0) return `${num(q.not_checked)} not checked`;
  return '';
}

/** Add people: the outreach page's People tab opened, its add line in view and focused. */
function focusAdd(): void {
  setQuery({ tab: 'people' });
  let n = 0;
  const go = (): void => {
    const box = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Add people"]');
    if (box !== null) {
      box.scrollIntoView({ block: 'center' });
      box.focus();
    } else if (n++ < 20) window.setTimeout(go, 50);
  };
  go();
}

const PHASE_WORD: Record<AskPhase, string> = { idle: 'Idle', done: 'Idle', queued: 'Queued', sent: 'Sent', working: 'Working on it', waiting: 'Not started yet', stopped: 'Stopped' };

/** Your AI agent's chip: the most urgent state in scope (and how many share it); a click opens that station. */
function AgentChip({ asks, onOpen }: { asks: TrackAsks; onOpen: (station: string) => void }): React.JSX.Element {
  const u = asks.urgent;
  const tone = u.phase === 'stopped' ? 'bg-[var(--oo-bad)]' : u.phase === 'waiting' ? 'bg-[var(--oo-warn)]' : u.phase === 'working' ? 'bg-[var(--oo-good)]' : u.phase === 'sent' ? 'bg-[var(--oo-ink)]' : 'bg-[var(--oo-line-2)]';
  const off = u.first !== null && offTrack(u.first.station) ? u.first : null;
  // A Plan and analysis ask is named in words (it has no station to point at); the others are counted.
  const word = PHASE_WORD[u.phase] + (off === null && u.count > 1 ? `: ${num(u.count)}` : '');
  const inner = (
    <>
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', tone, u.phase === 'working' && 'oo-pulse')} />
      <span className="text-[var(--oo-ink)]">Your AI agent</span>
      <span className={cn(u.phase === 'stopped' ? 'text-[var(--oo-bad)]' : u.phase === 'waiting' ? 'text-[var(--oo-warn)]' : 'text-[var(--oo-muted)]')}>{word}</span>
      {off !== null && <span className="min-w-0 truncate text-[var(--oo-ink-2)]">{(TASK[off.trigger] ?? off.trigger) + (u.count > 1 ? ` and ${num(u.count - 1)} more` : '')}</span>}
    </>
  );
  const cls = 'flex h-7 items-center gap-1.5 rounded-[var(--oo-radius-sm)] border border-[var(--oo-line)] bg-[var(--oo-raised)] px-2.5 text-[12px] font-medium';
  if (u.first === null)
    return (
      <span data-oo-chip="idle" className={cls}>
        {inner}
      </span>
    );
  const first = u.first;
  const open = (): void => (offTrack(first.station) ? navigate(`/outreach/${first.outreach}`, { tab: 'plan' }) : onOpen(first.station));
  return (
    <button type="button" data-oo-chip={u.phase} onClick={open} className={cn(cls, 'oo-focus transition-colors duration-150 hover:border-[var(--oo-line-2)] hover:bg-[var(--oo-hover)]')}>
      {inner}
    </button>
  );
}

function PersonLine({ p, home, right, onOpen, action }: { p: PersonRow; home: boolean; right: string; onOpen: () => void; action?: React.ReactNode }): React.JSX.Element {
  return (
    <li className="flex min-w-0 items-center gap-1">
      <button type="button" onClick={onOpen} className="oo-focus flex min-w-0 flex-1 items-center gap-2 rounded-[var(--oo-radius-sm)] px-1.5 py-1 text-left transition-colors duration-150 hover:bg-[var(--oo-hover)]">
        <Avatar name={p.name || p.email} size={22} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] leading-[17px] text-[var(--oo-ink)]">{p.name || p.email}</span>
          <span className="block truncate text-[12px] leading-4 text-[var(--oo-muted)]">{[p.company, home ? p.outreach_name : ''].filter((x) => x !== '').join(', ')}</span>
        </span>
        <span className="oo-mono oo-num shrink-0 whitespace-nowrap text-[12px] text-[var(--oo-muted)]">{right}</span>
      </button>
      {action}
    </li>
  );
}

/** The people at a station (up to 8) and See all. */
function People({ column, scope, onPerson, close, right, action }: { column: string; scope: Outreach | null; onPerson: (id: string) => void; close: () => void; right: (p: PersonRow) => string; action?: ((p: PersonRow) => React.ReactNode) | undefined }): React.JSX.Element | null {
  const params: Record<string, unknown> = { column, limit: 8 };
  if (scope !== null) params['outreach'] = scope.id;
  const list = useOp<PeopleList>('people.list', params, ['people'], { name: 'track.people' });
  if (list.data === null)
    return (
      <div className="flex flex-col gap-2 px-3 py-2">
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-4/5" />
      </div>
    );
  if (list.data.people.length === 0) return null;
  const all = (): void => {
    close();
    navigate(scope !== null ? '/outreach/' + scope.id : '/outreach', { col: column });
  };
  return (
    <div className="flex min-w-0 flex-col">
      <ul className="oo-scroll flex max-h-[232px] flex-col overflow-y-auto px-1.5 py-1">
        {list.data.people.map((p) => (
          <PersonLine
            key={p.id}
            p={p}
            home={scope === null}
            right={right(p)}
            onOpen={() => {
              close();
              onPerson(p.id);
            }}
            action={action?.(p)}
          />
        ))}
      </ul>
      {list.data.total > list.data.people.length && (
        <button type="button" onClick={all} className="oo-focus oo-link mx-3 mb-2 self-start rounded-[3px] text-[12px] text-[var(--oo-ink-2)] hover:text-[var(--oo-ink)]">
          {`See all ${num(list.data.total)}`}
        </button>
      )}
    </div>
  );
}

function Busy({ children, run, variant = 'default', icon }: { children: React.ReactNode; run: () => Promise<unknown>; variant?: 'primary' | 'default'; icon?: typeof Plus | undefined }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant={variant}
      icon={icon}
      busy={busy}
      onClick={() => {
        setBusy(true);
        void run().finally(() => setBusy(false));
      }}
    >
      {children}
    </Button>
  );
}

/** One station's popover: its name and count, your AI agent's asks there, the people there, the station's action. */
function StationPopover({ k, label, now, data, scope, rows, asks, targets, close, onPerson }: { k: string; label: string; now: number; data: HomePayload; scope: Outreach | null; rows: OutreachRow[]; asks: TrackAsks; targets: ResearchTarget[]; close: () => void; onPerson: (id: string) => void }): React.JSX.Element {
  const st = data.steps;
  const home = scope === null;
  const here = asks.list.filter((a) => a.station === k && a.ask !== null && a.ask.phase !== 'idle' && a.ask.phase !== 'done');
  const since = (p: PersonRow): string => (p.stage_at !== '' ? ago(p.stage_at) : '');
  const nextOf = (p: PersonRow): string => (p.next !== null && p.next.at !== '' ? when(p.next.at) : '');
  const actions: React.ReactNode[] = [];
  let lines: string[] = [];
  let right = since;
  let personAction: ((p: PersonRow) => React.ReactNode) | undefined;
  let extra: React.ReactNode = null;
  // People waiting in Added with nothing working on them: Research (per outreach on Home).
  const researchList =
    targets.length === 0 ? null : (
      <div className="flex flex-col gap-1.5 border-b border-[var(--oo-hair)] px-3 py-2">
        {targets.map((t) => (
          <div key={t.id} className="flex min-w-0 items-center gap-2">
            {home && <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[var(--oo-ink)]">{t.name}</span>}
            <ResearchButton target={t} label={k === 'research' ? 'Research now' : `Research ${num(t.n)}`} />
          </div>
        ))}
      </div>
    );
  if (k === 'added' || k === 'research') extra = researchList;
  if (k === 'added') {
    if (home)
      actions.push(
        <Button key="new" size="sm" variant="primary" icon={Plus} onClick={() => (close(), navigate('/new'))}>
          New outreach
        </Button>,
      );
    else {
      if (scope.status === 'draft')
        actions.push(
          <Busy key="start" variant="primary" icon={Play} run={() => act([patch(scope.id, { status: 'running' })], () => op('outreach.start', { outreach: scope.id }), READS)}>
            Start
          </Busy>,
        );
      if (scope.status !== 'archived')
        actions.push(
          <Button
            key="add"
            size="sm"
            icon={UserPlus}
            onClick={() => {
              close();
              focusAdd();
            }}
          >
            Add people
          </Button>,
        );
    }
  } else if (k === 'qualify') {
    const q = st.qualify;
    if (q !== undefined) lines = [qualifyFigure(st)].filter((x) => x !== '');
    if (!home && q !== undefined && q.not_checked > 0 && scope.status !== 'archived')
      actions.push(
        <Busy key="check" variant="primary" icon={Filter} run={() => act([], () => op('people.check-fit', { outreach: scope.id }), READS)}>
          {`Check fit ${num(q.not_checked)}`}
        </Busy>,
      );
    if (q !== undefined && q.dropped > 0)
      actions.push(
        <Button key="nf" size="sm" icon={X} onClick={() => (close(), home ? navigate('/outreach', { col: 'not_a_fit' }) : setQuery({ tab: 'people', col: 'not_a_fit', stage: null }))}>
          {`Not a fit ${num(q.dropped)}`}
        </Button>,
      );
  } else if (k === 'review') {
    if (st.review.answers > 0) lines = [`${num(st.review.people)} + ${num(st.review.answers)} answers`];
    actions.push(
      <Button key="rev" size="sm" variant="primary" icon={CheckCheck} onClick={() => (close(), navigate('/review', home ? undefined : { outreach: scope.id }))}>
        Review
      </Button>,
    );
    const waiting = home ? rows.filter((o) => (o.by_column.review ?? 0) > 0).map((o) => ({ id: o.id, name: o.name, n: o.by_column.review ?? 0 })) : st.review.people > 0 ? [{ id: scope.id, name: scope.name, n: st.review.people }] : [];
    const one = waiting.length === 1 ? waiting[0] : undefined;
    if (one !== undefined)
      actions.push(
        <Busy
          key="all"
          run={async () => {
            if (!(await confirmAsk(`Approve all ${num(one.n)} in ${one.name}?`, 'Approve all', 'primary'))) return;
            const r = await act([], () => op<{ approved: number; skipped: number }>('emails.approve-all', { outreach: one.id }), READS);
            if (r !== null) toast.success(`Approved ${num(r.approved)}.` + (r.skipped > 0 ? ` ${num(r.skipped)} ${r.skipped === 1 ? 'is' : 'are'} being rewritten.` : ''));
          }}
        >
          {`Approve all (${num(one.n)})`}
        </Busy>,
      );
  } else if (k === 'sent') {
    lines = [`${num(st.sent.today)} of ${num(st.sent.limit)} sent today`];
    if (st.sent.next_at !== null) lines.push(`Next ${when(st.sent.next_at)}`);
    right = nextOf;
    if (!home && (scope.status === 'running' || scope.status === 'paused'))
      actions.push(
        scope.status === 'running' ? (
          <Busy key="pause" icon={Pause} run={() => act([patch(scope.id, { status: 'paused' })], () => op('outreach.pause', { outreach: scope.id }), READS)}>
            Pause
          </Busy>
        ) : (
          <Busy key="resume" variant="primary" icon={Play} run={() => act([patch(scope.id, { status: 'running' })], () => op('outreach.resume', { outreach: scope.id }), READS)}>
            Resume
          </Busy>
        ),
      );
    if ((data.scheduled_people.count ?? 0) > 0)
      extra = (
        <div className="border-t border-[var(--oo-hair)]">
          <div className="px-3 pt-2 text-[12px] font-medium text-[var(--oo-ink-2)]">{`${num(data.scheduled_people.count)} scheduled`}</div>
          <People column="scheduled" scope={scope} onPerson={onPerson} close={close} right={nextOf} />
        </div>
      );
  } else if (k === 'followup') {
    if (st.followup.next_due_at !== null) lines = [`Next ${when(st.followup.next_due_at)}`];
    right = nextOf;
  } else if (k === 'replied') {
    if (st.replied.needs_you > 0) lines = [`${num(st.replied.needs_you)} need you`];
    actions.push(
      <Button key="rep" size="sm" variant="primary" icon={MessageSquareReply} onClick={() => (close(), navigate('/replies'))}>
        Open replies
      </Button>,
    );
  } else if (k === 'interested') {
    if (st.interested.meetings > 0) lines = [`${num(now)} + ${num(st.interested.meetings)} meetings`];
    personAction = (p) =>
      p.stage !== 'meeting' ? (
        <Busy key={'m' + p.id} icon={CalendarCheck} run={() => act([patch(p.id, { stage: 'meeting' })], () => op('people.mark', { person: p.id, outcome: 'meeting' }), READS)}>
          Mark meeting
        </Busy>
      ) : null;
  }
  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex items-baseline gap-2 border-b border-[var(--oo-hair)] px-3 py-2">
        <span className="text-[13px] font-semibold">{label}</span>
        {now > 0 && <span className="oo-mono oo-num text-[13px] text-[var(--oo-ink-2)]">{num(now)}</span>}
      </div>
      {(here.length > 0 || lines.length > 0) && (
        <div className="flex flex-col gap-1.5 border-b border-[var(--oo-hair)] px-3 py-2">
          {lines.map((l) => (
            <span key={l} className="oo-mono oo-num text-[12px] text-[var(--oo-ink-2)]">
              {l}
            </span>
          ))}
          {here.map((a) =>
            a.ask === null ? null : (
              <div key={a.key} className="flex min-w-0 flex-col gap-1">
                <span className="truncate text-[12px] font-medium text-[var(--oo-ink)]">{home ? `${TASK[a.trigger] ?? a.trigger}, ${a.outreachName}` : (TASK[a.trigger] ?? a.trigger)}</span>
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <AskState ask={a.ask} onAgain={a.again ?? undefined} reads={READS} />
                  {a.again === null && a.open !== null && (a.ask.phase === 'stopped' || a.ask.phase === 'waiting') && (
                    <Button size="sm" onClick={() => (close(), navigate(a.open ?? '/'))}>
                      Open
                    </Button>
                  )}
                </span>
              </div>
            ),
          )}
        </div>
      )}
      {now > 0 && <People column={k} scope={scope} onPerson={onPerson} close={close} right={right} action={personAction} />}
      {extra}
      {actions.length > 0 && <div className="flex flex-wrap items-center gap-2 border-t border-[var(--oo-hair)] px-3 py-2">{actions}</div>}
    </div>
  );
}

export function TrackPanel({ data, scope, rows, asks, compact = false, inert, onPerson, onPick }: { data: HomePayload; scope: Outreach | null; rows: OutreachRow[]; asks: TrackAsks; compact?: boolean | undefined; inert: (() => void) | null; onPerson: (id: string) => void; onPick: (key: string) => void }): React.JSX.Element {
  const [openAt, setOpenAt] = useState<{ key: string; at: number } | null>(null);
  const st = data.steps;
  const nobody = data.totals.people === 0;
  const working: Record<string, number> = {};
  for (const p of data.people) if (p.working) working[p.column] = (working[p.column] ?? 0) + 1;
  const figures: Partial<Record<string, string>> = {
    added: st.added.queued > 0 ? `${num(st.added.queued)} next` : '',
    qualify: qualifyFigure(st),
    research: st.research.working > 0 ? `${num(st.research.working)} researching` : '',
    draft: st.draft.working > 0 ? `${num(st.draft.working)} writing` : '',
    review: st.review.people + st.review.answers > 0 ? (st.review.answers > 0 ? `${num(st.review.people)} + ${num(st.review.answers)} answers` : `${num(st.review.people)} to review`) : '',
    sent: st.sent.today > 0 || st.sent.queued > 0 ? `${num(st.sent.today)} / ${num(st.sent.limit)} today` : '',
    followup: st.followup.next_due_at !== null ? `next ${when(st.followup.next_due_at)}` : '',
    replied: st.replied.needs_you > 0 ? `${num(st.replied.needs_you)} need you` : '',
    interested: st.interested.meetings > 0 ? `${num(st.interested.now)} + ${num(st.interested.meetings)} meetings` : '',
  };
  // Where the stations sit close (Home beside its figures): Qualify's drops are on the Not a fit ring below it,
  // Sent's "today" and Follow-up's "next" go without saying.
  const q = st.qualify;
  const figuresShort: Partial<Record<string, string>> = {
    ...(q !== undefined && q.kept + q.dropped > 0 ? { qualify: `${num(q.kept)} kept` } : {}),
    ...(st.sent.today > 0 || st.sent.queued > 0 ? { sent: `${num(st.sent.today)} / ${num(st.sent.limit)}` } : {}),
    ...(st.followup.next_due_at !== null ? { followup: when(st.followup.next_due_at) } : {}),
  };
  const badges: Partial<Record<string, StationBadge>> = {};
  const put = (k: string, b: StationBadge): void => {
    badges[k] = { ...badges[k], ...b };
  };
  if (st.review.people + st.review.answers > 0) put('review', { count: st.review.people + st.review.answers });
  if (st.replied.needs_you > 0) put('replied', { count: st.replied.needs_you });
  for (const [k, a] of Object.entries(asks.byStation)) {
    const ph = a?.ask?.phase;
    if (ph === 'sent' || ph === 'working' || ph === 'waiting' || ph === 'stopped') put(k, { agent: ph });
  }
  const reached: Partial<Record<string, number>> = {};
  for (const c of data.columns) reached[c.key] = c.reached;
  // People waiting in Added with nothing working on them (never in the sample: its buttons explain instead).
  const targets: ResearchTarget[] = inert !== null ? [] : scope !== null ? [targetOf(scope, st.added.queued, asks)].filter((t): t is ResearchTarget => t !== null) : researchTargets(rows, asks);
  const waitingTotal = targets.reduce((a, t) => a + t.n, 0);
  const researchAction =
    targets.length === 1 && targets[0] !== undefined ? (
      <ResearchButton target={targets[0]} label={`Research ${num(targets[0].n)}`} />
    ) : targets.length > 1 ? (
      <Button size="sm" variant="primary" icon={Search} onClick={() => setOpenAt({ key: 'added', at: Date.now() })}>
        {`Research ${num(waitingTotal)}`}
      </Button>
    ) : null;
  // The ambient flow: a calm particle or two on every segment, more where people moved in 24 hours or sit.
  const flow: Partial<Record<string, number>> = {};
  data.columns.forEach((c, i) => {
    const nx = data.columns[i + 1];
    if (nx === undefined) return;
    const moved = data.moved_24h.filter((m) => m.from === c.key && m.to === nx.key).reduce((a, m) => a + m.count, 0);
    flow[c.key] = 2 + Math.min(4, Math.ceil(moved / 2)) + (c.now > 0 ? 1 : 0);
  });
  const addedAction = researchAction !== null ? researchAction : nobody ? (
    scope === null ? (
      <Button size="sm" icon={Plus} onClick={() => (inert !== null ? inert() : navigate('/new'))}>
        New outreach
      </Button>
    ) : scope.status !== 'archived' ? (
      <Button
        size="sm"
        icon={UserPlus}
        onClick={focusAdd}
      >
        Add people
      </Button>
    ) : null
  ) : null;
  return (
    <>
      {asks.probes}
      <OutreachTrack
        compact={compact}
        height={compact ? 200 : 300}
        stations={data.columns.map((c) => ({ key: c.key, label: c.label, now: c.now }))}
        outcomes={data.outcomes}
        people={data.people}
        scheduled={data.scheduled_people}
        working={working}
        sent={data.totals.sent}
        replies={data.totals.replies}
        figures={figures}
        figuresShort={figuresShort}
        addedAction={addedAction}
        sentArc={st.sent.limit > 0 && st.sent.today > 0 ? st.sent.today / st.sent.limit : null}
        badges={badges}
        reached={reached}
        flow={flow}
        chip={inert === null ? <AgentChip asks={asks} onOpen={(k) => setOpenAt({ key: k, at: Date.now() })} /> : undefined}
        openStation={openAt}
        onPick={inert !== null ? () => inert() : onPick}
        onPerson={inert !== null ? () => inert() : onPerson}
        popover={
          inert !== null
            ? undefined
            : (k, close) => {
                const c = data.columns.find((x) => x.key === k);
                return <StationPopover k={k} label={c?.label ?? k} now={c?.now ?? 0} data={data} scope={scope} rows={rows} asks={asks} targets={targets} close={close} onPerson={onPerson} />;
              }
        }
      />
    </>
  );
}
