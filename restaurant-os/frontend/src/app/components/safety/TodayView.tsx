/**
 * Today: what food safety asks of the kitchen now, in one screen made for a
 * tablet at the pass or a phone in a cook's hand. Checklists due (late ones
 * first, in red with an icon; one tap opens the run), every temperature
 * point as a big tile with its last reading (one tap takes a reading), and
 * certificates running out. Used by the Safety place and by the kitchen
 * screen's safety panel.
 */
import { useState } from 'react';
import { ChevronRight, ClipboardCheck, ShieldCheck, Thermometer } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { errMessage, op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { ago, fmtDay } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import { Empty, LoadError, Panel, Skeleton } from '../ui.tsx';
import { ExpiryChip, LIST_ICON, POINT_ICON, READS, StateChip, TempBig, limitText, pointLook, runLook, useSafetyToday } from './bits.tsx';
import { ReadingDialog } from './TempEntry.tsx';
import type { PointNow, Today, TodayRow } from './types.ts';

/** Log a reading of a point (temps.log) and tell the screens. */
export async function logReading(point: string, value: number, code: string, action: string): Promise<void> {
  const r = await op<{ ok: boolean }>('temps.log', { point, value, action_code: code !== '' ? code : undefined, action: action !== '' ? action : undefined }, { quiet: true });
  changed(...READS.temps);
  toast.success(r.ok ? t('safety.reading.saved') : t('safety.reading.saved_out'));
}

function Counter({ label, value, tone, sub }: { label: string; value: string; tone?: 'bad' | 'warn' | 'good' | undefined; sub?: string | undefined }): React.JSX.Element {
  return (
    <div className="ro-panel min-w-0 px-3.5 py-2.5">
      <div className="ro-label truncate">{label}</div>
      <div className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
        <span className={cn('ro-mono ro-num text-[26px] font-light leading-none', tone === 'bad' && 'text-[var(--ro-bad)]', tone === 'warn' && 'text-[var(--ro-warn)]', tone === 'good' && 'text-[var(--ro-good)]')}>{value}</span>
        {sub !== undefined && <span className="ro-wrap min-w-0 text-[12px] text-[var(--ro-muted)]">{sub}</span>}
      </div>
    </div>
  );
}

/** What is late, in words: "1 checklist, 4 readings". */
function lateWords(lists: number, reads: number): string {
  if (lists + reads === 0) return t('safety.today.late_none');
  return [lists > 0 ? tn('safety.today.late_lists', lists) : '', reads > 0 ? tn('safety.today.late_reads', reads) : ''].filter((x) => x !== '').join(', ');
}

export function Counters({ d }: { d: Today }): React.JSX.Element {
  const c = d.counts;
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      <Counter label={t('safety.today.checks')} value={String(c.done)} sub={tn('safety.today.of_checklists', c.checks)} tone={c.checks > 0 && c.done === c.checks ? 'good' : undefined} />
      <Counter label={t('safety.today.late')} value={String(c.late + c.temps_late)} sub={lateWords(c.late, c.temps_late)} tone={c.late + c.temps_late > 0 ? 'bad' : undefined} />
      <Counter label={t('safety.today.temps_due')} value={String(c.temps_due)} tone={c.temps_due > 0 ? 'warn' : undefined} />
      <Counter label={t('safety.today.out')} value={String(c.out_today)} tone={c.out_today > 0 ? 'bad' : undefined} />
    </div>
  );
}

function ChecklistRow({ r, onOpen, busy }: { r: TodayRow; onOpen: () => void; busy: boolean }): React.JSX.Element {
  const look = runLook(r.state);
  const Icon = LIST_ICON[r.kind];
  const sub = [r.due !== '' ? t('safety.today.due_at', { time: r.due }) : '', r.state === 'done' ? t('safety.today.signed_by', { name: r.staff }) : r.total > 0 ? t('safety.today.progress', { a: r.answered, n: r.total }) : '', r.problems > 0 ? tn('safety.today.problems', r.problems) : ''].filter((x) => x !== '');
  return (
    <li>
      <button type="button" onClick={onOpen} disabled={busy} className={cn('ro-focus ro-row flex min-h-16 w-full items-center gap-3 border-t border-[var(--ro-hair)] px-3.5 py-2.5 text-start transition-colors first:border-t-0 hover:bg-[var(--ro-hover)] disabled:opacity-60', r.state === 'late' && 'bg-[var(--ro-bad-soft)] hover:bg-[var(--ro-bad-soft)]')}>
        <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-[var(--ro-radius)] border', r.state === 'late' || r.state === 'missed' ? 'border-[var(--ro-bad)] text-[var(--ro-bad)]' : 'border-[var(--ro-line)] text-[var(--ro-ink-2)]')}>
          <Icon size={18} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="ro-wrap block text-[15px] font-semibold leading-5">{r.name}</span>
          <span className="ro-wrap mt-0.5 block text-[12px] text-[var(--ro-muted)]">{sub.join(' · ')}</span>
        </span>
        <StateChip look={look} big />
        <ChevronRight size={16} aria-hidden className="shrink-0 text-[var(--ro-faint)] rtl:-scale-x-100" />
      </button>
    </li>
  );
}

