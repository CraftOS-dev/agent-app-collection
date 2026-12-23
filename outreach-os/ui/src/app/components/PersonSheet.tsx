/**
 * The person sheet (BUILD_SPEC 4.2), docked on the right: the header (name,
 * company, stage, and Stop / Mark as meeting / Mark not interested), the
 * brief your AI agent saved (summary, facts with their source, the hook),
 * the email timeline (each email with its status and time, replies with
 * their label and your AI agent's one-line summary, answers) and the stage
 * history. One read: people.get.
 */
import { CalendarCheck, ExternalLink, Octagon, ThumbsDown } from 'lucide-react';
import { cn } from '../../kit/index.ts';
import { op } from '../lib/api.ts';
import { ago, fmtDay, time, when } from '../lib/format.ts';
import { act, patch, useOp } from '../lib/live.ts';
import { isClosed, nextText } from '../lib/stages.ts';
import type { Email, PersonDetail, Reply, Stage } from '../lib/types.ts';
import { AskStatus } from './agent.tsx';
import { Body, Clamped, LabelChip, StageChip } from './bits.tsx';
import { FitSection } from './fit.tsx';
import { AgentTag, Avatar, Button, LoadError, Section, Sheet, SheetHeader, Skeleton, Tag } from './ui.tsx';

const READS = ['people', 'emails', 'replies', 'activity'];

function emailState(e: Email, wait: number): { label: string; tone: 'neutral' | 'good' | 'warn' | 'bad' | 'faint' | 'a' } {
  switch (e.status) {
    case 'sent':
      return { label: `Sent ${when(e.sent_at)}`, tone: 'good' };
    case 'scheduled':
      return { label: e.due_at !== '' ? `Goes ${when(e.due_at)}` : 'Scheduled', tone: 'a' };
    case 'sending':
      return { label: 'Sending', tone: 'a' };
    case 'waiting':
      return { label: e.kind === 'step' && e.step > 0 && wait > 0 ? `${wait} business days after the last` : 'Waiting', tone: 'neutral' };
    case 'draft':
      return { label: 'Waiting for review', tone: 'warn' };
    case 'failed':
      return { label: 'Failed', tone: 'bad' };
    default:
      return { label: 'Not sent', tone: 'faint' };
  }
}

function stepName(e: Email): string {
  if (e.kind === 'answer') return 'Answer';
  return e.step === 0 ? 'First email' : `Follow-up ${e.step}`;
}

type Item = { kind: 'email'; at: string; e: Email } | { kind: 'reply'; at: string; r: Reply };

