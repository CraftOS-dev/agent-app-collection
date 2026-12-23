/**
 * Results (OUTREACH_PAGE.md tab 8): the data page, every figure computed by
 * code (results.get): the figure strip; the funnel with the conversion
 * between steps; emails sent and replies a day with the cumulative reply
 * rate; replies by step, by group, by label (donut), by weekday and hour of
 * the send (heatmap); the outcomes; Export people and emails as CSV. An
 * outreach that has sent nothing shows the charts as faint outlines with
 * the one action that moves it on.
 */
import { useState } from 'react';
import { Download, Play, UserPlus } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import { BarChart, Legend, useDrawn } from '../../../components/charts.tsx';
import { Button, Panel, Segmented, Skeleton, toast } from '../../../components/ui.tsx';
import { ResearchButton } from '../../../components/track/research.tsx';
import type { ResearchTarget } from '../../../components/track/research.tsx';
import { op, toOpError } from '../../../lib/api.ts';
import { addDays, fmtDay, num, pct, plural, today } from '../../../lib/format.ts';
import { act, useOp } from '../../../lib/live.ts';
import { navigate, setQuery } from '../../../lib/router.ts';
import { LeadFlowPanel } from '../../../components/flow/LeadFlow.tsx';
import { flowQuery, sourceKey } from '../../../components/flow/query.ts';
import { LABEL_TEXT, labelTone } from '../../../lib/stages.ts';
import type { CheckKey, Outreach, ReplyLabel, Results, ResultsExport, ScreenFigures } from '../../../lib/types.ts';
import { BAND_COLOR, BAND_LABEL, CHECK_LABEL } from '../../../components/fit.tsx';
import { groupColor } from './shared.tsx';

type Range = '14' | '30' | '90' | 'all';
const TONE: Record<string, string> = { good: 'var(--oo-good)', a: 'var(--oo-a)', bad: 'var(--oo-bad)', warn: 'var(--oo-warn)', neutral: 'var(--oo-muted)', faint: 'var(--oo-line-2)', agent: 'var(--oo-ink)', b: 'var(--oo-a)' };
/** heatmap weekday 0 is Monday. */
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
type Cell = Results['heatmap']['cells'][number];

function Strip({ f }: { f: Results['figures'] }): React.JSX.Element {
  const cells: [string, string][] = [
    ['People', num(f.people)],
    ['Contacted', num(f.contacted)],
    ['Emails sent', num(f.emails_sent)],
    ['Replies', num(f.replies)],
    ['Reply rate', pct(f.reply_rate)],
    ['Positive rate', pct(f.positive_rate)],
    ['Meetings', num(f.meetings)],
    ['Bounce rate', pct(f.bounce_rate)],
    ['Opt-out rate', pct(f.opt_out_rate)],
    ['First reply', f.median_first_reply_hours === null ? '' : f.median_first_reply_hours >= 48 ? `${num(Math.round(f.median_first_reply_hours / 24))} d` : `${num(Math.round(f.median_first_reply_hours))} h`],
  ];
  return (
    <div role="group" aria-label="Key figures" data-oo-results-figures="" className="grid min-w-0 grid-cols-2 gap-x-6 gap-y-3 @xl:grid-cols-5">
      {cells
        .filter(([, v]) => v !== '')
        .map(([k, v]) => (
          <div key={k} className="min-w-0">
            <div className="truncate text-[12px] leading-4 text-[var(--oo-muted)]">{k}</div>
            <div className="oo-mono oo-num text-[22px] font-light leading-7 tracking-tight">{v}</div>
          </div>
        ))}
    </div>
  );
}

/** Horizontal bars with a label, the bar and its figure. */
function Bars({ rows, label }: { rows: { key: string; label: string; value: number; figure: string; color?: string | undefined; sub?: string | undefined }[]; label: string }): React.JSX.Element {
  const drawn = useDrawn();
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul aria-label={label} className="flex min-w-0 flex-col gap-1.5">
      {rows.map((r) => (
        <li key={r.key} className="grid min-w-0 grid-cols-[minmax(88px,150px)_minmax(0,1fr)_auto] items-center gap-x-2" title={r.sub}>
          <span className="oo-wrap min-w-0 text-[12px] leading-4 text-[var(--oo-ink-2)]">{r.label}</span>
          <span className="relative h-3 min-w-0 rounded-[3px] bg-[var(--oo-sunk)]">
            <span className="absolute inset-y-0 left-0 rounded-[3px] transition-[width] duration-700 ease-out" style={{ width: drawn ? `${(r.value / top) * 100}%` : '0%', background: r.color ?? 'var(--oo-ink)' }} />
          </span>
          <span className="oo-mono oo-num min-w-[44px] text-right text-[12px] text-[var(--oo-ink)]">{r.figure}</span>
        </li>
      ))}
    </ul>
  );
}

