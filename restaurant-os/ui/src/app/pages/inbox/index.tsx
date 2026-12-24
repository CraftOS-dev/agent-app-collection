/**
 * Inbox: everything that waits for a person.
 *   For you    proposals from your AI agent with before and after (approve,
 *              reject), the server's items for you (inbox.list), and the
 *              modules' sections (tasks, items coming back from 86).
 *   Your AI agent   ask it something; your questions and the asks on records
 *              with their state, Retry after a day unpicked.
 *   Alerts     what the app noticed (inbox.list alerts).
 *   Done       decided proposals (Undo while it can), decided items.
 * Empty views say so in a short title.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Bell, Check, CheckCheck, Inbox as InboxIcon, RotateCcw, Sparkle } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AgentMark, Button, Empty, LoadError, Loading, PageBody, PageHeader, Tabs, Tag } from '../../components/ui.tsx';
import { AskBox, QuestionRow } from '../../components/shell/AgentPanel.tsx';
import type { Question } from '../../components/shell/AgentPanel.tsx';
import { sections, useShellCounts } from '../../components/shell/counts.ts';
import { DecisionButton, DecisionRow, OUTCOME_ICON, decide } from '../../components/decision.tsx';
import { op } from '../../lib/api.ts';
import { allowed, useWho } from '../../lib/auth.tsx';
import type { InboxSection, Outcome, PageProps, RouteDef } from '../../lib/contract.ts';
import { NotFound } from '../../components/shell/Frame.tsx';
import { ago, humanize, ms, relDay, today } from '../../lib/format.ts';
import { has, t, tn } from '../../lib/i18n.ts';
import { kindLabel } from '../../lib/kinds.ts';
import { act, changed, drop, useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';

/** One change inside a proposal: the operation it runs and the value before and after. */
export interface ProposalChange {
  op: string;
  params: Record<string, unknown>;
  before: unknown;
  after: unknown;
  label: string;
}

/** A proposal from your AI agent (proposals.list, the Store OS model). */
export interface Proposal {
  id: string;
  kind: string;
  title: string;
  why: string;
  status: string;
  risk?: 'low' | 'medium' | 'high' | '' | undefined;
  changes: ProposalChange[];
  /** The record changed since the agent proposed: accepting would overwrite someone's work. */
  stale: boolean;
  /** Accepted changes can be undone until then ('' when they cannot). */
  undo_until: string;
  created: string;
}

/** What a tap on an Inbox item may do (inbox.list names them; the screen knows which operation each runs). */
export type InboxVerb = 'approve' | 'delete' | 'accept' | 'dismiss' | 'undo' | 'retry' | 'read';

/** An item of inbox.list. kind: signup | proposal | ask | question | notification. */
export interface InboxEntry {
  id: string;
  kind: 'signup' | 'proposal' | 'ask' | 'question' | 'notification' | string;
  title: string;
  when: string;
  /** A hash link ('#/settings/members/abc'), '' when the item has no page. */
  to: string;
  actions: InboxVerb[];
  data?: Record<string, unknown> | undefined;
}

export interface InboxList {
  view?: string | undefined;
  sections: { key: string; label: string; items: InboxEntry[] }[];
}

