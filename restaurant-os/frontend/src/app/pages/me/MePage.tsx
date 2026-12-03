/**
 * Your own page (/me), for a member linked to a staff record, built for a
 * phone: the clock (one action that fits; the phone shares its location
 * when the outlet has a geofence, and a punch outside it is flagged, never
 * refused), your next shifts (give one away), open shifts you could take,
 * shifts colleagues offer, time off, availability and your tips.
 */
import { useEffect, useState } from 'react';
import { CalendarOff, Clock3, Coffee, Coins, Hand, LogIn, LogOut, Repeat2, Send } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AvailabilityEditor, fullWeek } from '../../components/team/Availability.tsx';
import { TEAM_READS } from '../../components/team/types.ts';
import type { ClockState, MeData, Weekly } from '../../components/team/types.ts';
import { dur, money } from '../../components/team/util.tsx';
import { Button, DayPicker, Dialog, Empty, Field, LoadError, Loading, PageBody, PageHeader, Panel, Segmented, Select, Tag, Textarea, toast } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { useOutlet } from '../../lib/auth.tsx';
import { fmtDay, fmtRange, relDay, time, today } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { act, patch, useOp } from '../../lib/live.ts';
import { PhotoEdit } from '../../components/team/StaffPhoto.tsx';

type Kind = ClockState['primary'];
const ICON: Record<Kind, LucideIcon> = { in: LogIn, out: LogOut, break_start: Coffee, break_end: Clock3 };

function where(): Promise<{ lat: number; lng: number; accuracy: number } | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  });
}

