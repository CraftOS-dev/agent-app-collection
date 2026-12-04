/**
 * Overview (OUTREACH_PAGE.md tab 1): the key numbers with sparklines, Waiting
 * for you for this outreach, the plan in a card (goal, groups, method in a
 * few figures, Open plan), the screen, the top 3 open suggestions with Apply,
 * and the last 14 days with the activity. The track stays above every tab.
 *
 * Two columns that each stack their own cards: the main one carries the
 * figures and the activity, the side one what needs a decision. Rows with
 * their own column splits left holes wherever one card was shorter than its
 * neighbour (and a whole half row when there were no suggestions).
 */
import { useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { AskAgent } from '../../../components/agent.tsx';
import type { TrackAsks } from '../../../components/track/asks.tsx';
import { Button, Panel } from '../../../components/ui.tsx';
import { op } from '../../../lib/api.ts';
import { fmtDay, num, pct } from '../../../lib/format.ts';
import { useOp } from '../../../lib/live.ts';
import { setQuery } from '../../../lib/router.ts';
import type { CheckKey, GroupsList, HomeView, OutreachDetail, OutreachSettings, PlansList, PlanView, Results, SuggestionsList } from '../../../lib/types.ts';
import { CHECK_LABEL } from '../../../components/fit.tsx';
import { Figures, Recent, Waiting } from '../../home/parts.tsx';
import { TargetBar } from '../Overview.tsx';
import { ChangeLog } from './ChangeLog.tsx';
import { PAGE_READS, SuggestionCard, groupColor } from './shared.tsx';

function PlanCard({ d, className }: { d: OutreachDetail; className?: string | undefined }): React.JSX.Element {
  const o = d.outreach;
  const plans = useOp<PlansList>('plans.list', { outreach: o.id }, ['plans', 'outreaches', 'emails'], { name: 'plans.list', keep: true });
  const latest = useOp<PlanView>('plans.get', { outreach: o.id, kind: 'plan' }, ['plans', 'groups', 'suggestions', 'outreaches'], { name: 'plans.get', keep: true });
  const groups = useOp<GroupsList>('groups.list', { outreach: o.id }, ['groups', 'people'], { name: 'groups.list', keep: true });
  const set = useOp<OutreachSettings>('outreach.settings-get', { outreach: o.id }, ['outreaches', 'settings'], { name: 'outreach.settings', keep: true });
  const plan = latest.data?.plan ?? null;
  const goal = plan?.sections.find((s) => s.key === 'goal')?.body ?? o.goal;
  const active = (groups.data?.groups ?? []).filter((g) => g.status !== 'suggested');
  const e = set.data?.effective;
  const method: [string, string][] =
    e === undefined
      ? []
      : [
          ['Emails', num(1 + e.followups)],
          ['Days apart', num(e.wait_days)],
          ['Review', e.review_before_send ? 'On' : 'Off'],
          ['Groups', num(active.length)],
        ];
  return (
    <Panel
      divided
      label="Plan"
      className={className}
      aside={plan !== null ? <span className="oo-mono oo-num text-[12px] text-[var(--oo-muted)]">{`v${plan.version}, ${fmtDay(plan.created)}`}</span> : undefined}
    >
      <div className="flex min-w-0 flex-col gap-3">
        <p className="oo-wrap line-clamp-3 text-[13px] leading-[19px] text-[var(--oo-ink)]">{goal}</p>
        {method.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {method.map(([k, v]) => (
              <span key={k} className="min-w-0">
                <span className="block truncate text-[12px] leading-4 text-[var(--oo-muted)]">{k}</span>
                <span className="oo-mono oo-num block text-[15px] leading-5">{v}</span>
              </span>
            ))}
          </div>
        )}
        {active.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {active.map((g) => (
              <span key={g.id} className="inline-flex h-[22px] items-center gap-1.5 rounded-[4px] border border-[var(--oo-line)] px-1.5 text-[12px]">
                <span aria-hidden className="size-2 rounded-full" style={{ background: groupColor(g.color) }} />
                {g.name}
                <span className="oo-mono oo-num text-[var(--oo-muted)]">{num(g.figures.people)}</span>
              </span>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {plan === null ? (
            <AskAgent label="Ask your AI agent for a plan" variant="primary" state={plans.data?.agent.plan_outreach} onAsk={() => op('plans.request', { outreach: o.id })} reads={PAGE_READS} />
          ) : (
            <Button size="sm" iconRight={ArrowRight} onClick={() => setQuery({ tab: 'plan' })}>
              Open plan
            </Button>
          )}
        </div>
      </div>
    </Panel>
  );
}

/** The screen at a glance: the kept rate, kept and dropped, the most common drop reasons. */
function ScreenCard({ d, className }: { d: OutreachDetail; className?: string | undefined }): React.JSX.Element | null {
  const res = useOp<Results>('results.get', { outreach: d.outreach.id, range: '30' }, ['people', 'emails', 'replies', 'groups'], { name: 'results.get', keep: true });
  const s = res.data?.screen;
  if (s === undefined || s.screened === 0) return null;
  const reasons = s.dropped_by.slice(0, 3);
  const top = Math.max(1, ...reasons.map((x) => x.count));
  return (
    <Panel divided label="Screen" className={className} aside={<Button size="sm" variant="ghost" iconRight={ArrowRight} onClick={() => setQuery({ tab: 'people', col: 'not_a_fit' })}>Not a fit</Button>}>
      <div className="flex min-w-0 flex-col gap-3" data-oo-overview-screen="">
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ['Kept rate', pct(s.keep_rate)],
              ['Kept', num(s.kept)],
              ['Dropped', num(s.dropped)],
            ] as [string, string][]
          ).map(([k, v]) => (
            <span key={k} className="min-w-0">
              <span className="block truncate text-[12px] leading-4 text-[var(--oo-muted)]">{k}</span>
              <span className="oo-mono oo-num block text-[22px] font-light leading-7">{v}</span>
            </span>
          ))}
        </div>
        {reasons.length > 0 && (
          <ul aria-label="Top drop reasons" className="flex min-w-0 flex-col gap-1.5">
            {reasons.map((x) => (
              <li key={x.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_64px_28px] items-center gap-x-2">
                <span className="oo-wrap min-w-0 text-[12px] leading-4 text-[var(--oo-ink-2)]">{x.key in CHECK_LABEL ? `Failed: ${CHECK_LABEL[x.key as CheckKey]}` : x.label}</span>
                <span className="relative h-1.5 rounded-full bg-[var(--oo-sunk)]">
                  <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--oo-bad)]" style={{ width: `${(x.count / top) * 100}%` }} />
                </span>
                <span className="oo-mono oo-num text-right text-[12px]">{num(x.count)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}

function TopSuggestions({ d, className }: { d: OutreachDetail; className?: string | undefined }): React.JSX.Element | null {
  const sug = useOp<SuggestionsList>('suggestions.list', { outreach: d.outreach.id }, ['suggestions', 'groups'], { name: 'suggestions.list', keep: true });
  // The open ones; one decided while this card is shown stays in place, struck through.
  const seen = useRef(new Set<string>());
  const list = sug.data?.suggestions ?? [];
  for (const s of list) if (s.status === 'open') seen.current.add(s.id);
  const top = list.filter((s) => seen.current.has(s.id)).slice(0, 3);
  if (top.length === 0) return null;
  return (
    <Panel divided label="Suggestions" className={className} aside={<Button size="sm" variant="ghost" iconRight={ArrowRight} onClick={() => setQuery({ tab: 'plan' })}>All</Button>} flush>
      <div className="flex flex-col gap-2 p-3">
        {top.map((s) => (
          <SuggestionCard key={s.id} s={s} view="suggestions.list" />
        ))}
      </div>
    </Panel>
  );
}

export function OverviewTab({ d, asks, failed }: { d: OutreachDetail; asks: TrackAsks; failed: number }): React.JSX.Element {
  const view = d as unknown as HomeView;
  // Below @5xl the two columns dissolve (display: contents) and `order`
  // gives the single-column reading order: figures, what needs you, the
  // plan, the screen, suggestions, then the history.
  const column = 'contents @5xl:flex @5xl:min-w-0 @5xl:flex-col @5xl:gap-[var(--oo-gap)]';
  return (
    <div className="flex min-w-0 flex-col gap-[var(--oo-gap)] @5xl:grid @5xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] @5xl:items-start" data-oo-overview="">
      <div className={column}>
        <Panel divided label="Key numbers" className="order-1">
          <Figures data={view} row />
          {d.outreach.autopilot.state !== '' && (
            <div className="flex min-w-0 items-center gap-3 border-t border-[var(--oo-hair)] pt-3 mt-3">
              <span className="shrink-0 text-[12px] text-[var(--oo-muted)]">Lead target</span>
              <TargetBar kept={d.outreach.autopilot.kept} target={d.outreach.autopilot.lead_target} className="flex-1" />
            </div>
          )}
        </Panel>
        <ChangeLog o={d.outreach} limit={3} className="order-5" />
        <Recent data={view} inert={null} className="order-6 @5xl:grid-cols-1" />
      </div>
      <div className={column}>
        <Waiting data={view} failed={failed} inert={null} asks={asks} className="order-2" />
        <PlanCard d={d} className="order-3" />
        <ScreenCard d={d} className="order-4" />
        <TopSuggestions d={d} className="order-5" />
      </div>
    </div>
  );
}
