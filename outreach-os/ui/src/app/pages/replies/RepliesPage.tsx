/**
 * Replies (BUILD_SPEC 4.5): three panes. The rail (Needs you, Interested,
 * Meetings, Questions, Not now, Not interested, Opted out, Auto-replies,
 * Bounces, All; each with its count), the list (person, outreach, label,
 * your AI agent's one-line summary, time), and the thread (the whole
 * conversation in order) with the person beside it.
 *
 * On a reply: change the label (one click), Draft answer (asks your AI agent
 * when no answer exists), Write my own answer, Mark as meeting, Done.
 * Narrow: the rail becomes a strip and the thread opens over the list.
 *
 * The conversation reads as chat bubbles (theirs left with their letter
 * avatar, yours right), the labels as chips in their colours. Before any
 * reply: a line-art picture of a reply arriving and your AI agent labelling
 * it.
 */
import { useEffect, useState } from 'react';
import { ArrowLeft, CalendarCheck, Check, Inbox, MailOpen, MessageSquareReply, MessagesSquare, PenLine, Send, Sparkle } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AskAgent } from '../../components/agent.tsx';
import { Body, LabelChip, StageChip } from '../../components/bits.tsx';
import type { PageProps } from '../../components/shell/Frame.tsx';
import { AgentTag, Avatar, Button, Count, Empty, IconButton, LoadError, PageBody, PageHeader, Sheet, Skeleton, Textarea } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { ago, num, plural, when } from '../../lib/format.ts';
import { act, patch, useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { LABELS, LABEL_TEXT, labelTone } from '../../lib/stages.ts';
import type { Tone } from '../../components/ui.tsx';
import type { HomeView, RepliesList, Reply, ReplyBucket, ReplyDetail, ReplyLabel } from '../../lib/types.ts';

const READS = ['replies', 'emails', 'people'];

/** A label's colour (its chip's tone). */
const TONE_VAR: Record<Tone, string> = {
  good: 'var(--oo-good)',
  a: 'var(--oo-a)',
  b: 'var(--oo-a)',
  bad: 'var(--oo-bad)',
  warn: 'var(--oo-warn)',
  neutral: 'var(--oo-muted)',
  faint: 'var(--oo-muted)',
  agent: 'var(--oo-ink)',
};
const TONE_ON: Record<Tone, string> = {
  good: 'border-[var(--oo-good)] bg-[var(--oo-good-soft)] text-[var(--oo-good)]',
  a: 'border-[var(--oo-a)] bg-[var(--oo-a-soft)] text-[var(--oo-a)]',
  b: 'border-[var(--oo-a)] bg-[var(--oo-a-soft)] text-[var(--oo-a)]',
  bad: 'border-[var(--oo-bad)] bg-[var(--oo-bad-soft)] text-[var(--oo-bad)]',
  warn: 'border-[var(--oo-warn)] bg-[var(--oo-warn-soft)] text-[var(--oo-warn)]',
  neutral: 'border-[var(--oo-ink-2)] bg-[var(--oo-raised)] text-[var(--oo-ink)]',
  faint: 'border-[var(--oo-ink-2)] bg-[var(--oo-raised)] text-[var(--oo-ink)]',
  agent: 'border-[var(--oo-ink)] bg-[var(--oo-raised)] text-[var(--oo-ink)]',
};

/**
 * No reply yet: a reply coming in on a dashed line, your AI agent's ring with
 * its sparkle going round, and the labels it gives (in their colours).
 */
function NoReplies(): React.JSX.Element {
  const home = useOp<HomeView>('app.home', {}, ['*'], { name: 'app.home', keep: true });
  const d = home.data;
  const first = d?.first_run === true;
  const labels: ReplyLabel[] = ['interested', 'question', 'meeting'];
  return (
    <div data-oo-no-replies="" className="oo-in flex min-w-0 flex-col items-center gap-5 px-4 py-12 text-center">
      <svg viewBox="0 0 360 120" role="img" aria-label="A reply arrives and your AI agent labels it" className="w-full max-w-[360px] overflow-visible">
        <line x1={4} y1={60} x2={146} y2={60} stroke="var(--oo-ink)" strokeWidth={1} strokeDasharray="3 4" opacity={0.5} />
        <circle cx={4} cy={60} r={3} fill="var(--oo-page)" stroke="var(--oo-ink)" strokeWidth={1.1} />
        <circle cx={90} cy={60} r={3.5} fill="var(--oo-ink)" />
        {labels.map((l, i) => {
          const y = 22 + i * 38;
          return (
            <g key={l}>
              <path d={`M208,60 C236,60 236,${y} 262,${y}`} fill="none" stroke="var(--oo-ink)" strokeWidth={1} opacity={0.45} />
              <circle cx={266} cy={y} r={4} fill={TONE_VAR[labelTone(l)]} />
              <text x={276} y={y + 4} fontSize={12} fill="var(--oo-ink-2)" style={{ fontFamily: 'var(--oo-mono)' }}>
                {LABEL_TEXT[l]}
              </text>
            </g>
          );
        })}
        <circle cx={180} cy={60} r={28} fill="var(--oo-page)" stroke="var(--oo-ink)" strokeWidth={1.25} />
        <circle cx={180} cy={60} r={36} fill="none" stroke="var(--oo-ink)" strokeWidth={1} strokeDasharray="2 4" opacity={0.35} />
        <MessageSquareReply x={169} y={49} width={22} height={22} strokeWidth={1.6} color="var(--oo-ink)" />
        <g className="oo-orbit" style={{ transformBox: 'view-box', transformOrigin: '180px 60px' }}>
          <Sparkle x={174} y={18} width={12} height={12} strokeWidth={0} fill="var(--oo-ink)" />
        </g>
      </svg>
      <div className="flex max-w-[460px] flex-col items-center gap-1">
        <h2 className="text-[15px] font-semibold leading-5">Replies land here</h2>
      </div>
      {first && (
        <Button onClick={() => navigate('/new')} icon={Send}>
          Start your first outreach
        </Button>
      )}
    </div>
  );
}

const BUCKETS: { key: ReplyBucket; label: string }[] = [
  { key: 'needs_you', label: 'Needs you' },
  { key: 'interested', label: 'Interested' },
  { key: 'meeting', label: 'Meetings' },
  { key: 'question', label: 'Questions' },
  { key: 'later', label: 'Not now' },
  { key: 'not_interested', label: 'Not interested' },
  { key: 'opted_out', label: 'Opted out' },
  { key: 'auto', label: 'Auto-replies' },
  { key: 'bounce', label: 'Bounces' },
  { key: 'all', label: 'All' },
];

function useWide(q: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const fn = (): void => setOn(m.matches);
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, [q]);
  return on;
}

