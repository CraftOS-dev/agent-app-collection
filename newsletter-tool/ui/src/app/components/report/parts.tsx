/**
 * The issue report's parts: the sending progress, the figures against your
 * own average, and who got it (filterable, searchable, 100 at a time).
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, CircleAlert, Clock, Pause, Search, MailOpen, MousePointerClick, Users, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { api } from '../../lib/api.ts';
import { ago, count, num, pct, until, when } from '../../lib/format.ts';
import { href } from '../../lib/router.ts';
import type { IssueSummary, Recipient, Report } from '../../lib/types.ts';
import { Bar, Button, Chip, Empty, Help, Input, Skeleton } from '../ui.tsx';
import type { ChipTone } from '../ui.tsx';

/** A mail server's answer in words: the code dropped, the common ones said plainly. */
export function errorWords(e: string): string {
  const t = e.trim();
  if (t === '') return '';
  const low = t.toLowerCase();
  if (/not confirmed/.test(low)) return 'The send was interrupted before the mail server answered';
  if (/(does not exist|user unknown|no such user|mailbox (unavailable|not found)|recipient (address )?rejected|5\.1\.1)/.test(low)) return 'This address does not exist';
  if (/(mailbox (is )?full|over quota|5\.2\.2)/.test(low)) return 'Their mailbox is full';
  if (/(spam|blocked|blacklist|policy|5\.7\.1)/.test(low) && !/auth/.test(low)) return 'Their mail server refused it as unwanted';
  if (/(timed? ?out|timeout)/.test(low)) return 'The mail server did not answer in time';
  if (/(535|534|auth)/.test(low)) return 'The sending password was refused';
  if (/(421|454|rate|too many)/.test(low)) return 'The mail server asked to slow down';
  const words = t.replace(/^\d{3}[ -](\d\.\d{1,3}\.\d{1,3}\s+)?/, '');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/* --------------------------------------------------------------- progress */

export function ProgressPanel({ issue, onPause, onResume, onStop, busy }: { issue: IssueSummary; onPause: () => void; onResume: () => void; onStop: () => void; busy: string }): React.JSX.Element {
  const p = issue.progress ?? { queued: issue.recipients, sent: 0, failed: 0, total: issue.recipients };
  const done = p.sent + p.failed;
  const waiting = issue.wait_until !== '' && new Date(issue.wait_until).getTime() > Date.now();
  const paused = issue.status === 'paused';
  const starting = issue.status === 'scheduled';
  return (
    <div className="nl-panel flex flex-col gap-3 px-4 py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className={cn('flex items-center gap-1.5 text-[12.5px] font-semibold', paused ? 'text-[var(--nl-amber)]' : 'text-[var(--nl-accent-text)]')}>
          {paused ? <Pause size={13} aria-hidden /> : waiting ? <Clock size={13} aria-hidden /> : <span aria-hidden className="nl-pulse size-2 rounded-full bg-[var(--nl-accent)]" />}
          {paused ? 'Paused' : starting ? 'Starting' : waiting ? 'Waiting' : 'Sending'}
        </span>
        <span className="nl-num text-[13.5px] font-semibold">
          {num(done)} of {count(p.total, 'email')} sent
        </span>
        <span className="nl-num flex flex-wrap gap-x-3 text-[12.5px] text-[var(--nl-muted)]">
          {p.failed > 0 && <span className="text-[var(--nl-red)]">{num(p.failed)} failed</span>}
          {p.total - done > 0 && <span>{num(p.total - done)} to go</span>}
        </span>
        <span className="ml-auto flex gap-2">
          {issue.status === 'sending' && (
            <Button size="sm" icon={Pause} busy={busy === 'pause'} onClick={onPause}>
              Pause
            </Button>
          )}
          {paused && (
            <Button size="sm" variant="primary" busy={busy === 'resume'} onClick={onResume}>
              Resume
            </Button>
          )}
          {(issue.status === 'sending' || paused) && (
            <Button size="sm" variant="danger" busy={busy === 'stop'} onClick={onStop}>
              Stop
            </Button>
          )}
        </span>
      </div>
      <Bar value={done} total={p.total} moving={issue.status === 'sending' && !waiting} />
      {(issue.error !== '' || waiting) && (
        <div className={cn('flex items-start gap-1.5 text-[12.5px] leading-[18px]', paused ? 'text-[var(--nl-red)]' : 'text-[var(--nl-ink-2)]')}>
          <CircleAlert size={14} aria-hidden className="mt-0.5 shrink-0" />
          <span className="min-w-0">{waiting ? `Continues ${until(issue.wait_until)}${issue.error !== '' ? `: ${issue.error}` : ''}` : issue.error}</span>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- figures */

function Tile({ label, value, noun, sub, tone, help }: { label: string; value: number | string; noun?: string; sub?: React.ReactNode; tone?: 'good' | 'bad' | null; help?: string }): React.JSX.Element {
  return (
    <div className="nl-panel flex min-w-0 flex-col gap-1 px-4 py-3.5">
      <div className="flex items-center gap-1 truncate text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">
        <span className="truncate">{label}</span>
        {help !== undefined && <Help>{help}</Help>}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <span className="nl-num text-[24px] font-semibold leading-8 tracking-[-0.02em]">{typeof value === 'number' ? num(value) : value}</span>
        {noun !== undefined && <span className="text-[12.5px] text-[var(--nl-muted)]">{noun}</span>}
      </div>
      <div className={cn('flex min-h-4 items-start gap-1 text-[12px] leading-4', tone === 'good' ? 'text-[var(--nl-green)]' : tone === 'bad' ? 'text-[var(--nl-red)]' : 'text-[var(--nl-muted)]')}>{sub}</div>
    </div>
  );
}

function vsAverage(value: number, avg: number | null, lowerBetter = false): { sub: React.ReactNode; tone: 'good' | 'bad' | null } {
  if (avg === null) return { sub: null, tone: null };
  const diff = Math.round((value - avg) * 10) / 10;
  if (diff === 0) return { sub: 'Same as your average', tone: null };
  const good = lowerBetter ? diff < 0 : diff > 0;
  return {
    sub: (
      <>
        {diff > 0 ? <ArrowUpRight size={13} aria-hidden className="mt-[1px] shrink-0" /> : <ArrowDownRight size={13} aria-hidden className="mt-[1px] shrink-0" />}
        <span>
          {diff > 0 ? '+' : '−'}
          {pct(Math.abs(diff)).replace('%', '')} points vs your average
        </span>
      </>
    ),
    tone: good ? 'good' : 'bad',
  };
}

export function Figures({ report }: { report: Report }): React.JSX.Element {
  const i = report.issue;
  const avg = report.average.issues > 0 ? report.average : { open_rate: null, click_rate: null, unsubscribe_rate: null };
  const notArrived = i.failed + i.bounced;
  const done = i.status === 'sent' || i.status === 'stopped';
  // Opens and clicks keep coming for a day or two: no comparison before that.
  const settled = done && (i.sent_at === '' || Date.now() - new Date(i.sent_at).getTime() > 24 * 3600 * 1000);
  const unsubRate = i.sent > 0 ? (i.unsubscribed / i.sent) * 100 : 0;
  const u = done ? vsAverage(unsubRate, avg.unsubscribe_rate, true) : { sub: null, tone: null };
  const o = settled ? vsAverage(i.open_rate, avg.open_rate) : { sub: null, tone: null };
  const c = settled ? vsAverage(i.click_rate, avg.click_rate) : { sub: null, tone: null };
  const tiles = 4 + (report.tracking.opens ? 1 : 0) + (report.tracking.clicks ? 1 : 0) + (!report.tracking.opens && !report.tracking.clicks ? 1 : 0);
  return (
    <div className={cn('grid gap-3', tiles === 6 ? 'grid-cols-6 max-xl:grid-cols-3' : tiles === 5 ? 'grid-cols-5 max-xl:grid-cols-3' : 'grid-cols-4 max-lg:grid-cols-2', 'max-sm:grid-cols-2')}>
      <Tile label="People it went to" value={i.recipients} noun={i.recipients === 1 ? 'person' : 'people'} sub={i.audience_text} />
      <Tile label="Delivered" value={i.sent} noun={i.sent === 1 ? 'email' : 'emails'} sub={done && i.recipients > 0 ? `${pct((i.sent / i.recipients) * 100)} accepted` : null} />
      <Tile label="Did not arrive" value={notArrived} noun={notArrived === 1 ? 'email' : 'emails'} tone={notArrived > 0 ? 'bad' : null} sub={notArrived === 0 ? null : [i.failed > 0 ? `${num(i.failed)} failed` : '', i.bounced > 0 ? `${num(i.bounced)} bounced` : ''].filter(Boolean).join(' · ')} />
      <Tile label="Unsubscribed" value={i.unsubscribed} noun={i.unsubscribed === 1 ? 'person' : 'people'} sub={u.sub ?? (done ? `${pct(unsubRate)} of those who got it` : null)} tone={u.tone} />
      {report.tracking.opens && <Tile label="Opened" help="An estimate: Apple Mail and some email apps open every email automatically." value={pct(i.open_rate)} noun={count(i.opened, 'person', 'people')} sub={o.sub} tone={o.tone} />}
      {report.tracking.clicks && <Tile label="Clicked" value={pct(i.click_rate)} noun={count(i.clicked, 'person', 'people')} sub={c.sub} tone={c.tone} />}
      {!report.tracking.opens && !report.tracking.clicks && (
        <Tile label="Opens and clicks" help="Counted once this app has a web address (Settings, Web address)." value="Not counted" sub={<a href="#/settings?tab=public" className="underline-offset-2 hover:underline">Set up</a>} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------- recipients */

const STATUS: Record<Recipient['status'], { word: string; tone: ChipTone }> = {
  queued: { word: 'Waiting', tone: 'neutral' },
  sending: { word: 'Sending', tone: 'accent' },
  sent: { word: 'Delivered', tone: 'green' },
  failed: { word: 'Failed', tone: 'red' },
  bounced: { word: 'Bounced', tone: 'red' },
  skipped: { word: 'Skipped', tone: 'neutral' },
  recorded: { word: 'Recorded only', tone: 'neutral' },
};

type Filter = 'all' | 'sent' | 'queued' | 'failed' | 'bounced' | 'opened' | 'clicked' | 'unsubscribed' | 'skipped';

export function Recipients({ report, link = '', linkLabel = '', onClearLink }: { report: Report; link?: string; linkLabel?: string; onClearLink?: () => void }): React.JSX.Element {
  const i = report.issue;
  const [filter, setFilter] = useState<Filter>('all');
  // Picking a link in Clicks per link shows who clicked it.
  useEffect(() => {
    if (link !== '') setFilter('clicked');
  }, [link]);
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Recipient[] | null>(null);
  const [total, setTotal] = useState(0);
  const [more, setMore] = useState(false);
  const seq = useRef(0);
  const sending = i.status === 'sending' || i.status === 'paused';
  const load = (offset: number): void => {
    const mine = ++seq.current;
    if (offset === 0) setRows(null);
    else setMore(true);
    api
      .recipients(i.id, { filter, ...(q.trim() !== '' ? { search: q.trim() } : {}), ...(link !== '' && filter === 'clicked' ? { link } : {}), limit: 100, offset })
      .then((r) => {
        if (mine !== seq.current) return;
        setTotal(r.total);
        setRows((prev) => (offset === 0 || prev === null ? r.recipients : [...prev, ...r.recipients]));
      })
      .catch(() => mine === seq.current && setRows([]))
      .finally(() => mine === seq.current && setMore(false));
  };
  useEffect(() => {
    const t = setTimeout(() => load(0), q === '' ? 0 : 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, q, i.id, link]);
  // While sending, the first page follows along.
  const progressKey = `${i.sent}-${i.failed}-${i.bounced}-${i.status}`;
  useEffect(() => {
    if (rows !== null && (rows.length <= 100 || sending)) load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progressKey]);

  const p = i.progress;
  const tabs: { value: Filter; label: string; n?: number | undefined }[] = [
    { value: 'all', label: 'All', n: i.recipients },
    { value: 'sent', label: 'Delivered', n: i.sent },
    ...(sending ? [{ value: 'queued' as Filter, label: 'Waiting', n: p?.queued }] : []),
    { value: 'failed', label: 'Failed', n: i.failed },
    { value: 'bounced', label: 'Bounced', n: i.bounced },
    ...(report.tracking.opens ? [{ value: 'opened' as Filter, label: 'Opened', n: i.opened }] : []),
    ...(report.tracking.clicks ? [{ value: 'clicked' as Filter, label: 'Clicked', n: i.clicked }] : []),
    { value: 'unsubscribed', label: 'Unsubscribed', n: i.unsubscribed },
    ...(i.status === 'stopped' ? [{ value: 'skipped' as Filter, label: 'Skipped' }] : []),
  ];
  return (
    <section className="nl-panel flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3">
        <h2 className="flex-1 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">Recipients</h2>
        <div className="relative w-[240px] max-sm:w-full">
          <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--nl-muted)]" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find by email or name" aria-label="Find a recipient" className="pl-8" />
        </div>
      </div>
      {/* Version 1 recorded the list only: no outcomes to filter by. */}
      <div role="tablist" className={cn('nl-tabs-scroll mt-2 flex h-9 shrink-0 items-stretch gap-4 px-4 shadow-[inset_0_-1px_0_var(--nl-hair)]', i.legacy && 'invisible h-1')}>
        {tabs.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={filter === t.value}
            onClick={() => {
              setFilter(t.value);
              if (link !== '') onClearLink?.();
            }}
            className={cn('nl-focus relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] font-medium transition-colors', filter === t.value ? 'text-[var(--nl-ink)]' : 'text-[var(--nl-muted)] hover:text-[var(--nl-ink)]')}
          >
            {t.label}
            {t.n !== undefined && <span className="nl-num text-[11.5px] font-normal text-[var(--nl-muted)]">{num(t.n)}</span>}
            {filter === t.value && <span aria-hidden className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[var(--nl-ink)]" />}
          </button>
        ))}
      </div>
      {link !== '' && filter === 'clicked' && (
        <div className="flex items-center gap-2 border-b border-[var(--nl-hair)] px-4 py-2 text-[12.5px]">
          <span className="text-[var(--nl-muted)]">Clicked</span>
          <span className="min-w-0 truncate font-medium" title={link}>
            {linkLabel || link}
          </span>
          {rows !== null && <span className="nl-num shrink-0 text-[var(--nl-muted)]">· {count(total, 'person', 'people')}</span>}
          <button type="button" onClick={onClearLink} aria-label="Show everyone who clicked" title="Show everyone who clicked" className="nl-focus ml-auto flex size-6 shrink-0 items-center justify-center rounded-[5px] text-[var(--nl-muted)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)]">
            <X size={13} aria-hidden />
          </button>
        </div>
      )}
      {rows === null ? (
        <Skeleton rows={6} className="p-4" />
      ) : rows.length === 0 ? (
        <Empty icon={Users} title={q !== '' ? 'Nobody matches' : 'Nobody here'} className="py-8" />
      ) : (
        <ul className="flex flex-col px-2 py-1.5">
          {rows.map((r) => {
            const s = STATUS[r.status] ?? { word: r.status, tone: 'neutral' as ChipTone };
            const at = r.status === 'sent' || r.status === 'bounced' || r.status === 'failed' ? r.sent_at : '';
            return (
              <li key={r.id}>
                <a href={r.subscriber !== '' ? href('subscribers', { person: r.subscriber }) : undefined} className="nl-row grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 rounded-[var(--nl-radius-sm)] px-2 py-2 max-md:grid-cols-[minmax(0,1fr)_auto]">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--nl-sunken)] text-[11px] font-semibold text-[var(--nl-ink-2)]">{(r.name || r.email).slice(0, 1).toUpperCase()}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13px]">{r.name || r.email}</span>
                      {r.name !== '' && <span className="block truncate text-[11.5px] text-[var(--nl-muted)]">{r.email}</span>}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-1 max-md:justify-end">
                    <Chip tone={s.tone}>{s.word}</Chip>
                    {r.opened_at !== '' && report.tracking.opens && <Chip tone="neutral" icon={MailOpen}>Opened</Chip>}
                    {r.clicked_at !== '' && report.tracking.clicks && <Chip tone="neutral" icon={MousePointerClick}>Clicked</Chip>}
                    {r.unsubscribed_at !== '' && <Chip tone="amber">Unsubscribed</Chip>}
                  </span>
                  <span className="min-w-0 text-right text-[12px] max-md:col-span-2 max-md:text-left">
                    {(r.status === 'failed' || r.status === 'bounced') && r.error !== '' ? (
                      <span className="block truncate text-[var(--nl-red)]" title={r.error}>
                        {errorWords(r.error)}
                      </span>
                    ) : null}
                    {at !== '' && (
                      <span className="block truncate text-[var(--nl-muted)]" title={when(at)}>
                        {r.clicked_at !== '' && report.tracking.clicks ? `Clicked ${ago(r.clicked_at)}` : r.opened_at !== '' && report.tracking.opens ? `Opened ${ago(r.opened_at)}` : `${r.status === 'sent' ? 'Delivered' : 'Tried'} ${ago(at)}`}
                      </span>
                    )}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
      {rows !== null && rows.length < total && (
        <div className="flex items-center justify-center gap-3 border-t border-[var(--nl-hair)] px-4 py-2.5">
          <span className="nl-num text-[12px] text-[var(--nl-muted)]">
            {num(rows.length)} of {count(total, 'person', 'people')}
          </span>
          <Button size="sm" busy={more} onClick={() => load(rows.length)}>
            Show more
          </Button>
        </div>
      )}
    </section>
  );
}
