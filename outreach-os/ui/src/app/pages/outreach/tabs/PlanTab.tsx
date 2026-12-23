/**
 * Plan and analysis (OUTREACH_PAGE.md tab 7): your AI agent's written plan in
 * sections (Goal, Audience, Method, Messaging, Risks, Success measures) and
 * its results analysis (What works, What does not, By group, By step), each
 * with its version and date; Ask for a plan or Update the plan, Analyse the
 * results (from 10 emails sent), each with its live request state; the
 * improvement suggestions with Apply and Dismiss (decided ones struck
 * through); what your AI agent changed under autopilot, with Undo; the
 * versions on the side, an older one opening read only.
 */
import { useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { BarChart3, Compass, FileText, Gauge, ListOrdered, MessageSquareText, ShieldAlert, Target, TrendingDown, Users } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import { AskAgent } from '../../../components/agent.tsx';
import { op } from '../../../lib/api.ts';
import { fmtDay, num, time } from '../../../lib/format.ts';
import { useOp } from '../../../lib/live.ts';
import type { Group, Outreach, Plan, PlansList, PlanView, SuggestionsList } from '../../../lib/types.ts';
import { ChangeLog } from './ChangeLog.tsx';
import { PlanFacts } from './PlanFacts.tsx';
import { PAGE_READS, SuggestionCard, groupColor } from './shared.tsx';

const ICONS: Record<string, LucideIcon> = { goal: Target, audience: Users, method: Compass, messaging: MessageSquareText, risks: ShieldAlert, success: Gauge, works: BarChart3, not_working: TrendingDown, by_group: Users, by_step: ListOrdered };
const READS = ['plans', 'groups', 'suggestions', 'outreaches'];

/** The groups a plan suggested, under its Audience: a chip each with its state now. */
function PlanGroups({ groups }: { groups: Group[] }): React.JSX.Element {
  return (
    <div className="flex flex-wrap gap-1.5 pt-1">
      {groups.map((g) => (
        <span key={g.id} className="inline-flex h-[24px] min-w-0 max-w-full items-center gap-1.5 rounded-[4px] border border-[var(--oo-line)] px-2 text-[12px]">
          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: groupColor(g.color) }} />
          <span className="truncate">{g.name}</span>
          <span className="shrink-0 text-[var(--oo-muted)]">{g.status === 'suggested' ? 'Suggested' : g.status === 'paused' ? 'Paused' : 'Active'}</span>
        </span>
      ))}
    </div>
  );
}

function Sections({ plan, groups }: { plan: Plan; groups: Group[] }): React.JSX.Element {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-[var(--oo-gap)] @3xl:grid-cols-2">
      {plan.sections.map((s) => {
        const Icon = ICONS[s.key] ?? FileText;
        return (
          <section key={s.key} data-oo-plan-section={s.key} className="oo-panel flex min-w-0 flex-col gap-2 p-4">
            <h3 className="flex items-center gap-2 text-[13px] font-semibold">
              <span aria-hidden className="flex size-6 items-center justify-center rounded-full border border-[var(--oo-line-2)] text-[var(--oo-ink-2)]">
                <Icon size={12} strokeWidth={1.8} />
              </span>
              {s.title}
            </h3>
            {s.body !== '' && <p className="oo-wrap whitespace-pre-line text-[13px] leading-[19px] text-[var(--oo-ink)]">{s.body}</p>}
            {(s.items ?? []).length > 0 && (
              <ul className="flex flex-col gap-1">
                {(s.items ?? []).map((it, i) => (
                  <li key={i} className="grid grid-cols-[6px_minmax(0,1fr)] gap-x-2.5 text-[13px] leading-[19px]">
                    <span aria-hidden className="mt-2 size-1.5 rounded-full bg-[var(--oo-line-2)]" />
                    <span className="oo-wrap min-w-0">{it}</span>
                  </li>
                ))}
              </ul>
            )}
            {s.key === 'audience' && groups.length > 0 && <PlanGroups groups={groups} />}
          </section>
        );
      })}
    </div>
  );
}

function PlanBlock({ v, old }: { v: PlanView; old: boolean }): React.JSX.Element | null {
  const p = v.plan;
  if (p === null) return null;
  return (
    <section aria-label={p.kind === 'plan' ? 'Plan' : 'Results analysis'} data-oo-plan={p.kind} className="flex min-w-0 flex-col gap-2">
      <h2 className="flex flex-wrap items-baseline gap-2 text-[13px] font-semibold">
        {p.kind === 'plan' ? 'Plan' : 'Results analysis'}
        <span className="oo-mono oo-num text-[12px] font-normal text-[var(--oo-muted)]">{`v${p.version}, ${fmtDay(p.created)} ${time(p.created)}`}</span>
        {old && <span className="text-[12px] font-normal text-[var(--oo-warn)]">Older version</span>}
      </h2>
      <Sections plan={p} groups={v.groups} />
    </section>
  );
}

