/**
 * Review (BUILD_SPEC 4.4): a Focus queue (Venture OS components/Focus.tsx),
 * one person per card, oldest first, filtered by outreach.
 *
 *   Person card: the person, the fit and the brief on the left; the emails in
 *   order on the right, each edited in place. Approve (A), Edit (E), Ask for
 *   changes (C), Skip (S), Send me a test (T); J and K move.
 *   Answer card: the reply on the left, the drafted answer on the right.
 *   Send (A), Edit (E), Ask for changes (C), Discard (S).
 *
 * After a decision the next card slides in (6px, 200ms). "Approve all (n)"
 * in the header whenever the queue's people belong to one outreach (or one is
 * chosen). After "Ask for changes" the card is parked at the end of the queue,
 * dimmed and locked, with the instruction and a breathing "Your AI agent is
 * rewriting"; it comes back in place, unlocked, when the redraft lands.
 * The emails sit on a vertical timeline (Day 0, Day 4, Day 8 on a hairline)
 * and the research facts are small source cards (the site, the fact, the
 * day it was read).
 *
 * Empty: "All caught up" in line art with the emails going out today on a
 * small time line (or the next send). Failed sends wait above the queue
 * with Retry.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCheck, ChevronLeft, ChevronRight, ExternalLink, FlaskConical, MessageSquareText, Pencil, RotateCcw, Send, SkipForward, Trash2 } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AskState, useAsk } from '../../components/agent.tsx';
import type { Ask } from '../../components/agent.tsx';
import { Clamped, InlineText, LabelChip } from '../../components/bits.tsx';
import { BAND_LABEL, FitActions, FitChecks, ScoreChip, VerdictText, bandOf } from '../../components/fit.tsx';
import type { PageProps } from '../../components/shell/Frame.tsx';
import { useShell } from '../../components/shell/counts.ts';
import { AgentTag, Avatar, Button, IconButton, LoadError, PageBody, PageHeader, Select, Skeleton, Tag, confirmAsk, toast } from '../../components/ui.tsx';
import { op, toOpError } from '../../lib/api.ts';
import { ago, fmtDay, ms, num, plural, time, when } from '../../lib/format.ts';
import { act, patch, reshape, useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { keep, remember } from '../../lib/store.ts';
import { AttachmentChips, carried, useAttachments } from '../outreach/tabs/Attachments.tsx';
import type { AgentAsk, Attachment, Band, Email, HomeView, ReviewAnswerCard, ReviewCard, ReviewList, ReviewPersonCard } from '../../lib/types.ts';

const READS = ['people', 'emails', 'replies'];
const VIEW = 'review.cards';

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 899.98px)').matches);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 899.98px)');
    const fn = (): void => setNarrow(m.matches);
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, []);
  return narrow;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** The redraft ask on a card (person cards carry it; answer cards on their person). */
function redraftOf(c: ReviewCard): AgentAsk | undefined {
  return c.type === 'person' ? c.agent['redraft_email'] : c.person.agent['redraft_email'];
}

/** Parked: your AI agent was asked to rewrite and has not saved the new emails yet (the card's live state decides the lock). */
function parked(c: ReviewCard): boolean {
  const a = redraftOf(c);
  return a !== undefined && (a.pending || a.queued);
}

/** The instruction typed for a person, kept in this browser until the redraft lands (the request row also has it). */
function instructionFor(person: string): string {
  return remember<Record<string, string>>('redraft', {})[person] ?? '';
}
function keepInstruction(person: string, text: string): void {
  keep('redraft', { ...remember<Record<string, string>>('redraft', {}), [person]: text });
}

/** Drop a card from the queue at once (the server's answer follows). */
const without = (id: string) =>
  reshape(VIEW, (d) => {
    const x = d as ReviewList;
    return { ...x, cards: x.cards.filter((c) => c.id !== id) };
  });

