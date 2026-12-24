/**
 * Issues: drafts, scheduled, sending and sent, as a list or on a calendar,
 * and the templates they start from. A row opens the editor (drafts,
 * scheduled) or the report (sending, sent).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, Copy, FilePen, FileText, LayoutTemplate, List, MoreHorizontal, OctagonAlert, Pause, PenLine, Plus, RotateCcw, Search, Send, Trash2, TriangleAlert, Undo2, Users } from 'lucide-react';
import { cn, toast } from '../../kit/index.ts';
import { EmailThumb } from '../components/EmailThumb.tsx';
import { MenuButton } from '../components/Sidebar.tsx';
import { Bar, Button, Chip, Dialog, Empty, IconButton, Input, MenuItem, MenuSep, Notice, PageHeader, Popover, Segmented, Skeleton, Tabs, useConfirm } from '../components/ui.tsx';
import { api, errData, errMessage } from '../lib/api.ts';
import { ago, clockOf, count, day, dayKey, fromLocalInput, localInput, num, pct, until, when, zonedTime, zoneLabel } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { navigate, setQuery, useRoute } from '../lib/router.ts';
import { subjectOf } from '../lib/text.ts';
import type { Check, IssueSummary, Template } from '../lib/types.ts';

type Tab = 'drafts' | 'scheduled' | 'sending' | 'sent' | 'templates';

function openIssue(i: IssueSummary): void {
  if (i.status === 'draft' || i.status === 'scheduled') navigate('issue', { id: i.id });
  else navigate('report', { id: i.id });
}

function RowMenu({ issue, reload }: { issue: IssueSummary; reload: () => void }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmEl, confirm] = useConfirm();
  const run = (fn: () => Promise<unknown>, done?: string): void => {
    setOpen(false);
    fn()
      .then(() => {
        if (done) toast.success(done);
        reload();
      })
      .catch(() => undefined);
  };
  return (
    <>
      <IconButton ref={ref} icon={MoreHorizontal} label="More" onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }} />
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} align="end" width={210}>
        {issue.status === 'scheduled' && <MenuItem icon={Undo2} onClick={() => run(() => api.unschedule(issue.id), 'Back to drafts')}>Unschedule</MenuItem>}
        <MenuItem
          icon={Copy}
          onClick={() => {
            setOpen(false);
            api
              .duplicateIssue(issue.id)
              .then((r) => navigate('issue', { id: r.issue.id }))
              .catch(() => undefined);
          }}
        >
          {issue.status === 'sent' || issue.status === 'stopped' ? 'Copy as new issue' : 'Duplicate'}
        </MenuItem>
        <MenuItem
          icon={LayoutTemplate}
          onClick={() => {
            setOpen(false);
            api
              .createTemplate({ from_issue: issue.id })
              .then((r) => {
                toast.success(`Saved as the template "${r.template.name}"`);
              })
              .catch(() => undefined);
          }}
        >
          Save as template
        </MenuItem>
        {issue.status !== 'sending' && (
          <>
            <MenuSep />
            <MenuItem
              icon={Trash2}
              danger
              onClick={() => {
                setOpen(false);
                void confirm(issue.status === 'sent' || issue.status === 'stopped' ? 'Its report and the list of who got it go too. The emails already sent stay in people’s inboxes.' : 'This draft will be gone.', `Delete "${subjectOf(issue.subject)}"?`).then((ok) => ok && run(() => api.deleteIssue(issue.id), 'Issue deleted'));
              }}
            >
              Delete
            </MenuItem>
          </>
        )}
      </Popover>
      {confirmEl}
    </>
  );
}

function SendingRow({ i, reload }: { i: IssueSummary; reload: () => void }): React.JSX.Element {
  const p = i.progress ?? { queued: 0, sent: 0, failed: 0, total: i.recipients };
  const done = p.sent + p.failed;
  return (
    <div role="button" tabIndex={0} onClick={() => openIssue(i)} onKeyDown={(e) => e.key === 'Enter' && openIssue(i)} className="nl-row grid cursor-pointer grid-cols-[minmax(0,1fr)_minmax(160px,280px)_auto] items-center gap-4 px-4 py-3 max-md:grid-cols-1 max-md:gap-2">
      <div className="min-w-0">
        <div className="truncate text-[13.5px] font-medium">{subjectOf(i.subject)}</div>
        <div className={cn('truncate text-[12px]', i.status === 'paused' ? 'text-[var(--nl-amber)]' : 'text-[var(--nl-muted)]')}>{i.status === 'paused' ? `Paused${i.error ? `: ${i.error}` : ''}` : i.wait_until ? `Waiting, continues ${until(i.wait_until)}` : i.audience_text}</div>
      </div>
      <div className="flex flex-col gap-1">
        <Bar value={done} total={p.total} moving={i.status === 'sending'} />
        <span className="nl-num text-[12px] text-[var(--nl-ink-2)]">
          {num(done)} of {count(p.total, 'email')} sent
        </span>
      </div>
      <div onClick={(e) => e.stopPropagation()}>
        {i.status === 'sending' ? (
          <Button size="sm" icon={Pause} onClick={() => api.pause(i.id).then(reload).catch(() => undefined)}>
            Pause
          </Button>
        ) : (
          <Button size="sm" variant="primary" icon={Send} onClick={() => api.resume(i.id).then(reload).catch(() => undefined)}>
            Resume
          </Button>
        )}
      </div>
    </div>
  );
}

type SortKey = 'sent' | 'delivered' | 'opened' | 'clicked' | 'unsubscribed';
const SORT_VALUE: Record<SortKey, (i: IssueSummary) => number> = {
  sent: (i) => Date.parse(i.sent_at || i.started_at) || 0,
  delivered: (i) => i.sent,
  opened: (i) => i.open_rate ?? -1,
  clicked: (i) => i.click_rate ?? -1,
  unsubscribed: (i) => i.unsubscribed,
};

function SortHead({ k, label, sort, onSort, right = true }: { k: SortKey; label: string; sort: { key: SortKey; desc: boolean }; onSort: (k: SortKey) => void; right?: boolean }): React.JSX.Element {
  const on = sort.key === k;
  const Icon = on && !sort.desc ? ArrowUp : ArrowDown;
  return (
    <button type="button" onClick={() => onSort(k)} aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : 'none'} className={cn('nl-focus inline-flex items-center gap-1 uppercase tracking-[0.05em] hover:text-[var(--nl-ink)]', right && 'justify-self-end', on && 'text-[var(--nl-ink)]')}>
      {right && <Icon size={11} aria-hidden className={on ? '' : 'opacity-0'} />}
      {label}
      {!right && <Icon size={11} aria-hidden className={on ? '' : 'opacity-0'} />}
    </button>
  );
}

function IssueTable({ tab, issues: given, reload }: { tab: Tab; issues: IssueSummary[]; reload: () => void }): React.JSX.Element {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'sent', desc: true });
  const onSort = (k: SortKey): void => setSort((v) => (v.key === k ? { key: k, desc: !v.desc } : { key: k, desc: true }));
  const issues = useMemo(() => (tab === 'sent' ? [...given].sort((x, y) => (SORT_VALUE[sort.key](x) - SORT_VALUE[sort.key](y)) * (sort.desc ? -1 : 1)) : given), [given, tab, sort]);
  const counting = issues.some((i) => i.opened > 0 || i.clicked > 0);
  if (tab === 'sending') {
    return (
      <div className="nl-panel divide-y divide-[var(--nl-hair)] overflow-hidden">
        {issues.map((i) => (
          <SendingRow key={i.id} i={i} reload={reload} />
        ))}
      </div>
    );
  }
  const cols = tab === 'sent' ? (counting ? 'grid-cols-[minmax(0,1fr)_110px_110px_90px_90px_110px_36px]' : 'grid-cols-[minmax(0,1fr)_110px_110px_110px_36px]') : 'grid-cols-[minmax(0,1fr)_minmax(120px,200px)_150px_36px]';
  return (
    <div className="nl-panel overflow-hidden">
      <div className={cn('grid items-center gap-4 border-b border-[var(--nl-hair)] px-4 py-2 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--nl-muted)] max-md:hidden', cols)}>
        <span>Subject</span>
        {tab === 'sent' ? (
          <>
            <SortHead k="sent" label="Sent" sort={sort} onSort={onSort} right={false} />
            <SortHead k="delivered" label="Delivered" sort={sort} onSort={onSort} />
            {counting && <SortHead k="opened" label="Opened" sort={sort} onSort={onSort} />}
            {counting && <SortHead k="clicked" label="Clicked" sort={sort} onSort={onSort} />}
            <SortHead k="unsubscribed" label="Unsubscribed" sort={sort} onSort={onSort} />
          </>
        ) : (
          <>
            <span>To</span>
            <span>{tab === 'scheduled' ? 'Sends' : 'Edited'}</span>
          </>
        )}
        <span />
      </div>
      <ul>
        {issues.map((i) => (
          <li key={i.id} className="border-b border-[var(--nl-hair)] last:border-b-0">
            <div role="button" tabIndex={0} onClick={() => openIssue(i)} onKeyDown={(e) => e.key === 'Enter' && openIssue(i)} className={cn('nl-row grid cursor-pointer items-center gap-4 px-4 py-2.5 max-md:grid-cols-[minmax(0,1fr)_36px] max-md:gap-x-2 max-md:gap-y-0.5', cols)}>
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-[13.5px] font-medium">{subjectOf(i.subject)}</span>
                {i.legacy && <Chip title="Sent with version 1, which recorded the list and emailed nobody">Recorded only</Chip>}
                {i.status === 'stopped' && <Chip tone="amber">Stopped</Chip>}
                {i.by === 'agent' && i.status === 'draft' && <Chip tone="accent">By your agent</Chip>}
                {i.error !== '' && i.status === 'draft' && <Chip tone="red" title={i.error}>Not sent</Chip>}
              </div>
              {tab === 'sent' ? (
                <>
                  <span className="text-[12.5px] text-[var(--nl-ink-2)] max-md:hidden">{day(i.sent_at || i.started_at)}</span>
                  <span className="nl-num text-right text-[12.5px] text-[var(--nl-ink-2)] max-md:hidden">{i.legacy ? '—' : count(i.sent, 'email')}</span>
                  {counting && <span className="nl-num text-right text-[12.5px] text-[var(--nl-ink-2)] max-md:hidden">{i.legacy ? '—' : pct(i.open_rate)}</span>}
                  {counting && <span className="nl-num text-right text-[12.5px] text-[var(--nl-ink-2)] max-md:hidden">{i.legacy ? '—' : pct(i.click_rate)}</span>}
                  <span className="nl-num text-right text-[12.5px] text-[var(--nl-ink-2)] max-md:hidden">{i.legacy ? '—' : count(i.unsubscribed, 'person', 'people')}</span>
                </>
              ) : (
                <>
                  <span className="truncate text-[12.5px] text-[var(--nl-ink-2)] max-md:hidden">{i.audience_text}</span>
                  <span className="truncate text-[12.5px] text-[var(--nl-ink-2)] max-md:hidden" title={tab === 'scheduled' ? when(i.scheduled_at) : when(i.updated)}>
                    {tab === 'scheduled' ? until(i.scheduled_at) : ago(i.updated)}
                  </span>
                </>
              )}
              <div onClick={(e) => e.stopPropagation()} className="flex justify-end max-md:row-span-2">
                <RowMenu issue={i} reload={reload} />
              </div>
              <span className="truncate text-[12px] text-[var(--nl-muted)] md:hidden">{tab === 'sent' ? `${day(i.sent_at || i.started_at)} · ${count(i.sent, 'email')}${counting ? ` · clicked ${pct(i.click_rate)}` : ''}` : tab === 'scheduled' ? `Sends ${until(i.scheduled_at)} · ${i.audience_text}` : `Edited ${ago(i.updated)}`}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------- calendar */

