/**
 * Home: how the newsletter is doing. Until the first send it leads with the
 * steps left (each one opens where it is done). Then: what is sending right
 * now, four figures against the 30 days before, the list's growth with each
 * issue marked, what is next, the last issue against your own average, the
 * newest subscribers and the agent's open work. Panels with nothing to show
 * are not shown.
 */
import { ArrowDownRight, ArrowRight, ArrowUpRight, Sparkle, CalendarClock, Check, CircleAlert, FilePen, Pause, PenLine, Send } from 'lucide-react';
import { cn, toast } from '../../kit/index.ts';
import { CountUp, GrowthChart } from '../components/charts.tsx';
import { MenuButton } from '../components/Sidebar.tsx';
import { Bar, Button, Help, Notice, PageHeader, Panel, Skeleton } from '../components/ui.tsx';
import { api, errMessage } from '../lib/api.ts';
import { ago, count, day, num, pct, SOURCE_WORD, until } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { href, navigate } from '../lib/router.ts';
import { subjectOf } from '../lib/text.ts';
import type { Figure, Home, IssueSummary, Job } from '../lib/types.ts';

const STEP_LINK: Record<string, string> = {
  channel: href('settings', { tab: 'sending' }),
  test: href('settings', { tab: 'sending' }),
  sender: href('settings', { tab: 'sender' }),
  subscribers: href('subscribers', { add: '1' }),
  issue: '',
  send: href('issues', { tab: 'drafts' }),
};

function figureValue(f: Figure): string {
  if (f.value === null) return '—';
  if (f.unit === 'percent') return pct(f.value);
  return num(f.value);
}

function figureNoun(f: Figure): string {
  if (f.unit === 'percent') return '';
  if (f.unit === 'emails') return f.value === 1 ? 'email' : 'emails';
  return f.value === 1 ? 'person' : 'people';
}

function FigureTile({ f }: { f: Figure }): React.JSX.Element {
  const delta = f.value !== null && f.before !== null ? f.value - f.before : null;
  const good = delta === null || delta === 0 ? null : f.lower_is_better === true ? delta < 0 : delta > 0;
  const deltaText =
    delta === null ? '' : delta === 0 ? 'Same as the 30 days before' : `${delta > 0 ? '+' : '−'}${f.unit === 'percent' ? pct(Math.abs(delta)).replace('%', ' points') : num(Math.abs(delta))} vs the 30 days before`;
  return (
    <div className="nl-panel flex min-w-0 flex-col gap-1 px-4 py-3.5">
      <div className="text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-[var(--nl-muted)]">{f.label}</div>
      <div className="flex items-baseline gap-1.5">
        <span className="nl-num text-[26px] font-semibold leading-8 tracking-[-0.02em]">{f.value === null ? '—' : f.unit === 'percent' ? figureValue(f) : <CountUp value={f.value} />}</span>
        <span className="text-[13px] text-[var(--nl-muted)]">{figureNoun(f)}</span>
      </div>
      <div className={cn('flex items-start gap-1 text-[12px] leading-4', good === null ? 'text-[var(--nl-muted)]' : good ? 'text-[var(--nl-green)]' : 'text-[var(--nl-red)]')}>
        {delta !== null && delta !== 0 && (delta > 0 ? <ArrowUpRight size={13} aria-hidden className="mt-px shrink-0" /> : <ArrowDownRight size={13} aria-hidden className="mt-px shrink-0" />)}
        <span>{deltaText}</span>
      </div>
    </div>
  );
}

