/**
 * The Bookings place: one day at a time (the day switch in the header), with
 *   Timeline  tables by area against 15-minute slots, the pacing bar per slot,
 *             bookings as bars to drag to another table or time
 *   List      the day by time
 *   Waitlist  today's parties with their quote timers
 *   Settings  shifts and pacing, policies, the public pages, blocks (owners and managers)
 * One primary action: "New booking" (on the waitlist, "Add to waitlist").
 * A link #/bookings?booking=<id> opens that booking.
 */
import { useState } from 'react';
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, LayoutList, ListOrdered, Settings2, Sparkles, UserPlus } from 'lucide-react';
import { BookingDialog } from '../../components/bookings/BookingDialog.tsx';
import { BookingList } from '../../components/bookings/BookingList.tsx';
import { BookingSheet } from '../../components/bookings/BookingSheet.tsx';
import { Prompts } from '../../components/bookings/Prompts.tsx';
import { useSeating } from '../../components/bookings/SeatPicker.tsx';
import { Timeline } from '../../components/bookings/Timeline.tsx';
import type { BTable, Booking, DayData } from '../../components/bookings/types.ts';
import { BOOKING_READS } from '../../components/bookings/types.ts';
import { nowMinOf, useDay, useNow } from '../../components/bookings/useDay.ts';
import { holdOf, hhmm, mins } from '../../components/bookings/util.tsx';
import { WaitDialog } from '../../components/bookings/WaitDialog.tsx';
import { WaitList } from '../../components/bookings/WaitList.tsx';
import { Button, DayPicker, Empty, IconButton, LoadError, Loading, PageHeader, Tabs, toast } from '../../components/ui.tsx';
import type { TabDef } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { addDays, time } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { act, changed, patch } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';
import { BookingSettings } from './Settings.tsx';

type Tab = 'timeline' | 'list' | 'waitlist' | 'settings';

/** Bookings, covers, seated, waiting, late: the day in numbers. */
export function DayCounts({ d, className }: { d: DayData; className?: string | undefined }): React.JSX.Element {
  const items: [string, number, string?][] = [
    [t('bk.count.bookings'), d.counts.bookings],
    [t('bk.count.covers'), d.counts.covers],
    [t('bk.count.seated'), d.counts.seated],
    [t('bk.count.waiting'), d.counts.waiting],
  ];
  if (d.counts.late > 0) items.push([t('bk.count.late'), d.counts.late, 'var(--ro-warn)']);
  if (d.counts.no_show > 0) items.push([t('bk.count.no_show'), d.counts.no_show, 'var(--ro-bad)']);
  return (
    <div className={['flex flex-wrap items-baseline gap-x-5 gap-y-1', className ?? ''].join(' ')} data-counts="">
      {items.map(([label, n, c]) => (
        <span key={label} className="inline-flex items-baseline gap-1.5">
          <span className="ro-mono ro-num text-[15px] font-semibold" style={c !== undefined ? { color: c } : undefined}>
            {n}
          </span>
          <span className="ro-label">{label}</span>
        </span>
      ))}
    </div>
  );
}

/** Move a booking (the timeline's drag): shown at once, put back if the server refuses. */
export async function moveBooking(b: Booking, to: { time: string; tables: string[] }, tables: BTable[]): Promise<boolean> {
  const [s, e] = holdOf(b);
  const labels = to.tables.map((id) => tables.find((x) => x.id === id)?.label ?? '');
  const r = await act([patch(b.id, { time: to.time, end: hhmm(mins(to.time) + (e - s)), tables: to.tables, table_labels: labels })], () => op('bookings.update', { booking: b.id, time: to.time, tables: to.tables }), BOOKING_READS);
  if (r !== null) toast.success(t('bk.moved_ok', { name: b.name, time: time(to.time), tables: labels.join(' + ') }));
  return r !== null;
}

