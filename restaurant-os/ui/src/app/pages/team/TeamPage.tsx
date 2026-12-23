/**
 * The Team place: Schedule (the week grid with the labour strip), Requests
 * (time off, swaps and open shifts, availability), Timesheets, Tips and
 * Settings (labour rules). One primary action per tab: Publish on the
 * schedule, Approve on timesheets, Run tips on tips.
 */
import { useEffect, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, ClipboardCheck, Coins, Copy, Eraser, Inbox, Send, Settings2, Sparkle, Target as TargetIcon, UserPlus } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Dialog, Empty, Field, IconButton, LoadError, Loading, Menu, MenuItem, MoneyInput, PageHeader, PercentInput, Segmented, Tabs, Tag, confirmAsk, majorParam, toast } from '../../components/ui.tsx';
import type { TabDef } from '../../components/ui.tsx';
import { ShiftDialog } from '../../components/team/ShiftDialog.tsx';
import type { ShiftDraft } from '../../components/team/ShiftDialog.tsx';
import { PersonSheet } from '../../components/team/PersonSheet.tsx';
import { TEAM_READS } from '../../components/team/types.ts';
import type { Person, Shift, StripDay, WeekData } from '../../components/team/types.ts';
import { WeekGrid } from '../../components/team/WeekGrid.tsx';
import { askToast } from '../../components/agent.tsx';
import type { AskAnswer } from '../../components/agent.tsx';
import { money, span } from '../../components/team/util.tsx';
import { op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { addDays, ago, fmtDay, fmtRange } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { act, insert, patch, tempId, useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';
import { RequestsTab } from './Requests.tsx';
import { TeamSettings } from './Settings.tsx';
import { TimesheetsTab } from './Timesheets.tsx';
import { TipsTab } from './Tips.tsx';

type Tab = 'schedule' | 'requests' | 'timesheets' | 'tips' | 'settings';

/** The week's state in a word: new, draft, published (version), or changes waiting. */
function WeekStatus({ d }: { d: WeekData }): React.JSX.Element {
  if (d.status === 'new') return <Tag tone="faint">{t('tm.status.new')}</Tag>;
  if (d.status === 'draft') return <Tag tone="neutral">{t('tm.status.draft')}</Tag>;
  if (d.status === 'changed') return <Tag tone="warn">{t('tm.status.changed', { n: d.unpublished })}</Tag>;
  return <Tag tone="good">{t('tm.status.published', { v: d.record?.published_version ?? 1 })}</Tag>;
}

function SalesDialog({ day, data, onClose }: { day: StripDay | null; data: WeekData; onClose: () => void }): React.JSX.Element {
  const [v, setV] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = data.outlet.currency;
  const open = day !== null;
  const [seen, setSeen] = useState<string>('');
  if (day !== null && seen !== day.day) {
    setSeen(day.day);
    setV(day.sales_minor);
  }
  const save = async (clear: boolean): Promise<void> => {
    if (day === null) return;
    setBusy(true);
    const r = await act([], () => op('schedule.forecast-set', { outlet: data.outlet.id, day: day.day, sales: clear ? '' : majorParam(v, cur) }), TEAM_READS);
    setBusy(false);
    if (r !== null) onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={day !== null ? t('tm.sales_title', { day: fmtDay(day.day, { weekday: true }) }) : ''}
      width={400}
      footer={
        <>
          {day !== null && day.source === 'override' && (
            <Button onClick={() => void save(true)} disabled={busy} className="me-auto">
              {t('tm.sales_use_forecast')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" onClick={() => void save(false)} busy={busy} disabled={v === null}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      {day !== null && (
        <div className="flex flex-col gap-3">
          <Field label={t('tm.sales_expected')} help={t('tm.sales_help', { n: day.samples })}>
            <MoneyInput value={v} onChange={setV} currency={cur} label={t('tm.sales_expected')} autoFocus />
          </Field>
          <div className="flex items-baseline gap-2 text-[12px]">
            <span className="ro-label">{t('tm.sales_forecast')}</span>
            <span className="ro-mono ro-num">{money(day.forecast_minor, cur)}</span>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function TargetDialog({ open, data, onClose }: { open: boolean; data: WeekData; onClose: () => void }): React.JSX.Element {
  const tg = data.strip.target;
  const [kind, setKind] = useState<'pct' | 'splh'>(tg.kind);
  const [bp, setBp] = useState<number | null>(tg.kind === 'pct' ? tg.value : 2800);
  const [splh, setSplh] = useState<number | null>(tg.kind === 'splh' ? tg.value : null);
  const [busy, setBusy] = useState(false);
  const save = async (): Promise<void> => {
    setBusy(true);
    const value = kind === 'pct' ? String(bp ?? '') : majorParam(splh, data.outlet.currency);
    const r = await act([], () => op('schedule.target', { outlet: data.outlet.id, week: data.week, kind, value }), TEAM_READS);
    setBusy(false);
    if (r !== null) onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('tm.target_week')}
      width={400}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" onClick={() => void save()} busy={busy}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Segmented<'pct' | 'splh'> value={kind} onChange={setKind} label={t('tm.target_kind')} options={[{ value: 'pct', label: t('tm.strip.pct') }, { value: 'splh', label: t('tm.strip.splh') }]} />
        {kind === 'pct' ? (
          <Field label={t('tm.target_pct')} help={t('tm.target_pct_help')}>
            <PercentInput value={bp} onChange={setBp} label={t('tm.target_pct')} />
          </Field>
        ) : (
          <Field label={t('tm.target_splh')} help={t('tm.target_splh_help')}>
            <MoneyInput value={splh} onChange={setSplh} currency={data.outlet.currency} label={t('tm.target_splh')} />
          </Field>
        )}
      </div>
    </Dialog>
  );
}

/** True on screens at least 1280 px wide (the toolbar has room for every action). */
function useWide(): boolean {
  const q = '(min-width: 1280px)';
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = (): void => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

/** Move or copy a shift to another person or day (the grid's drag), shown at once. */
async function moveShift(s: Shift, to: { staff: string; day: string }, copy: boolean, outlet: string): Promise<boolean> {
  if (copy) {
    const r = await act([insert('shifts', { ...s, id: tempId(), staff: to.staff, day: to.day, status: 'draft', changed: false, warnings: [] }, 'end')], () => op('roster.add', { outlet, staff: to.staff, day: to.day, start: s.start, end: s.end, break_min: s.break_min, role: s.role || undefined, station: s.station, note: s.note }), TEAM_READS);
    return r !== null;
  }
  const r = await act([patch(s.id, { staff: to.staff, day: to.day })], () => op('roster.update', { shift: s.id, staff: to.staff, day: to.day }), TEAM_READS);
  return r !== null;
}

function Schedule({ week, data, live }: { week: string; data: WeekData | null; live: { error: string | null; reload: () => void } }): React.JSX.Element {
  const [draft, setDraft] = useState<ShiftDraft | null>(null);
  const [person, setPerson] = useState<Person | null>(null);
  const [sales, setSales] = useState<StripDay | null>(null);
  const [target, setTarget] = useState(false);
  const [busy, setBusy] = useState<string>('');
  const wide = useWide();
  if (data === null) return <div className="flex flex-1 items-center justify-center">{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</div>;
  const d = data;
  const go = (w: string): void => setQuery({ week: w === '' ? null : w });
  const lastTimes = (staff: string): { start: string; end: string } => {
    const mine = d.shifts.filter((s) => s.staff === staff);
    const last = mine[mine.length - 1];
    return last !== undefined ? { start: last.start, end: last.end } : { start: '09:00', end: '17:00' };
  };
  const copyWeek = async (): Promise<void> => {
    setBusy('copy');
    const r = await act([], () => op<{ copied: number; skipped: number }>('schedule.copy', { outlet: d.outlet.id, week: d.week }), TEAM_READS);
    setBusy('');
    if (r !== null) toast.success(t('tm.copied', { n: r.copied }));
  };
  const askAgent = async (): Promise<void> => {
    setBusy('agent');
    const r = await act([], () => op<{ asked: boolean; already: boolean; agent_ask?: AskAnswer }>('schedule.ask-draft', { outlet: d.outlet.id, week: d.week }), TEAM_READS);
    setBusy('');
    if (r !== null) askToast(r, t('tm.agent_asked'), t('tm.agent_already'));
  };
  const clear = async (): Promise<void> => {
    if (!(await confirmAsk(t('tm.clear_ask'), t('tm.clear')))) return;
    await act([], () => op('schedule.clear', { outlet: d.outlet.id, week: d.week, confirm: true }), TEAM_READS);
  };
  const ask = d.record?.ask ?? null;
  const asking = ask !== null && ask.open;
  const showFrom = d.days[0] ?? week;
  // While another week loads, the last one stays dimmed and nothing on it can be pressed.
  const stale = week !== '' && !d.days.includes(week);
  return (
    <div className={cn('flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-3 transition-opacity duration-150 md:px-6', stale && 'pointer-events-none opacity-50')} aria-busy={stale} data-stale={stale ? '' : undefined}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center gap-1">
          <IconButton icon={ChevronLeft} label={t('tm.prev_week')} onClick={() => go(addDays(showFrom, -7))} />
          <span className="ro-mono ro-num min-w-[128px] text-center text-[13px] font-semibold" data-week={d.week}>
            {fmtRange(d.days[0] ?? '', d.days[6] ?? '')}
          </span>
          <IconButton icon={ChevronRight} label={t('tm.next_week')} onClick={() => go(addDays(showFrom, 7))} />
          {!d.days.includes(d.today) && (
            <Button size="sm" variant="ghost" onClick={() => go('')}>
              {t('tm.this_week')}
            </Button>
          )}
        </div>
        <WeekStatus d={d} />
        {d.rules.name !== '' && (
          <span className="ro-label hidden truncate xl:inline" title={d.rules.name}>
            {d.rules.name}
          </span>
        )}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {d.can.edit && d.people.filter((p) => !p.away).length <= 1 && (
            <Button icon={UserPlus} onClick={() => (window.location.hash = '#/settings/staff')}>
              {t('tm.add_staff')}
            </Button>
          )}
          {d.can.edit && !asking && (
            <Button icon={Sparkle} onClick={() => void askAgent()} busy={busy === 'agent'} data-agent-draft="">
              {t('tm.draft_agent')}
            </Button>
          )}
          {asking && (
            <span className="inline-flex items-center gap-1.5 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] px-2.5 py-1 text-[12px]" data-agent-working="">
              <Sparkle size={13} strokeWidth={2} aria-hidden className="text-[var(--ro-ink)]" />
              {t('tm.agent_drafting', { when: ago(ask.asked_at) })}
            </span>
          )}
          {d.can.edit && wide && (
            <Button icon={Copy} onClick={() => void copyWeek()} busy={busy === 'copy'}>
              {t('tm.copy_last')}
            </Button>
          )}
          {d.can.edit && (
            <Menu icon={Settings2} label={t('tm.more')} width={230}>
              {(close) => (
                <>
                  {!wide && (
                    <MenuItem
                      icon={Copy}
                      onClick={() => {
                        close();
                        void copyWeek();
                      }}
                    >
                      {t('tm.copy_last')}
                    </MenuItem>
                  )}
                  <MenuItem
                    icon={TargetIcon}
                    onClick={() => {
                      close();
                      setTarget(true);
                    }}
                  >
                    {t('tm.target_week')}
                  </MenuItem>
                  <MenuItem
                    icon={Eraser}
                    danger
                    onClick={() => {
                      close();
                      void clear();
                    }}
                  >
                    {t('tm.clear')}
                  </MenuItem>
                </>
              )}
            </Menu>
          )}
        </div>
      </div>
      {d.record?.notes !== undefined && d.record.notes !== '' && ask !== null && ask.ended_at !== '' && (
        <div className="flex min-w-0 items-start gap-2 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2 text-[13px]" data-agent-note="">
          <Sparkle size={14} strokeWidth={2} aria-hidden className="mt-0.5 shrink-0" />
          <span className="ro-wrap min-w-0">{d.record.notes}</span>
        </div>
      )}
      <WeekGrid
        data={d}
        canEdit={d.can.edit}
        onOpen={(s) => setDraft({ shift: s, staff: s.staff, day: s.day, start: s.start, end: s.end })}
        onAdd={(staff, day) => setDraft({ staff, day, ...lastTimes(staff) })}
        onPerson={setPerson}
        onMove={(s, to, copy) => moveShift(s, to, copy, d.outlet.id)}
        onResize={async (s, tm) => (await act([patch(s.id, { start: tm.start, end: tm.end, paid_min: Math.max(0, span(tm.start, tm.end) - s.break_min) })], () => op('roster.update', { shift: s.id, start: tm.start, end: tm.end }), TEAM_READS)) !== null}
        onSales={setSales}
      />
      <ShiftDialog draft={draft} data={d} onClose={() => setDraft(null)} />
      <PersonSheet person={person} data={d} onClose={() => setPerson(null)} />
      <SalesDialog day={sales} data={d} onClose={() => setSales(null)} />
      {target && <TargetDialog open={target} data={d} onClose={() => setTarget(false)} />}
    </div>
  );
}

export function TeamPage({ query }: PageProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const edit = can(who, 'team', 'edit');
  const tabQ = query.get('tab') ?? 'schedule';
  const tab: Tab = ['requests', 'timesheets', 'tips'].includes(tabQ) || (tabQ === 'settings' && edit) ? (tabQ as Tab) : 'schedule';
  const week = query.get('week') ?? '';
  const live = useOp<WeekData>('schedule.week', { outlet, week: week || undefined }, TEAM_READS, { keep: true, name: 'team.week', minGap: 1500 });
  const d = live.data;
  const [publishing, setPublishing] = useState(false);
  const waiting = d !== null ? d.waiting.swaps + d.waiting.time_off : 0;
  const tabs: TabDef<Tab>[] = [
    { value: 'schedule', label: t('tm.tab.schedule'), icon: CalendarClock },
    { value: 'requests', label: t('tm.tab.requests'), icon: Inbox, count: waiting > 0 ? waiting : undefined, countText: tn('tm.tab.waiting_n', waiting) },
    { value: 'timesheets', label: t('tm.tab.timesheets'), icon: ClipboardCheck },
    { value: 'tips', label: t('tm.tab.tips'), icon: Coins },
    ...(edit ? [{ value: 'settings' as Tab, label: t('tm.tab.settings'), icon: Settings2 }] : []),
  ];
  const publish = async (): Promise<void> => {
    if (d === null) return;
    if (!(await confirmAsk(t('tm.publish_ask', { week: fmtRange(d.days[0] ?? '', d.days[6] ?? '') }), t('tm.publish'), 'primary'))) return;
    setPublishing(true);
    const r = await act([], () => op<{ notified: unknown[]; changes: number }>('schedule.publish', { outlet: d.outlet.id, week: d.week }), TEAM_READS);
    setPublishing(false);
    if (r !== null) toast.success(t('tm.published', { n: r.notified.length }));
  };
  const canPublish = d !== null && d.can.publish && d.shifts.length > 0 && (d.status === 'draft' || d.status === 'changed');
  return (
    <div className="flex h-full min-h-0 flex-col max-md:pb-[calc(56px+env(safe-area-inset-bottom))]">
      <PageHeader title={t('tm.title')}>
        {tab === 'schedule' && d !== null && d.can.publish && (
          <Button variant="primary" icon={Send} onClick={() => void publish()} busy={publishing} disabled={!canPublish} data-publish="">
            {d.status === 'changed' ? t('tm.publish_changes', { n: d.unpublished }) : t('tm.publish')}
          </Button>
        )}
      </PageHeader>
      <div className="px-4 md:px-6">
        <Tabs value={tab} onChange={(v) => setQuery({ tab: v === 'schedule' ? null : v })} tabs={tabs} label={t('tm.title')} />
      </div>
      {tab === 'schedule' ? (
        d !== null && d.people.length === 0 && d.shifts.length === 0 ? (
          <Empty icon={CalendarClock} title={t('tm.no_staff')} className="flex-1" action={<Button onClick={() => (window.location.hash = '#/settings/staff')}>{t('tm.add_staff')}</Button>} />
        ) : (
          <Schedule week={week} data={d} live={live} />
        )
      ) : tab === 'requests' ? (
        <RequestsTab outlet={outlet} />
      ) : tab === 'timesheets' ? (
        <TimesheetsTab outlet={outlet} query={query} />
      ) : tab === 'tips' ? (
        <TipsTab outlet={outlet} query={query} />
      ) : (
        <div className="mx-auto w-full max-w-[920px] px-4 pb-24 pt-4 md:px-6 md:pb-10">
          <TeamSettings outlet={outlet} />
        </div>
      )}
    </div>
  );
}