/** The screen: screened, kept, dropped, keep rate; drops by failed check; the reply rate by score band. */
function Screen({ s }: { s: ScreenFigures }): React.JSX.Element {
  const cells: [string, string][] = [
    ['Screened', num(s.screened)],
    ['Kept', num(s.kept)],
    ['Dropped', num(s.dropped)],
    ['Keep rate', pct(s.keep_rate)],
  ];
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-[var(--oo-gap)] @5xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <Panel divided label="Screen">
        <div className="flex min-w-0 flex-col gap-4" data-oo-results-screen="">
          <div role="group" aria-label="Screen figures" className="grid min-w-0 grid-cols-2 gap-x-6 gap-y-3 @xl:grid-cols-4">
            {cells.map(([k, v]) => (
              <div key={k} className="min-w-0">
                <div className="truncate text-[12px] leading-4 text-[var(--oo-muted)]">{k}</div>
                <div className="oo-mono oo-num text-[22px] font-light leading-7 tracking-tight">{v}</div>
              </div>
            ))}
          </div>
          {s.dropped_by.length > 0 && <Bars label="Dropped by" rows={s.dropped_by.map((c) => ({ key: c.key, label: c.key in CHECK_LABEL ? CHECK_LABEL[c.key as CheckKey] : c.label, value: c.count, figure: num(c.count), color: 'var(--oo-bad)' }))} />}
        </div>
      </Panel>
      <Panel divided label="Reply rate by score band">
        <Bars label="Reply rate by score band" rows={s.by_band.filter((b) => b.band !== 'not_checked' || b.contacted > 0).map((b) => ({ key: b.band, label: b.band === 'not_checked' ? 'Not checked' : BAND_LABEL[b.band], value: b.rate, figure: b.contacted > 0 ? pct(b.rate) : '', color: b.band === 'not_checked' ? 'var(--oo-line-2)' : BAND_COLOR[b.band], sub: `${num(b.replied)} of ${num(b.contacted)}` }))} />
      </Panel>
    </div>
  );
}