function EmailEditor({ e, focusBody, onFocused, files }: { e: Email; focusBody: boolean; onFocused: () => void; files: Attachment[] }): React.JSX.Element {
  const save = (fields: { subject?: string; body?: string }): Promise<unknown> => act([patch(e.id, { ...fields, edited: true, written_by: 'you' })], () => op('emails.edit', { email: e.id, ...fields }), READS);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (focusBody) {
      setEditing(true);
      onFocused();
    }
  }, [focusBody, onFocused]);
  const title = e.kind === 'answer' ? 'Answer' : e.step === 0 ? 'First email' : `Follow-up ${e.step}`;
  return (
    <article className="flex min-w-0 flex-col gap-1.5">
      <header className="flex min-w-0 items-center gap-2">
        <span className="text-[12px] font-medium text-[var(--oo-ink-2)]">{title}</span>
        {e.edited ? <Tag tone="faint">Edited by you</Tag> : e.written_by === 'agent' && <AgentTag />}
      </header>
      {e.kind === 'step' && e.step === 0 && <InlineText value={e.subject} label="Subject" onSave={(v) => save({ subject: v })} textClass="text-[14px] font-semibold leading-5" />}
      <div className="rounded-[var(--oo-radius-sm)] border border-[var(--oo-hair)] bg-[var(--oo-raised)] p-3">
        <InlineText value={e.body} label={`${title} text`} multiline onSave={(v) => (v !== '' ? save({ body: v }) : undefined)} editing={editing} onEditing={setEditing} textClass="block text-[13px] leading-5" />
      </div>
      <AttachmentChips list={carried(files, e.kind, e.step)} />
    </article>
  );
}

