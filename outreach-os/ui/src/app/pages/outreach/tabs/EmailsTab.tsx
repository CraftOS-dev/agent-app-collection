/**
 * Emails (OUTREACH_PAGE.md tab 5): every email of the outreach by status
 * (Review, Scheduled, Sent, Failed, Being written) with counts, grouped by
 * person: each person's sequence on a small Day 0 / 4 / 8 line, every email
 * opening in place to read, edit (unsent), approve, send a test or retry.
 * Approve all for the outreach's people waiting for review.
 */
import { useEffect, useRef, useState } from 'react';
import { CheckCheck, ChevronDown, FlaskConical, RotateCcw } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import { InlineText } from '../../../components/bits.tsx';
import { Avatar, Button, Empty, Segmented, Select, Skeleton, confirmAsk, toast } from '../../../components/ui.tsx';
import { op, toOpError } from '../../../lib/api.ts';
import { num, plural, when } from '../../../lib/format.ts';
import { act, patch, useOp } from '../../../lib/live.ts';
import type { Email, EmailStatus, EmailsByPerson, EmailsPerson, EmailsView, GroupsList, Outreach } from '../../../lib/types.ts';
import { AskStatus } from '../../../components/agent.tsx';
import { Mail } from 'lucide-react';

const READS = ['emails', 'people'];
const WORD: Partial<Record<EmailStatus, string>> = { draft: 'Waiting for review', waiting: 'Waiting', scheduled: 'Scheduled', sending: 'Sending', sent: 'Sent', failed: 'Failed', cancelled: 'Cancelled' };

type Row = Email & { day: number | null };

/** One person's sequence on a day line: a dot per step email over its day (Day 0, Day 4, Day 8), filled once sent, red when failed. */
function Line({ list }: { list: Row[] }): React.JSX.Element {
  const steps = list.filter((e) => e.kind === 'step').sort((a, b) => a.step - b.step);
  return (
    <span role="img" aria-label={steps.map((e) => `${e.step === 0 ? 'First email' : 'Follow-up ' + e.step}, day ${e.day ?? 0}, ${WORD[e.status] ?? e.status}`).join('; ')} className="flex items-start">
      {steps.map((e, i) => (
        <span key={e.id} className="flex items-start">
          {i > 0 && <span aria-hidden className={cn('-mx-[17px] mt-[4px] h-px w-[44px]', e.status === 'sent' ? 'bg-[var(--oo-ink)]' : 'bg-[var(--oo-line-2)]')} />}
          <span className="relative z-[1] flex w-11 flex-col items-center">
            <span aria-hidden className={cn('size-[9px] shrink-0 rounded-full border', e.status === 'sent' ? 'border-[var(--oo-ink)] bg-[var(--oo-ink)]' : e.status === 'failed' ? 'border-[var(--oo-bad)] bg-[var(--oo-bad)]' : 'border-[var(--oo-ink)] bg-[var(--oo-raised)]')} />
            <span aria-hidden className="oo-mono oo-num mt-1 whitespace-nowrap text-[11px] leading-3 text-[var(--oo-muted)]">{`Day ${e.day ?? 0}`}</span>
          </span>
        </span>
      ))}
    </span>
  );
}