function PointTile({ p, onTap, can: allowed }: { p: PointNow; onTap: () => void; can: boolean }): React.JSX.Element {
  const outNow = p.last !== null && !p.last.ok;
  const look = pointLook(p.state, outNow);
  const Icon = POINT_ICON[p.kind];
  const red = p.state === 'late' || outNow;
  return (
    <button
      type="button"
      onClick={onTap}
      disabled={!allowed}
      className={cn('ro-focus ro-panel flex min-h-[132px] min-w-0 flex-col gap-2 p-3 text-start transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)] disabled:cursor-default disabled:hover:bg-[var(--ro-panel)]', red && 'border-[var(--ro-bad)]')}
    >
      <span className="flex min-w-0 items-start gap-2">
        <Icon size={16} aria-hidden className="mt-0.5 shrink-0 text-[var(--ro-ink-2)]" />
        <span className="ro-wrap min-w-0 flex-1 text-[14px] font-semibold leading-5">{p.name}</span>
      </span>
      <TempBig v={p.last?.value} unit={p.unit} className={outNow ? 'text-[var(--ro-bad)]' : 'text-[var(--ro-ink)]'} />
      <span className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <StateChip look={look} />
        <span className="truncate text-[12px] text-[var(--ro-muted)]">{p.last !== null ? t('safety.temps.read_ago', { when: ago(p.last.at) }) : limitText(p)}</span>
      </span>
    </button>
  );
}

export function TodayView({ onOpenRun, setup }: { onOpenRun: (runId: string) => void; setup?: React.ReactNode }): React.JSX.Element {
  const who = useWho();
  const live = useSafetyToday();
  const [busy, setBusy] = useState('');
  const [reading, setReading] = useState<PointNow | null>(null);
  const doer = can(who, 'safety', 'edit');
  const d = live.data;
  const open = async (r: TodayRow): Promise<void> => {
    if (r.run !== '') {
      onOpenRun(r.run);
      return;
    }
    if (!doer) return;
    setBusy(r.checklist);
    try {
      const run = await op<{ id: string }>('runs.start', { checklist: r.checklist });
      changed('checklist_runs');
      onOpenRun(run.id);
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy('');
    }
  };
  if (d === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Skeleton className="h-64 w-full" />;
  if (!d.configured && d.checklists.length === 0 && d.points.length === 0) return <>{setup ?? <Empty icon={ShieldCheck} title={t('safety.today.nothing')} />}</>;
  return (
    <div className="flex flex-col gap-3">
      <Counters d={d} />
      <Panel index="01" label={t('safety.today.checklists')} aside={<span className="ro-mono text-[12px] text-[var(--ro-muted)]">{fmtDay(d.day, { weekday: true, year: 'never' })}</span>} flush>
        {d.checklists.length === 0 ? (
          <Empty icon={ClipboardCheck} title={t('safety.today.no_checklists')} className="py-6" />
        ) : (
          <ul>
            {d.checklists.map((r) => (
              <ChecklistRow key={r.checklist} r={r} busy={busy === r.checklist} onOpen={() => void open(r)} />
            ))}
          </ul>
        )}
      </Panel>
      <Panel index="02" label={t('safety.today.temps')} aside={d.counts.temps_due + d.counts.temps_late > 0 ? <span className="text-[12px] text-[var(--ro-warn)]">{tn('safety.today.readings_due', d.counts.temps_due + d.counts.temps_late)}</span> : undefined}>
        {d.points.length === 0 ? (
          <Empty icon={Thermometer} title={t('safety.today.no_points')} className="py-6" />
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {d.points.map((p) => (
              <PointTile key={p.id} p={p} can={doer} onTap={() => setReading(p)} />
            ))}
          </div>
        )}
      </Panel>
      {d.certificates.length > 0 && (
        <Panel index="03" label={t('safety.today.certs')} flush>
          <ul>
            {d.certificates.map((c) => (
              <li key={c.id} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0">
                <span className="min-w-0 flex-1">
                  <span className="ro-wrap block text-[13px] font-medium">{c.name}</span>
                  {c.staff_name !== '' && <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{c.staff_name}</span>}
                </span>
                <ExpiryChip state={c.days_left < 0 ? 'expired' : 'soon'} days={c.days_left} expires={c.expires} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {reading !== null && <ReadingDialog band={reading} save={(v, code, action) => logReading(reading.id, v, code, action)} onClose={() => setReading(null)} />}
    </div>
  );
}