function Brief({ c }: { c: ReviewPersonCard }): React.JSX.Element {
  const p = c.person;
  const r = c.research.summary !== '' || c.research.facts.length > 0 ? c.research : null;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={p.name || p.email} size={36} />
        <div className="min-w-0">
          <div className="oo-wrap text-[15px] font-semibold leading-5">{p.name || p.email}</div>
          <div className="oo-wrap text-[12px] leading-4 text-[var(--oo-ink-2)]">{[p.role, p.company].filter((x) => x !== '').join(', ')}</div>
          <div className="oo-wrap text-[12px] leading-4 text-[var(--oo-muted)]">{p.email}</div>
        </div>
      </div>
      <div data-oo-review-fit="" className="flex min-w-0 flex-col gap-2 rounded-[var(--oo-radius-sm)] border border-[var(--oo-line)] p-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[12px] font-medium text-[var(--oo-ink-2)]">Fit</span>
          <ScoreChip q={p.qualify} />
          {p.qualify !== null && p.qualify !== undefined && (
            <>
              {bandOf(p.qualify) !== null && <span className="text-[12px] text-[var(--oo-ink-2)]">{BAND_LABEL[bandOf(p.qualify) as Band]}</span>}
              <VerdictText q={p.qualify} />
            </>
          )}
          <span className="ml-auto">
            <FitActions p={p} />
          </span>
        </div>
        {p.qualify !== null && p.qualify !== undefined && <FitChecks q={p.qualify} links />}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Tag tone="faint" className="min-w-0 max-w-full" title={p.outreach_name}>
          <span className="min-w-0 truncate">{p.outreach_name}</span>
        </Tag>
      </div>
      {r !== null && (
        <>
          <div className="oo-wrap text-[13px] leading-5">{r.summary}</div>
          {r.facts.length > 0 && (
            <ul aria-label="Sources" className="grid grid-cols-1 gap-2">
              {r.facts.map((f, i) => {
                const inner = (
                  <>
                    <span className="flex min-w-0 items-center gap-1.5 text-[12px] leading-4 text-[var(--oo-muted)]">
                      {f.url !== '' && <ExternalLink size={11} aria-hidden className="shrink-0" />}
                      <span className="oo-mono min-w-0 flex-1 truncate">{f.url !== '' ? hostOf(f.url) : 'Source'}</span>
                      {f.read_at !== '' && <span className="oo-mono oo-num shrink-0">{fmtDay(f.read_at)}</span>}
                    </span>
                    <span className="oo-wrap mt-1 block text-[13px] leading-[18px] text-[var(--oo-ink)]">{f.text}</span>
                  </>
                );
                const box = 'block min-w-0 rounded-[var(--oo-radius-sm)] border border-[var(--oo-line)] bg-[var(--oo-raised)] px-3 py-2';
                return (
                  <li key={i} className="min-w-0">
                    {f.url !== '' ? (
                      <a href={f.url} target="_blank" rel="noreferrer" title={f.url} className={cn(box, 'oo-focus transition-colors duration-150 hover:border-[var(--oo-line-2)] hover:bg-[var(--oo-hover)]')}>
                        {inner}
                      </a>
                    ) : (
                      <div className={box}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {r.hook !== '' && (
            <div className="oo-wrap rounded-[var(--oo-radius-sm)] border-l-2 border-[var(--oo-f4)] bg-[var(--oo-a-soft)] px-3 py-2 text-[13px] leading-5">
              <span className="oo-label mr-2">Hook</span>
              {r.hook}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Their({ c }: { c: ReviewAnswerCard }): React.JSX.Element {
  const r = c.reply;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={c.person.name || c.person.email} size={36} />
        <div className="min-w-0">
          <div className="oo-wrap text-[15px] font-semibold leading-5">{c.person.name || c.person.email}</div>
          <div className="oo-wrap text-[12px] leading-4 text-[var(--oo-ink-2)]">{[c.person.role, c.person.company].filter((x) => x !== '').join(', ')}</div>
        </div>
      </div>
      {r !== null && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <LabelChip label={r.label} />
            <span className="oo-mono oo-num text-[12px] text-[var(--oo-muted)]">{when(r.received_at)}</span>
          </div>
          {r.summary !== '' && (
            <div className="oo-wrap flex items-start gap-1.5 text-[13px]">
              <AgentTag className="mt-0.5" />
              <span className="min-w-0">{r.summary}</span>
            </div>
          )}
          <Clamped text={r.body !== undefined && r.body !== '' ? r.body : r.snippet} className="rounded-[var(--oo-radius-sm)] border border-[var(--oo-hair)] bg-[var(--oo-sunk)] p-3" />
        </>
      )}
    </div>
  );
}

function AskChanges({ person, onSent, onCancel }: { person: string; onSent: () => void; onCancel: () => void }): React.JSX.Element {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (): Promise<void> => {
    const t = text.trim();
    if (t === '') return;
    setBusy(true);
    const instruction = t.slice(0, 500);
    keepInstruction(person, instruction);
    const ask: AgentAsk = { request: '', at: new Date().toISOString(), done_at: '', error: '', pending: true, queued: false };
    const out = await act(
      [
        reshape(VIEW, (d) => {
          const x = d as ReviewList;
          return { ...x, cards: x.cards.map((c) => (c.person.id !== person ? c : c.type === 'person' ? { ...c, agent: { ...c.agent, redraft_email: ask } } : { ...c, person: { ...c.person, agent: { ...c.person.agent, redraft_email: ask } } })) };
        }),
      ],
      () => op('emails.redraft', { person, instruction }),
      READS,
    );
    setBusy(false);
    if (out !== null) onSent();
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <input
        autoFocus
        value={text}
        maxLength={500}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void send();
          if (e.key === 'Escape') {
            e.stopPropagation();
            onCancel();
          }
        }}
        aria-label="What should change?"
        placeholder="What should change? For example: shorter, mention the Osaka route"
        className="oo-tap h-8 min-w-0 flex-1 rounded-[var(--oo-radius-sm)] border border-[var(--oo-line)] bg-[var(--oo-raised)] px-2.5 text-[13px] text-[var(--oo-ink)] outline-none transition-[border-color,box-shadow] duration-150 focus:border-[var(--oo-ink-2)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--oo-ink),transparent_90%)]"
      />
      <Button icon={Send} busy={busy} disabled={text.trim() === ''} onClick={() => void send()}>
        Send to your AI agent
      </Button>
    </div>
  );
}

/** Ask for changes again: the same operation, with the instruction the request carried (or the one kept here). */
function redraftAgain(c: ReviewCard, ask: Ask): () => Promise<unknown> {
  const asked = ask.request?.params?.['instruction'];
  const text = typeof asked === 'string' && asked !== '' ? asked : instructionFor(c.person.id);
  return () => (text !== '' ? op('emails.redraft', { person: c.person.id, instruction: text }) : op('agent.retry', { trigger: 'redraft_email', record: c.person.id }));
}

/** A parked card's line: the ask's live state (Ask again when it has not started) and what was asked. */
function Rewriting({ c, ask }: { c: ReviewCard; ask: Ask }): React.JSX.Element {
  const asked = ask.request?.params?.['instruction'];
  const text = typeof asked === 'string' && asked !== '' ? asked : instructionFor(c.person.id);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
      <AskState ask={ask} onAgain={redraftAgain(c, ask)} reads={READS} />
      {text !== '' && <span className="oo-wrap min-w-0 text-[var(--oo-ink-2)]">{`"${text}"`}</span>}
    </div>
  );
}

interface Keys {
  a?: (() => void) | undefined;
  s?: (() => void) | undefined;
  t?: (() => void) | undefined;
}

function Card({ c, onDone, editTick, askTick, onAsked, keys }: { c: ReviewCard; onDone: () => void; editTick: number; askTick: number; onAsked: () => void; keys: React.RefObject<Keys> }): React.JSX.Element {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [focusFirst, setFocusFirst] = useState(false);
  const firstEdit = useRef(editTick);
  const firstAsk = useRef(askTick);
  useEffect(() => {
    if (editTick !== firstEdit.current) setFocusFirst(true);
  }, [editTick]);
  useEffect(() => {
    if (askTick !== firstAsk.current) setAsking(true);
  }, [askTick]);
  const decide = (key: string, run: () => Promise<unknown>): void => {
    setBusy(key);
    void act([without(c.id)], run, READS).then((out) => {
      setBusy(null);
      if (out !== null) onDone();
    });
  };
  const emails = c.type === 'person' ? c.emails.filter((e) => e.status !== 'cancelled') : [c.email];
  const files = useAttachments(c.person.outreach);
  // Business days from the first email: each follow-up waits its own days after the one before.
  const days: number[] = [];
  emails.forEach((e, i) => days.push(i === 0 ? 0 : (days[i - 1] ?? 0) + (e.wait_days ?? 0)));
  const first = emails[0];
  const test = c.type === 'person' ? first : undefined;
  const approve = (): void => decide('approve', () => (c.type === 'person' ? op('emails.approve', { person: c.person.id }) : op('emails.approve', { email: c.email.id })));
  const skip = (): void => (c.type === 'person' ? decide('skip', () => op('emails.skip', { person: c.person.id })) : decide('discard', () => op('emails.discard', { email: c.email.id })));
  const sendTest = (): void => {
    if (test === undefined) return;
    setBusy('test');
    void act([patch(test.id, { test_sent_at: new Date().toISOString() })], () => op('emails.send-test', { email: test.id }), READS).finally(() => setBusy(null));
  };
  // A redraft on its way locks the card; one that stopped unlocks it (Ask again sits in the footer).
  const ask = useAsk(redraftOf(c));
  const locked = parked(c) && ask.phase !== 'stopped' && ask.phase !== 'done';
  keys.current = asking || busy !== null || locked ? {} : { a: approve, s: skip, t: test !== undefined ? sendTest : undefined };
  return (
    <div className="oo-panel flex min-w-0 flex-col" aria-busy={locked}>
      <div className={cn('grid min-w-0 grid-cols-1 transition-opacity duration-200 @3xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]', locked && 'pointer-events-none opacity-55')} inert={locked}>
        <div className="min-w-0 border-b border-[var(--oo-line)] p-5 @3xl:border-b-0 @3xl:border-r">{c.type === 'person' ? <Brief c={c} /> : <Their c={c} />}</div>
        {c.type === 'answer' ? (
          <div className="flex min-w-0 flex-col p-5">
            <EmailEditor e={c.email} focusBody={focusFirst} onFocused={() => setFocusFirst(false)} files={files} />
          </div>
        ) : (
        <ol aria-label="Emails" className="flex min-w-0 flex-col p-5">
          {emails.map((e, i) => (
            <li key={e.id} className="relative grid min-w-0 grid-cols-[44px_minmax(0,1fr)] gap-x-3 pb-6 last:pb-0">
              {i < emails.length - 1 && <span aria-hidden className="absolute bottom-0 left-[4px] top-[16px] w-px bg-[var(--oo-line-2)]" />}
              <span className="flex flex-col items-start gap-1 pt-[3px]">
                <span aria-hidden className={cn('relative size-[9px] rounded-full border border-[var(--oo-ink)]', i === 0 ? 'bg-[var(--oo-ink)]' : 'bg-[var(--oo-raised)]')} />
                <span className="oo-mono oo-num relative whitespace-nowrap bg-[var(--oo-panel)] py-0.5 text-[12px] leading-4 text-[var(--oo-muted)]">{`Day ${num(days[i] ?? 0)}`}</span>
              </span>
              <EmailEditor e={e} focusBody={i === 0 && focusFirst} onFocused={() => setFocusFirst(false)} files={files} />
            </li>
          ))}
        </ol>
        )}
      </div>
      <footer className="flex min-w-0 flex-col gap-2 border-t border-[var(--oo-line)] px-5 py-3">
        {locked ? <Rewriting c={c} ask={ask} /> : <AskState ask={ask} onAgain={redraftAgain(c, ask)} reads={READS} />}
        {asking ? (
          <AskChanges
            person={c.person.id}
            onCancel={() => setAsking(false)}
            onSent={() => {
              setAsking(false);
              onAsked();
            }}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {c.type === 'person' ? (
              <Button variant="primary" icon={CheckCheck} kbd="A" busy={busy === 'approve'} disabled={locked} onClick={approve}>
                Approve
              </Button>
            ) : (
              <Button variant="primary" icon={Send} kbd="A" busy={busy === 'approve'} disabled={locked} onClick={approve}>
                Send
              </Button>
            )}
            <Button icon={Pencil} kbd="E" disabled={locked} onClick={() => setFocusFirst(true)}>
              Edit
            </Button>
            <Button icon={MessageSquareText} kbd="C" disabled={locked} onClick={() => setAsking(true)}>
              Ask for changes
            </Button>
            {c.type === 'person' ? (
              <Button icon={SkipForward} kbd="S" busy={busy === 'skip'} disabled={locked} onClick={skip}>
                Skip
              </Button>
            ) : (
              <Button icon={Trash2} kbd="S" busy={busy === 'discard'} disabled={locked} onClick={skip}>
                Discard
              </Button>
            )}
            {test !== undefined && (
              <span className="ml-auto flex items-center gap-2">
                {test.test_sent_at !== '' && <span className="text-[12px] text-[var(--oo-muted)]">{`Test sent ${ago(test.test_sent_at)}`}</span>}
                <Button variant="ghost" icon={FlaskConical} kbd="T" busy={busy === 'test'} disabled={locked} onClick={sendTest}>
                  Send me a test
                </Button>
              </span>
            )}
          </div>
        )}
      </footer>
    </div>
  );
}

/**
 * Retry a failed email. The server first looks in the Sent folder: an email that had gone out after all is
 * not sent again; while Gmail cannot be reached nothing is retried yet.
 */
function retry(email: string): void {
  void act(
    [],
    async () => {
      try {
        const r = await op<{ already_sent: boolean }>('emails.retry', { email }, { quiet: true });
        if (r.already_sent) toast.info('It had already gone out');
        return r;
      } catch (err) {
        const e = toOpError(err);
        toast.error(e.code === 'sent_unknown' ? 'Gmail cannot be reached; it is checked again before any retry' : e.message);
        throw e;
      }
    },
    READS,
  );
}

function Failed({ list }: { list: ReviewList['failed'] }): React.JSX.Element | null {
  if (list.length === 0) return null;
  return (
    <section aria-label="Failed to send" className="oo-panel oo-in flex flex-col">
      {list.map(({ email: e, person }) => (
        <div key={e.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--oo-hair)] px-4 py-2 last:border-b-0">
          <AlertTriangle size={14} aria-hidden className="shrink-0 text-[var(--oo-bad)]" />
          <span className="min-w-0 flex-1 truncate text-[13px]">
            <span className="font-medium">{person.name || person.email}</span>
            <span className="text-[var(--oo-muted)]">{`, ${e.kind === 'answer' ? 'answer' : e.step === 0 ? 'first email' : `follow-up ${e.step}`}`}</span>
          </span>
          <span className="oo-wrap min-w-0 text-[12px] text-[var(--oo-bad)]">{e.error}</span>
          <Button size="sm" icon={RotateCcw} onClick={() => retry(e.id)}>
            Retry
          </Button>
        </div>
      ))}
    </section>
  );
}

/**
 * Nothing to review: a hairline ring with its check, and from it today's
 * sends as hollow ticks on a short time line (now on the left, each send at
 * its real slot), or the next send's day. Before any outreach exists it says
 * what lands here.
 */
function CaughtUp(): React.JSX.Element {
  const home = useOp<HomeView>('app.home', {}, ['*'], { name: 'app.home', keep: true });
  const d = home.data;
  const now = Date.now();
  const sends = (d?.today.scheduled ?? []).filter((x) => ms(x.at) >= now - 60000);
  const next = d?.steps.sent.next_at ?? null;
  const first = d?.first_run === true;
  const end = sends.length > 0 ? Math.max(ms(sends[sends.length - 1]?.at ?? ''), now + 3600000) : now + 3600000;
  const X = (t: number): number => 8 + ((t - now) / Math.max(1, end - now)) * 84;
  const line = first ? 'Emails your AI agent writes wait here for you to approve, edit or skip.' : sends.length > 0 ? `${plural(sends.length, 'email')} going out today` : next !== null ? `The next email goes ${when(next)}` : 'Emails your AI agent writes wait here for you.';
  return (
    <div data-oo-caught-up="" className="oo-in flex min-h-[44vh] flex-col items-center justify-center gap-5 px-2 py-10 text-center">
      <div className="flex w-full max-w-[560px] items-center gap-0">
        <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full border border-[var(--oo-ink)] text-[var(--oo-ink)]">
          <CheckCheck size={22} strokeWidth={1.5} />
        </span>
        <div className="relative h-14 min-w-0 flex-1" role="img" aria-label={line}>
          <span aria-hidden className="oo-draw-x absolute inset-x-0 top-1/2 h-px bg-[var(--oo-ink)] opacity-45" />
          {/* Now, then each send today at its slot (hollow), or the next send at the end. */}
          <span aria-hidden className="absolute top-1/2 size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--oo-ink)]" style={{ left: '8%' }} />
          <span className="oo-mono oo-num absolute top-[36px] -translate-x-1/2 text-[12px] text-[var(--oo-muted)]" style={{ left: '8%' }}>
            Now
          </span>
          {sends.slice(0, 24).map((x, i) => (
            <span key={i} title={`${time(x.at)} ${x.name}`} className="absolute top-1/2 h-4 w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-[2px] border border-[var(--oo-ink)] bg-[var(--oo-page)]" style={{ left: `${X(ms(x.at))}%` }} />
          ))}
          {sends.length > 0 && (
            <span className="oo-mono oo-num absolute top-[36px] -translate-x-1/2 whitespace-nowrap text-[12px] text-[var(--oo-muted)]" style={{ left: `${X(ms(sends[0]?.at ?? ''))}%` }}>
              {time(sends[0]?.at ?? '')}
            </span>
          )}
          {sends.length === 0 && next !== null && !first && (
            <>
              <span aria-hidden className="absolute top-1/2 h-4 w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-[2px] border border-[var(--oo-ink)] bg-[var(--oo-page)]" style={{ left: '92%' }} />
              <span className="oo-mono oo-num absolute top-[36px] -translate-x-1/2 whitespace-nowrap text-[12px] text-[var(--oo-muted)]" style={{ left: '88%' }}>
                {when(next)}
              </span>
            </>
          )}
          {(first || (sends.length === 0 && next === null)) && <span aria-hidden className="absolute right-0 top-1/2 size-[7px] -translate-y-1/2 rounded-full border border-[var(--oo-ink)] bg-[var(--oo-page)]" />}
        </div>
      </div>
      <div className="flex flex-col items-center gap-1">
        <h2 className="text-[15px] font-semibold leading-5">All caught up</h2>
      </div>
      <Button onClick={() => navigate(first ? '/new' : '/')}>{first ? 'Start your first outreach' : 'Home'}</Button>
    </div>
  );
}

export function ReviewPage({ query }: PageProps): React.JSX.Element {
  const shell = useShell();
  const outreach = query.get('outreach') ?? '';
  const live = useOp<ReviewList>('emails.list', outreach !== '' ? { status: 'review', outreach } : { status: 'review' }, READS, { name: VIEW, keep: true });
  const narrow = useNarrow();
  const [pos, setPos] = useState(0);
  const [dir, setDir] = useState<'next' | 'prev'>('next');
  const [done, setDone] = useState(0);
  const [editTick, setEditTick] = useState(0);
  const [askTick, setAskTick] = useState(0);
  const keys = useRef<Keys>({});
  // Parked cards (a redraft on its way) wait at the end; they come back in place when it lands.
  const cards = useMemo(() => {
    // The server's order: highest score first (QUALIFY.md Q2).
    const all = live.data?.cards ?? [];
    return [...all.filter((c) => !parked(c)), ...all.filter((c) => parked(c))];
  }, [live.data]);
  const at = Math.min(pos, Math.max(0, cards.length - 1));
  const card = cards[at];

  const move = useCallback(
    (d: 1 | -1) => {
      if (cards.length === 0) return;
      setDir(d === 1 ? 'next' : 'prev');
      setPos((p) => Math.max(0, Math.min(cards.length - 1, Math.min(p, cards.length - 1) + d)));
    },
    [cards.length],
  );
  const afterDone = useCallback(() => {
    setDir('next');
    setDone((n) => n + 1);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tg = e.target as HTMLElement;
      if (tg.closest('input, textarea, select, [contenteditable="true"]') !== null) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]') !== null) return;
      if (card === undefined) return;
      const k = e.key.toLowerCase();
      const run = (fn: (() => void) | undefined): void => {
        e.preventDefault();
        fn?.();
      };
      if (k === 'j' || e.key === 'ArrowRight') {
        e.preventDefault();
        move(1);
      } else if (k === 'k' || e.key === 'ArrowLeft') {
        e.preventDefault();
        move(-1);
      } else if (k === 'a') {
        run(keys.current.a);
      } else if (k === 'e') {
        e.preventDefault();
        if (!parked(card)) setEditTick((n) => n + 1);
      } else if (k === 'c') {
        e.preventDefault();
        if (!parked(card)) setAskTick((n) => n + 1);
      } else if (k === 's') {
        run(keys.current.s);
      } else if (k === 't') {
        run(keys.current.t);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, move]);

  const outreaches = (shell.outreaches ?? []).filter((o) => o.status !== 'archived');
  // Approve all: the chosen outreach, or the one outreach every person card belongs to.
  const people = cards.filter((c): c is ReviewPersonCard => c.type === 'person');
  const ids = [...new Set(people.map((c) => c.person.outreach))];
  const oneId = outreach !== '' ? outreach : ids.length === 1 ? (ids[0] ?? '') : '';
  const one = oneId !== '' ? { id: oneId, name: outreaches.find((o) => o.id === oneId)?.name ?? people[0]?.person.outreach_name ?? '' } : null;
  const ready = people.filter((c) => c.person.outreach === oneId && !parked(c));
  const inThis = ready.length;
  const total = cards.length + done;
  return (
    <>
      <PageHeader title="Review">
        {one !== null && inThis > 0 && (
          <Button
            icon={CheckCheck}
            onClick={() =>
              void confirmAsk(`Approve all ${num(inThis)} in ${one.name}?`, 'Approve all', 'primary').then((ok) => {
                if (!ok) return;
                const gone = new Set(ready.map((c) => c.id));
                void act([reshape(VIEW, (d) => ({ ...(d as ReviewList), cards: (d as ReviewList).cards.filter((c) => !gone.has(c.id)) }))], () => op<{ approved: number; skipped: number }>('emails.approve-all', { outreach: one.id }), READS).then((r) => {
                  if (r === null) return;
                  const skipped = r.skipped;
                  toast.success(`Approved ${num(r.approved)}.` + (skipped > 0 ? ` ${num(skipped)} ${skipped === 1 ? 'is' : 'are'} being rewritten.` : ''));
                });
              })
            }
          >
            {`Approve all (${num(inThis)})`}
          </Button>
        )}
      </PageHeader>
      <PageBody className="max-w-[1180px]">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {outreaches.length > 1 && (
          <Select value={outreach} onChange={(e) => (setPos(0), setQuery({ outreach: e.target.value === '' ? null : e.target.value }))} aria-label="Outreach" className="w-auto min-w-[220px] max-w-full">
            <option value="">All outreaches</option>
            {outreaches.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
          )}
          {card !== undefined && (
            <div className="ml-auto flex items-center gap-3">
              <span className="relative hidden h-1 w-40 overflow-hidden rounded-full bg-[var(--oo-sunk)] sm:block" role="progressbar" aria-valuenow={done} aria-valuemax={total} aria-label="Reviewed">
                <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--oo-ink)] transition-[width] duration-200 ease-out" style={{ width: `${total === 0 ? 0 : (done / total) * 100}%` }} />
              </span>
              <span className="oo-mono oo-num text-[12px] text-[var(--oo-muted)]">{`${at + 1} / ${cards.length}`}</span>
              <IconButton icon={ChevronLeft} label="Previous (K)" size={28} disabled={at === 0} onClick={() => move(-1)} />
              <IconButton icon={ChevronRight} label="Next (J)" size={28} disabled={at >= cards.length - 1} onClick={() => move(1)} />
            </div>
          )}
        </div>
        {live.data !== null && <Failed list={live.data.failed} />}
        {live.data === null ? (
          live.error !== null ? (
            <LoadError message={live.error} onRetry={live.reload} />
          ) : (
            <div className="oo-panel flex flex-col gap-4 p-6">
              <Skeleton className="w-48" />
              <Skeleton className="h-24 w-full" />
            </div>
          )
        ) : card === undefined ? (
          <CaughtUp />
        ) : (
          <div key={card.id + (parked(card) ? ':p' : '')} data-oo-card="" className={cn(narrow ? 'oo-fade' : dir === 'next' ? 'oo-slide-next' : 'oo-slide-prev')}>
            <Card c={card} onDone={afterDone} editTick={editTick} askTick={askTick} onAsked={() => setDir('next')} keys={keys} />
          </div>
        )}
      </PageBody>
    </>
  );
}
