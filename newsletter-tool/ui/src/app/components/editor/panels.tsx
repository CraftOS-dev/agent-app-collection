/**
 * The editor's dialogs and panels: preview (desktop or phone, as a chosen
 * subscriber), a test send, Review & send (who, checks, test, now or later,
 * the 10-second undo), asking the agent, and the writing help (subject ideas,
 * a first draft) when a model is connected.
 */
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Sparkle, CalendarClock, Check, CircleAlert, CircleCheck, ListChecks, Monitor, OctagonAlert, PenLine, RotateCcw, Send, Smartphone, TriangleAlert, Undo2, Users, WandSparkles } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { api, errMessage } from '../../lib/api.ts';
import { count, fromLocalInput, localInput, when, zoneLabel } from '../../lib/format.ts';
import { navigate } from '../../lib/router.ts';
import type { Block, Check as CheckT, Job, Settings } from '../../lib/types.ts';
import { Button, Dialog, Input, MenuItem, Notice, Popover, Segmented, Select, Sheet, Skeleton, Spinner, Textarea } from '../ui.tsx';

export type EnsureSaved = () => Promise<boolean>;

/* ---------------------------------------------------------------- preview */

interface Person {
  id: string;
  label: string;
}

function PersonPicker({ value, onChange }: { value: Person | null; onChange: (p: Person | null) => void }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Person[] | null>(null);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      api
        .subscribers({ search: q.trim() || undefined, status: 'subscribed', limit: 8 })
        .then((r) => setRows(r.subscribers.map((s) => ({ id: s.id, label: s.name ? `${s.name} · ${s.email}` : s.email }))))
        .catch(() => setRows([]));
    }, 200);
    return () => clearTimeout(t);
  }, [open, q]);
  return (
    <>
      <button ref={ref} type="button" onClick={() => setOpen((v) => !v)} className="nl-focus nl-field flex h-8 min-w-0 max-w-[260px] items-center gap-1.5 px-2.5 text-left text-[12.5px]">
        <Users size={13} aria-hidden className="shrink-0 text-[var(--nl-muted)]" />
        <span className="min-w-0 truncate">{value?.label ?? 'The first person in the audience'}</span>
      </button>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={300}>
        <div className="p-1">
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a subscriber" aria-label="Find a subscriber" className="h-7" />
        </div>
        <MenuItem
          selected={value === null}
          onClick={() => {
            onChange(null);
            setOpen(false);
          }}
        >
          The first person in the audience
        </MenuItem>
        {rows === null ? (
          <Skeleton rows={3} className="p-2" />
        ) : rows.length === 0 ? (
          <div className="px-2 py-3 text-center text-[12.5px] text-[var(--nl-muted)]">Nobody matches</div>
        ) : (
          rows.map((r) => (
            <MenuItem
              key={r.id}
              selected={value?.id === r.id}
              onClick={() => {
                onChange(r);
                setOpen(false);
              }}
            >
              {r.label}
            </MenuItem>
          ))
        )}
      </Popover>
    </>
  );
}

