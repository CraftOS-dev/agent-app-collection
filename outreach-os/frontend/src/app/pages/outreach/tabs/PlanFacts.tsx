/**
 * Plan and analysis before your AI agent's plan: the six sections filled from
 * what the app already knows (the brief, the target groups, the outreach's
 * settings, its results and its exclusions), as compact facts. No model call,
 * nothing that looks like loading: a fact whose data is not here yet, or is
 * empty, is left out.
 */
import type { LucideIcon } from 'lucide-react';
import { Ban, Compass, Gauge, MessageSquareText, ShieldAlert, Target, Users } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import { num, pct } from '../../../lib/format.ts';
import { useOp } from '../../../lib/live.ts';
import type { Brief, GroupsList, Outreach, OutreachSettings, Results, Targeting } from '../../../lib/types.ts';
import { SENIORITY, groupColor } from './shared.tsx';

const DAYS: Record<string, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const EXCLUDE: Record<string, string> = { competitors: 'Competitors', big_tech: 'Large AI labs and big tech', public_figures: 'Public figures', investors: 'Investors', press: 'Press and analysts' };

function Card({ k, title, icon: Icon, children }: { k: string; title: string; icon: LucideIcon; children: React.ReactNode }): React.JSX.Element {
  return (
    <section data-oo-plan-section={k} data-oo-plan-facts="" className="oo-panel flex min-w-0 flex-col gap-2.5 p-4">
      <h3 className="flex items-center gap-2 text-[13px] font-semibold">
        <span aria-hidden className="flex size-6 items-center justify-center rounded-full border border-[var(--oo-line-2)] text-[var(--oo-ink-2)]">
          <Icon size={12} strokeWidth={1.8} />
        </span>
        <span className="flex-1">{title}</span>
        <span className="oo-mono text-[11px] font-normal text-[var(--oo-muted)]">From your settings</span>
      </h3>
      {children}
    </section>
  );
}

/** A labelled fact on one line: the label muted, the value in ink. */
function Fact({ k, children, mono = false }: { k: string; children: React.ReactNode; mono?: boolean | undefined }): React.JSX.Element {
  return (
    <div className="grid min-w-0 grid-cols-[96px_minmax(0,1fr)] gap-x-3 text-[13px] leading-[19px]">
      <span className="text-[var(--oo-muted)]">{k}</span>
      <span className={cn('oo-wrap min-w-0 text-[var(--oo-ink)]', mono && 'oo-mono oo-num')}>{children}</span>
    </div>
  );
}

function Chips({ list, struck = false }: { list: string[]; struck?: boolean | undefined }): React.JSX.Element {
  return (
    <span className="flex min-w-0 flex-wrap gap-1">
      {list.map((x) => (
        <span key={x} className="inline-flex h-[22px] min-w-0 max-w-full items-center gap-1 rounded-[4px] border border-[var(--oo-line)] px-1.5 text-[12px] text-[var(--oo-ink)]">
          {struck && <Ban size={11} aria-label="Excluded" className="shrink-0 text-[var(--oo-muted)]" />}
          <span className="truncate">{x}</span>
        </span>
      ))}
    </span>
  );
}

function Figure({ k, v }: { k: string; v: string }): React.JSX.Element {
  return (
    <span className="min-w-0">
      <span className="block truncate text-[12px] leading-4 text-[var(--oo-muted)]">{k}</span>
      <span className="oo-mono oo-num block text-[22px] font-light leading-7">{v}</span>
    </span>
  );
}