function EmailItem({ e, person, open, onToggle }: { e: Row; person: string; open: boolean; onToggle: () => void }): React.JSX.Element {
  const [busy, setBusy] = useState<string | null>(null);
  const title = e.kind === 'answer' ? 'Answer' : e.step === 0 ? 'First email' : `Follow-up ${e.step}`;
  const unsent = e.status === 'draft' || e.status === 'scheduled' || e.status === 'waiting' || e.status === 'failed';
  const run = (key: string, fn: () => Promise<unknown>): void => {
    setBusy(key);
    void act([], fn, READS).finally(() => setBusy(null));
  };
  const at = e.status === 'sent' ? e.sent_at : e.due_at;
  return (
    <li className="border-t border-[var(--oo-hair)] first:border-t-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="oo-focus grid w-full min-w-0 grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2 text-left transition-colors duration-150 hover:bg-[var(--oo-hover)]">
        <span className="text-[12px] font-medium text-[var(--oo-ink-2)]">{title}</span>
        <span className="min-w-0 truncate text-[13px] text-[var(--oo-ink)]">{e.subject !== '' ? e.subject : e.body.split('\n')[0]}</span>
        <span className="flex items-center gap-2">
          <span className={cn('text-[12px]', e.status === 'failed' ? 'text-[var(--oo-bad)]' : e.status === 'sent' ? 'text-[var(--oo-ink-2)]' : 'text-[var(--oo-muted)]')}>{WORD[e.status] ?? e.status}</span>
          {at !== '' && <span className="oo-mono oo-num hidden text-[12px] text-[var(--oo-muted)] sm:inline">{when(at)}</span>}
          <ChevronDown size={14} aria-hidden className={cn('text-[var(--oo-muted)] transition-transform duration-150', open && 'rotate-180')} />
        </span>
      </button>
      {open && (
        <div className="oo-fade flex min-w-0 flex-col gap-2 px-3 pb-3">
          {e.kind === 'step' && e.step === 0 && unsent && <InlineText value={e.subject} label="Subject" onSave={(v) => act([patch(e.id, { subject: v, edited: true })], () => op('emails.edit', { email: e.id, subject: v }), READS)} textClass="text-[13px] font-semibold" />}
          <div className="rounded-[var(--oo-radius-sm)] border border-[var(--oo-hair)] bg-[var(--oo-raised)] p-3">
            {unsent ? (
              <InlineText value={e.body} label={`${title} text`} multiline onSave={(v) => (v !== '' ? act([patch(e.id, { body: v, edited: true })], () => op('emails.edit', { email: e.id, body: v }), READS) : undefined)} textClass="block text-[13px] leading-5" />
            ) : (
              <p className="oo-wrap whitespace-pre-line text-[13px] leading-5">{e.body}</p>
            )}
          </div>
          {e.error !== '' && <span className="oo-wrap text-[12px] text-[var(--oo-bad)]">{e.error}</span>}
          <div className="flex flex-wrap items-center gap-2">
            {e.status === 'draft' && (
              <Button size="sm" variant="primary" icon={CheckCheck} busy={busy === 'approve'} onClick={() => run('approve', () => (e.kind === 'answer' ? op('emails.approve', { email: e.id }) : op('emails.approve', { person })))}>
                Approve
              </Button>
            )}
            {e.status === 'failed' && (
              <Button
                size="sm"
                icon={RotateCcw}
                busy={busy === 'retry'}
                onClick={() =>
                  run('retry', () =>
                    op<{ already_sent?: boolean }>('emails.retry', { email: e.id }, { quiet: true })
                      .then((r) => {
                        if (r.already_sent === true) toast.info('It had already gone out');
                      })
                      .catch((err) => {
                        const x = toOpError(err);
                        toast.error(x.code === 'sent_unknown' ? 'Gmail cannot be reached; it is checked again before any retry' : x.message);
                      }),
                  )
                }
              >
                Retry
              </Button>
            )}
            {unsent && e.kind === 'step' && (
              <Button size="sm" variant="ghost" icon={FlaskConical} busy={busy === 'test'} onClick={() => run('test', () => op('emails.send-test', { email: e.id }))}>
                Send me a test
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** The end of the list: loads the next people when it comes into view. */
function End({ onEnd }: { onEnd: () => void }): React.JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const cb = useRef(onEnd);
  cb.current = onEnd;
  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) cb.current();
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} aria-hidden className="h-16 w-full rounded-[var(--oo-radius)] bg-[var(--oo-sunk)]" />;
}

export function EmailsTab({ o }: { o: Outreach }): React.JSX.Element {
  const [filter, setFilter] = useState<EmailsView>('review');
  const [group, setGroup] = useState('');
  const groups = useOp<GroupsList>('groups.list', { outreach: o.id }, ['groups', 'people'], { name: 'groups.list', keep: true });
  const shownGroups = (groups.data?.groups ?? []).filter((g) => g.status !== 'suggested');
  const scope: Record<string, string> = group !== '' ? { group } : {};
  const live = useOp<EmailsByPerson>('emails.list', { outreach: o.id, by: 'person', status: filter, limit: 100, ...scope }, READS, { name: 'emails.byperson', keep: true });
  const [open, setOpen] = useState<string>('');
  const [busy, setBusy] = useState(false);
  // Scroll pagination: further people come by cursor as the end comes into view.
  const [extra, setExtra] = useState<{ people: EmailsPerson[]; cursor: string }>({ people: [], cursor: '' });
  const fetching = useRef(false);
  useEffect(() => setExtra({ people: [], cursor: '' }), [filter, group, o.id]);
  const d = live.data;
  const people = [...(d?.people ?? []), ...extra.people];
  const cursor = extra.people.length > 0 ? extra.cursor : (d?.next_cursor ?? '');
  const more = (): void => {
    if (cursor === '' || fetching.current) return;
    fetching.current = true;
    void op<EmailsByPerson>('emails.list', { outreach: o.id, by: 'person', status: filter, limit: 100, cursor, ...scope }, { quiet: true })
      .then((r) => setExtra((x) => ({ people: [...x.people, ...r.people], cursor: r.next_cursor })))
      .catch(() => undefined)
      .finally(() => {
        fetching.current = false;
      });
  };
  const count = (f: EmailsView): number => d?.counts[f] ?? 0;
  return (
    <div className="flex min-w-0 flex-col gap-[var(--oo-gap)]">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Segmented
          size="sm"
          label="Emails by status"
          value={filter}
          onChange={(v) => {
            setFilter(v);
            setOpen('');
          }}
          options={[
            { value: 'review', label: 'Review', count: count('review') },
            { value: 'scheduled', label: 'Scheduled', count: count('scheduled') },
            { value: 'sent', label: 'Sent', count: count('sent') },
            { value: 'failed', label: 'Failed', count: count('failed') },
            { value: 'writing', label: 'Being written', count: count('writing') },
          ]}
          className="max-w-full overflow-x-auto"
        />
        {shownGroups.length > 0 && (
          <Select
            value={group}
            aria-label="Group"
            onChange={(e) => {
              setGroup(e.target.value);
              setOpen('');
            }}
            className="w-full sm:w-44"
          >
            <option value="">All groups</option>
            {shownGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
            {(groups.data?.ungrouped.people ?? 0) > 0 && <option value="ungrouped">Ungrouped</option>}
          </Select>
        )}
        {filter === 'review' && count('review') > 0 && (
          <Button
            size="sm"
            variant="primary"
            icon={CheckCheck}
            busy={busy}
            className="ml-auto"
            onClick={() =>
              void confirmAsk(`Approve all ${plural(count('review'), 'person', 'people')} in ${group === '' ? o.name : group === 'ungrouped' ? 'Ungrouped' : (shownGroups.find((g) => g.id === group)?.name ?? o.name)}?`, 'Approve all', 'primary').then((ok) => {
                if (!ok) return;
                setBusy(true);
                void act([], () => op<{ approved: number; skipped: number }>('emails.approve-all', { outreach: o.id, ...scope }), READS).then((r) => {
                  setBusy(false);
                  if (r !== null) toast.success(`Approved ${num(r.approved)}.`);
                });
              })
            }
          >
            {`Approve all ${num(count('review'))}`}
          </Button>
        )}
      </div>
      {d === null ? (
        <Skeleton className="h-48 w-full" />
      ) : people.length === 0 ? (
        <Empty icon={Mail} title={filter === 'writing' ? 'Nobody is being written' : `No emails ${filter === 'review' ? 'waiting for review' : filter}`} />
      ) : (
        <div className="flex min-w-0 flex-col gap-2">
          {people.map(({ person: p, emails, agent }) => (
            <section key={p.id} data-oo-email-person="" className="oo-panel min-w-0 overflow-hidden">
              <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--oo-hair)] bg-[var(--oo-panel)] px-3 py-2 last:border-b-0">
                <Avatar name={p.name || p.email} size={24} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{p.name || p.email}</span>
                  <span className="block truncate text-[12px] text-[var(--oo-muted)]">{[p.company, p.email].filter((x) => x !== '').join(', ')}</span>
                </span>
                {emails.length === 0 ? <AskStatus state={agent['prepare_people'] ?? agent['redraft_email']} /> : <Line list={emails} />}
              </header>
              {emails.length > 0 && (
                <ul>
                  {emails
                    .slice()
                    .sort((a, b) => (a.kind === b.kind ? a.step - b.step : a.kind === 'step' ? -1 : 1))
                    .map((e) => (
                      <EmailItem key={e.id} e={e} person={p.id} open={open === e.id} onToggle={() => setOpen(open === e.id ? '' : e.id)} />
                    ))}
                </ul>
              )}
            </section>
          ))}
          {cursor !== '' && <End onEnd={more} />}
        </div>
      )}
    </div>
  );
}