export function PreviewDialog({ open, onClose, issueId, ensureSaved, width }: { open: boolean; onClose: () => void; issueId: string; ensureSaved: EnsureSaved; width: number }): React.JSX.Element | null {
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [who, setWho] = useState<Person | null>(null);
  const [data, setData] = useState<{ subject: string; preheader: string; person: string; html: string } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let live = true;
    setData(null);
    setError('');
    void ensureSaved()
      .then(() => api.preview(issueId, who?.id))
      .then((r) => live && setData(r))
      .catch((err: unknown) => live && setError(errMessage(err)));
    return () => {
      live = false;
    };
  }, [open, who, issueId, ensureSaved]);
  const frameW = device === 'phone' ? 375 : Math.max(640, width + 40);
  return (
    <Dialog open={open} onClose={onClose} title="Preview" width={Math.max(760, width + 120)}>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<'desktop' | 'phone'>
          label="Device"
          value={device}
          onChange={setDevice}
          options={[
            { value: 'desktop', label: <><Monitor size={13} aria-hidden /> Desktop</> },
            { value: 'phone', label: <><Smartphone size={13} aria-hidden /> Phone</> },
          ]}
        />
        <span className="ml-auto text-[12px] text-[var(--nl-muted)]">Show as</span>
        <PersonPicker value={who} onChange={setWho} />
      </div>
      <div className="mt-3 rounded-[var(--nl-radius)] bg-[var(--nl-canvas)] p-3 max-sm:p-1.5">
        {data !== null && (
          <div className="mx-auto mb-2.5 flex flex-col gap-0.5 rounded-[var(--nl-radius-sm)] bg-[var(--nl-page)] px-3 py-2 shadow-[var(--nl-shadow)]" style={{ maxWidth: frameW }}>
            <div className="truncate text-[13.5px] font-semibold">{data.subject || 'No subject yet'}</div>
            <div className="truncate text-[12.5px] text-[var(--nl-muted)]">{data.preheader || ' '}</div>
            {data.person !== '' && <div className="truncate text-[11.5px] text-[var(--nl-faint)]">To {data.person}</div>}
          </div>
        )}
        {error !== '' ? (
          <Notice tone="red" icon={CircleAlert}>
            {error}
          </Notice>
        ) : data === null ? (
          <div className="mx-auto flex h-[60vh] items-center justify-center" style={{ maxWidth: frameW }}>
            <Spinner size={18} className="text-[var(--nl-muted)]" />
          </div>
        ) : (
          <iframe title="The email as it arrives" sandbox="" srcDoc={data.html} className="mx-auto block h-[62vh] rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)] bg-white transition-[width] duration-200" style={{ width: frameW, maxWidth: '100%' }} />
        )}
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------- test send */

export function TestSend({ issueId, settings, ensureSaved, onTested, autoFocus }: { issueId: string; settings: Settings | null; ensureSaved: EnsureSaved; onTested: (updated: string) => void; autoFocus?: boolean }): React.JSX.Element {
  const [to, setTo] = useState(settings?.sender_email ?? '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (to === '' && settings?.sender_email) setTo(settings.sender_email);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.sender_email]);
  const send = async (): Promise<void> => {
    setBusy(true);
    setResult(null);
    try {
      await ensureSaved();
      const r = (await api.testIssue(issueId, to.trim() ? [to.trim()] : undefined)) as { sent: { to: string; ok: boolean; error: string }[]; agent?: boolean; issue?: { updated: string } };
      if (r.issue?.updated) onTested(r.issue.updated);
      if (r.agent === true) setResult({ ok: true, text: 'Your agent was asked to send it' });
      else {
        const bad = r.sent.find((s) => !s.ok);
        setResult(bad ? { ok: false, text: bad.error } : { ok: true, text: `Sent to ${r.sent.map((s) => s.to).join(', ')}` });
      }
    } catch (err) {
      setResult({ ok: false, text: errMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div className="flex items-center gap-1.5">
        <Input autoFocus={autoFocus} type="email" aria-label="Send the test to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="you@example.com" />
        <Button type="submit" icon={Send} busy={busy} disabled={to.trim() === ''}>
          Send
        </Button>
      </div>
      {result !== null && (
        <div className={cn('flex items-start gap-1.5 text-[12.5px] leading-[18px]', result.ok ? 'text-[var(--nl-green)]' : 'text-[var(--nl-red)]')}>
          {result.ok ? <Check size={14} aria-hidden className="mt-0.5 shrink-0" /> : <CircleAlert size={14} aria-hidden className="mt-0.5 shrink-0" />}
          <span className="min-w-0 break-words">{result.text}</span>
        </div>
      )}
    </form>
  );
}

/* ----------------------------------------------------------- review & send */

const CHECK_LINK: Record<string, { href?: string; label: string }> = {
  no_channel: { href: '#/settings?tab=sending', label: 'Set up' },
  not_tested: { href: '#/settings?tab=sending', label: 'Test' },
  no_sender: { href: '#/settings?tab=sender', label: 'Add' },
  no_address: { href: '#/settings?tab=sender', label: 'Add' },
};

/** The next whole hour, as a wall-clock time in the newsletter's zone. */
function nextHour(): string {
  return localInput(new Date(Date.now() + 3600000)).replace(/:\d\d$/, ':00');
}

export function ReviewSheet({
  open,
  onClose,
  issueId,
  settings,
  status,
  scheduledAt,
  ensureSaved,
  onSelectBlock,
  onChangeAudience,
  onFocusSubject,
  onBase,
}: {
  open: boolean;
  onClose: () => void;
  issueId: string;
  settings: Settings | null;
  status: string;
  scheduledAt: string;
  ensureSaved: EnsureSaved;
  onSelectBlock: (id: string) => void;
  onChangeAudience: () => void;
  onFocusSubject: () => void;
  onBase: (updated: string) => void;
}): React.JSX.Element | null {
  const [checks, setChecks] = useState<{ list: CheckT[]; canSend: boolean } | null>(null);
  const [aud, setAud] = useState<{ text: string; count: number } | null>(null);
  const [later, setLater] = useState(false);
  const [at, setAt] = useState(() => nextHour());
  const [busy, setBusy] = useState<'' | 'send' | 'schedule' | 'unschedule'>('');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [error, setError] = useState('');
  const testRef = useRef<HTMLDivElement | null>(null);

  const load = async (): Promise<void> => {
    await ensureSaved();
    const [c, i] = await Promise.all([api.checks(issueId), api.issue(issueId)]);
    setChecks({ list: [...c.checks.filter((x) => x.level === 'block'), ...c.checks.filter((x) => x.level !== 'block')], canSend: c.can_send });
    setAud({ text: i.issue.audience_text, count: c.audience_count });
  };
  useEffect(() => {
    if (!open) return;
    setChecks(null);
    setError('');
    setLater(false);
    setAt(nextHour());
    void load().catch((err: unknown) => setError(errMessage(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, issueId]);

  // The 10-second undo window after Send now.
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      navigate('report', { id: issueId });
      return;
    }
    const t = setTimeout(() => setCountdown((n) => (n === null ? null : n - 1)), 1000);
    return () => clearTimeout(t);
  }, [countdown, issueId]);

  const sendNow = async (): Promise<void> => {
    setBusy('send');
    setError('');
    try {
      await ensureSaved();
      const r = await api.send(issueId);
      onBase(r.issue.updated);
      setCountdown(r.starts_in_seconds > 0 ? r.starts_in_seconds : 0);
    } catch {
      void load().catch(() => undefined);
    } finally {
      setBusy('');
    }
  };
  const undo = async (): Promise<void> => {
    setBusy('unschedule');
    try {
      const r = await api.unschedule(issueId);
      onBase(r.issue.updated);
      setCountdown(null);
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  const schedule = async (): Promise<void> => {
    const d = fromLocalInput(at);
    if (d === null) return;
    setBusy('schedule');
    try {
      await ensureSaved();
      const r = await api.schedule(issueId, d.toISOString());
      onBase(r.issue.updated);
      setLater(false);
    } catch {
      void load().catch(() => undefined);
    } finally {
      setBusy('');
    }
  };
  const unschedule = async (): Promise<void> => {
    setBusy('unschedule');
    try {
      const r = await api.unschedule(issueId);
      onBase(r.issue.updated);
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };

  const blocking = checks?.list.filter((c) => c.level === 'block').length ?? 0;
  const scheduled = status === 'scheduled' && countdown === null;
  const atDate = fromLocalInput(at);
  const atOk = atDate !== null && atDate.getTime() > Date.now() + 60000;

  return (
    <Sheet open={open} onClose={() => countdown === null && onClose()} title="Review & send" width={460}>
      <div className="flex flex-col gap-5">
        {countdown !== null && (
          <Notice
            tone="accent"
            icon={Send}
            action={
              <Button size="sm" icon={Undo2} busy={busy === 'unschedule'} onClick={() => void undo()}>
                Undo
              </Button>
            }
          >
            <span className="nl-num font-semibold">Sending in {countdown} s</span>
          </Notice>
        )}
        <section className="flex flex-col gap-2">
          <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">To</h3>
          {aud === null ? (
            <Skeleton rows={1} />
          ) : (
            <div className="flex items-center gap-2.5 rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)] px-3 py-2.5">
              <Users size={15} aria-hidden className="shrink-0 text-[var(--nl-muted)]" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{aud.text}</div>
                <div className="nl-num text-[12px] text-[var(--nl-muted)]">{count(aud.count, 'person', 'people')}</div>
              </div>
              {countdown === null && (
                <button type="button" onClick={onChangeAudience} className="nl-focus shrink-0 text-[12.5px] font-medium text-[var(--nl-ink-2)] underline-offset-2 hover:text-[var(--nl-ink)] hover:underline">
                  Change
                </button>
              )}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <h3 className="flex-1 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">Checks</h3>
            {checks !== null && (
              <button type="button" aria-label="Check again" title="Check again" onClick={() => void load().catch((err: unknown) => setError(errMessage(err)))} className="nl-focus flex size-6 items-center justify-center rounded-[5px] text-[var(--nl-muted)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)]">
                <RotateCcw size={13} aria-hidden />
              </button>
            )}
          </div>
          {error !== '' && (
            <Notice tone="red" icon={CircleAlert}>
              {error}
            </Notice>
          )}
          {checks === null ? (
            <Skeleton rows={3} />
          ) : checks.list.length === 0 ? (
            <div className="flex items-center gap-2 rounded-[var(--nl-radius-sm)] bg-[var(--nl-green-soft)] px-3 py-2 text-[13px] text-[var(--nl-green)]">
              <CircleCheck size={15} aria-hidden /> Ready to send
            </div>
          ) : (
            <ul className="flex flex-col">
              {checks.list.map((c, i) => {
                const blockOn = c.block !== '';
                const link = CHECK_LINK[c.code];
                const act = blockOn
                  ? () => onSelectBlock(c.block)
                  : c.code === 'no_subject'
                    ? onFocusSubject
                    : c.code === 'no_audience'
                      ? onChangeAudience
                      : c.code === 'no_test' || c.code === 'test_old'
                        ? () => testRef.current?.querySelector('input')?.focus()
                        : undefined;
                const inner = (
                  <>
                    {c.level === 'block' ? <OctagonAlert size={14} aria-hidden className="mt-[3px] shrink-0 text-[var(--nl-red)]" /> : <TriangleAlert size={14} aria-hidden className="mt-[3px] shrink-0 text-[var(--nl-amber)]" />}
                    <span className={cn('min-w-0 flex-1 text-[13px] leading-5', c.level === 'block' ? 'text-[var(--nl-ink)]' : 'text-[var(--nl-ink-2)]')}>{c.text}</span>
                    {link?.href !== undefined && <span className="shrink-0 text-[12px] font-medium text-[var(--nl-ink-2)] underline">{link.label}</span>}
                  </>
                );
                const cls = 'nl-focus flex w-full items-start gap-2 rounded-[var(--nl-radius-sm)] px-2 py-1.5 text-left';
                return (
                  <li key={i}>
                    {link?.href !== undefined ? (
                      <a href={link.href} className={cn(cls, 'nl-row')}>
                        {inner}
                      </a>
                    ) : act !== undefined ? (
                      <button type="button" onClick={act} className={cn(cls, 'nl-row')}>
                        {inner}
                      </button>
                    ) : (
                      <div className={cls}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section ref={testRef} className="flex flex-col gap-2">
          <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">Send a test</h3>
          <TestSend issueId={issueId} settings={settings} ensureSaved={ensureSaved} onTested={(u) => { onBase(u); void load().catch(() => undefined); }} />
        </section>

        {countdown === null && (
          <section className="flex flex-col gap-2.5 border-t border-[var(--nl-hair)] pt-4">
            <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">When</h3>
            {scheduled ? (
              <div className="flex items-center gap-2.5 rounded-[var(--nl-radius-sm)] bg-[var(--nl-sunken)] px-3 py-2.5">
                <CalendarClock size={15} aria-hidden className="shrink-0 text-[var(--nl-ink-2)]" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium">{when(scheduledAt)}</div>
                  <div className="text-[12px] text-[var(--nl-muted)]">{zoneLabel()}</div>
                </div>
                <Button size="sm" busy={busy === 'unschedule'} onClick={() => void unschedule()}>
                  Unschedule
                </Button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant={later ? 'default' : 'primary'} icon={Send} busy={busy === 'send'} disabled={checks === null || blocking > 0 || busy !== ''} onClick={() => void sendNow()}>
                    Send now
                  </Button>
                  <Button icon={CalendarClock} disabled={checks === null || blocking > 0} onClick={() => setLater((v) => !v)} aria-expanded={later}>
                    Schedule
                  </Button>
                  {blocking > 0 && <span className="text-[12px] text-[var(--nl-red)]">{count(blocking, 'problem')} to fix first</span>}
                </div>
                {later && (
                  <div className="flex flex-col gap-1.5 rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)] p-3">
                    <label className="flex flex-col gap-1.5">
                      <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Send on</span>
                      <input type="datetime-local" value={at} min={localInput(new Date(Date.now() + 120000))} onChange={(e) => setAt(e.target.value)} className="nl-field h-8 px-2.5 text-[13px]" />
                    </label>
                    <div className="flex items-center gap-2">
                      <span className={cn('min-w-0 flex-1 truncate text-[12px]', atOk ? 'text-[var(--nl-muted)]' : 'text-[var(--nl-red)]')}>{atOk ? zoneLabel() : 'Pick a time from now on'}</span>
                      <Button variant="primary" size="sm" busy={busy === 'schedule'} disabled={!atOk} onClick={() => void schedule()}>
                        Schedule
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </Sheet>
  );
}

/* ---------------------------------------------------------------- the agent */

export function latestJob(jobs: Job[]): Job | null {
  const mine = jobs.filter((j) => j.kind === 'draft' || j.kind === 'review').sort((a, b) => (a.asked_at < b.asked_at ? 1 : -1));
  const j = mine[0];
  if (j === undefined || j.status === 'cancelled') return null;
  // A finished job stays in the bar for two days.
  if ((j.status === 'done' || j.status === 'failed') && j.finished_at !== '' && Date.now() - new Date(j.finished_at).getTime() > 2 * 86400000) return null;
  return j;
}

export function JobChip({ job, onRetry }: { job: Job; onRetry: (j: Job) => void }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const what = job.kind === 'draft' ? 'Draft' : 'Review';
  const retry = job.stale || job.status === 'failed' || job.status === 'not_sent';
  const cls = 'nl-focus inline-flex h-7 max-w-[200px] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-colors';
  if (retry) {
    return (
      <button type="button" title={job.note || (job.stale ? 'Not picked up in a day' : '')} onClick={() => onRetry(job)} className={cn(cls, 'bg-[var(--nl-red-soft)] text-[var(--nl-red)] hover:brightness-95')}>
        <RotateCcw size={12} aria-hidden />
        <span className="truncate">{what}: Retry</span>
      </button>
    );
  }
  if (job.status === 'done') {
    return (
      <>
        <button ref={ref} type="button" onClick={() => setOpen((v) => !v)} className={cn(cls, 'bg-[var(--nl-green-soft)] text-[var(--nl-green)] hover:brightness-95')}>
          <Check size={12} strokeWidth={2.5} aria-hidden />
          <span className="truncate">{what}: Done</span>
        </button>
        <Popover anchor={ref} open={open} onClose={() => setOpen(false)} align="end" width={320} className="p-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">
            <Sparkle size={13} aria-hidden /> Your agent
          </div>
          <p className="whitespace-pre-wrap text-[13px] leading-5">{job.note || 'Done.'}</p>
        </Popover>
      </>
    );
  }
  return (
    <span title={job.label} className={cn(cls, job.status === 'working' ? 'bg-[var(--nl-accent-soft)] text-[var(--nl-accent-text)]' : 'bg-[var(--nl-sunken)] text-[var(--nl-ink-2)]')}>
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full bg-current', job.status === 'working' && 'nl-pulse')} />
      <span className="truncate">
        {what}: {job.status === 'working' ? 'Working' : 'Asked'}
      </span>
    </span>
  );
}

export function AgentMenu({ anchor, open, onClose, onWrite, onReview, connected = true }: { anchor: RefObject<HTMLElement | null>; open: boolean; onClose: () => void; onWrite: () => void; onReview: () => void; connected?: boolean }): React.JSX.Element {
  return (
    <Popover anchor={anchor} open={open} onClose={onClose} align="end" width={220}>
      {!connected && (
        <div className="flex items-center gap-2 px-2.5 pb-1.5 pt-1 text-[12px] text-[var(--nl-muted)]">
          <span aria-hidden className="size-1.5 rounded-full bg-[var(--nl-faint)]" />
          Not connected yet
        </div>
      )}
      <MenuItem
        icon={PenLine}
        onClick={() => {
          onClose();
          onWrite();
        }}
      >
        Write this issue
      </MenuItem>
      <MenuItem
        icon={ListChecks}
        onClick={() => {
          onClose();
          onReview();
        }}
      >
        Review this issue
      </MenuItem>
    </Popover>
  );
}

export function BriefDialog({ open, onClose, onAsk }: { open: boolean; onClose: () => void; onAsk: (brief: string) => Promise<void> }): React.JSX.Element | null {
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setBusy(false);
  }, [open]);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Ask your agent to write this issue"
      width={520}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            icon={Sparkle}
            busy={busy}
            disabled={brief.trim().length < 3}
            onClick={() => {
              setBusy(true);
              void onAsk(brief.trim()).finally(() => setBusy(false));
            }}
          >
            Ask
          </Button>
        </>
      }
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">What it is about</span>
        <Textarea autoFocus value={brief} minRows={5} onChange={(e) => setBrief(e.target.value)} />
      </label>
    </Dialog>
  );
}

/* ----------------------------------------------------------- writing help */

export function IdeasPopover({ anchor, open, onClose, issueId, ensureSaved, onSubject, onPreheader }: { anchor: RefObject<HTMLElement | null>; open: boolean; onClose: () => void; issueId: string; ensureSaved: EnsureSaved; onSubject: (s: string) => void; onPreheader: (s: string) => void }): React.JSX.Element {
  const [data, setData] = useState<{ subjects: string[]; preheaders: string[] } | null>(null);
  const [error, setError] = useState('');
  const run = (): void => {
    setData(null);
    setError('');
    void ensureSaved()
      .then(() => api.aiSubjects(issueId))
      .then(setData)
      .catch((err: unknown) => setError(errMessage(err)));
  };
  useEffect(() => {
    if (open) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const item = 'nl-focus w-full rounded-[var(--nl-radius-sm)] px-2 py-1.5 text-left text-[13px] leading-[18px] hover:bg-[var(--nl-main-hover)]';
  return (
    <Popover anchor={anchor} open={open} onClose={onClose} align="end" width={360} className="p-1.5">
      {error !== '' ? (
        <div className="flex flex-col items-start gap-2 p-2">
          <span className="text-[12.5px] text-[var(--nl-red)]">{error}</span>
          <Button size="sm" icon={RotateCcw} onClick={run}>
            Try again
          </Button>
        </div>
      ) : data === null ? (
        <div className="flex items-center gap-2 px-2 py-4 text-[12.5px] text-[var(--nl-muted)]">
          <Spinner /> Reading the issue for subject lines
        </div>
      ) : (
        <>
          <div className="px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--nl-muted)]">Subject lines</div>
          {data.subjects.map((s, i) => (
            <button key={`s${i}`} type="button" className={item} onClick={() => onSubject(s)}>
              {s}
            </button>
          ))}
          {data.preheaders.length > 0 && (
            <>
              <div className="mt-1 border-t border-[var(--nl-hair)] px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--nl-muted)]">Preview text</div>
              {data.preheaders.map((s, i) => (
                <button key={`p${i}`} type="button" className={cn(item, 'text-[var(--nl-ink-2)]')} onClick={() => onPreheader(s)}>
                  {s}
                </button>
              ))}
            </>
          )}
        </>
      )}
    </Popover>
  );
}

export function DraftDialog({ open, onClose, onDraft }: { open: boolean; onClose: () => void; onDraft: (r: { subject: string; preheader: string; blocks: Block[] }) => void }): React.JSX.Element | null {
  const [brief, setBrief] = useState('');
  const [tone, setTone] = useState('friendly and plain');
  const [length, setLength] = useState<'short' | 'medium' | 'long'>('medium');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = (): void => {
    setBusy(true);
    setError('');
    api
      .aiDraft({ brief: brief.trim(), tone, length })
      .then((r) => {
        onDraft(r);
        onClose();
      })
      .catch((err: unknown) => setError(errMessage(err)))
      .finally(() => setBusy(false));
  };
  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      title="Draft with AI"
      width={540}
      footer={
        <>
          {busy && (
            <span className="mr-auto flex items-center gap-2 text-[12.5px] text-[var(--nl-muted)]">
              <Spinner /> Writing a first draft
            </span>
          )}
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon={WandSparkles} busy={busy} disabled={brief.trim().length < 10} onClick={run}>
            Write draft
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">What it is about</span>
          <Textarea autoFocus value={brief} minRows={5} disabled={busy} onChange={(e) => setBrief(e.target.value)} placeholder="The news, the links, what readers should do" />
        </label>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Tone</span>
            <Select value={tone} disabled={busy} onChange={(e) => setTone(e.target.value)}>
              <option value="friendly and plain">Friendly</option>
              <option value="plain and direct">Plain</option>
              <option value="professional">Professional</option>
              <option value="playful">Playful</option>
            </Select>
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Length</span>
            <Segmented<'short' | 'medium' | 'long'>
              label="Length"
              value={length}
              onChange={setLength}
              options={[
                { value: 'short', label: 'Short' },
                { value: 'medium', label: 'Medium' },
                { value: 'long', label: 'Long' },
              ]}
            />
          </div>
        </div>
        {error !== '' && (
          <Notice tone="red" icon={CircleAlert}>
            {error}
          </Notice>
        )}
      </div>
    </Dialog>
  );
}

