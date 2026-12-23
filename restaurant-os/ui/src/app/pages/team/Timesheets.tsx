/**
 * Timesheets of a period (a schedule week by default): every person's worked
 * time against the schedule, regular and overtime by the rules, breaks,
 * tips, with the exceptions first. Open a person to see each day's punches
 * and fix one (with a reason). Approve the clean ones in one go (the
 * primary), then export payroll.
 */
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardCheck, Download, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { TEAM_READS } from '../../components/team/types.ts';
import type { PeriodData, Punch, Sheet, SheetDay } from '../../components/team/types.ts';
import { dur, money } from '../../components/team/util.tsx';
import { Button, DataTable, DayPicker, Dialog, Empty, Field, IconButton, Input, LoadError, Loading, Panel, PersonChip, Select, Sheet as Drawer, SheetHeader, Tag } from '../../components/ui.tsx';
import type { Column, Tone } from '../../components/ui.tsx';
import { op, saveText } from '../../lib/api.ts';
import { addDays, fmtDay, fmtRange, outletZone, time } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { act, useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';

const EX_TONE: Record<string, Tone> = { missed_out: 'bad', no_show: 'bad', late: 'warn', early_out: 'warn', no_break: 'warn', unscheduled: 'neutral', flagged: 'warn', edited: 'faint', overtime: 'warn' };

function localParts(iso: string): { day: string; hm: string } {
  const d = new Date(iso.replace(' ', 'T'));
  const z = outletZone();
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  return { day, hm };
}

function otText(s: Sheet): string {
  return s.totals.ot.map((o) => t('tm.ts.ot_at', { d: dur(o.minutes), m: String(o.multiplier) })).join(', ');
}

function PunchDialog({ edit, outlet, staff, onClose }: { edit: { punch?: Punch | undefined; day: string } | null; outlet: string; staff: string; onClose: () => void }): React.JSX.Element {
  const [kind, setKind] = useState<Punch['kind']>('out');
  const [day, setDay] = useState('');
  const [hm, setHm] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState<string>('');
  const key = edit === null ? '' : (edit.punch?.id ?? 'new') + edit.day;
  if (edit !== null && seen !== key) {
    setSeen(key);
    const lp = edit.punch !== undefined ? localParts(edit.punch.at) : { day: edit.day, hm: '' };
    setKind(edit.punch?.kind ?? 'out');
    setDay(lp.day);
    setHm(lp.hm);
    setReason('');
  }
  const save = async (del: boolean): Promise<void> => {
    if (edit === null) return;
    setBusy(true);
    const p = edit.punch;
    const r = await act([], () => (p !== undefined ? op('clock.edit', del ? { punch: p.id, delete: true, reason } : { punch: p.id, at: day + ' ' + hm, reason }) : op('clock.edit', { outlet, staff, kind, at: day + ' ' + hm, reason })), TEAM_READS);
    setBusy(false);
    if (r !== null) onClose();
  };
  const ok = reason.trim() !== '' && day !== '' && /^\d{2}:\d{2}$/.test(hm);
  return (
    <Dialog
      open={edit !== null}
      onClose={onClose}
      title={edit?.punch !== undefined ? t('tm.ts.edit_punch') : t('tm.ts.add_punch')}
      width={420}
      footer={
        <>
          {edit?.punch !== undefined && (
            <Button variant="danger" icon={Trash2} onClick={() => void save(true)} disabled={busy || reason.trim() === ''} className="me-auto">
              {t('tm.remove')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" onClick={() => void save(false)} busy={busy} disabled={!ok}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {edit?.punch === undefined && (
          <Field label={t('tm.ts.kind')}>
            <Select value={kind} onChange={(e) => setKind(e.target.value as Punch['kind'])} aria-label={t('tm.ts.kind')}>
              {(['in', 'break_start', 'break_end', 'out'] as const).map((k) => (
                <option key={k} value={k}>
                  {t('tm.punch.' + k)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('tm.day')}>
            <DayPicker value={day} onChange={setDay} label={t('tm.day')} />
          </Field>
          <Field label={t('tm.ts.time')}>
            <Input type="time" value={hm} onChange={(e) => setHm(e.target.value)} aria-label={t('tm.ts.time')} />
          </Field>
        </div>
        <Field label={t('tm.ts.reason')}>
          <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder={t('tm.ts.reason_ph')} />
        </Field>
      </div>
    </Dialog>
  );
}

function DayBlock({ d, canEdit, onPunch }: { d: SheetDay; canEdit: boolean; onPunch: (p: Punch | undefined, day: string) => void }): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 py-2.5" data-sheet-day={d.day}>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-[13px] font-semibold">{fmtDay(d.day, { weekday: true })}</span>
        {d.holiday && <Tag tone="lh">{t('tm.holiday')}</Tag>}
        {d.scheduled.length > 0 && <span className="ro-num text-[12px] text-[var(--ro-muted)]">{t('tm.ts.sched_at', { v: d.scheduled.map((x) => x.start + ' ' + t('format.to') + ' ' + x.end).join(', ') })}</span>}
        <span className="ro-num ms-auto text-[13px] font-semibold">{t('tm.worked_h', { h: dur(d.paid_min) })}</span>
      </div>
      {d.exceptions.length > 0 && (
        <span className="flex flex-wrap gap-1">
          {d.exceptions.map((c) => (
            <Tag key={c} tone={EX_TONE[c] ?? 'neutral'}>
              {t('tm.ex.' + c)}
            </Tag>
          ))}
        </span>
      )}
      <ul className="flex flex-wrap gap-1.5">
        {(d.punches ?? []).map((p) => (
          <li key={p.id}>
            <button type="button" disabled={!canEdit} onClick={() => onPunch(p, d.day)} className="ro-focus inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-2 py-1 text-[12px] transition-colors hover:bg-[var(--ro-hover)] disabled:cursor-default" title={p.flag_reason || p.edit_reason || undefined}>
              <span className="text-[var(--ro-muted)]">{t('tm.punch.' + p.kind)}</span>
              <span className="ro-mono ro-num">{time(p.at)}</span>
              {p.source !== 'kiosk' && <span className="ro-label">{t('tm.src.' + p.source)}</span>}
              {p.flagged && <span className="size-1.5 rounded-full bg-[var(--ro-warn)]" aria-label={p.flag_reason} />}
            </button>
          </li>
        ))}
        {canEdit && (
          <li>
            <Button size="sm" variant="ghost" icon={Plus} onClick={() => onPunch(undefined, d.day)}>
              {t('tm.ts.add_punch')}
            </Button>
          </li>
        )}
      </ul>
    </div>
  );
}

function SheetDrawer({ id, period, outlet, onClose }: { id: string | null; period: PeriodData; outlet: string; onClose: () => void }): React.JSX.Element {
  const live = useOp<Sheet>('timesheets.get', { outlet, staff: id ?? undefined, from: period.from, to: period.to }, TEAM_READS, { skip: id === null, name: 'team.sheet' });
  const [punch, setPunch] = useState<{ punch?: Punch | undefined; day: string } | null>(null);
  const s = live.data !== null && live.data.staff.id === id ? live.data : null;
  const open = s?.status === 'open';
  const approve = (): void => void act([], () => op('timesheets.approve', { outlet, from: period.from, to: period.to, staff: id }), TEAM_READS);
  const reopen = (): void => void act([], () => op('timesheets.reopen', { outlet, from: period.from, to: period.to, staff: id }), TEAM_READS);
  return (
    <Drawer open={id !== null} onClose={onClose} label={s?.staff.display_name ?? ''} width={560}>
      <SheetHeader
        title={s !== null ? <PersonChip name={s.staff.display_name} colour={s.staff.colour} sub={fmtRange(period.from, period.to)} /> : ''}
        onClose={onClose}
        actions={
          s !== null && period.can.approve ? (
            open ? (
              <Button variant="primary" icon={ClipboardCheck} onClick={approve}>
                {t('tm.approve')}
              </Button>
            ) : s.status === 'approved' ? (
              <Button icon={RotateCcw} onClick={reopen}>
                {t('tm.ts.reopen')}
              </Button>
            ) : undefined
          ) : undefined
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {s === null ? (
          live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
              {[
                [t('tm.ts.worked'), dur(s.totals.paid_min)],
                [t('tm.ts.scheduled'), dur(s.totals.scheduled_min)],
                [t('tm.ts.regular'), dur(s.totals.regular_min)],
                ...(s.totals.ot.length > 0 ? [[t('tm.ts.overtime'), otText(s)]] : []),
                ...(s.totals.holiday_min > 0 ? [[t('tm.holiday'), dur(s.totals.holiday_min + s.totals.holiday_ot_min)]] : []),
                ...(s.totals.tips_minor > 0 ? [[t('tm.ts.tips'), money(s.totals.tips_minor, period.currency)]] : []),
              ].map(([k, v]) => (
                <span key={k} className="inline-flex items-baseline gap-1.5">
                  <span className="ro-mono ro-num text-[14px] font-semibold">{v}</span>
                  <span className="ro-label">{k}</span>
                </span>
              ))}
              <Tag tone={s.status === 'open' ? 'neutral' : 'good'}>{t('tm.ts.status.' + s.status)}</Tag>
            </div>
            <div className="ro-panel divide-y divide-[var(--ro-hair)] px-3.5">
              {s.days.length === 0 ? <Empty icon={ClipboardCheck} title={t('tm.ts.no_days')} /> : s.days.map((d) => <DayBlock key={d.day} d={d} canEdit={open && period.can.approve} onPunch={(p, day) => setPunch({ punch: p, day })} />)}
            </div>
          </div>
        )}
      </div>
      <PunchDialog edit={punch} outlet={outlet} staff={id ?? ''} onClose={() => setPunch(null)} />
    </Drawer>
  );
}

export function TimesheetsTab({ outlet, query }: { outlet: string; query: URLSearchParams }): React.JSX.Element {
  const from = query.get('from') ?? '';
  const to = query.get('to') ?? '';
  const live = useOp<PeriodData>('timesheets.period', { outlet, from: from || undefined, to: to || undefined }, TEAM_READS, { keep: true, name: 'team.period' });
  const d = live.data;
  const [open, setOpen] = useState<string | null>(query.get('staff'));
  const [busy, setBusy] = useState('');
  const cols = useMemo<Column<Sheet>[]>(
    () => [
      { key: 'who', label: t('tm.person'), width: 'minmax(150px,1.5fr)', phone: 'title', sort: (r) => r.staff.display_name, render: (r) => <PersonChip name={r.staff.display_name} colour={r.staff.colour} size={24} /> },
      { key: 'sched', label: t('tm.ts.scheduled'), width: '96px', align: 'right', mono: true, sort: (r) => r.totals.scheduled_min, render: (r) => dur(r.totals.scheduled_min) },
      { key: 'worked', label: t('tm.ts.worked'), width: '96px', align: 'right', mono: true, phone: 'end', sort: (r) => r.totals.paid_min, render: (r) => dur(r.totals.paid_min) },
      { key: 'ot', label: t('tm.ts.overtime'), width: 'minmax(140px,1fr)', mono: true, sort: (r) => r.totals.ot.reduce((a, o) => a + o.minutes, 0), render: (r) => <span className={r.totals.ot.length > 0 ? 'text-[var(--ro-warn)]' : 'text-[var(--ro-faint)]'}>{otText(r)}</span> },
      { key: 'brk', label: t('tm.ts.breaks'), width: '108px', align: 'right', mono: true, hideBelow: 'xl', render: (r) => dur(r.totals.break_min) },
      { key: 'tips', label: t('tm.ts.tips'), width: '100px', align: 'right', mono: true, hideBelow: 'xl', render: (r) => (r.totals.tips_minor > 0 ? money(r.totals.tips_minor, d?.currency ?? '') : '') },
      {
        key: 'ex',
        label: t('tm.ts.exceptions'),
        width: 'minmax(120px,1.4fr)',
        render: (r) => (
          <span className="flex flex-wrap gap-1">
            {Array.from(new Set(r.exceptions.map((x) => x.code))).map((c) => (
              <Tag key={c} tone={EX_TONE[c] ?? 'neutral'}>
                {t('tm.ex.' + c)}
              </Tag>
            ))}
          </span>
        ),
      },
      { key: 'st', label: t('tm.ts.status'), width: '104px', sort: (r) => r.status, render: (r) => <Tag tone={r.status === 'open' ? 'neutral' : 'good'}>{t('tm.ts.status.' + r.status)}</Tag> },
    ],
    [d?.currency],
  );
  if (d === null) return <div className="flex flex-1 items-center justify-center">{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</div>;
  const span = Math.round((Date.parse(d.to) - Date.parse(d.from)) / 86400000) + 1;
  const go = (n: number): void => setQuery({ from: addDays(d.from, n * span), to: addDays(d.to, n * span), staff: null });
  const clean = d.sheets.filter((s) => s.status === 'open' && !s.exceptions.some((x) => x.code === 'missed_out') && !s.days.some((x) => x.open)).length;
  const approveAll = async (): Promise<void> => {
    setBusy('approve');
    await act([], () => op('timesheets.approve', { outlet, from: d.from, to: d.to, all: true }), TEAM_READS);
    setBusy('');
  };
  const exportPayroll = async (): Promise<void> => {
    setBusy('export');
    const r = await act([], () => op<{ csv: string; file_name: string }>('timesheets.export', { outlet, from: d.from, to: d.to }), TEAM_READS);
    setBusy('');
    if (r !== null) saveText(r.csv, r.file_name);
  };
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-3 px-4 pb-24 pt-3 md:px-6 md:pb-10">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1">
          <IconButton icon={ChevronLeft} label={t('tm.prev_period')} onClick={() => go(-1)} />
          <span className="ro-mono ro-num min-w-[128px] text-center text-[13px] font-semibold" data-period={d.from}>
            {fmtRange(d.from, d.to)}
          </span>
          <IconButton icon={ChevronRight} label={t('tm.next_period')} onClick={() => go(1)} />
        </div>
        <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          {[
            [d.counts.people, tn('tm.ts.people_word', d.counts.people), ''],
            [d.counts.exceptions, tn('tm.ts.to_review', d.counts.exceptions), d.counts.exceptions > 0 ? 'var(--ro-warn)' : ''],
            [d.counts.approved, t('tm.ts.status.approved'), ''],
            [d.counts.exported, t('tm.ts.status.exported'), ''],
          ].map(([n, l, c]) => (
            <span key={String(l)} className="inline-flex items-baseline gap-1.5">
              <span className="ro-mono ro-num text-[15px] font-semibold" style={c !== '' ? { color: String(c) } : undefined}>
                {n}
              </span>
              <span className="ro-label">{l}</span>
            </span>
          ))}
        </span>
        {d.can.approve && (
          <span className="ms-auto flex flex-wrap items-center gap-2">
            <Button icon={Download} onClick={() => void exportPayroll()} busy={busy === 'export'} disabled={d.counts.approved + d.counts.exported === 0} data-export-payroll="">
              {t('tm.ts.export')}
            </Button>
            <Button variant="primary" icon={ClipboardCheck} onClick={() => void approveAll()} busy={busy === 'approve'} disabled={clean === 0} data-approve-all="">
              {clean > 0 ? tn('tm.ts.approve_sheets', clean) : t('tm.approve')}
            </Button>
          </span>
        )}
      </div>
      <Panel flush>
        <DataTable columns={cols} rows={d.sheets} rowKey={(r) => r.staff.id} onRowClick={(r) => setOpen(r.staff.id)} label={t('tm.tab.timesheets')} empty={<Empty icon={ClipboardCheck} title={t('tm.ts.empty')} />} />
      </Panel>
      <SheetDrawer id={open} period={d} outlet={outlet} onClose={() => setOpen(null)} />
    </div>
  );
}