interface Act {
  key: string;
  label: string;
  outcome?: Outcome | undefined;
  run: () => Promise<unknown>;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/** The operation behind each verb of each kind of item (structured: kind and verb, never words). */
function actsOf(e: InboxEntry): Act[] {
  const out: Act[] = [];
  for (const v of e.actions) {
    if (e.kind === 'signup' && v === 'approve') out.push({ key: v, label: t('members.approve'), outcome: 'approved', run: () => op('members.approve', { member: e.id }) });
    else if (e.kind === 'signup' && v === 'delete') out.push({ key: v, label: t('members.decline'), outcome: 'declined', run: () => op('members.delete', { member: e.id }) });
    else if (e.kind === 'ask' && v === 'retry') out.push({ key: v, label: t('agent.retry'), run: () => op('agent.retry', { collection: str(e.data?.['collection']), record: str(e.data?.['record']), job: str(e.data?.['job']) }) });
    else if (e.kind === 'notification' && v === 'read') out.push({ key: v, label: t('inbox.mark_read'), outcome: 'done', run: () => op('notifications.read', { notification: e.id }) });
  }
  return out;
}

type View = 'for_you' | 'agent' | 'alerts' | 'done';

const READS = ['proposals', 'agent_questions', 'notifications', 'alerts', 'inbox'];

/* --------------------------------------------------------------- diffs */

function shown(v: unknown): string {
  if (v === null || v === undefined || v === '') return t('ui.none');
  if (typeof v === 'boolean') return v ? t('ui.yes') : t('ui.no');
  if (Array.isArray(v)) return v.map((x) => shown(x)).join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** A change's lines: one per field that differs (objects), or the one value. */
function diffLines(c: ProposalChange): { field: string; before: unknown; after: unknown }[] {
  if (isObj(c.after)) {
    const before = isObj(c.before) ? c.before : {};
    return Object.keys(c.after)
      .filter((k) => JSON.stringify(before[k]) !== JSON.stringify((c.after as Record<string, unknown>)[k]))
      .map((k) => ({ field: k, before: before[k], after: (c.after as Record<string, unknown>)[k] }));
  }
  return [{ field: '', before: c.before, after: c.after }];
}

function Diff({ c }: { c: ProposalChange }): React.JSX.Element {
  const rows = diffLines(c);
  return (
    <li className="rounded-[var(--ro-radius-sm)] border border-[var(--ro-hair)] bg-[var(--ro-sunk)] p-2.5">
      <div className="ro-wrap text-[13px] font-medium">{c.label !== '' ? c.label : humanize(c.op)}</div>
      {rows.length > 0 && (
        <dl className="mt-2 grid grid-cols-[minmax(90px,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12px]">
          {rows.map((r, i) => (
            <div key={r.field + i} className="contents">
              <dt className="text-[var(--ro-muted)]">{r.field === '' ? t('inbox.value') : has(`field.${r.field}`) ? t(`field.${r.field}`) : humanize(r.field)}</dt>
              <dd className="ro-wrap min-w-0">
                {r.before !== undefined && r.before !== null && r.before !== '' && (
                  <>
                    <span className="text-[var(--ro-muted)] line-through decoration-[var(--ro-line-2)]">{shown(r.before)}</span>
                    <span className="mx-1.5 text-[var(--ro-faint)]">{'>'}</span>
                  </>
                )}
                <span className="font-medium">{shown(r.after)}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

/* --------------------------------------------------------------- cards */

/** The one shape of an Inbox card: the mark, the tags, the title, the agent's why, the preview, the actions. */
function Card({ id, mark, tags, title, quote, preview, children }: { id: string; mark: ReactNode; tags: ReactNode; title: ReactNode; quote?: ReactNode; preview?: ReactNode; children?: ReactNode }): React.JSX.Element {
  return (
    <DecisionRow id={id} className="ro-panel ro-in grid grid-cols-[26px_minmax(0,1fr)] gap-x-3 p-3.5">
      <span className="flex h-5 items-center">{mark}</span>
      <div className="flex min-w-0 flex-col">
        <div className="flex min-h-5 flex-wrap items-center gap-1.5">{tags}</div>
        <div className="ro-wrap mt-2 text-[14px] font-medium leading-5">{title}</div>
        {quote !== undefined && quote !== null && quote !== false && <div className="mt-2 min-w-0">{quote}</div>}
        {preview !== undefined && preview !== null && preview !== false && <div className="mt-3 min-w-0">{preview}</div>}
        {children !== undefined && children !== null && children !== false && <div className="mt-3 min-w-0">{children}</div>}
      </div>
    </DecisionRow>
  );
}

export function ProposalCard({ p }: { p: Proposal }): React.JSX.Element {
  const accept = (): void => decide(p.id, 'accepted', () => act([drop(p.id)], () => op('proposals.accept', { proposal: p.id }), READS));
  const dismiss = (): void => decide(p.id, 'dismissed', () => act([drop(p.id)], () => op('proposals.dismiss', { proposal: p.id }), READS));
  const [undoing, setUndoing] = useState(false);
  const canUndo = p.status !== 'pending' && p.undo_until !== '' && ms(p.undo_until) > Date.now();
  const undo = (): void => {
    setUndoing(true);
    void op('proposals.undo', { proposal: p.id })
      .then(() => changed(...READS))
      .catch(() => undefined)
      .finally(() => setUndoing(false));
  };
  return (
    <Card
      id={p.id}
      mark={<AgentMark size={26} />}
      tags={
        <>
          <Tag>{has(`kind.p.${p.kind}`) ? t(`kind.p.${p.kind}`) : kindLabel(p.kind)}</Tag>
          {p.stale && <Tag tone="warn">{t('inbox.stale')}</Tag>}
          {p.risk !== undefined && p.risk !== '' && p.risk !== 'low' && <Tag tone={p.risk === 'high' ? 'bad' : 'warn'}>{t(`inbox.risk.${p.risk}`)}</Tag>}
          {p.status !== 'pending' && <Tag tone={p.status === 'accepted' || p.status === 'applied' ? 'good' : 'faint'}>{has(`inbox.status.${p.status}`) ? t(`inbox.status.${p.status}`) : humanize(p.status)}</Tag>}
          <span className="ro-label">{ago(p.created)}</span>
        </>
      }
      title={p.title}
      quote={p.why !== '' && <p className="ro-wrap text-[13px] leading-[18px] text-[var(--ro-ink-2)]">{p.why}</p>}
      preview={
        p.changes.length > 0 && (
          <ul className="flex flex-col gap-2">
            {p.changes.map((c, i) => (
              <Diff key={i} c={c} />
            ))}
          </ul>
        )
      }
    >
      {p.status === 'pending' ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <DecisionButton outcome="rejected" onClick={dismiss}>
            {t('inbox.reject')}
          </DecisionButton>
          <DecisionButton outcome="approved" disabled={p.stale} onClick={accept} title={p.stale ? t('inbox.stale') : undefined}>
            {t('inbox.approve')}
          </DecisionButton>
        </div>
      ) : (
        canUndo && (
          <div className="flex justify-end">
            <Button size="sm" icon={RotateCcw} busy={undoing} onClick={undo}>
              {t('inbox.undo')}
            </Button>
          </div>
        )
      )}
    </Card>
  );
}

/** A server item: its title opens it; its actions run the operation they name. */
function EntryRow({ e }: { e: InboxEntry }): React.JSX.Element {
  const acts = actsOf(e);
  const run = (a: Act): void => {
    if (a.outcome !== undefined) decide(e.id, a.outcome, () => act([drop(e.id)], a.run, READS));
    else void a.run().then(() => changed(...READS)).catch(() => undefined);
  };
  const answer = e.kind === 'question' ? str(e.data?.['answer']) : '';
  const href = e.to !== '' ? (e.to.startsWith('#') ? e.to : '#' + e.to) : '';
  return (
    <DecisionRow id={e.id} className="col-span-full grid min-h-[52px] grid-cols-subgrid items-center border-b border-[var(--ro-hair)] py-2 last:border-b-0">
      <span className="flex min-w-0 flex-col justify-center">
        {href !== '' ? (
          <a href={href} className="ro-focus ro-tap rounded-[3px]">
            <span className="ro-wrap ro-link block text-[13px] font-medium">{e.title}</span>
          </a>
        ) : (
          <span className="ro-wrap block text-[13px] font-medium">{e.title}</span>
        )}
        {answer !== '' && <span className="ro-wrap mt-1 line-clamp-3 text-[12px] leading-4 text-[var(--ro-ink-2)]">{answer}</span>}
      </span>
      <span className="ro-label whitespace-nowrap">{e.when !== '' ? ago(e.when) : ''}</span>
      <span className="flex items-center justify-end gap-2">
        {acts.map((a) => (
          <Button key={a.key} size="sm" icon={a.outcome !== undefined ? OUTCOME_ICON[a.outcome] : a.key === 'retry' ? RotateCcw : undefined} onClick={() => run(a)}>
            {a.label}
          </Button>
        ))}
      </span>
    </DecisionRow>
  );
}

/** The server's sections, without the proposals (drawn as cards with their changes) and, where asked, the kinds shown elsewhere. */
function ServerSections({ list, skip = [] }: { list: InboxList | null; skip?: string[] | undefined }): React.JSX.Element | null {
  if (list === null) return null;
  return (
    <>
      {list.sections
        .map((s) => ({ ...s, items: s.items.filter((e) => e.kind !== 'proposal' && !skip.includes(e.kind)) }))
        .filter((s) => s.items.length > 0)
        .map((s) => (
          <section key={s.key} className="ro-in mt-4">
            <div className="mb-2 flex items-center gap-2">
              <span className="ro-label flex-1">{s.label}</span>
              <span className="ro-label">{tn('inbox.items_n', s.items.length)}</span>
            </div>
            <ul className="ro-panel grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 px-4">
              {s.items.map((e) => (
                <EntryRow key={e.id} e={e} />
              ))}
            </ul>
          </section>
        ))}
    </>
  );
}

/** A module's block: its open items as rows that open, with their small actions. */
export function SectionBlock({ section }: { section: InboxSection }): React.JSX.Element | null {
  const items = useShellCounts().items[section.key] ?? null;
  if (items === null || items.length === 0) return null;
  const now = today();
  return (
    <section className="ro-in mt-4">
      <div className="mb-2 flex items-center gap-2">
        <span className="ro-label flex-1">{section.label}</span>
        <span className="ro-label">{tn('inbox.items_n', items.length)}</span>
      </div>
      <ul className="ro-panel grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        {items.map((it) => {
          const due = it.due !== undefined && it.due !== '' ? <span className={cn('ro-label whitespace-nowrap', it.due < now && '!text-[var(--ro-bad)]')}>{t('inbox.due', { when: relDay(it.due) })}</span> : null;
          return (
            <DecisionRow key={it.id} id={it.id} className="col-span-full grid min-h-[52px] grid-cols-subgrid items-center border-b border-[var(--ro-hair)] py-2 last:border-b-0">
              <a href={it.link ?? '#/inbox'} className="ro-focus ro-tap flex min-w-0 flex-col justify-center rounded-[3px]">
                <span className="ro-wrap ro-link block text-[13px] font-medium">{it.title}</span>
                {it.sub !== undefined && it.sub !== '' && <span className="block truncate text-[12px] text-[var(--ro-muted)]">{it.sub}</span>}
                {due !== null && <span className="sm:hidden">{due}</span>}
              </a>
              <span className="hidden sm:block">{due}</span>
              <span className="flex items-center justify-end gap-2">
                {(it.actions ?? []).map((a) => {
                  const out = a.outcome;
                  return (
                    <Button key={a.label} size="sm" icon={out !== undefined ? OUTCOME_ICON[out] : a.primary === true ? Check : undefined} onClick={() => (out !== undefined ? decide(it.id, out, a.run) : void a.run())}>
                      {a.label}
                    </Button>
                  );
                })}
              </span>
            </DecisionRow>
          );
        })}
      </ul>
    </section>
  );
}

function ProposalList({ status, emptyIcon, emptyTitle }: { status: 'pending' | 'decided'; emptyIcon: typeof Sparkle; emptyTitle: string | null }): React.JSX.Element | null {
  const live = useOp<{ proposals: Proposal[] }>('proposals.list', { status, limit: 100 }, ['proposals'], { name: `inbox.proposals.${status}` });
  if (live.data === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />;
  if (live.data.proposals.length === 0) return emptyTitle === null ? null : <Empty icon={emptyIcon} title={emptyTitle} />;
  return (
    <ul className="flex flex-col gap-2">
      {live.data.proposals.map((p) => (
        <ProposalCard key={p.id} p={p} />
      ))}
    </ul>
  );
}

function useInbox(view: View, skip: boolean): { data: InboxList | null; error: string | null; reload: () => void } {
  return useOp<InboxList>('inbox.list', { view }, READS, { name: `inbox.list.${view}`, skip });
}

/** Items in the server's sections that the page draws as rows (proposals are cards). */
function count(list: InboxList | null, skip: string[] = []): number {
  return list === null ? 0 : list.sections.reduce((n, s) => n + s.items.filter((e) => e.kind !== 'proposal' && !skip.includes(e.kind)).length, 0);
}

function InboxPage({ query }: PageProps): React.JSX.Element {
  const who = useWho();
  const counts = useShellCounts();
  const views: View[] = ['for_you', 'agent', 'alerts', 'done'];
  const view = views.includes(query.get('view') as View) ? (query.get('view') as View) : 'for_you';
  const forYou = useInbox('for_you', view !== 'for_you');
  const agent = useInbox('agent', view !== 'agent');
  const alerts = useInbox('alerts', view !== 'alerts');
  const done = useInbox('done', view !== 'done');
  const questions = useOp<{ questions: Question[] }>('questions.list', { limit: 50 }, ['agent_questions'], { name: 'inbox.questions', skip: view !== 'agent' });
  const modSections = sections().filter((s) => allowed(who, s.perm));
  const tabs = [
    { value: 'for_you' as const, label: t('inbox.for_you'), count: counts.inbox - counts.asks - counts.alerts > 0 ? counts.inbox - counts.asks - counts.alerts : undefined },
    { value: 'agent' as const, label: t('agent.name'), count: counts.asks },
    { value: 'alerts' as const, label: t('inbox.alerts'), count: counts.alerts },
    { value: 'done' as const, label: t('inbox.done') },
  ];
  const forYouEmpty = counts.proposals === 0 && count(forYou.data) === 0 && counts.sections === 0;
  return (
    <>
      <PageHeader title={t('inbox.title')} />
      <PageBody className="max-w-[980px]">
        <Tabs value={view} onChange={(v) => setQuery({ view: v === 'for_you' ? undefined : v })} tabs={tabs} label={t('inbox.title')} className="mb-3" />
        {view === 'for_you' && (
          <>
            {forYou.data === null && forYou.error !== null ? (
              <LoadError message={forYou.error} onRetry={forYou.reload} />
            ) : forYouEmpty && forYou.data !== null ? (
              <Empty icon={CheckCheck} title={t('inbox.clear')} />
            ) : (
              <>
                <ProposalList status="pending" emptyIcon={Sparkle} emptyTitle={null} />
                <ServerSections list={forYou.data} />
              </>
            )}
            {modSections.map((s) => (
              <SectionBlock key={s.key} section={s} />
            ))}
          </>
        )}
        {view === 'agent' && (
          <div className="flex flex-col gap-3">
            <AskBox />
            {questions.data === null ? (
              questions.error !== null ? <LoadError message={questions.error} onRetry={questions.reload} /> : <Loading />
            ) : questions.data.questions.length === 0 && count(agent.data, ['question']) === 0 ? (
              <Empty icon={Sparkle} title={t('inbox.no_questions')} />
            ) : (
              questions.data.questions.length > 0 && (
                <section>
                  <div className="ro-label mb-2">{t('agent.latest')}</div>
                  <ul className="ro-panel">
                    {questions.data.questions.map((q) => (
                      <QuestionRow key={q.id} q={q} />
                    ))}
                  </ul>
                </section>
              )
            )}
            <ServerSections list={agent.data} skip={['question']} />
          </div>
        )}
        {view === 'alerts' && (alerts.data === null ? alerts.error !== null ? <LoadError message={alerts.error} onRetry={alerts.reload} /> : <Loading /> : count(alerts.data) === 0 ? <Empty icon={Bell} title={t('inbox.no_alerts')} /> : <ServerSections list={alerts.data} />)}
        {view === 'done' && (
          <>
            <ProposalList status="decided" emptyIcon={InboxIcon} emptyTitle={count(done.data) === 0 && done.data !== null ? t('inbox.nothing_done') : null} />
            <ServerSections list={done.data} />
          </>
        )}
      </PageBody>
    </>
  );
}

function ProposalPage({ params }: PageProps): React.JSX.Element {
  const live = useOp<{ proposal: Proposal }>('proposals.get', { proposal: params['id'] ?? '' }, ['proposals'], { name: 'inbox.proposal' });
  if (live.error !== null && live.data === null) return live.code === 'not_found' ? <NotFound /> : <LoadError message={live.error} onRetry={live.reload} />;
  return (
    <>
      <PageHeader title={live.data?.proposal.title ?? t('inbox.title')} back="#/inbox" />
      <PageBody className="max-w-[980px]">{live.data === null ? <Loading /> : <ul className="flex flex-col gap-2"><ProposalCard p={live.data.proposal} /></ul>}</PageBody>
    </>
  );
}

export const routes: RouteDef[] = [
  { path: '/inbox', page: InboxPage, get title() { return t('inbox.title'); } },
  { path: '/inbox/proposals/:id', page: ProposalPage, get title() { return t('inbox.title'); } },
];