function TimeOffDialog({ open, onClose }: { open: boolean; onClose: () => void }): React.JSX.Element {
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [part, setPart] = useState<'full' | 'am' | 'pm'>('full');
  const [kind, setKind] = useState('holiday');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (): Promise<void> => {
    setBusy(true);
    const r = await act([], () => op('time-off.request', { from, to: part === 'full' ? to : from, part, kind, note }), TEAM_READS);
    setBusy(false);
    if (r !== null) {
      toast.success(t('tm.me.off_sent'));
      onClose();
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('tm.me.request_off')}
      width={440}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" onClick={() => void save()} busy={busy}>
            {t('tm.me.send')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Segmented<'full' | 'am' | 'pm'> value={part} onChange={setPart} label={t('tm.me.part')} options={[{ value: 'full', label: t('tm.off.part.full') }, { value: 'am', label: t('tm.off.part.am') }, { value: 'pm', label: t('tm.off.part.pm') }]} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('tm.tips.from')}>
            <DayPicker
              value={from}
              onChange={(v) => {
                setFrom(v);
                if (to < v) setTo(v);
              }}
              label={t('tm.tips.from')}
              min={today()}
            />
          </Field>
          {part === 'full' && (
            <Field label={t('tm.tips.to')}>
              <DayPicker value={to} onChange={setTo} min={from} label={t('tm.tips.to')} />
            </Field>
          )}
        </div>
        <Field label={t('tm.me.kind')}>
          <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label={t('tm.me.kind')}>
            {['holiday', 'sick', 'personal', 'other'].map((k) => (
              <option key={k} value={k}>
                {t('tm.off.kind.' + k)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('tm.note')} optional>
          <Textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

export function MePage(): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const live = useOp<MeData>('team.me', { outlet }, TEAM_READS, { name: 'team.me', keep: true });
  const d = live.data;
  const [busy, setBusy] = useState('');
  const [offOpen, setOffOpen] = useState(false);
  const [weekly, setWeekly] = useState<Weekly>(fullWeek(null));
  useEffect(() => {
    if (d !== null) setWeekly(fullWeek(d.availability.weekly));
  }, [d]);
  if (d === null) {
    return (
      <>
        <PageHeader title={t('tm.me.title')} />
        <PageBody>{live.error !== null ? live.code === 'no_staff' ? <Empty icon={Clock3} title={t('tm.me.not_linked')} /> : <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</PageBody>
      </>
    );
  }
  const c = d.clock;
  const punch = async (kind: Kind): Promise<void> => {
    setBusy(kind);
    const geo = c.geofence ? await where() : null;
    const r = await act([], () => op<ClockState>('clock.punch', { outlet, kind, ...(geo !== null ? geo : {}) }), TEAM_READS);
    setBusy('');
    if (r !== null) toast.success(t('tm.k.done.' + kind, { name: d.staff.display_name }) + (r.punch?.flagged === true ? ' · ' + t('tm.me.flagged') : ''));
  };
  const Primary = ICON[c.primary];
  const giveAway = (id: string): void => void act([], () => op('swaps.ask', { kind: 'give_away', shift: id }), TEAM_READS).then((r) => r !== null && toast.success(t('tm.me.offered')));
  const cancelSwap = (id: string): void => void act([patch(id, { status: 'cancelled' })], () => op('swaps.cancel', { swap: id }), TEAM_READS);
  const pickUp = (id: string): void => void act([], () => op('swaps.ask', { kind: 'pick_up', shift: id }), TEAM_READS).then((r) => r !== null && toast.success(t('tm.me.asked')));
  const accept = (id: string): void => void act([patch(id, { status: 'accepted' })], () => op('swaps.accept', { swap: id }), TEAM_READS);
  const saveAv = async (): Promise<void> => {
    setBusy('av');
    const r = await act([], () => op('availability.save', { weekly }), TEAM_READS);
    setBusy('');
    if (r !== null) toast.success(t('tm.me.av_saved'));
  };
  return (
    <div className="flex h-full min-h-0 flex-col max-md:pb-[calc(56px+env(safe-area-inset-bottom))]">
      <PageHeader title={t('tm.me.title')} />
      <div className="mx-auto flex w-full max-w-[600px] flex-col gap-3 overflow-y-auto px-4 pb-24 pt-3 md:pb-10" data-me="">
        <section className="ro-panel ro-in flex flex-col gap-3 p-3.5">
          <PhotoEdit staff={d.staff} />
          <div className="flex min-w-0 items-baseline justify-between gap-3">
            <span className="ro-wrap min-w-0 text-[14px] font-semibold" data-clock-state={c.state}>
              {c.state === 'out' ? t('tm.k.out') : c.state === 'break' ? t('tm.k.on_break', { t: time(c.last?.at ?? c.since) }) : t('tm.k.in_since', { t: time(c.since) })}
            </span>
            {c.shift !== null && <span className="ro-mono ro-num shrink-0 text-[12px] text-[var(--ro-muted)]">{t('tm.k.shift', { a: c.shift.start, b: c.shift.end })}</span>}
          </div>
          <Button variant="primary" size="lg" icon={Primary} onClick={() => void punch(c.primary)} busy={busy === c.primary} className="h-12 w-full text-[15px]" data-me-primary={c.primary}>
            {t('tm.punch.' + c.primary)}
          </Button>
          {c.actions
            .filter((a) => a !== c.primary)
            .map((a) => (
              <Button key={a} icon={ICON[a]} onClick={() => void punch(a)} busy={busy === a} className="h-10 w-full">
                {t('tm.punch.' + a)}
              </Button>
            ))}
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[12px] text-[var(--ro-muted)]">
            <span>
              <span className="ro-mono ro-num text-[14px] font-semibold text-[var(--ro-ink)]">{dur(c.week.worked_min)}</span> {t('tm.k.of_scheduled', { h: dur(c.week.scheduled_min) })}
            </span>
          </div>
        </section>

        <Panel index="01" label={t('tm.me.next')}>
          {d.shifts.length === 0 ? (
            <Empty icon={Clock3} title={t('tm.me.no_shifts')} />
          ) : (
            <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
              {d.shifts.map((s) => (
                <li key={s.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2" data-my-shift={s.id}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">
                      {relDay(s.day)} <span className="font-normal text-[var(--ro-muted)]">{fmtDay(s.day, { weekday: true })}</span>
                    </span>
                    <span className="block text-[12px] text-[var(--ro-muted)]">{[s.role, s.station, d.shifts.some((x) => x.outlet !== s.outlet) ? s.outlet_name : ''].filter((x) => x !== '').join(' · ')}</span>
                  </span>
                  <span className="ro-mono ro-num whitespace-nowrap text-[13px]">
                    {s.start} {t('format.to')} {s.end}
                  </span>
                  {s.swap !== null ? (
                    <span className="flex items-center gap-1.5">
                      <Tag tone="warn">{t('tm.me.swap.' + s.swap.status)}</Tag>
                      {s.swap.from?.id === d.staff.id && (
                        <Button size="sm" variant="ghost" onClick={() => cancelSwap(s.swap?.id ?? '')}>
                          {t('ui.cancel')}
                        </Button>
                      )}
                    </span>
                  ) : (
                    <Button size="sm" icon={Repeat2} onClick={() => giveAway(s.id)}>
                      {t('tm.me.give_away')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {(d.open_shifts.length > 0 || d.offers.length > 0) && (
          <Panel index="02" label={t('tm.me.available')}>
            <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
              {d.offers.map((o) => (
                <li key={o.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2" data-offer={o.id}>
                  <span className="min-w-0 flex-1 text-[13px]">
                    <span className="block font-medium">{o.shift !== null ? fmtDay(o.shift.day, { weekday: true }) : ''}</span>
                    <span className="block text-[12px] text-[var(--ro-muted)]">{t('tm.me.from', { name: o.from?.display_name ?? '' })}</span>
                  </span>
                  <span className="ro-mono ro-num text-[13px]">{o.shift !== null ? o.shift.start + ' ' + t('format.to') + ' ' + o.shift.end : ''}</span>
                  <Button size="sm" icon={Hand} onClick={() => accept(o.id)}>
                    {t('tm.me.take')}
                  </Button>
                </li>
              ))}
              {d.open_shifts.map((o) => (
                <li key={o.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2" data-open-shift={o.id}>
                  <span className="min-w-0 flex-1 text-[13px]">
                    <span className="block font-medium">{fmtDay(o.day, { weekday: true })}</span>
                    <span className="block text-[12px] text-[var(--ro-muted)]">{[t('tm.open_shift'), o.role].filter((x) => x !== '').join(' · ')}</span>
                  </span>
                  <span className="ro-mono ro-num text-[13px]">
                    {o.start} {t('format.to')} {o.end}
                  </span>
                  {o.asked ? (
                    <Tag tone="warn">{t('tm.me.swap.asked')}</Tag>
                  ) : o.taken ? (
                    <Tag tone="faint">{t('tm.me.taken')}</Tag>
                  ) : (
                    <Button size="sm" icon={Hand} onClick={() => pickUp(o.id)}>
                      {t('tm.me.ask_for')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <Panel
          index={d.open_shifts.length > 0 || d.offers.length > 0 ? '03' : '02'}
          label={t('tm.me.time_off')}
          aside={
            <Button size="sm" icon={CalendarOff} onClick={() => setOffOpen(true)}>
              {t('tm.me.request_off')}
            </Button>
          }
        >
          {d.time_off.length === 0 ? (
            <Empty icon={CalendarOff} title={t('tm.me.no_off')} />
          ) : (
            <ul className="flex flex-col gap-1.5">
              {d.time_off.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="ro-mono ro-num">{fmtRange(o.from, o.to)}</span>
                  <span className="text-[var(--ro-muted)]">{t('tm.off.kind.' + (o.kind || 'other'))}</span>
                  <Tag tone={o.status === 'approved' ? 'good' : o.status === 'requested' ? 'warn' : 'faint'} className="ms-auto">
                    {t('tm.off.status.' + o.status)}
                  </Tag>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          index={d.open_shifts.length > 0 || d.offers.length > 0 ? '04' : '03'}
          label={t('tm.me.availability')}
          aside={
            <Button size="sm" icon={Send} onClick={() => void saveAv()} busy={busy === 'av'}>
              {t('ui.save')}
            </Button>
          }
        >
          <AvailabilityEditor value={weekly} onChange={setWeekly} />
        </Panel>

        <Panel index={d.open_shifts.length > 0 || d.offers.length > 0 ? '05' : '04'} label={t('tm.me.tips')}>
          {d.tips.length === 0 ? (
            <Empty icon={Coins} title={t('tm.me.no_tips')} />
          ) : (
            <ul className="flex flex-col gap-1.5">
              {d.tips.map((x) => (
                <li key={x.run} className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
                  <span className="min-w-0">
                    {x.pool} <span className="ro-mono ro-num text-[12px] text-[var(--ro-muted)]">{fmtRange(x.from, x.to)}</span>
                  </span>
                  <span className="ro-mono ro-num font-semibold">{money(x.share_minor, x.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <TimeOffDialog open={offOpen} onClose={() => setOffOpen(false)} />
    </div>
  );
}
