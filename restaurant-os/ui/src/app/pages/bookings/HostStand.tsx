/**
 * The host stand (device kind `host`): the evening at a glance and every
 * seat in one or two taps, at touch size.
 *
 *   Timeline   the next hours, tables against 15-minute slots
 *   Floor      the live floor (the floor's own view with its table actions)
 *   Arriving   the bookings due now; Seat sits a party at its tables in one tap
 *   Waitlist   parties with their quote timers
 *
 * Side by side on a tablet (three columns from 1180 px; from 640 px the floor
 * over the timeline beside the arrivals and the waitlist),
 * one at a time on a handheld. Seat a booking or a waiting party by tapping
 * it, then a table on the floor. Seat a walk-in by holding a free table and
 * sliding right (more guests the further you slide), then Seat. Late and
 * no-show prompts and "a check opened on a booked table" sit on top. One
 * primary action: Walk-in.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Armchair, CalendarPlus, ChevronRight, Info, Users, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { BookingDialog } from '../../components/bookings/BookingDialog.tsx';
import { BookingSheet } from '../../components/bookings/BookingSheet.tsx';
import { Prompts } from '../../components/bookings/Prompts.tsx';
import { seatAt, seatable } from '../../components/bookings/SeatPicker.tsx';
import type { SeatTarget } from '../../components/bookings/SeatPicker.tsx';
import { Timeline } from '../../components/bookings/Timeline.tsx';
import type { Booking } from '../../components/bookings/types.ts';
import { BOOKING_READS, WAITING } from '../../components/bookings/types.ts';
import { nowMinOf, useDay, useNow } from '../../components/bookings/useDay.ts';
import { StatusChip, handToSection, mins } from '../../components/bookings/util.tsx';
import { WaitDialog } from '../../components/bookings/WaitDialog.tsx';
import { WaitList } from '../../components/bookings/WaitList.tsx';
import { FloorView } from '../../components/floor/FloorView.tsx';
import type { LiveLayer, TableTap } from '../../components/floor/types.ts';
import { useFloor, useWidth } from '../../components/floor/useFloor.ts';
import { Button, Empty, LoadError, Loading, Segmented, confirmAsk, toast } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import type { DeviceViewProps } from '../../lib/contract.ts';
import { time } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { act } from '../../lib/live.ts';
import { DayCounts, moveBooking } from './BookingsPage.tsx';

type Pane = 'floor' | 'timeline' | 'wait';

interface Slide {
  table: LiveLayer;
  x: number;
  y: number;
  base: number;
  party: number;
  done: boolean;
}

interface Press {
  id: string;
  pointer: number;
  type: string;
  sx: number;
  sy: number;
  timer: number | null;
  active: boolean;
  box: HTMLElement | null;
}

const STEP = 40;

export function HostStand({ outlet }: DeviceViewProps): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'bookings', 'edit');
  // Seating is floor work: whoever runs the floor (a server where there is no host) seats bookings, walk-ins and the waitlist.
  const seatWalkIn = edit || can(who, 'service', 'edit');
  const live = useDay(outlet.id, '');
  const d = live.data;
  const now = useNow(d?.now);
  const nowMin = nowMinOf(d, now);
  const floor = useFloor(outlet.id);
  const [root, width] = useWidth();
  const [armed, setArmed] = useState<SeatTarget | null>(null);
  const [walkIn, setWalkIn] = useState(false);
  const [newBooking, setNewBooking] = useState(false);
  const [sheet, setSheet] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>('floor');
  const [slide, setSlide] = useState<Slide | null>(null);
  const [busy, setBusy] = useState(false);
  const press = useRef<Press | null>(null);
  const synthetic = useRef(false);

  const three = width >= 1180;
  const two = width >= 640 && !three;
  const items = useMemo(() => floor.data?.items ?? [], [floor.data]);

  const arriving = useMemo(() => (d === null ? [] : d.bookings.filter((b) => WAITING.includes(b.status) && b.day === d.today && mins(b.time) >= nowMin - 90 && mins(b.time) <= nowMin + 120).sort((a, b) => mins(a.time) - mins(b.time))), [d, nowMin]);

  /* ---------------------------------------------------------- seating */

  const seat = async (target: SeatTarget, tables: string[]): Promise<void> => {
    const r = await seatAt(target, tables, floor.data?.sections ?? null);
    if (r !== null) setArmed(null);
  };

  const arm = (target: SeatTarget): void => {
    setArmed(target);
    setSlide(null);
    if (!three && !two) setPane('floor');
  };

  const armBooking = (b: Booking): void => arm({ kind: 'booking', id: b.id, name: b.name, party: b.party, tables: b.tables });

  /** Arriving: Seat sits the party at its own tables when they are free (one tap), else picks on the floor. */
  const quickSeat = (b: Booking): void => {
    const free = b.tables.length > 0 && b.tables.every((id) => {
      const l = items.find((x) => x.id === id);
      return l !== undefined && seatable(l);
    });
    if (free) void seat({ kind: 'booking', id: b.id, name: b.name, party: b.party, tables: b.tables }, b.tables);
    else armBooking(b);
  };

  const onTable = async (tap: TableTap): Promise<void> => {
    if (armed === null) return;
    const l = items.find((x) => x.id === tap.table);
    if (l === undefined) return;
    if (!seatable(l)) {
      toast.info(t('bk.host.taken', { label: l.label }));
      return;
    }
    if (l.seats < armed.party && !(await confirmAsk(t('bk.host.small', { label: l.label, seats: l.seats, n: armed.party }), t('bk.seat'), 'primary'))) return;
    await seat(armed, [l.id]);
  };

  /* ------------------------------------------- hold and slide: a walk-in */

  const clearPress = (): void => {
    const p = press.current;
    if (p !== null && p.timer !== null) window.clearTimeout(p.timer);
    press.current = null;
  };

  const onDownCapture = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (synthetic.current || armed !== null || !seatWalkIn || slide !== null) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-table]');
    const id = el?.dataset['table'];
    if (id === undefined) return;
    const l = items.find((x) => x.id === id);
    if (l === undefined || !seatable(l)) return;
    const box = el?.closest<HTMLElement>('[role="group"]') ?? null;
    const p: Press = { id, pointer: e.pointerId, type: e.pointerType, sx: e.clientX, sy: e.clientY, timer: null, active: false, box };
    press.current = p;
    p.timer = window.setTimeout(() => {
      if (press.current !== p) return;
      p.active = true;
      // The floor would read the release as a tap (opening the table): tell it the finger moved, and back.
      if (p.box !== null) {
        synthetic.current = true;
        for (const dx of [8, 0]) p.box.dispatchEvent(new PointerEvent('pointermove', { pointerId: p.pointer, pointerType: 'touch', clientX: p.sx + dx, clientY: p.sy, bubbles: true }));
        synthetic.current = false;
      }
      const top = document.querySelector<HTMLElement>(`[data-table="${CSS.escape(p.id)}"] [data-top]`)?.getBoundingClientRect();
      const base = Math.max(1, Math.min(l.seats || 2, 2));
      const rtl = document.documentElement.dir === 'rtl';
      setSlide({ table: l, x: top !== undefined ? (rtl ? top.left : top.right) : p.sx, y: top !== undefined ? top.top + top.height / 2 : p.sy, base, party: base, done: false });
      try {
        navigator.vibrate?.(12);
      } catch {
        /* no vibration */
      }
    }, 450);
  };

  const onMoveCapture = (e: React.PointerEvent<HTMLDivElement>): void => {
    const p = press.current;
    if (synthetic.current || p === null || e.pointerId !== p.pointer) return;
    if (!p.active) {
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 8) clearPress();
      return;
    }
    e.stopPropagation();
    // The slide runs the reading way: rightwards, or leftwards in a right-to-left language.
    const dx = Math.max(0, document.documentElement.dir === 'rtl' ? p.sx - e.clientX : e.clientX - p.sx);
    setSlide((s) => (s === null ? s : { ...s, party: Math.min(20, s.base + Math.floor(dx / STEP)) }));
  };

  const onUpCapture = (e: React.PointerEvent<HTMLDivElement>): void => {
    const p = press.current;
    if (synthetic.current || p === null || e.pointerId !== p.pointer) return;
    if (p.timer !== null) window.clearTimeout(p.timer);
    if (p.active) setSlide((s) => (s === null ? s : { ...s, done: true }));
    press.current = null;
  };

  const seatSlide = async (): Promise<void> => {
    if (slide === null) return;
    setBusy(true);
    const r = await act<{ booking: Booking; check: { id: string; number: number; table: string } }>(
      [],
      async () => {
        const s = await op<{ booking: Booking; check: { id: string; number: number; table: string } }>('bookings.walk-in', { outlet: outlet.id, party: slide.party, table: slide.table.id });
        await handToSection(s, floor.data?.sections ?? null);
        return s;
      },
      [...BOOKING_READS, 'check_lines'],
    );
    setBusy(false);
    if (r === null) return;
    toast.success(t('bk.walkin_ok', { n: slide.party, tables: slide.table.label }));
    setSlide(null);
  };

  useEffect(() => {
    if (armed === null) return;
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setArmed(null);
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [armed]);

  /* ------------------------------------------------------------- panes */

  if (d === null) return <div className="flex h-full items-center justify-center">{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</div>;

  const armedTables = armed !== null ? armed.tables.map((id) => items.find((x) => x.id === id)).filter((x): x is LiveLayer => x !== undefined && seatable(x)) : [];

  const armedStrip =
    armed !== null ? (
      <div className="ro-up mx-2 mt-2 flex shrink-0 flex-wrap items-center gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-ink)] bg-[var(--ro-raised)] p-2 shadow-[var(--ro-shadow-lg)]" data-armed={armed.id}>
        <Armchair size={18} aria-hidden className="ms-1 shrink-0" />
        <span className="ro-wrap min-w-0 flex-1 text-[14px] font-semibold">{t('bk.host.pick_table', { name: armed.name, n: armed.party })}</span>
        {armedTables.length > 0 && armedTables.length === armed.tables.length && (
          <Button size="lg" icon={Armchair} onClick={() => void seat(armed, armed.tables)}>
            {armedTables.map((l) => l.label).join(' + ')}
          </Button>
        )}
        {armed.kind === 'booking' && <Button size="lg" icon={Info} onClick={() => setSheet(armed.id)} aria-label={t('bk.host.details')} />}
        <Button size="lg" icon={X} onClick={() => setArmed(null)}>
          {t('ui.cancel')}
        </Button>
      </div>
    ) : null;

  const floorPane = (
    <div className="relative flex h-full min-h-0 flex-col" onPointerDownCapture={onDownCapture} onPointerMoveCapture={onMoveCapture} onPointerUpCapture={onUpCapture} onPointerCancelCapture={onUpCapture} data-host-floor="">
      <FloorView className="h-full" outlet={outlet.id} currency={outlet.currency} mode={armed !== null ? 'pick' : 'manage'} touch fit banner={armedStrip} onTable={armed !== null ? (tap) => void onTable(tap) : undefined} />
      {slide !== null && !slide.done && (
        <div aria-live="polite" data-slide={slide.party} className="pointer-events-none fixed z-[80] flex h-12 items-center gap-2 rounded-full bg-[var(--ro-ink)] pe-4 ps-3 text-[15px] font-semibold text-[var(--ro-on-ink)] shadow-[var(--ro-shadow-lg)]" style={document.documentElement.dir === 'rtl' ? { right: Math.min(window.innerWidth - slide.x + 8, window.innerWidth - 220), top: slide.y - 24 } : { left: Math.min(slide.x + 8, window.innerWidth - 220), top: slide.y - 24 }}>
          <Users size={16} aria-hidden />
          {t('bk.host.slide', { n: slide.party })}
          <ChevronRight size={16} aria-hidden className="rtl:-scale-x-100" />
        </div>
      )}
    </div>
  );

  const timelinePane = <Timeline data={d} nowMin={nowMin} touch compact canEdit={edit} selected={armed?.id ?? null} onOpen={(b) => (WAITING.includes(b.status) && seatWalkIn ? armBooking(b) : setSheet(b.id))} onMove={(b, to) => moveBooking(b, to, d.tables)} />;

  const arrivingList = (
    <div className="flex min-h-0 flex-col">
      <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-[var(--ro-line)] px-3.5">
        <span className="ro-label">{t('bk.host.arriving')}</span>
        <span className="ro-num text-[12px] text-[var(--ro-ink-2)]">{tn('bk.host.arriving_n', arriving.length)}</span>
      </div>
      {arriving.length === 0 ? (
        <Empty icon={CalendarPlus} title={t('bk.host.none_arriving')} className="py-6" />
      ) : (
        <ol className="ro-scroll flex min-h-0 flex-col overflow-y-auto">
          {arriving.map((b) => (
            <li key={b.id} data-arriving={b.id} className={cn('ro-row flex min-h-14 shrink-0 items-center gap-2.5 border-b border-[var(--ro-hair)] px-3.5 py-1.5', armed?.id === b.id && 'bg-[var(--ro-rh-soft)]')}>
              <button type="button" onClick={() => armBooking(b)} className="ro-focus flex min-h-12 min-w-0 flex-1 items-center gap-2.5 text-start">
                <span className="ro-mono ro-num w-[76px] shrink-0 whitespace-nowrap text-[14px] font-semibold">{time(b.time)}</span>
                <span className="min-w-0 flex-1">
                  <span className="ro-wrap block text-[14px] font-semibold">{b.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--ro-ink-2)]">
                    <span className="ro-mono ro-num inline-flex items-center gap-0.5">
                      <Users size={12} aria-hidden />
                      {b.party}
                    </span>
                    <span>{b.table_labels.join(' + ') || t('bk.unassigned')}</span>
                    {b.status !== 'booked' && <StatusChip status={b.status} size="sm" />}
                  </span>
                </span>
              </button>
              {seatWalkIn && (
                <Button size="lg" icon={Armchair} onClick={() => quickSeat(b)}>
                  {t('bk.seat')}
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );

  const rail = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex max-h-[45%] min-h-0 shrink-0 flex-col border-b border-[var(--ro-line)]">{arrivingList}</div>
      <WaitList list={d.waitlist} now={now} touch canEdit={seatWalkIn} onSeat={(w) => arm({ kind: 'wait', id: w.id, name: w.name, party: w.party, tables: w.table !== '' ? [w.table] : [] })} className="min-h-0 flex-1" />
    </div>
  );

  return (
    <div ref={root} className="flex h-full min-h-0 flex-col" data-host-stand="">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--ro-line)] bg-[var(--ro-panel)] px-4 py-2">
        <DayCounts d={d} />
        <div className="ms-auto flex items-center gap-2">
          {edit && (
            <Button size="lg" icon={CalendarPlus} onClick={() => setNewBooking(true)}>
              {t('bk.new')}
            </Button>
          )}
          {seatWalkIn && (
            <Button size="lg" variant="primary" icon={Users} onClick={() => setWalkIn(true)}>
              {t('bk.walkin')}
            </Button>
          )}
        </div>
      </div>
      {d.prompts.length > 0 && (
        <div className="shrink-0 border-b border-[var(--ro-line)] px-3 py-2">
          <Prompts data={d} nowMin={nowMin} touch canEdit={edit} strip />
        </div>
      )}
      {three ? (
        <div className="grid min-h-0 flex-1" style={{ gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr) 340px' }}>
          <div className="min-h-0 border-e border-[var(--ro-line)]">{timelinePane}</div>
          <div className="min-h-0 border-e border-[var(--ro-line)]">{floorPane}</div>
          <div className="min-h-0 bg-[var(--ro-raised)]">{rail}</div>
        </div>
      ) : two ? (
        <div className="grid min-h-0 flex-1" style={{ gridTemplateColumns: 'minmax(0, 1fr) 320px' }}>
          <div className="flex min-h-0 flex-col border-e border-[var(--ro-line)]">
            <div className="min-h-0 flex-[3]">{floorPane}</div>
            <div className="min-h-0 flex-[2] border-t border-[var(--ro-line)]">{timelinePane}</div>
          </div>
          <div className="min-h-0 bg-[var(--ro-raised)]">{rail}</div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-[var(--ro-line)] px-3 py-2">
            <Segmented
              value={pane}
              onChange={setPane}
              label={t('bk.host.view')}
              options={[
                { value: 'floor', label: t('bk.host.floor') },
                { value: 'timeline', label: t('bk.tab.timeline') },
                { value: 'wait', label: `${t('bk.tab.waitlist')} ${d.counts.waiting}` },
              ]}
            />
          </div>
          <div className="min-h-0 flex-1 bg-[var(--ro-raised)]">{pane === 'floor' ? floorPane : pane === 'timeline' ? timelinePane : rail}</div>
        </div>
      )}
      {slide !== null && slide.done && (
        <div className="ro-scrim fixed inset-0 z-[70] flex items-end justify-center p-3 sm:items-center" onPointerDown={(e) => e.target === e.currentTarget && setSlide(null)}>
          <div role="dialog" aria-modal="true" aria-label={t('bk.host.walkin_at', { label: slide.table.label })} className="ro-dialog w-full max-w-[460px] rounded-[calc(var(--ro-radius)*1.5)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-4 shadow-[var(--ro-shadow-lg)]">
            <h2 className="mb-3 text-[15px] font-semibold">{t('bk.host.walkin_at', { label: slide.table.label })}</h2>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('bk.party')}>
              {Array.from({ length: Math.max(8, slide.table.seats + 2) }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" role="radio" aria-checked={slide.party === n} onClick={() => setSlide({ ...slide, party: n })} className={cn('ro-focus ro-tap-sq ro-mono ro-num inline-flex h-12 min-w-12 items-center justify-center rounded-[var(--ro-radius-sm)] border px-2 text-[16px] font-semibold transition-colors', slide.party === n ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
                  {n}
                </button>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button size="lg" onClick={() => setSlide(null)}>
                {t('ui.cancel')}
              </Button>
              <Button size="lg" variant="primary" icon={Armchair} busy={busy} onClick={() => void seatSlide()}>
                {t('bk.host.seat_walkin', { n: slide.party })}
              </Button>
            </div>
          </div>
        </div>
      )}
      <WaitDialog open={walkIn} onClose={() => setWalkIn(false)} outlet={outlet.id} touch />
      <BookingDialog open={newBooking} onClose={() => setNewBooking(false)} outlet={outlet.id} day={d.today} tables={d.tables} touch />
      <BookingSheet id={sheet} onClose={() => setSheet(null)} outlet={outlet.id} tables={d.tables} touch />
    </div>
  );
}