function Setup({ data, onNew }: { data: Home; onNew: () => void }): React.JSX.Element {
  const doneCount = data.setup.filter((s) => s.done).length;
  const next = data.setup.find((s) => !s.done);
  return (
    <Panel title={`Get started · ${doneCount} of ${data.setup.length} done`}>
      <ol className="grid grid-cols-3 gap-2 max-lg:grid-cols-2 max-sm:grid-cols-1">
        {data.setup.map((s, i) => {
          const isNext = next?.key === s.key;
          const inner = (
            <>
              <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold', s.done ? 'bg-[var(--nl-green-soft)] text-[var(--nl-green)]' : isNext ? 'bg-[var(--nl-accent)] text-[var(--nl-accent-ink)]' : 'bg-[var(--nl-sunken)] text-[var(--nl-muted)]')}>
                {s.done ? <Check size={13} strokeWidth={3} aria-hidden /> : i + 1}
              </span>
              <span className={cn('min-w-0 flex-1 truncate text-[13px]', s.done ? 'text-[var(--nl-muted)] line-through decoration-[var(--nl-faint)]' : 'font-medium')}>{s.label}</span>
              {!s.done && <ArrowRight size={14} aria-hidden className={cn('shrink-0', isNext ? 'text-[var(--nl-ink)]' : 'text-[var(--nl-faint)]')} />}
            </>
          );
          const cls = cn('nl-focus flex h-11 items-center gap-2.5 rounded-[var(--nl-radius-sm)] border px-3 transition-colors', isNext ? 'border-[var(--nl-ink-2)] bg-[var(--nl-page)] shadow-[var(--nl-shadow)]' : 'border-[var(--nl-hair)] bg-[var(--nl-page)]', !s.done && 'hover:border-[var(--nl-ink-2)]');
          if (s.done) return <li key={s.key} className={cls}>{inner}</li>;
          if (s.key === 'issue')
            return (
              <li key={s.key}>
                <button type="button" onClick={onNew} className={cn(cls, 'w-full text-left')}>
                  {inner}
                </button>
              </li>
            );
          return (
            <li key={s.key}>
              <a href={STEP_LINK[s.key] ?? '#'} className={cls}>
                {inner}
              </a>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

function Sending({ issue, onChange }: { issue: IssueSummary; onChange: () => void }): React.JSX.Element {
  const p = issue.progress ?? { queued: 0, sent: 0, failed: 0, total: issue.recipients };
  const done = p.sent + p.failed;
  const waiting = issue.wait_until !== '' && new Date(issue.wait_until).getTime() > Date.now();
  return (
    <div className="nl-panel flex flex-col gap-2.5 px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={cn('flex items-center gap-1.5 text-[12px] font-semibold', issue.status === 'paused' ? 'text-[var(--nl-amber)]' : 'text-[var(--nl-accent-text)]')}>
          {issue.status === 'paused' ? <Pause size={13} aria-hidden /> : <span aria-hidden className="nl-pulse size-2 rounded-full bg-[var(--nl-accent)]" />}
          {issue.status === 'paused' ? 'Paused' : waiting ? 'Waiting' : 'Sending'}
        </span>
        <a href={href('report', { id: issue.id })} className="min-w-0 flex-1 truncate text-[14px] font-semibold hover:underline">
          {subjectOf(issue.subject)}
        </a>
        <span className="nl-num text-[12.5px] text-[var(--nl-ink-2)]">
          {num(done)} of {count(p.total, 'email')} sent
        </span>
        {issue.status === 'sending' && (
          <Button
            size="sm"
            icon={Pause}
            onClick={() =>
              api
                .pause(issue.id)
                .then(onChange)
                .catch((e: unknown) => toast.error(errMessage(e)))
            }
          >
            Pause
          </Button>
        )}
        {issue.status === 'paused' && (
          <Button
            size="sm"
            variant="primary"
            icon={Send}
            onClick={() =>
              api
                .resume(issue.id)
                .then(onChange)
                .catch((e: unknown) => toast.error(errMessage(e)))
            }
          >
            Resume
          </Button>
        )}
      </div>
      <Bar value={done} total={p.total} moving={issue.status === 'sending' && !waiting} />
      {(issue.error !== '' || waiting) && (
        <div className={cn('flex items-center gap-1.5 text-[12.5px]', issue.status === 'paused' ? 'text-[var(--nl-red)]' : 'text-[var(--nl-muted)]')}>
          <CircleAlert size={13} aria-hidden className="shrink-0" />
          <span className="min-w-0 truncate">{waiting && issue.error === '' ? `Continues ${until(issue.wait_until)}` : issue.error}</span>
        </div>
      )}
    </div>
  );
}

function NextUp({ data }: { data: Home }): React.JSX.Element | null {
  const items = [...data.scheduled.map((i) => ({ i, kind: 'scheduled' as const })), ...data.drafts.map((i) => ({ i, kind: 'draft' as const }))].slice(0, 5);
  if (items.length === 0) return null;
  return (
    <Panel title="Next up" action={<a href={href('issues')} className="text-[12px] font-medium text-[var(--nl-ink-2)] hover:text-[var(--nl-ink)]">All issues</a>} pad={false}>
      <ul className="flex flex-col px-2 pb-2">
        {items.map(({ i, kind }) => (
          <li key={i.id}>
            <a href={href('issue', { id: i.id })} className="nl-row flex items-center gap-3 rounded-[var(--nl-radius-sm)] px-2 py-2">
              <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-[var(--nl-radius-sm)]', kind === 'scheduled' ? 'bg-[var(--nl-sunken)] text-[var(--nl-ink)]' : 'bg-[var(--nl-sunken)] text-[var(--nl-muted)]')}>
                {kind === 'scheduled' ? <CalendarClock size={15} aria-hidden /> : <FilePen size={15} aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{subjectOf(i.subject)}</span>
                <span className="block truncate text-[12px] text-[var(--nl-muted)]">{kind === 'scheduled' ? `Sends ${until(i.scheduled_at)} · ${i.audience_text}` : `Draft · edited ${ago(i.updated)}`}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Compare({ label, value, avg, lowerBetter, help }: { label: string; value: number; avg: number | null; lowerBetter?: boolean; help?: string }): React.JSX.Element {
  const diff = avg === null ? null : Math.round((value - avg) * 10) / 10;
  const good = diff === null || diff === 0 ? null : lowerBetter === true ? diff < 0 : diff > 0;
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="flex items-center gap-1 text-[12px] text-[var(--nl-muted)]">
        {label}
        {help !== undefined && <Help>{help}</Help>}
      </span>
      <span className="nl-num text-[20px] font-semibold leading-7">{pct(value)}</span>
      <span className={cn('text-[11.5px]', good === null ? 'text-[var(--nl-muted)]' : good ? 'text-[var(--nl-green)]' : 'text-[var(--nl-red)]')}>{avg === null ? 'Your first one' : diff === 0 ? 'Same as your average' : `${diff !== null && diff > 0 ? '+' : '−'}${pct(Math.abs(diff ?? 0)).replace('%', '')} points vs your average`}</span>
    </div>
  );
}

function LastIssue({ data }: { data: Home }): React.JSX.Element | null {
  const li = data.last_issue;
  if (li === null) return null;
  const i = li.issue;
  return (
    <Panel title="Last issue" action={<a href={href('report', { id: i.id })} className="text-[12px] font-medium text-[var(--nl-ink-2)] hover:text-[var(--nl-ink)]">Report</a>}>
      <a href={href('report', { id: i.id })} className="block truncate text-[14px] font-semibold hover:underline">
        {subjectOf(i.subject)}
      </a>
      <div className="mt-0.5 text-[12px] text-[var(--nl-muted)]">
        {day(i.sent_at || i.started_at)} · {count(i.sent, 'person', 'people')} got it
      </div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        {data.counting_clicks ? (
          <>
            <Compare label="Opened" help="An estimate: Apple Mail and some email apps open every email automatically." value={i.open_rate} avg={li.average.open_rate} />
            <Compare label="Clicked" value={i.click_rate} avg={li.average.click_rate} />
          </>
        ) : (
          <div className="col-span-2 flex flex-col gap-0.5">
            <span className="text-[12px] text-[var(--nl-muted)]">Delivered</span>
            <span className="nl-num text-[20px] font-semibold leading-7">{count(i.sent, 'email')}</span>
            <span className="text-[11.5px] text-[var(--nl-muted)]">{i.failed + i.bounced > 0 ? `${count(i.failed + i.bounced, 'email')} did not arrive` : 'All arrived at their mail servers'}</span>
          </div>
        )}
        <Compare label="Unsubscribed" value={i.sent > 0 ? (i.unsubscribed / i.sent) * 100 : 0} avg={li.average.unsubscribe_rate} lowerBetter />
      </div>
    </Panel>
  );
}

function Recent({ data }: { data: Home }): React.JSX.Element | null {
  if (data.recent.length === 0) return null;
  return (
    <Panel title="New subscribers" action={<a href={href('subscribers')} className="text-[12px] font-medium text-[var(--nl-ink-2)] hover:text-[var(--nl-ink)]">Everyone</a>} pad={false}>
      <ul className="flex flex-col px-2 pb-2">
        {data.recent.map((s) => (
          <li key={s.id}>
            <a href={href('subscribers', { person: s.id })} className="nl-row flex items-center gap-3 rounded-[var(--nl-radius-sm)] px-2 py-1.5">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--nl-sunken)] text-[11px] font-semibold text-[var(--nl-ink-2)]">{(s.name || s.email).slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px]">{s.name || s.email}</span>
                <span className="block truncate text-[11.5px] text-[var(--nl-muted)]">
                  {s.status === 'pending' ? 'Waiting to confirm' : SOURCE_WORD[s.source] ?? s.source} · {ago(s.joined)}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function AgentWork({ jobs }: { jobs: Job[] }): React.JSX.Element | null {
  if (jobs.length === 0) return null;
  return (
    <Panel title="Your agent" pad={false}>
      <ul className="flex flex-col px-2 pb-2">
        {jobs.map((j) => (
          <li key={j.id}>
            <a href={j.issue ? href('issue', { id: j.issue }) : href('settings', { tab: 'agent' })} className="nl-row flex items-center gap-3 rounded-[var(--nl-radius-sm)] px-2 py-2">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--nl-radius-sm)] bg-[var(--nl-accent-soft)] text-[var(--nl-accent-text)]">
                <Sparkle size={15} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{j.label}</span>
                <span className="block truncate text-[12px] text-[var(--nl-muted)]">{j.status === 'working' ? 'Working on it' : j.stale ? 'Not picked up in a day' : `Asked ${ago(j.asked_at)}`}</span>
              </span>
              {j.status === 'working' && <span aria-hidden className="nl-pulse size-2 rounded-full bg-[var(--nl-accent)]" />}
            </a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function HomePage({ onNew }: { onNew: () => void }): React.JSX.Element {
  const home = useLive(() => api.home(), [], { minGap: 1500 });
  const data = home.data;
  const hasList = data !== null && data.growth.some((g) => g.subscribers > 0);
  return (
    <div className="flex flex-col">
      <PageHeader title={data?.newsletter || 'Home'} back={<MenuButton />} actions={<Button icon={PenLine} onClick={onNew} className="md:hidden">New issue</Button>} />
      <div className="flex flex-col gap-4 px-6 pb-8 max-md:px-4">
        {data === null ? (
          <>
            <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-2">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="nl-panel px-4 py-4">
                  <Skeleton rows={3} />
                </div>
              ))}
            </div>
            <div className="nl-panel h-[280px] p-4">
              <Skeleton rows={6} />
            </div>
          </>
        ) : (
          <>
            {data.channel.set_up && data.channel.last_error !== '' && data.channel.last_error !== undefined && (
              <Notice tone="red" icon={CircleAlert} action={<a href={href('settings', { tab: 'sending' })} className="text-[12.5px] font-semibold underline">Fix sending</a>}>
                {data.channel.last_error}
              </Notice>
            )}
            {!data.setup_done && <Setup data={data} onNew={onNew} />}
            {data.sending.map((i) => (
              <Sending key={i.id} issue={i} onChange={home.reload} />
            ))}
            {hasList && (
              <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-2">
                {data.figures.map((f) => (
                  <FigureTile key={f.key} f={f} />
                ))}
              </div>
            )}
            {/* Two columns that stack their cards: no stretched, half-empty panels and no gaps between rows. */}
            {hasList ? (
              <div className="grid grid-cols-3 items-start gap-4 max-lg:grid-cols-1">
                <div className="col-span-2 flex min-w-0 flex-col gap-4 max-lg:col-span-1">
                  <Panel
                    title="Subscribers, last 90 days"
                    action={
                      data.markers.length > 0 ? (
                        <span className="flex items-center gap-1.5 text-[11.5px] text-[var(--nl-muted)]">
                          <span aria-hidden className="size-2.5 rounded-full border-[1.5px] border-[var(--nl-ink-2)]" />
                          Issue sent
                        </span>
                      ) : undefined
                    }
                  >
                    <GrowthChart points={data.growth} markers={data.markers} onMarker={(id) => id && navigate('report', { id })} />
                  </Panel>
                  <LastIssue data={data} />
                </div>
                <div className="flex min-w-0 flex-col gap-4">
                  <NextUp data={data} />
                  <AgentWork jobs={data.jobs} />
                  <Recent data={data} />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 items-start gap-4 max-lg:grid-cols-1">
                <NextUp data={data} />
                <AgentWork jobs={data.jobs} />
                <Recent data={data} />
              </div>
            )}
            {data.pending > 0 && (
              <Notice tone="neutral" icon={CircleAlert} action={<a href={href('subscribers', { status: 'pending' })} className="text-[12.5px] font-semibold underline">See them</a>}>
                {count(data.pending, 'person', 'people')} signed up and have not confirmed yet.
              </Notice>
            )}
          </>
        )}
      </div>
    </div>
  );
}