type CalNote = { kind: 'moved' | 'refused' | 'scheduled'; id: string; text: string; undo?: string };

/** "Seed swap recap: 3 problems to fix first" (the issue says which). */
function refusal(i: IssueSummary, err: unknown): string {
  const n = errData<{ checks?: unknown[] }>(err)?.checks?.length ?? 0;
  return n > 0 ? `${subjectOf(i.subject)}: ${count(n, 'problem')} to fix first` : errMessage(err);
}

/** Schedule a draft dropped on a day: when (in the newsletter's zone), to whom, and what its checks say. */
function ScheduleDialog({ pending, onClose, onDone }: { pending: { issue: IssueSummary; at: string } | null; onClose: () => void; onDone: (text: string) => void }): React.JSX.Element | null {
  const [at, setAt] = useState('');
  const [checks, setChecks] = useState<{ list: Check[]; people: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const id = pending?.issue.id ?? '';
  useEffect(() => {
    if (pending === null) return;
    setAt(pending.at);
    setChecks(null);
    setError('');
    api
      .checks(pending.issue.id)
      .then((c) => setChecks({ list: c.checks, people: c.audience_count }))
      .catch((e: unknown) => setError(errMessage(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (pending === null) return null;
  const when_ = fromLocalInput(at);
  const timeOk = when_ !== null && when_.getTime() > Date.now() + 60000;
  const blocks = checks?.list.filter((c) => c.level === 'block') ?? [];
  const warns = checks?.list.filter((c) => c.level !== 'block') ?? [];
  const go = (): void => {
    if (when_ === null) return;
    setBusy(true);
    api
      .schedule(id, when_.toISOString(), true)
      .then(() => onDone(`${subjectOf(pending.issue.subject)} sends ${when(when_)}`))
      .catch((e: unknown) => setError(errMessage(e)))
      .finally(() => setBusy(false));
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Schedule “${subjectOf(pending.issue.subject)}”`}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          {blocks.length > 0 ? (
            <Button variant="primary" onClick={() => navigate('issue', { id })}>
              Open the issue
            </Button>
          ) : (
            <Button variant="primary" icon={CalendarDays} busy={busy} disabled={checks === null || !timeOk} onClick={go}>
              Schedule
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Send on</span>
          <input type="datetime-local" value={at} min={localInput(new Date(Date.now() + 120000))} onChange={(e) => setAt(e.target.value)} className="nl-field h-8 px-2.5 text-[13px]" />
          <span className={cn('text-[12px]', timeOk ? 'text-[var(--nl-muted)]' : 'text-[var(--nl-red)]')}>{timeOk ? zoneLabel() : 'Pick a time from now on'}</span>
        </label>
        <div className="flex items-center gap-2 text-[13px]">
          <Users size={14} aria-hidden className="text-[var(--nl-muted)]" />
          <span className="font-medium">{pending.issue.audience_text}</span>
          {checks !== null && <span className="nl-num text-[var(--nl-muted)]">· {count(checks.people, 'person', 'people')}</span>}
        </div>
        {checks === null ? (
          error === '' ? <Skeleton rows={2} /> : null
        ) : blocks.length > 0 || warns.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {[...blocks, ...warns].slice(0, 5).map((c, k) => (
              <li key={k} className="flex items-start gap-2 text-[12.5px] leading-5">
                {c.level === 'block' ? <OctagonAlert size={13} aria-hidden className="mt-[3px] shrink-0 text-[var(--nl-red)]" /> : <TriangleAlert size={13} aria-hidden className="mt-[3px] shrink-0 text-[var(--nl-amber)]" />}
                <span className={c.level === 'block' ? 'text-[var(--nl-ink)]' : 'text-[var(--nl-ink-2)]'}>{c.text}</span>
              </li>
            ))}
            {blocks.length + warns.length > 5 && <li className="text-[12px] text-[var(--nl-muted)]">{count(blocks.length + warns.length - 5, 'more check')}</li>}
          </ul>
        ) : (
          <div className="flex items-center gap-2 text-[12.5px] text-[var(--nl-green)]">
            <CircleCheck size={13} aria-hidden /> Ready to send
          </div>
        )}
        {error !== '' && <div className="text-[12.5px] text-[var(--nl-red)]">{error}</div>}
      </div>
    </Dialog>
  );
}

function Calendar({ issues, reload }: { issues: IssueSummary[]; reload: () => void }): React.JSX.Element {
  // Calendar days are plain dates in the newsletter's time zone.
  const todayKey = dayKey(new Date());
  const [ym, setYm] = useState(() => ({ y: Number(todayKey.slice(0, 4)), m: Number(todayKey.slice(5, 7)) }));
  const [dragId, setDragId] = useState('');
  const [over, setOver] = useState('');
  const [moving, setMoving] = useState('');
  const [pending, setPending] = useState<{ issue: IssueSummary; at: string } | null>(null);
  const [note, setNote] = useState<CalNote | null>(null);
  useEffect(() => {
    if (note === null) return;
    const t = setTimeout(() => setNote(null), 10000);
    return () => clearTimeout(t);
  }, [note]);
  const z = (n: number): string => String(n).padStart(2, '0');
  const startDay = (new Date(Date.UTC(ym.y, ym.m - 1, 1)).getUTCDay() + 6) % 7; // weeks start on Monday
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(Date.UTC(ym.y, ym.m - 1, 1 - startDay + i));
    return { key: `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}`, y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  });
  const dated = issues.filter((i) => i.status !== 'draft');
  const drafts = issues.filter((i) => i.status === 'draft');
  const byDay = useMemo(() => {
    const m = new Map<string, IssueSummary[]>();
    for (const i of dated) {
      const t = i.status === 'scheduled' ? i.scheduled_at : i.sent_at || i.started_at;
      if (!t) continue;
      const k = dayKey(t);
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    return m;
  }, [dated]);
  const label = new Date(Date.UTC(ym.y, ym.m - 1, 15)).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'short' }));
  const shift = (n: number): void => setYm((v) => ({ y: v.y + Math.floor((v.m - 1 + n) / 12), m: ((((v.m - 1 + n) % 12) + 12) % 12) + 1 }));
  const dragged = issues.find((i) => i.id === dragId);

  /** Drop an issue on a day: a scheduled one keeps its time; a draft goes out at 9 AM (or the next hour today). */
  const drop = async (day: { y: number; m: number; d: number; key: string }): Promise<void> => {
    const i = dragged;
    setOver('');
    setDragId('');
    if (i === undefined || day.key < todayKey) return;
    const keep = i.status === 'scheduled' && i.scheduled_at !== '' ? clockOf(i.scheduled_at) : { h: 9, mi: 0 };
    let at = zonedTime(day.y, day.m, day.d, keep.h, keep.mi);
    if (at.getTime() < Date.now() + 120000) {
      const next = clockOf(new Date(Date.now() + 3600000));
      at = zonedTime(day.y, day.m, day.d, next.h, 0);
      if (at.getTime() < Date.now() + 120000) return;
    }
    // A draft is scheduled only after a look at when, to whom and its checks.
    if (i.status === 'draft') {
      setPending({ issue: i, at: localInput(at) });
      return;
    }
    if (i.scheduled_at !== '' && Math.abs(Date.parse(i.scheduled_at) - at.getTime()) < 60000) return;
    const before = i.scheduled_at;
    setMoving(i.id);
    try {
      await api.schedule(i.id, at.toISOString(), true);
      setNote({ kind: 'moved', id: i.id, text: `${subjectOf(i.subject)} now sends ${when(at)}`, undo: before });
    } catch (err) {
      setNote({ kind: 'refused', id: i.id, text: refusal(i, err) });
    } finally {
      setMoving('');
      reload();
    }
  };
  const undo = async (n: CalNote): Promise<void> => {
    setNote(null);
    if (n.undo === undefined) return;
    await api.schedule(n.id, n.undo, true).catch(() => undefined);
    reload();
  };

  const chip = (i: IssueSummary, small = false): React.JSX.Element => {
    const canMove = i.status === 'scheduled' || i.status === 'draft';
    return (
      <button
        key={i.id}
        type="button"
        draggable={canMove}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', i.id);
          setDragId(i.id);
        }}
        onDragEnd={() => {
          setDragId('');
          setOver('');
        }}
        onClick={() => openIssue(i)}
        title={`${subjectOf(i.subject)} · ${i.status === 'scheduled' ? `sends ${when(i.scheduled_at)}` : i.status === 'draft' ? 'draft: drag it onto a day to schedule it' : `sent ${when(i.sent_at || i.started_at)}`}`}
        className={cn(
          'nl-focus flex items-center gap-1 truncate rounded-[4px] border px-1.5 py-0.5 text-left text-[11.5px] font-medium transition-[opacity,transform] duration-150',
          small ? 'max-w-[220px]' : 'w-full',
          i.status === 'scheduled' ? 'border-[var(--nl-line)] bg-[var(--nl-panel)] text-[var(--nl-ink)]' : i.status === 'draft' ? 'border-dashed border-[var(--nl-line)] bg-[var(--nl-panel)] text-[var(--nl-ink-2)]' : 'border-transparent bg-[var(--nl-sunken)] text-[var(--nl-ink-2)]',
          canMove && 'cursor-grab active:cursor-grabbing',
          dragId === i.id && 'scale-[0.97] opacity-40',
          moving === i.id && 'animate-pulse',
        )}
      >
        {i.status === 'sent' || i.status === 'stopped' ? <Send size={11} aria-hidden className="shrink-0" /> : i.status === 'draft' ? <FilePen size={11} aria-hidden className="shrink-0" /> : <CalendarDays size={11} aria-hidden className="shrink-0" />}
        <span className="truncate">{subjectOf(i.subject)}</span>
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {note !== null && (
        <Notice
          tone={note.kind === 'moved' ? 'neutral' : 'amber'}
          icon={note.kind === 'moved' ? CalendarDays : TriangleAlert}
          action={
            note.kind === 'moved' ? (
              <Button size="sm" icon={Undo2} onClick={() => void undo(note)}>
                Undo
              </Button>
            ) : (
              <Button size="sm" onClick={() => navigate('issue', { id: note.id })}>
                Open
              </Button>
            )
          }
        >
          {note.text}
        </Notice>
      )}
      <ScheduleDialog
        pending={pending}
        onClose={() => setPending(null)}
        onDone={(text) => {
          setPending(null);
          setNote({ kind: 'scheduled', id: pending?.issue.id ?? '', text });
          reload();
        }}
      />
      <div className="nl-panel overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[var(--nl-hair)] px-4 py-2.5">
          <span className="min-w-0 flex-1 text-[14px] font-semibold">{label}</span>
          <Button size="sm" onClick={() => setYm({ y: Number(todayKey.slice(0, 4)), m: Number(todayKey.slice(5, 7)) })}>
            Today
          </Button>
          <IconButton icon={ChevronLeft} label="Previous month" onClick={() => shift(-1)} />
          <IconButton icon={ChevronRight} label="Next month" onClick={() => shift(1)} />
        </div>
        <div className="grid grid-cols-7 border-b border-[var(--nl-hair)] text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--nl-muted)]">
          {weekdays.map((w) => (
            <div key={w} className="px-2 py-1.5">
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const inMonth = d.m === ym.m;
            const list = byDay.get(d.key) ?? [];
            const canDrop = dragged !== undefined && d.key >= todayKey;
            return (
              <div
                key={d.key}
                onDragOver={(e) => {
                  if (!canDrop) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (over !== d.key) setOver(d.key);
                }}
                onDragLeave={() => over === d.key && setOver('')}
                onDrop={(e) => {
                  e.preventDefault();
                  void drop(d);
                }}
                className={cn(
                  'min-h-[96px] border-b border-r border-[var(--nl-hair)] p-1.5 transition-colors duration-100 [&:nth-child(7n)]:border-r-0 max-md:min-h-[64px]',
                  !inMonth && 'bg-[var(--nl-sunken)]/40',
                  dragged !== undefined && !canDrop && 'opacity-60',
                  over === d.key && 'bg-[var(--nl-hover)] ring-2 ring-inset ring-[var(--nl-ink)]/30',
                )}
              >
                <div className={cn('mb-1 flex size-6 items-center justify-center rounded-full text-[12px]', d.key === todayKey ? 'bg-[var(--nl-accent)] font-semibold text-[var(--nl-accent-ink)]' : inMonth ? 'text-[var(--nl-ink-2)]' : 'text-[var(--nl-faint)]')}>{d.d}</div>
                <div className="flex flex-col gap-1">{list.map((i) => chip(i))}</div>
              </div>
            );
          })}
        </div>
      </div>
      {drafts.length > 0 && (
        <div className="nl-panel flex flex-wrap items-center gap-2 px-4 py-2.5">
          <span className="mr-1 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--nl-muted)]">Drafts</span>
          {drafts.slice(0, 12).map((i) => chip(i, true))}
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- templates */

function TemplateCard({ t, reload }: { t: Template; reload: () => void }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmEl, confirm] = useConfirm();
  const [busy, setBusy] = useState(false);
  const use = (): void => {
    setBusy(true);
    api
      .createIssue({ template: t.id })
      .then((r) => navigate('issue', { id: r.issue.id }))
      .catch(() => setBusy(false));
  };
  return (
    <div className="nl-panel group flex flex-col gap-2 p-2 transition hover:border-[var(--nl-line)] hover:shadow-[var(--nl-shadow)]" title={t.about}>
      <button type="button" onClick={() => navigate('template', { id: t.id })} aria-label={`Edit ${t.name}`} className="nl-focus rounded-[var(--nl-radius-sm)]">
        <EmailThumb t={t} height={150} />
      </button>
      <div className="flex items-center gap-1 px-1">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px] font-semibold">{t.name}</div>
          <div className="text-[12px] text-[var(--nl-muted)]">{t.uses > 0 ? `Used ${count(t.uses, 'time')}` : 'Not used yet'}</div>
        </div>
        <Button size="sm" busy={busy} onClick={use}>
          Use
        </Button>
        <IconButton ref={ref} icon={MoreHorizontal} label="More" onClick={() => setOpen((v) => !v)} />
        <Popover anchor={ref} open={open} onClose={() => setOpen(false)} align="end" width={180}>
          <MenuItem icon={FilePen} onClick={() => navigate('template', { id: t.id })}>
            Edit
          </MenuItem>
          <MenuItem
            icon={Copy}
            onClick={() => {
              setOpen(false);
              api
                .duplicateTemplate(t.id)
                .then(reload)
                .catch(() => undefined);
            }}
          >
            Duplicate
          </MenuItem>
          <MenuSep />
          <MenuItem
            icon={Trash2}
            danger
            onClick={() => {
              setOpen(false);
              void confirm('Issues made from it keep their content.', `Delete "${t.name}"?`).then((ok) => {
                if (!ok) return;
                api
                  .deleteTemplate(t.id)
                  .then(() => {
                    toast.success('Template deleted');
                    reload();
                  })
                  .catch(() => undefined);
              });
            }}
          >
            Delete
          </MenuItem>
        </Popover>
      </div>
      {confirmEl}
    </div>
  );
}

function Templates(): React.JSX.Element {
  const list = useLive(() => api.templates(), []);
  const [busy, setBusy] = useState(false);
  const builtins = list.data?.templates.filter((t) => t.builtin).length ?? 7;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          icon={Plus}
          busy={busy}
          onClick={() => {
            setBusy(true);
            api
              .createTemplate({ name: 'New template' })
              .then((r) => navigate('template', { id: r.template.id ?? '' }))
              .catch(() => setBusy(false));
          }}
        >
          New template
        </Button>
        {builtins < 7 && (
          <Button
            variant="ghost"
            icon={RotateCcw}
            onClick={() =>
              api
                .restoreTemplates()
                .then((r) => {
                  toast.success(r.restored > 0 ? `Brought back ${count(r.restored, 'starter template')}` : 'All starter templates are here');
                  list.reload();
                })
                .catch(() => undefined)
            }
          >
            Bring back starter templates
          </Button>
        )}
      </div>
      {list.data === null ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="nl-panel p-2">
              <div className="nl-skeleton h-[116px]" />
              <Skeleton rows={2} className="mt-3 px-1" />
            </div>
          ))}
        </div>
      ) : list.data.templates.length === 0 ? (
        <div className="nl-panel">
          <Empty icon={FileText} title="No templates" />
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
          {list.data.templates.map((t) => (
            <TemplateCard key={t.id} t={t} reload={list.reload} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- page */

export function IssuesPage({ onNew }: { onNew: () => void }): React.JSX.Element {
  const { query } = useRoute();
  const tab = (['drafts', 'scheduled', 'sending', 'sent', 'templates'].includes(query.get('tab') ?? '') ? query.get('tab') : '') as Tab | '';
  const view = query.get('view') === 'calendar' ? 'calendar' : 'list';
  const [search, setSearch] = useState('');
  const all = useLive(() => api.issues({ status: 'all', limit: 500 }), []);
  const counts = all.data?.counts;
  // Default tab: where the work is.
  const current: Tab = tab !== '' ? tab : counts === undefined ? 'drafts' : counts['sending'] ? 'sending' : counts['drafts'] ? 'drafts' : counts['scheduled'] ? 'scheduled' : counts['sent'] ? 'sent' : 'drafts';
  const STATUSES: Record<Exclude<Tab, 'templates'>, string[]> = { drafts: ['draft'], scheduled: ['scheduled'], sending: ['sending', 'paused'], sent: ['sent', 'stopped'] };
  const issues = useMemo(() => {
    if (all.data === null || current === 'templates') return [];
    const want = STATUSES[current];
    const q = search.trim().toLowerCase();
    let list = all.data.issues.filter((i) => want.includes(i.status) && (q === '' || subjectOf(i.subject).toLowerCase().includes(q)));
    if (current === 'scheduled') list = [...list].sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
    if (current === 'sent') list = [...list].sort((a, b) => Date.parse(b.sent_at || b.started_at) - Date.parse(a.sent_at || a.started_at));
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all.data, current, search]);
  const go = (p: { tab?: string; view?: string }): void => setQuery('issues', { tab: p.tab ?? (tab || undefined), view: (p.view ?? view) === 'calendar' ? 'calendar' : undefined });
  const tabs: { value: Tab; label: React.ReactNode }[] = [
    { value: 'drafts', label: <>Drafts {counts !== undefined && <span className="nl-num text-[var(--nl-muted)]">{counts['drafts']}</span>}</> },
    { value: 'scheduled', label: <>Scheduled {counts !== undefined && <span className="nl-num text-[var(--nl-muted)]">{counts['scheduled']}</span>}</> },
  ];
  if (counts !== undefined && (counts['sending'] ?? 0) > 0) tabs.push({ value: 'sending', label: <>Sending <span className="nl-num text-[var(--nl-accent-text)]">{counts['sending']}</span></> });
  tabs.push({ value: 'sent', label: <>Sent {counts !== undefined && <span className="nl-num text-[var(--nl-muted)]">{counts['sent']}</span>}</> });
  tabs.push({ value: 'templates', label: 'Templates' });
  const EMPTY: Record<Exclude<Tab, 'templates'>, string> = { drafts: 'No drafts', scheduled: 'Nothing scheduled', sending: 'Nothing is sending', sent: 'Nothing sent yet' };
  return (
    <div className="flex flex-col">
      <PageHeader
        title="Issues"
        back={<MenuButton />}
        actions={
          <>
            {current !== 'templates' && view === 'list' && (
              <div className="relative max-sm:w-full">
                <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--nl-muted)]" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search subjects" aria-label="Search subjects" className="w-56 pl-8 max-sm:w-full" />
              </div>
            )}
            {current !== 'templates' && (
              <Segmented
                label="View"
                value={view}
                onChange={(v) => go({ view: v })}
                options={[
                  { value: 'list', label: <List size={14} aria-label="List" />, title: 'List' },
                  { value: 'calendar', label: <CalendarDays size={14} aria-label="Calendar" />, title: 'Calendar' },
                ]}
              />
            )}
            <Button icon={PenLine} onClick={onNew} className="md:hidden">
              New issue
            </Button>
          </>
        }
      >
        {view === 'list' || current === 'templates' ? <Tabs value={current} onChange={(v) => go({ tab: v })} options={tabs} /> : null}
      </PageHeader>
      <div className="px-6 pb-8 max-md:px-4">
        {view === 'calendar' && current !== 'templates' ? (
          all.data === null ? (
            <div className="nl-panel h-[520px] p-4">
              <Skeleton rows={8} />
            </div>
          ) : (
            <Calendar issues={all.data.issues} reload={all.reload} />
          )
        ) : current === 'templates' ? (
          <Templates />
        ) : all.data === null ? (
          <div className="nl-panel p-4">
            <Skeleton rows={6} />
          </div>
        ) : issues.length === 0 ? (
          <div className="nl-panel">
            <Empty icon={current === 'sent' ? Send : current === 'scheduled' ? CalendarDays : FilePen} title={search ? 'No issue matches' : EMPTY[current]} action={current === 'drafts' && search === '' ? <Button icon={PenLine} onClick={onNew}>New issue</Button> : search ? <Button onClick={() => setSearch('')}>Clear the search</Button> : undefined} />
          </div>
        ) : (
          <IssueTable tab={current} issues={issues} reload={all.reload} />
        )}
      </div>
    </div>
  );
}