export function PlanTab({ o }: { o: Outreach }): React.JSX.Element {
  const live = useOp<PlansList>('plans.list', { outreach: o.id }, ['plans', 'outreaches', 'emails'], { name: 'plans.list', keep: true });
  const plan = useOp<PlanView>('plans.get', { outreach: o.id, kind: 'plan' }, READS, { name: 'plans.get', keep: true });
  const results = useOp<PlanView>('plans.get', { outreach: o.id, kind: 'results' }, READS, { name: 'plans.get', keep: true });
  const sug = useOp<SuggestionsList>('suggestions.list', { outreach: o.id }, ['suggestions', 'groups'], { name: 'suggestions.list', keep: true });
  const [pick, setPick] = useState('');
  const picked = useOp<PlanView>('plans.get', { outreach: o.id, plan: pick }, READS, { name: 'plans.get', keep: true, skip: pick === '' });
  const d = live.data;
  // Never a loading look: the facts from your settings stand until the plans are read.
  if (d === null) return <PlanFacts o={o} />;
  const plans = d.plans;
  const latestPlan = plans.find((p) => p.kind === 'plan') ?? null;
  const latestResults = plans.find((p) => p.kind === 'results') ?? null;
  const shown: { v: PlanView; old: boolean }[] =
    pick !== '' && picked.data !== null && picked.data.plan?.id === pick
      ? [{ v: picked.data, old: !picked.data.latest }]
      : [plan.data, results.data].filter((x): x is PlanView => x !== null && x.plan !== null).map((v) => ({ v, old: false }));
  const list = sug.data?.suggestions ?? [];
  const open = list.filter((s) => s.status === 'open');
  const decided = list.filter((s) => s.status !== 'open');
  const ready = d.results_ready;
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-[var(--oo-gap)] @5xl:grid-cols-[minmax(0,1fr)_220px]">
      <div className="flex min-w-0 flex-col gap-[var(--oo-gap)]">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <AskAgent label={latestPlan === null ? 'Ask your AI agent for a plan' : 'Update the plan'} variant={latestPlan === null ? 'primary' : 'default'} size="md" state={d.agent.plan_outreach} onAsk={() => op('plans.request', { outreach: o.id })} reads={PAGE_READS} />
          <span title={!ready.ready ? `${num(ready.sent)} of ${num(ready.needed)} emails sent` : undefined}>
            <AskAgent label="Analyse the results" size="md" disabled={!ready.ready} state={d.agent.review_results} onAsk={() => op('results.request', { outreach: o.id })} reads={PAGE_READS} />
          </span>
          {!ready.ready && <span className="oo-mono oo-num text-[12px] text-[var(--oo-muted)]">{`${num(ready.sent)} of ${num(ready.needed)} sent`}</span>}
        </div>
        <ChangeLog o={o} />
        {shown.length === 0 ? <PlanFacts o={o} /> : shown.map((x) => <PlanBlock key={x.v.plan?.id} v={x.v} old={x.old} />)}
        {(open.length > 0 || decided.length > 0) && (
          <section aria-label="Suggestions" className="flex min-w-0 flex-col gap-2">
            <h2 className="flex items-center gap-2 text-[13px] font-semibold">
              Suggestions
              {open.length > 0 && <span className="oo-mono oo-num text-[12px] font-normal text-[var(--oo-muted)]">{num(open.length)}</span>}
            </h2>
            <div className="grid min-w-0 grid-cols-1 gap-2 @3xl:grid-cols-2">
              {[...open, ...decided].map((s) => (
                <SuggestionCard key={s.id} s={s} view="suggestions.list" />
              ))}
            </div>
          </section>
        )}
      </div>
      {plans.length > 0 && (
        <aside aria-label="Versions" className="oo-panel flex min-w-0 flex-col p-2 @5xl:sticky @5xl:top-[72px]">
          <h2 className="oo-label px-2 py-1.5">Versions</h2>
          <ul className="flex flex-col">
            {plans.map((p) => {
              const on = pick === '' ? p.id === latestPlan?.id || p.id === latestResults?.id : p.id === pick;
              return (
                <li key={p.id}>
                  <button type="button" aria-current={on ? 'true' : undefined} onClick={() => setPick(pick === p.id ? '' : p.id)} className={cn('oo-focus flex w-full items-center gap-2 rounded-[var(--oo-radius-sm)] px-2 py-1.5 text-left text-[13px] transition-colors duration-150', on ? 'bg-[var(--oo-active)] hover:bg-[var(--oo-active-hover)]' : 'hover:bg-[var(--oo-hover)]')}>
                    <span className="min-w-0 flex-1 truncate">{p.kind === 'plan' ? 'Plan' : 'Results'}</span>
                    <span className="oo-mono oo-num text-[12px] text-[var(--oo-muted)]">{`v${p.version}, ${fmtDay(p.created)}`}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      )}
    </div>
  );
}