function Rail({ bucket, counts, strip }: { bucket: ReplyBucket; counts: RepliesList['counts']; strip: boolean }): React.JSX.Element {
  return (
    <nav aria-label="Reply groups" className={cn(strip ? 'oo-strip -mx-1 flex gap-1 px-1' : 'flex flex-col gap-0.5')}>
      {BUCKETS.map((b) => {
        const on = b.key === bucket;
        const n = counts[b.key] ?? 0;
        return (
          <button
            key={b.key}
            type="button"
            aria-current={on ? 'true' : undefined}
            onClick={() => setQuery({ bucket: b.key === 'needs_you' ? null : b.key, reply: null })}
            className={cn('oo-focus oo-tap relative flex h-8 shrink-0 items-center gap-2 rounded-[var(--oo-radius-sm)] px-2.5 text-left text-[13px] transition-[color,background-color,box-shadow] duration-150', on ? 'bg-[var(--oo-active)] font-medium text-[var(--oo-ink)] hover:shadow-[inset_0_0_0_1px_var(--oo-ink-2)]' : 'text-[var(--oo-ink-2)] hover:text-[var(--oo-ink)] hover:shadow-[inset_0_0_0_1px_var(--oo-line-2)]')}
          >
            <span className={cn('min-w-0 truncate', !strip && 'flex-1')}>{b.label}</span>
            {b.key === 'needs_you' ? <Count n={n} tone="agent" /> : <span className="oo-mono oo-num text-[12px] text-[var(--oo-muted)]">{n > 0 ? n : ''}</span>}
          </button>
        );
      })}
    </nav>
  );
}

