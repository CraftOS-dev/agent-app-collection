/**
 * Requests: time off to decide, swaps, give-aways and open shift pick-ups
 * waiting for a manager (with the warnings the new person would have), and
 * everyone's weekly availability (tap a person to change it).
 */
import { useState } from 'react';
import { ArrowRight, CalendarOff, Check, Repeat2, X } from 'lucide-react';
import { AvailabilityEditor, fullWeek, modeOf } from '../../components/team/Availability.tsx';
import { TEAM_READS } from '../../components/team/types.ts';
import type { AvailabilityRow, SwapView, TimeOff, Weekly } from '../../components/team/types.ts';
import { WarnList } from '../../components/team/util.tsx';
import { Button, Dialog, Empty, LoadError, Loading, Panel, PersonChip, Tag } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { fmtDay, fmtRange, weekday } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { act, patch, useOp } from '../../lib/live.ts';

function OffRow({ r, edit }: { r: TimeOff; edit: boolean }): React.JSX.Element {
  const decide = (verb: 'approve' | 'decline'): void => void act([patch(r.id, { status: verb === 'approve' ? 'approved' : 'declined' })], () => op(verb === 'approve' ? 'time-off.approve' : 'time-off.decline', { request: r.id }), TEAM_READS);
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 py-2" data-off={r.id}>
      <PersonChip name={r.display_name} colour={r.colour} size={26} className="min-w-[140px] flex-1" sub={t('tm.off.kind.' + (r.kind || 'other'))} />
      <span className="ro-mono ro-num text-[13px]">{fmtRange(r.from, r.to)}</span>
      {r.part !== 'full' && <Tag tone="faint">{t('tm.off.part.' + r.part)}</Tag>}
      {r.status === 'requested' && edit ? (
        <span className="ms-auto flex items-center gap-1.5">
          <Button size="sm" variant="ghost" icon={X} onClick={() => decide('decline')}>
            {t('tm.decline')}
          </Button>
          <Button size="sm" icon={Check} onClick={() => decide('approve')}>
            {t('tm.approve')}
          </Button>
        </span>
      ) : (
        <Tag tone={r.status === 'approved' ? 'good' : r.status === 'requested' ? 'warn' : 'faint'} className="ms-auto">
          {t('tm.off.status.' + r.status)}
        </Tag>
      )}
      {r.note !== '' && <span className="ro-wrap basis-full text-[12px] text-[var(--ro-muted)]">{r.note}</span>}
    </li>
  );
}

function swapWords(s: SwapView): string {
  const when = s.shift !== null ? fmtDay(s.shift.day, { weekday: true }) + ' ' + s.shift.start + ' ' + t('format.to') + ' ' + s.shift.end : '';
  if (s.kind === 'pick_up') return t('tm.sw.pick_up', { who: s.to?.display_name ?? '', when });
  if (s.kind === 'swap') return t('tm.sw.swap', { who: s.from?.display_name ?? '', other: s.to?.display_name ?? '', when, their: s.other_shift !== null ? fmtDay(s.other_shift.day, { weekday: true }) + ' ' + s.other_shift.start : '' });
  return s.to !== null ? t('tm.sw.give_to', { who: s.from?.display_name ?? '', other: s.to.display_name, when }) : t('tm.sw.give_any', { who: s.from?.display_name ?? '', when });
}

function SwapRow({ s, edit }: { s: SwapView; edit: boolean }): React.JSX.Element {
  const decide = (verb: 'approve' | 'decline'): void => void act([patch(s.id, { status: verb === 'approve' ? 'approved' : 'declined' })], () => op(verb === 'approve' ? 'swaps.approve' : 'swaps.decline', { swap: s.id }), TEAM_READS);
  const manager = s.waiting_for === 'manager';
  return (
    <li className="flex min-w-0 flex-col gap-1.5 py-2.5" data-swap={s.id}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <Repeat2 size={14} strokeWidth={1.9} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
        <span className="ro-wrap min-w-0 flex-1 text-[13px]">{swapWords(s)}</span>
        {manager && edit ? (
          <span className="flex items-center gap-1.5">
            <Button size="sm" variant="ghost" icon={X} onClick={() => decide('decline')}>
              {t('tm.decline')}
            </Button>
            <Button size="sm" icon={Check} onClick={() => decide('approve')}>
              {t('tm.approve')}
            </Button>
          </span>
        ) : (
          <Tag tone="faint">{manager ? t('tm.sw.waiting_manager') : t('tm.sw.waiting_colleague')}</Tag>
        )}
      </div>
      {s.warnings !== undefined && s.warnings.length > 0 && <WarnList list={s.warnings} className="ps-6" />}
      {s.note !== '' && <span className="ro-wrap ps-6 text-[12px] text-[var(--ro-muted)]">{s.note}</span>}
    </li>
  );
}

const MONDAY = '2026-11-16';