export function PlanFacts({ o }: { o: Outreach }): React.JSX.Element {
  const brief = useOp<{ brief: Brief }>('brief.get', { outreach: o.id }, ['outreaches'], { name: 'brief.get', keep: true }).data?.brief ?? null;
  const groups = useOp<GroupsList>('groups.list', { outreach: o.id }, ['groups', 'people'], { name: 'groups.list', keep: true }).data;
  const set = useOp<OutreachSettings>('outreach.settings-get', { outreach: o.id }, ['outreaches', 'settings'], { name: 'outreach.settings', keep: true }).data?.effective ?? null;
  const res = useOp<Results>('results.get', { outreach: o.id, range: '30' }, ['people', 'emails', 'replies', 'groups'], { name: 'results.get', keep: true }).data;
  const t = useOp<{ targeting: Targeting }>('targeting.get', { outreach: o.id }, ['outreaches'], { name: 'outreach.targeting', keep: true }).data?.targeting ?? null;
  const goal = brief?.goal ?? o.goal;
  const active = (groups?.groups ?? []).filter((g) => g.status !== 'suggested');
  const exclusions = t !== null ? Object.entries(t.exclude).filter(([, v]) => v).map(([k]) => EXCLUDE[k] ?? k) : [];
  const f = res?.figures;
  const risks: string[] = [];
  if (res?.screen !== undefined && res.screen.not_checked > 0) risks.push(`${num(res.screen.not_checked)} ${res.screen.not_checked === 1 ? 'lead' : 'leads'} not checked`);
  if (t !== null && t.competitors.length === 0) risks.push('No competitors listed');
  if (groups !== undefined && active.length === 0) risks.push('No target groups');
  if (f !== undefined && f.bounce_rate > 0) risks.push(`Bounce rate ${pct(f.bounce_rate)}`);
  if (f !== undefined && f.opt_out_rate > 0) risks.push(`Opt-out rate ${pct(f.opt_out_rate)}`);
  if (set !== null && !set.review_before_send) risks.push('Review is off');
  if (brief !== null && brief.offer === '') risks.push('No offer in the brief');
  const label = (v: string): string => SENIORITY.find((x) => x.value === v)?.label ?? v;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-[var(--oo-gap)] @3xl:grid-cols-2" data-oo-plan-facts-grid="">
      <Card k="goal" title="Goal" icon={Target}>
        {goal !== '' && <p className="oo-wrap whitespace-pre-line text-[13px] leading-[19px] text-[var(--oo-ink)]">{goal}</p>}
        {brief !== null && brief.offer !== '' && <Fact k="Offer">{brief.offer}</Fact>}
      </Card>
      <Card k="audience" title="Audience" icon={Users}>
        {f !== undefined && f.people > 0 && (
          <Fact k="Leads" mono>
            {num(f.people)}
          </Fact>
        )}
        {active.length > 0 && (
          <ul className="flex min-w-0 flex-col gap-2">
            {active.map((g) => {
              const c = g.criteria;
              const key = [...(c.roles ?? []).slice(0, 2), ...(c.seniority ?? []).slice(0, 1).map(label), ...(c.industries ?? []).slice(0, 1), ...(c.locations ?? []).slice(0, 2)];
              return (
                <li key={g.id} className="flex min-w-0 flex-col gap-1">
                  <span className="flex min-w-0 items-center gap-1.5 text-[13px]">
                    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: groupColor(g.color) }} />
                    <span className="min-w-0 flex-1 truncate font-medium">{g.name}</span>
                    <span className="oo-mono oo-num shrink-0 text-[12px] text-[var(--oo-ink-2)]">{`${num(g.figures.people)} ${g.figures.people === 1 ? 'lead' : 'leads'}`}</span>
                  </span>
                  {key.length > 0 && <Chips list={key} />}
                </li>
              );
            })}
          </ul>
        )}
        {exclusions.length > 0 && (
          <Fact k="Never">
            <Chips list={exclusions} struck />
          </Fact>
        )}
        {t !== null && t.competitors.length > 0 && (
          <Fact k="Competitors">
            <Chips list={t.competitors.map((x) => x.value)} />
          </Fact>
        )}
        {t !== null && (
          <Fact k="Keep" mono>
            {`scoring ${num(t.threshold)}+`}
          </Fact>
        )}
      </Card>
      <Card k="method" title="Method" icon={Compass}>
        <Fact k="Channel">Email from your Gmail</Fact>
        {set !== null && (
          <>
            <Fact k="Emails" mono>
              {set.followups > 0 ? `1 + ${num(set.followups)}, ${num(set.wait_days)} business days apart` : '1, no follow-ups'}
            </Fact>
            <Fact k="Send" mono>
              {`${set.send_start} to ${set.send_end}, ${set.send_days.map((d) => DAYS[d] ?? d).join(' ')}`}
            </Fact>
            <Fact k="A day" mono>
              {`${num(set.daily_share ?? set.daily_limit)} of ${num(set.daily_limit)}`}
            </Fact>
            <Fact k="Review">{set.review_before_send ? 'On, every email before it goes' : 'Off'}</Fact>
            <Fact k="On a reply">{set.stop_company_on_reply ? 'The whole company stops' : 'Only that person stops'}</Fact>
          </>
        )}
      </Card>
      <Card k="messaging" title="Messaging" icon={MessageSquareText}>
        {brief !== null && (
          <>
            {brief.tone !== '' && <Fact k="Tone">{brief.tone.charAt(0).toUpperCase() + brief.tone.slice(1)}</Fact>}
            <Fact k="Language">{brief.language === 'auto' ? 'Their language' : brief.language}</Fact>
            <Fact k="Length" mono>
              {`${brief.length === 'short' ? 'Short' : 'Medium'}, under ${num(brief.words.first)} words`}
            </Fact>
            {brief.call_to_action !== '' && <Fact k="Ask">{brief.call_to_action}</Fact>}
            {brief.proof_points.length > 0 && (
              <Fact k="Proof">
                <ul className="flex flex-col gap-0.5">
                  {brief.proof_points.map((p) => (
                    <li key={p} className="oo-wrap">
                      {p}
                    </li>
                  ))}
                </ul>
              </Fact>
            )}
            {brief.must_mention.length > 0 && (
              <Fact k="Mention">
                <Chips list={brief.must_mention} />
              </Fact>
            )}
            {brief.never_say.length > 0 && (
              <Fact k="Never say">
                <Chips list={brief.never_say} struck />
              </Fact>
            )}
          </>
        )}
      </Card>
      {risks.length > 0 && (
        <Card k="risks" title="Risks" icon={ShieldAlert}>
          <ul className="flex flex-col gap-1">
            {risks.map((r) => (
              <li key={r} className="grid grid-cols-[6px_minmax(0,1fr)] gap-x-2.5 text-[13px] leading-[19px]">
                <span aria-hidden className="mt-2 size-1.5 rounded-full bg-[var(--oo-warn)]" />
                <span className="oo-wrap min-w-0">{r}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card k="success" title="Success measures" icon={Gauge}>
        {f !== undefined && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 @xl:grid-cols-4">
            <Figure k="Contacted" v={num(f.contacted)} />
            {f.contacted > 0 && <Figure k="Reply rate" v={pct(f.reply_rate)} />}
            <Figure k="Interested" v={num(f.interested)} />
            <Figure k="Meetings" v={num(f.meetings)} />
          </div>
        )}
      </Card>
    </div>
  );
}