function Timeline({ emails, replies, wait }: { emails: Email[]; replies: Reply[]; wait: number }): React.JSX.Element {
  const items: Item[] = [...emails.map((e) => ({ kind: 'email' as const, at: e.sent_at || e.due_at || '9999', e })), ...replies.map((r) => ({ kind: 'reply' as const, at: r.received_at, r }))].sort((a, b) => {
    if (a.kind === 'email' && b.kind === 'email' && a.e.kind === 'step' && b.e.kind === 'step' && (a.e.sent_at === '' || b.e.sent_at === '')) return a.e.step - b.e.step;
    return a.at < b.at ? -1 : a.at > b.at ? 1 : 0;
  });
  if (items.length === 0) return <div className="text-[12px] text-[var(--oo-muted)]">No emails yet</div>;
  return (
    <ol className="flex flex-col">
      {items.map((it) => {
        if (it.kind === 'email') {
          const e = it.e;
          const st = emailState(e, wait);
          const dim = e.status === 'cancelled';
          return (
            <li key={e.id} className={cn('relative border-l border-[var(--oo-line)] pb-4 pl-4 last:pb-0', dim && 'opacity-70')}>
              <span aria-hidden className={cn('absolute -left-[4px] top-1.5 size-[7px] rounded-full', e.status === 'sent' ? 'bg-[var(--oo-f4)]' : 'border border-[var(--oo-line-2)] bg-[var(--oo-raised)]')} />
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-medium">{stepName(e)}</span>
                <Tag tone={st.tone}>{st.label}</Tag>
                {e.written_by === 'agent' && !e.edited && <AgentTag />}
              </div>
              {e.subject !== '' && <div className="oo-wrap mt-1 text-[12px] text-[var(--oo-ink-2)]">{e.subject}</div>}
              <details className="group mt-1">
                <summary className="oo-focus w-fit cursor-pointer list-none rounded-[3px] text-[12px] text-[var(--oo-muted)] hover:text-[var(--oo-ink)] [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">Show email</span>
                  <span className="hidden group-open:inline">Hide email</span>
                </summary>
                <Body text={e.body} className="mt-1.5 rounded-[var(--oo-radius-sm)] border border-[var(--oo-hair)] bg-[var(--oo-raised)] p-2.5" />
              </details>
              {e.error !== '' && <div className="oo-wrap mt-1 text-[12px] text-[var(--oo-bad)]">{e.error}</div>}
            </li>
          );
        }
        const r = it.r;
        return (
          <li key={r.id} className="relative border-l border-[var(--oo-line)] pb-4 pl-4 last:pb-0">
            <span aria-hidden className={cn('absolute -left-[4px] top-1.5 size-[7px] rounded-full', r.kind === 'bounce' ? 'bg-[var(--oo-warn)]' : 'bg-[var(--oo-good)]')} />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium">{r.kind === 'bounce' ? 'Bounced' : r.kind === 'auto_reply' ? 'Auto-reply' : 'Reply'}</span>
              {r.kind === 'human' && <LabelChip label={r.label} />}
              <span className="oo-mono oo-num text-[12px] text-[var(--oo-muted)]">{when(r.received_at)}</span>
            </div>
            {r.summary !== '' && (
              <div className="oo-wrap mt-1 flex items-start gap-1.5 text-[13px] text-[var(--oo-ink)]">
                <AgentTag className="mt-0.5" />
                <span className="min-w-0">{r.summary}</span>
              </div>
            )}
            <Clamped text={r.body !== undefined && r.body !== '' ? r.body : r.snippet} className="mt-1.5 rounded-[var(--oo-radius-sm)] border border-[var(--oo-hair)] bg-[var(--oo-raised)] p-2.5" />
          </li>
        );
      })}
    </ol>
  );
}