export function BookingsPage({ query }: PageProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const edit = can(who, 'bookings', 'edit');
  const full = can(who, 'bookings', 'full');
  const tabQ = query.get('tab') ?? 'timeline';
  const tab: Tab = tabQ === 'list' || tabQ === 'waitlist' || (tabQ === 'settings' && full) ? (tabQ as Tab) : 'timeline';
  const dayQ = query.get('day') ?? '';
  const live = useDay(outlet, dayQ);
  const d = live.data;
  const now = useNow(d?.now);
  const nowMin = nowMinOf(d, now);
  const day = dayQ !== '' ? dayQ : (d?.today ?? '');
  const open = query.get('booking');
  const [newAt, setNewAt] = useState<{ time?: string | undefined; table?: string | undefined } | null>(null);
  const [walkIn, setWalkIn] = useState(false);
  const [starting, setStarting] = useState(false);
  const seating = useSeating(outlet);

  const tabs: TabDef<Tab>[] = [
    { value: 'timeline', label: t('bk.tab.timeline'), icon: CalendarDays },
    { value: 'list', label: t('bk.tab.list'), icon: LayoutList },
    { value: 'waitlist', label: t('bk.tab.waitlist'), icon: ListOrdered, count: d?.counts.waiting, countText: tn('bk.tab.waiting_n', d?.counts.waiting ?? 0) },
    ...(full ? [{ value: 'settings' as Tab, label: t('bk.tab.settings'), icon: Settings2 }] : []),
  ];
  const goDay = (v: string): void => setQuery({ day: v === '' || (d !== null && v === d.today) ? null : v });
  const start = async (): Promise<void> => {
    setStarting(true);
    await op('booking-shifts.defaults', { outlet }).catch(() => null);
    changed('booking_shifts');
    setStarting(false);
  };

  const dayNav =
    tab !== 'waitlist' && tab !== 'settings' && day !== '' ? (
      <div className="flex items-center gap-1">
        <IconButton icon={ChevronLeft} label={t('bk.prev_day')} onClick={() => goDay(addDays(day, -1))} />
        <DayPicker value={day} onChange={goDay} label={t('bk.day')} className="w-[150px]" />
        <IconButton icon={ChevronRight} label={t('bk.next_day')} onClick={() => goDay(addDays(day, 1))} />
        {d !== null && day !== d.today && (
          <Button size="sm" variant="ghost" onClick={() => goDay('')}>
            {t('bk.today')}
          </Button>
        )}
      </div>
    ) : null;

  return (
    <div className="flex h-full min-h-0 flex-col max-md:pb-[calc(56px+env(safe-area-inset-bottom))]">
      <PageHeader title={t('bk.title')}>
        {edit && tab === 'waitlist' && (
          <Button variant="primary" icon={UserPlus} onClick={() => setWalkIn(true)}>
            {t('bk.wait.add')}
          </Button>
        )}
        {edit && (tab === 'timeline' || tab === 'list') && d !== null && d.has_shifts && (
          <Button variant="primary" icon={CalendarPlus} onClick={() => setNewAt({})}>
            {t('bk.new')}
          </Button>
        )}
      </PageHeader>
      <div className="px-4 md:px-6">
        <Tabs value={tab} onChange={(v) => setQuery({ tab: v === 'timeline' ? null : v })} tabs={tabs} label={t('bk.title')} />
      </div>
      {tab === 'settings' ? (
        <div className="mx-auto w-full max-w-[1100px] px-4 pb-24 pt-4 md:px-6 md:pb-10">
          <BookingSettings outlet={outlet} />
        </div>
      ) : d === null ? (
        <div className="flex flex-1 items-center justify-center">{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</div>
      ) : !d.has_shifts ? (
        <Empty
          icon={CalendarDays}
          title={t('bk.no_shifts')}
          className="flex-1"
          action={
            full ? (
              <Button variant="primary" icon={Sparkles} busy={starting} onClick={() => void start()}>
                {t('bk.start_shifts')}
              </Button>
            ) : undefined
          }
        />
      ) : tab === 'timeline' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-3 md:px-6">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {dayNav}
            <DayCounts d={d} />
          </div>
          <Prompts data={d} nowMin={nowMin} canEdit={edit} />
          <div className="min-h-[320px] flex-1 overflow-hidden rounded-[var(--ro-radius)] border border-[var(--ro-line)]">
            <Timeline data={d} nowMin={nowMin} canEdit={edit} onOpen={(b) => setQuery({ booking: b.id })} onEmpty={edit ? (tb, tm) => setNewAt({ time: tm, table: tb?.id }) : undefined} onMove={(b, to) => moveBooking(b, to, d.tables)} />
          </div>
        </div>
      ) : tab === 'list' ? (
        <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-3 px-4 pb-24 pt-3 md:px-6 md:pb-10">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {dayNav}
            <DayCounts d={d} />
          </div>
          <Prompts data={d} nowMin={nowMin} canEdit={edit} />
          <BookingList bookings={d.bookings} canEdit={edit || can(who, 'service', 'edit')} onOpen={(b) => setQuery({ booking: b.id })} onSeat={(b) => void seating.seatBooking(b)} />
        </div>
      ) : (
        <div className="mx-auto flex min-h-0 w-full max-w-[900px] flex-1 flex-col px-4 pb-24 pt-3 md:px-6 md:pb-6">
          <div className="flex min-h-[360px] flex-1 flex-col overflow-hidden rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)]">
            <WaitList list={d.waitlist} now={now} canEdit={edit} onSeat={(w) => seating.seatWait(w)} className="h-full" />
          </div>
        </div>
      )}
      {d !== null && <BookingDialog open={newAt !== null} onClose={() => setNewAt(null)} outlet={outlet} day={day} time={newAt?.time} table={newAt?.table} tables={d.tables} />}
      <WaitDialog open={walkIn} onClose={() => setWalkIn(false)} outlet={outlet} />
      <BookingSheet id={open} onClose={() => setQuery({ booking: null })} outlet={outlet} tables={d?.tables ?? []} />
      {seating.element}
    </div>
  );
}