function AvailabilityCells({ w }: { w: Weekly | null }): React.JSX.Element {
  return (
    <span className="grid grid-cols-7 gap-1">
      {[1, 2, 3, 4, 5, 6, 7].map((i) => {
        const k = String(i);
        const mode = modeOf(w, k);
        const win = w?.[k]?.[0];
        const day = new Date(Date.parse(MONDAY + 'T12:00:00Z') + (i - 1) * 86400000).toISOString().slice(0, 10);
        return (
          <span key={k} title={mode === 'hours' && win !== undefined ? t('tm.av.cell_hours', { day: weekday(day, 'long'), from: win.from, to: win.to }) : weekday(day, 'long') + ': ' + (mode === 'off' ? t('tm.av.off') : t('tm.av.any'))} className="flex h-7 min-w-[40px] flex-col items-center justify-center rounded-[4px] border text-[10.5px] leading-3" style={mode === 'off' ? { borderStyle: 'dashed', borderColor: 'var(--ro-line)', color: 'var(--ro-faint)' } : mode === 'any' ? { borderColor: 'var(--ro-line)', background: 'var(--ro-sunk)', color: 'var(--ro-muted)' } : { borderColor: 'var(--ro-line-2)', color: 'var(--ro-ink)' }}>
            <span className="ro-label !text-[9.5px]">{weekday(day, 'narrow')}</span>
            {mode === 'hours' && win !== undefined && <span className="ro-mono ro-num">{win.from}</span>}
          </span>
        );
      })}
    </span>
  );
}

function AvailabilityDialog({ row, onClose }: { row: AvailabilityRow | null; onClose: () => void }): React.JSX.Element {
  const [w, setW] = useState<Weekly>(fullWeek(null));
  const [seen, setSeen] = useState('');
  const [busy, setBusy] = useState(false);
  if (row !== null && seen !== row.staff) {
    setSeen(row.staff);
    setW(fullWeek(row.weekly));
  }
  const save = async (): Promise<void> => {
    if (row === null) return;
    setBusy(true);
    const r = await act([], () => op('availability.save', { staff: row.staff, weekly: w }), TEAM_READS);
    setBusy(false);
    if (r !== null) onClose();
  };
  return (
    <Dialog
      open={row !== null}
      onClose={onClose}
      title={row !== null ? t('tm.av.title', { name: row.display_name }) : ''}
      width={520}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" onClick={() => void save()} busy={busy}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <AvailabilityEditor value={w} onChange={setW} />
    </Dialog>
  );
}

export function RequestsTab({ outlet }: { outlet: string }): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'team', 'edit');
  const off = useOp<TimeOff[]>('time-off.list', { outlet }, TEAM_READS, { keep: true, name: 'team.off' });
  const swaps = useOp<SwapView[]>('swaps.list', { outlet }, TEAM_READS, { keep: true, name: 'team.swaps' });
  const av = useOp<AvailabilityRow[]>('availability.list', { outlet }, TEAM_READS, { keep: true, name: 'team.av' });
  const [editing, setEditing] = useState<AvailabilityRow | null>(null);
  const openOff = (off.data ?? []).filter((r) => r.status === 'requested' || r.status === 'approved');
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-3 px-4 pb-24 pt-4 md:px-6 md:pb-10">
      <Panel index="01" label={t('tm.req.time_off')}>
        {off.data === null ? (
          off.error !== null ? <LoadError message={off.error} onRetry={off.reload} /> : <Loading />
        ) : openOff.length === 0 ? (
          <Empty icon={CalendarOff} title={t('tm.req.no_time_off')} />
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
            {openOff.map((r) => (
              <OffRow key={r.id} r={r} edit={edit} />
            ))}
          </ul>
        )}
      </Panel>
      <Panel index="02" label={t('tm.req.swaps')}>
        {swaps.data === null ? (
          swaps.error !== null ? <LoadError message={swaps.error} onRetry={swaps.reload} /> : <Loading />
        ) : swaps.data.length === 0 ? (
          <Empty icon={Repeat2} title={t('tm.req.no_swaps')} />
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
            {swaps.data.map((s) => (
              <SwapRow key={s.id} s={s} edit={edit} />
            ))}
          </ul>
        )}
      </Panel>
      <Panel index="03" label={t('tm.req.availability')}>
        {av.data === null ? (
          av.error !== null ? <LoadError message={av.error} onRetry={av.reload} /> : <Loading />
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
            {av.data.map((r) => (
              <li key={r.staff}>
                <button type="button" disabled={!edit} onClick={() => setEditing(r)} className="ro-focus flex w-full min-w-0 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[var(--ro-radius-sm)] px-1 py-2 text-start transition-colors hover:bg-[var(--ro-hover)] disabled:cursor-default" data-av={r.staff}>
                  <PersonChip name={r.display_name} colour={r.colour} size={26} className="min-w-[140px] flex-1" />
                  <AvailabilityCells w={r.weekly} />
                  <ArrowRight size={13} aria-hidden className="text-[var(--ro-faint)] rtl:-scale-x-100" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <AvailabilityDialog row={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