export function PersonSheet({ person, onClose }: { person: string; onClose: () => void }): React.JSX.Element {
  const live = useOp<PersonDetail>('people.get', { person }, READS, { name: 'people.get', keep: true });
  const d = live.data !== null && live.data.person.id === person ? live.data : null;
  const p = d?.person ?? null;
  const set = (stage: Stage, run: () => Promise<unknown>): void => {
    if (p === null) return;
    void act([patch(p.id, { stage })], run, READS);
  };
  const closed = p !== null && isClosed(p.stage);
  const research = d !== null && (d.research.summary !== '' || d.research.facts.length > 0) ? d.research : null;
  return (
    <Sheet open onClose={onClose} label={p?.name ?? 'Person'} width={560}>
      <SheetHeader
        onClose={onClose}
        title={
          p === null ? (
            <Skeleton className="h-5 w-40" />
          ) : (
            <span className="flex min-w-0 items-center gap-2.5">
              <Avatar name={p.name || p.email} size={32} />
              <span className="min-w-0">
                <span className="oo-wrap block text-[15px] font-semibold leading-5">{p.name || p.email}</span>
                <span className="oo-wrap block text-[12px] font-normal leading-4 text-[var(--oo-muted)]">{[p.role, p.company].filter((x) => x !== '').join(', ')}</span>
              </span>
            </span>
          )
        }
      />
      {live.error !== null && d === null ? (
        <LoadError message={live.error} onRetry={live.reload} />
      ) : p === null || d === null ? (
        <div className="flex flex-col gap-3 p-5">
          <Skeleton className="w-48" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : (
        <div className="oo-scroll min-h-0 flex-1 overflow-y-auto">
          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--oo-line)] px-5 py-3">
            <StageChip stage={p.stage} />
            <a href={`mailto:${p.email}`} className="oo-focus oo-link oo-wrap min-w-0 text-[12px] text-[var(--oo-ink-2)]">
              {p.email}
            </a>
            {!closed && (
              <span className="ml-auto flex flex-wrap gap-1.5">
                {p.stage !== 'meeting' && (
                  <Button size="sm" icon={CalendarCheck} onClick={() => set('meeting', () => op('people.mark', { person: p.id, outcome: 'meeting' }))}>
                    Mark as meeting
                  </Button>
                )}
                <Button size="sm" icon={ThumbsDown} onClick={() => set('not_interested', () => op('people.mark', { person: p.id, outcome: 'not_interested' }))}>
                  Not interested
                </Button>
                <Button size="sm" variant="danger" icon={Octagon} onClick={() => set('stopped', () => op('people.stop', { person: p.id }))}>
                  Stop
                </Button>
              </span>
            )}
            {closed && p.closed_reason !== '' && <span className="oo-wrap text-[12px] text-[var(--oo-muted)]">{p.closed_reason}</span>}
          </div>
          <div className="flex flex-col gap-5 px-5 py-4">
            <FitSection p={p} />
            <AskStatus state={p.agent?.prepare_people} onAgain={() => op('agent.retry', { trigger: 'prepare_people', record: p.id })} reads={['people', 'outreaches']} />
            <Section title="Brief">
              {research === null ? (
                <div className="text-[12px] text-[var(--oo-muted)]">{p.stage === 'researching' ? 'Your AI agent is researching this person' : 'Not researched yet'}</div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="oo-wrap text-[13px] leading-5">{research.summary}</div>
                  {research.facts.length > 0 && (
                    <ul className="flex flex-col gap-1.5">
                      {research.facts.map((f, i) => (
                        <li key={i} className="grid grid-cols-[6px_minmax(0,1fr)] gap-x-2.5 text-[13px] leading-5">
                          <span aria-hidden className="mt-2 size-1.5 rounded-full bg-[var(--oo-line-2)]" />
                          <span className="oo-wrap min-w-0">
                            {f.text}{' '}
                            {f.url !== '' && (
                              <a href={f.url} target="_blank" rel="noreferrer" title={`${f.url}${f.read_at !== '' ? `, read ${fmtDay(f.read_at)}` : ''}`} className="oo-focus hit inline-flex items-center gap-0.5 align-[-1px] text-[12px] text-[var(--oo-muted)] hover:text-[var(--oo-ink)]">
                                <ExternalLink size={11} aria-hidden />
                                <span className="oo-link">{hostOf(f.url)}</span>
                              </a>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {research.hook !== '' && (
                    <div className="oo-wrap rounded-[var(--oo-radius-sm)] border-l-2 border-[var(--oo-f4)] bg-[var(--oo-a-soft)] px-3 py-2 text-[13px] leading-5">
                      <span className="oo-label mr-2">Hook</span>
                      {research.hook}
                    </div>
                  )}
                </div>
              )}
            </Section>
            <Section title="Emails" aside={p.next !== null ? nextText(p.next) : undefined}>
              <Timeline emails={d.emails} replies={d.replies} wait={d.wait_days} />
            </Section>
            <Section title="History">
              <ol className="flex flex-col gap-1">
                {d.history
                  .slice()
                  .reverse()
                  .map((h) => (
                    <li key={h.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-[12px] leading-[18px]">
                      <span className="oo-wrap min-w-0 text-[var(--oo-ink-2)]">{h.text}</span>
                      <span className="oo-mono oo-num whitespace-nowrap text-[var(--oo-muted)]" title={`${fmtDay(h.at)} ${time(h.at)}`}>
                        {ago(h.at)}
                      </span>
                    </li>
                  ))}
              </ol>
            </Section>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