/** Replies by label: a ring cut by label, the total in the middle. */
function Donut({ parts }: { parts: { key: string; label: string; count: number; color: string }[] }): React.JSX.Element {
  const total = parts.reduce((a, p) => a + p.count, 0);
  const R = 46;
  const C = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-4">
      <svg width={120} height={120} viewBox="0 0 120 120" role="img" aria-label={parts.map((p) => `${p.label} ${p.count}`).join(', ')}>
        <circle cx={60} cy={60} r={R} fill="none" stroke="var(--oo-sunk)" strokeWidth={14} />
        {parts.map((p) => {
          const len = total > 0 ? (p.count / total) * C : 0;
          const el = <circle key={p.key} cx={60} cy={60} r={R} fill="none" stroke={p.color} strokeWidth={14} strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-off} transform="rotate(-90 60 60)" />;
          off += len;
          return el;
        })}
        <text x={60} y={60} textAnchor="middle" dy="0.35em" className="oo-mono" style={{ fontSize: 18, fill: 'var(--oo-ink)' }}>
          {num(total)}
        </text>
      </svg>
      <ul className="flex min-w-0 flex-col gap-1">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2 text-[12px]">
            <span aria-hidden className="size-2 rounded-[2px]" style={{ background: p.color }} />
            <span className="text-[var(--oo-ink-2)]">{p.label}</span>
            <span className="oo-mono oo-num text-[var(--oo-ink)]">{num(p.count)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Reply rate by weekday and hour of the send: darker cells reply more; hover for the figures. */
function Heatmap({ cells, max }: { cells: Cell[]; max: number }): React.JSX.Element {
  const [hover, setHover] = useState<Cell | null>(null);
  const hours = cells.length > 0 ? [Math.min(...cells.map((c) => c.hour)), Math.max(...cells.map((c) => c.hour))] : [8, 18];
  const from = Math.min(8, hours[0] ?? 8);
  const to = Math.max(18, hours[1] ?? 18);
  const top = Math.max(1, max);
  const at = (w: number, h: number): Cell | undefined => cells.find((c) => c.weekday === w && c.hour === h);
  const cols = to - from + 1;
  return (
    <div className="relative min-w-0 overflow-x-auto">
      <div role="img" aria-label="Reply rate by weekday and hour of the send" className="grid min-w-[420px] gap-[3px]" style={{ gridTemplateColumns: `32px repeat(${cols}, minmax(0,1fr))` }} onPointerLeave={() => setHover(null)}>
        <span />
        {Array.from({ length: cols }, (_, i) => (
          <span key={i} className="oo-mono oo-num text-center text-[10.5px] text-[var(--oo-muted)]">
            {(from + i) % 3 === 0 ? String(from + i).padStart(2, '0') : ''}
          </span>
        ))}
        {[0, 1, 2, 3, 4, 5, 6].map((w) => (
          <span key={w} className="contents">
            <span className="text-[11px] leading-[18px] text-[var(--oo-muted)]">{WEEKDAYS[w]}</span>
            {Array.from({ length: cols }, (_, i) => {
              const c = at(w, from + i);
              return <span key={i} onPointerEnter={() => setHover(c ?? null)} className={cn('h-[18px] rounded-[3px]', c === undefined ? 'bg-[var(--oo-sunk)]' : '')} style={c === undefined ? undefined : { background: `color-mix(in srgb, var(--oo-ink) ${Math.round(12 + (c.rate / top) * 78)}%, var(--oo-sunk))` }} />;
            })}
          </span>
        ))}
      </div>
      {hover !== null && (
        <div role="tooltip" className="oo-mono oo-num pointer-events-none absolute right-0 top-0 rounded-[4px] bg-[var(--oo-ink)] px-2 py-1 text-[12px] text-[var(--oo-on-ink)]">{`${WEEKDAYS[hover.weekday]} ${String(hover.hour).padStart(2, '0')}:00, ${num(hover.replied)} of ${num(hover.sent)}, ${pct(hover.rate)}`}</div>
      )}
    </div>
  );
}

async function download(o: Outreach, kind: 'people' | 'emails'): Promise<void> {
  try {
    // The file the server wrote, from its download route.
    const r = await op<ResultsExport>('results.export', { outreach: o.id, kind });
    const a = document.createElement('a');
    a.href = r.url;
    a.download = r.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (e) {
    toast.error(toOpError(e).message);
  }
}

/** Nothing sent yet: the charts as faint outlines and the one action that moves it on. */
function Outlines({ action }: { action: React.ReactNode }): React.JSX.Element {
  return (
    <div className="relative min-w-0">
      <div aria-hidden className="grid min-w-0 grid-cols-1 gap-[var(--oo-gap)] opacity-60 @3xl:grid-cols-2">
        {['Funnel', 'Sent and replies', 'By step', 'By label'].map((t, i) => (
          <div key={t} className="flex h-44 flex-col gap-2 rounded-[var(--oo-radius)] border border-dashed border-[var(--oo-line-2)] p-4">
            <span className="text-[13px] font-semibold text-[var(--oo-muted)]">{t}</span>
            {i === 3 ? (
              <span className="mx-auto mt-2 size-24 rounded-full border-[12px] border-[var(--oo-sunk)]" />
            ) : (
              <span className="mt-auto flex h-20 items-end gap-1.5">
                {[60, 82, 40, 66, 30, 74, 52].map((h, j) => (
                  <span key={j} className="flex-1 rounded-[2px] bg-[var(--oo-sunk)]" style={{ height: `${h}%` }} />
                ))}
              </span>
            )}
          </div>
        ))}
      </div>
      {action !== null && <div className="absolute inset-0 flex items-center justify-center">{action}</div>}
    </div>
  );
}

export function ResultsTab({ o, target, review }: { o: Outreach; target: ResearchTarget | null; review: number }): React.JSX.Element {
  const [range, setRange] = useState<Range>('30');
  // Computed by code on every change of the outreach's people, emails, replies or groups (live).
  const live = useOp<Results>('results.get', { outreach: o.id, range }, ['people', 'emails', 'replies', 'groups'], { name: 'results.get', keep: true });
  const r = live.data;
  if (r === null) return <Skeleton className="h-96 w-full" />;
  const end = today();
  const next = r.next_action;
  const action =
    // The track's research ask comes first (the header and the track offer the same); then the server's next step.
    next === null ? null : target !== null ? (
      <ResearchButton target={target} label={`Research ${num(target.n)} ${target.n === 1 ? 'person' : 'people'}`} size="md" />
    ) : next.kind === 'review' ? (
      <Button variant="primary" size="lg" onClick={() => navigate('/review', { outreach: o.id })}>{`Review ${num(Math.max(review, next.count))}`}</Button>
    ) : next.kind === 'add' ? (
      <Button variant="primary" size="lg" icon={UserPlus} onClick={() => navigate(`/outreach/${o.id}`, { tab: 'people' })}>
        Add people
      </Button>
    ) : next.kind === 'start' ? (
      <Button variant="primary" size="lg" icon={Play} onClick={() => void act([], () => op('outreach.start', { outreach: o.id }), ['outreaches', 'people'])}>
        {`Start with ${plural(next.count, 'person', 'people')}`}
      </Button>
    ) : next.kind === 'scheduled' ? (
      <span className="oo-mono oo-num rounded-[var(--oo-radius-sm)] bg-[var(--oo-panel)] px-3 py-2 text-[13px] text-[var(--oo-ink-2)]">{`${num(next.count)} scheduled`}</span>
    ) : null;
  const labels = r.by_label
    .slice()
    .sort((a, b) => b.count - a.count)
    .map((l) => ({ key: l.label, label: l.label === 'unlabelled' ? 'Unlabelled' : (LABEL_TEXT[l.label as ReplyLabel] ?? l.label), count: l.count, color: l.label === 'unlabelled' ? 'var(--oo-line-2)' : (TONE[labelTone(l.label as ReplyLabel)] ?? 'var(--oo-muted)') }));
  return (
    <div className="flex min-w-0 flex-col gap-[var(--oo-gap)]" data-oo-results="">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Segmented
          size="sm"
          label="Range"
          value={range}
          onChange={setRange}
          options={[
            { value: '14', label: '14 days' },
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
            { value: 'all', label: 'All' },
          ]}
        />
        <span className="ml-auto flex items-center gap-2">
          <Button size="sm" icon={Download} onClick={() => void download(o, 'people')}>
            People CSV
          </Button>
          <Button size="sm" icon={Download} onClick={() => void download(o, 'emails')}>
            Emails CSV
          </Button>
        </span>
      </div>
      <Panel>
        <Strip f={r.figures} />
      </Panel>
      <LeadFlowPanel
        modes={[
          { value: 'source', label: 'Source', data: r.flow },
          { value: 'group', label: 'Group', data: r.flow_group },
        ]}
        onNode={(n, mode) => setQuery({ tab: 'people', stage: null, group: null, col: null, ...(n.kind === 'source' && mode === 'group' ? { group: sourceKey(n) === 'none' ? 'ungrouped' : sourceKey(n) } : flowQuery(n)) })}
      />
      {r.screen !== undefined && r.screen.screened + r.screen.not_checked > 0 && <Screen s={r.screen} />}
      {r.empty ? (
        <Outlines action={action} />
      ) : (
        <>
          <div className="min-w-0">
            <Panel divided label="Sent and replies" aside={<Legend items={[{ label: 'Sent', color: 'var(--oo-ink)' }, { label: 'Replies', color: 'var(--oo-a)' }, { label: 'Reply rate', color: 'var(--oo-good)' }]} />}>
              <BarChart
                labels={r.daily.map((d) => (d.day === end ? 'Today' : fmtDay(d.day)))}
                tips={r.daily.map((d) => (d.day === end ? 'Today' : d.day === addDays(end, -1) ? 'Yesterday' : fmtDay(d.day, { weekday: true })))}
                series={[
                  { key: 'sent', label: 'Emails sent', values: r.daily.map((d) => d.sent), color: 'var(--oo-ink)' },
                  { key: 'replies', label: 'Replies', values: r.daily.map((d) => d.replies), color: 'var(--oo-a)' },
                ]}
                line={{ label: 'Reply rate', values: r.daily.map((d) => d.cumulative_reply_rate), color: 'var(--oo-good)', format: (v) => pct(v, 0) }}
                height={196}
                label="Emails sent and replies a day, with the reply rate so far"
              />
            </Panel>
          </div>
          <div className="grid min-w-0 grid-cols-1 items-start gap-[var(--oo-gap)] @3xl:grid-cols-2 @6xl:grid-cols-3">
            <Panel divided label="By step">
              <Bars label="Reply rate by step" rows={r.by_step.map((s) => ({ key: String(s.step), label: s.label, value: s.rate, figure: pct(s.rate), sub: `${num(s.replied)} of ${num(s.sent)}` }))} />
            </Panel>
            {r.by_group.length > 0 && (
              <Panel divided label="By group">
                <Bars label="Reply rate by group" rows={r.by_group.map((g) => ({ key: g.group !== '' ? g.group : 'ungrouped', label: g.name, value: g.rate, figure: pct(g.rate), color: groupColor(g.color), sub: `${num(g.replied)} of ${num(g.contacted)}` }))} />
              </Panel>
            )}
            {labels.length > 0 && (
              <Panel divided label="By label">
                <Donut parts={labels} />
              </Panel>
            )}
          </div>
          <div className="grid min-w-0 grid-cols-1 items-start gap-[var(--oo-gap)] @5xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Panel divided label="By weekday and hour">
              <Heatmap cells={r.heatmap.cells} max={r.heatmap.max_rate} />
            </Panel>
            <Panel divided label="Outcomes">
              <Bars label="Outcomes" rows={r.outcomes.filter((x) => x.count > 0).map((x) => ({ key: x.key, label: x.label, value: x.count, figure: num(x.count), color: x.key === 'bounced' ? 'var(--oo-warn)' : x.key === 'opted_out' ? 'var(--oo-bad)' : 'var(--oo-line-2)' }))} />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