function List({ rows, selected }: { rows: Reply[]; selected: string }): React.JSX.Element {
  return (
    <ul aria-label="Replies" className="min-w-0">
      {rows.map((r) => {
        const on = r.id === selected;
        return (
          <li key={r.id} className="border-b border-[var(--oo-hair)] last:border-b-0">
            <button type="button" aria-current={on ? 'true' : undefined} onClick={() => setQuery({ reply: r.id })} className={cn('oo-focus flex w-full min-w-0 flex-col gap-1 px-3.5 py-2.5 text-left transition-colors duration-150', on ? 'bg-[var(--oo-active)] hover:bg-[var(--oo-active-hover)]' : 'hover:bg-[var(--oo-hover)]')}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{r.person.name || r.from_name || r.from_email}</span>
                <span className="oo-mono oo-num shrink-0 text-[12px] text-[var(--oo-muted)]">{ago(r.received_at)}</span>
              </span>
              <span className="flex min-w-0 items-center gap-2">
                {r.kind === 'human' ? <LabelChip label={r.label} /> : <span className="text-[12px] text-[var(--oo-muted)]">{r.kind === 'bounce' ? 'Bounce' : 'Auto-reply'}</span>}
                <span className="min-w-0 truncate text-[12px] text-[var(--oo-muted)]">{[r.person.company, r.outreach.name].filter((x) => x !== '').join(', ')}</span>
              </span>
              <span className="oo-wrap line-clamp-2 text-[12px] leading-4 text-[var(--oo-ink-2)]">{r.summary !== '' ? r.summary : r.snippet}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Answer({ d }: { d: ReplyDetail }): React.JSX.Element | null {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const r = d.reply;
  const answer = d.answers.filter((e) => e.status !== 'cancelled').slice(-1)[0] ?? null;
  if (r.kind !== 'human') return null;
  if (answer !== null)
    return (
      <div className="flex min-w-0 flex-col gap-2 rounded-[var(--oo-radius)] border border-[var(--oo-line)] bg-[var(--oo-raised)] p-3">
        <div className="flex items-center gap-2">
          <span className="text-[12px] font-medium text-[var(--oo-ink-2)]">{answer.status === 'draft' ? 'Answer waiting for your review' : answer.status === 'sent' ? `Answer sent ${when(answer.sent_at)}` : 'Answer scheduled'}</span>
          {answer.written_by === 'agent' && !answer.edited && <AgentTag />}
          {answer.status === 'draft' && (
            <Button size="sm" className="ml-auto" onClick={() => navigate('/review')}>
              Review
            </Button>
          )}
        </div>
        <Body text={answer.body} />
      </div>
    );
  if (writing)
    return (
      <div className="flex min-w-0 flex-col gap-2">
        <Textarea value={text} autoFocus minRows={5} aria-label="Your answer" placeholder="Your answer" onChange={(e) => setText(e.target.value)} />
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            icon={Send}
            busy={busy}
            disabled={text.trim() === ''}
            onClick={() => {
              setBusy(true);
              void act([patch(r.id, { needs_you: false, handled: true })], () => op('replies.answer', { reply: r.id, body: text.trim() }), READS).then((out) => {
                setBusy(false);
                if (out !== null) {
                  setWriting(false);
                  setText('');
                }
              });
            }}
          >
            Send answer
          </Button>
          <Button variant="ghost" onClick={() => setWriting(false)}>
            Cancel
          </Button>
        </div>
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <AskAgent label="Draft answer" variant="primary" size="md" state={r.agent?.handle_replies} onAsk={() => op('replies.draft', { reply: r.id })} reads={READS} />
      <Button icon={PenLine} onClick={() => setWriting(true)}>
        Write my own answer
      </Button>
    </div>
  );
}

function Thread({ id, onBack }: { id: string; onBack?: (() => void) | undefined }): React.JSX.Element {
  const live = useOp<ReplyDetail>('replies.get', { reply: id }, READS, { name: 'replies.get', keep: true });
  const d = live.data !== null && live.data.reply.id === id ? live.data : null;
  if (live.error !== null && d === null) return <LoadError message={live.error} onRetry={live.reload} />;
  if (d === null)
    return (
      <div className="flex flex-col gap-3 p-5">
        <Skeleton className="w-48" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  const r = d.reply;
  const p = d.person;
  const relabel = (label: ReplyLabel): void => {
    void act([patch(r.id, { label, needs_you: label === 'other' })], () => op('replies.relabel', { reply: r.id, label }), READS);
  };
  return (
    <div className="flex min-w-0 flex-col">
      <header className="flex min-w-0 flex-wrap items-center gap-2 border-b border-[var(--oo-line)] px-5 py-3">
        {onBack !== undefined && <IconButton icon={ArrowLeft} label="Back to the list" onClick={onBack} />}
        <Avatar name={p.name || p.email} size={30} />
        <div className="min-w-0 flex-1">
          <div className="oo-wrap text-[14px] font-semibold leading-5">{p.name || r.from_name || r.from_email}</div>
          <div className="oo-wrap text-[12px] leading-4 text-[var(--oo-muted)]">{[p.role, p.company, d.outreach.name].filter((x) => x !== '').join(', ')}</div>
        </div>
        <StageChip stage={p.stage} />
        <Button size="sm" variant="ghost" onClick={() => navigate('/outreach/' + d.outreach.id, { person: p.id })}>
          Open person
        </Button>
      </header>
      {r.kind === 'human' && (
        <div className="flex min-w-0 flex-col gap-2 border-b border-[var(--oo-line)] px-5 py-3">
          {r.summary !== '' && (
            <div className="oo-wrap flex items-start gap-1.5 text-[13px]">
              <AgentTag className="mt-0.5" />
              <span className="min-w-0">{r.summary}</span>
            </div>
          )}
          <div role="radiogroup" aria-label="Label" className="flex flex-wrap gap-1.5">
            {LABELS.map((l) => {
              const on = r.label === l;
              return (
                <button key={l} type="button" role="radio" aria-checked={on} onClick={() => !on && relabel(l)} className={cn('oo-focus oo-tap inline-flex h-7 items-center gap-1.5 rounded-[var(--oo-radius-sm)] border px-2.5 text-[12px] font-medium transition-[background-color,border-color,color,filter] duration-150', on ? cn(TONE_ON[labelTone(l)], 'hover:brightness-[0.94] dark:hover:brightness-[1.25]') : 'border-[var(--oo-line)] bg-[var(--oo-sunk)] text-[var(--oo-ink-2)] hover:border-[var(--oo-line-2)] hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]')}>
                  {on ? <Check size={12} strokeWidth={2.4} aria-hidden /> : <span aria-hidden className="size-1.5 rounded-full" style={{ background: TONE_VAR[labelTone(l)] }} />}
                  {LABEL_TEXT[l]}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <ol aria-label="Conversation" className="flex min-w-0 flex-col gap-3.5 px-5 py-4">
        {d.thread.map((t) => {
          const mine = t.type === 'ours';
          const isThis = t.id === r.id;
          const who = t.from_name || t.from_email || p.name || p.email;
          return (
            <li key={t.id} className={cn('flex min-w-0 items-end gap-2', mine ? 'justify-end pl-10' : 'pr-10')}>
              {!mine && <Avatar name={who} size={26} />}
              <div className={cn('flex min-w-0 max-w-[620px] flex-col gap-1', mine ? 'items-end' : 'items-start')}>
                <span className="flex items-center gap-2 px-1 text-[12px] text-[var(--oo-muted)]">
                  <span>{mine ? (t.kind === 'answer' ? 'Your answer' : t.step === 0 ? 'Your first email' : `Your follow-up ${t.step ?? ''}`) : who}</span>
                  <span className="oo-mono oo-num">{when(t.at)}</span>
                </span>
                <div className={cn('max-w-full rounded-[10px] border px-3.5 py-2.5', mine ? 'rounded-br-[3px] border-transparent bg-[var(--oo-a-soft)]' : cn('rounded-bl-[3px] bg-[var(--oo-raised)]', isThis ? 'border-[var(--oo-ink-2)]' : 'border-[var(--oo-line)]'))}>
                  {t.subject !== '' && <div className="oo-wrap mb-1 text-[12px] font-medium text-[var(--oo-ink-2)]">{t.subject}</div>}
                  <Body text={t.body} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex min-w-0 flex-col gap-3 border-t border-[var(--oo-line)] px-5 py-4">
        <Answer d={d} />
        <div className="flex flex-wrap items-center gap-2">
          {r.kind === 'human' && p.stage !== 'meeting' && (
            <Button icon={CalendarCheck} onClick={() => void act([patch(p.id, { stage: 'meeting' }), patch(r.id, { label: 'meeting' })], () => op('people.mark', { person: p.id, outcome: 'meeting' }), READS)}>
              Mark as meeting
            </Button>
          )}
          {!r.handled && (
            <Button icon={Check} onClick={() => void act([patch(r.id, { handled: true, needs_you: false })], () => op('replies.done', { reply: r.id }), READS)}>
              Done
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function RepliesPage({ query }: PageProps): React.JSX.Element {
  return (
    <>
      <PageHeader title="Replies" />
      <PageBody wide className="max-w-[1600px]">
        <RepliesView query={query} outreach={null} />
      </PageBody>
    </>
  );
}

/** The rail, the list and the thread; `outreach` scopes them to one outreach (its Replies tab). */
export function RepliesView({ query, outreach }: { query: URLSearchParams; outreach: string | null }): React.JSX.Element {
  const bucket = (query.get('bucket') ?? 'needs_you') as ReplyBucket;
  const selected = query.get('reply') ?? '';
  const wide = useWide('(min-width: 1100px)');
  const mid = useWide('(min-width: 780px)');
  const live = useOp<RepliesList>('replies.list', outreach !== null ? { bucket, outreach } : { bucket }, READS, { name: outreach !== null ? 'replies.outreach' : 'replies.list', keep: true });
  const rows = live.data?.replies ?? [];
  const counts = live.data?.counts ?? {};
  // Wide screens open the first reply of the group by themselves.
  const first = rows[0]?.id ?? '';
  useEffect(() => {
    if (mid && selected === '' && first !== '') setQuery({ reply: first });
  }, [mid, selected, first]);
  const list =
    live.data === null ? (
      live.error !== null ? (
        <LoadError message={live.error} onRetry={live.reload} />
      ) : (
        <div className="flex flex-col gap-2 p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      )
    ) : rows.length === 0 ? (
      (counts['all'] ?? 0) === 0 ? (
        <NoReplies />
      ) : (
        <Empty icon={bucket === 'needs_you' ? MailOpen : Inbox} title={bucket === 'needs_you' ? 'Nothing needs you' : 'No replies here'} />
      )
    ) : (
      <List rows={rows} selected={selected} />
    );
  return (
    <>
      {!wide && <Rail bucket={bucket} counts={counts} strip />}
        <div className={cn('grid min-w-0 items-start gap-[var(--oo-gap)]', wide ? 'grid-cols-[196px_minmax(280px,360px)_minmax(0,1fr)]' : mid ? 'grid-cols-[minmax(260px,320px)_minmax(0,1fr)]' : 'grid-cols-1')}>
          {wide && (
            <div className="oo-in sticky top-[72px]">
              <Rail bucket={bucket} counts={counts} strip={false} />
            </div>
          )}
          <section aria-label="Reply list" className={cn('oo-panel oo-in min-w-0 overflow-hidden', mid && rows.length === 0 && live.data !== null && 'col-span-2')}>
            {list}
          </section>
          {mid && !(rows.length === 0 && live.data !== null) && (
            <section aria-label="Thread" className="oo-panel oo-in min-w-0">
              {selected !== '' ? <Thread key={selected} id={selected} /> : <Empty icon={MessagesSquare} title="Pick a reply" />}
            </section>
          )}
        </div>
        {!mid && selected !== '' && (
          <Sheet open onClose={() => setQuery({ reply: null })} label="Reply" width={640}>
            <div className="oo-scroll min-h-0 flex-1 overflow-y-auto">
              <Thread key={selected} id={selected} onBack={() => setQuery({ reply: null })} />
            </div>
          </Sheet>
        )}
    </>
  );
}
