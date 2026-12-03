/**
 * Home, the pulse: the service in a row of figures across the top, each one
 * a door to its place. Net sales today (today's hours as a sparkline, the
 * change against the same weekday last week at the same time), covers (and
 * how many are in now), the tables in use (a bar of the floor's states), the
 * kitchen (open tickets, the oldest one's age, the late ones in red) and who
 * is still to come (covers booked for the rest of today, the next booking,
 * the waitlist). A figure the person may not see is left out, so a cook's
 * pulse is the tables and the kitchen. The strip's label is live: the
 * outlet's clock and the shift on now.
 */
import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { allowed, useOutlet, useShell, useWho } from '../../lib/auth.tsx';
import { clock, fmtDay, time } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { Skeleton } from '../ui.tsx';
import { mins } from '../bookings/util.tsx';
import { useDay } from '../bookings/useDay.ts';
import { STATE_COLOUR, stateWord } from '../floor/status.ts';
import type { TableState } from '../floor/types.ts';
import { useFloor } from '../floor/useFloor.ts';
import { AgeChip, ageOf, minutesSince, secsText, useClock } from '../kitchen/look.tsx';
import type { Overview } from '../kitchen/types.ts';
import { Sparkline } from '../reports/charts.tsx';
import { count, money } from '../reports/format.ts';
import { Delta } from '../reports/parts.tsx';
import { useHome } from './data.ts';

const FLOOR_PERM = 'service:view|register:view|kitchen:view';
const COLS: Record<number, string> = { 1: 'xl:grid-cols-1', 2: 'xl:grid-cols-2', 3: 'xl:grid-cols-3', 4: 'xl:grid-cols-4', 5: 'xl:grid-cols-5' };

/**
 * A tile's cell: two a row on a phone (an odd last one takes the row), three
 * a row on a tablet (a last row of one or two shares the row out), all in one
 * row from 1280 px.
 */
function cellSpan(i: number, n: number): string {
  const phone = n % 2 === 1 && i === n - 1 ? 'col-span-2' : 'col-span-1';
  const rem = n % 3;
  const tablet = rem === 1 && i === n - 1 ? 'md:col-span-6' : rem === 2 && i >= n - 2 ? 'md:col-span-3' : 'md:col-span-2';
  return cn(phone, tablet, 'xl:col-span-1');
}
/** The states a busy table can be in, in the order of a meal. */
const BUSY: TableState[] = ['seated', 'ordered', 'printed'];

function Tile({ label, to, children, foot, className }: { label: string; to: string; children: ReactNode; foot?: ReactNode; className?: string | undefined }): React.JSX.Element {
  return (
    <button type="button" onClick={() => navigate(to)} className={cn('ro-focus group flex min-h-[118px] min-w-0 cursor-pointer flex-col gap-2 bg-[var(--ro-panel)] px-4 pb-3.5 pt-3 text-start transition-colors [container-type:inline-size] hover:bg-[var(--ro-hover)]', className)}>
      <span className="flex w-full min-w-0 items-center gap-2">
        <span className="ro-label min-w-0 flex-1 truncate">{label}</span>
        <ArrowUpRight size={14} aria-hidden className="shrink-0 text-[var(--ro-muted)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 rtl:-scale-x-100" />
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">{children}</span>
      {foot !== undefined && <span className="mt-auto flex w-full min-w-0 items-center gap-2 text-[12px] text-[var(--ro-ink-2)]">{foot}</span>}
    </button>
  );
}

function Figure({ children, tone }: { children: ReactNode; tone?: 'bad' | undefined }): React.JSX.Element {
  return <span className={cn('ro-mono ro-num min-w-0 truncate text-[length:clamp(22px,13cqi,32px)] font-light leading-none tracking-tight', tone === 'bad' && 'text-[var(--ro-bad)]')}>{children}</span>;
}

function Waiting(): React.JSX.Element {
  return (
    <span className="flex flex-col gap-2.5 pt-1" aria-hidden>
      <Skeleton className="h-7 w-24" />
      <Skeleton className="h-3 w-32" />
    </span>
  );
}

/* ------------------------------------------------------------- the tiles */

function SalesTile(): React.JSX.Element {
  const { data: d } = useHome();
  if (d === null)
    return (
      <Tile label={t('hw.net_sales')} to="/reports">
        <Waiting />
      </Tile>
    );
  const vs = t('hw.vs', { day: fmtDay(d.compare_day, { weekday: true }), time: time(d.now_local) });
  const hours = d.hours.rows.filter((r) => r.hour <= Math.floor(d.now_hour));
  let run = 0;
  const cumulative = hours.map((r) => (run += r.net_minor));
  return (
    <Tile label={t('hw.net_sales')} to="/reports" foot={cumulative.length > 1 ? <Sparkline values={cumulative} width={132} height={26} color="var(--ro-rh)" label={t('hw.sales_by_hour')} /> : undefined}>
      <Figure>{money(d.now.net_minor, d.outlet.currency)}</Figure>
      <Delta now={d.now.net_minor} prev={d.now.net_prev_minor} title={vs} />
      <VsDay day={d.compare_day} />
    </Tile>
  );
}

/** What a change badge compares against, in words beside it ("vs last Wed"), not only on hover. */
function VsDay({ day }: { day: string }): React.JSX.Element | null {
  if (day === '') return null;
  return <span className="whitespace-nowrap text-[11px] text-[var(--ro-muted)]">{t('hw.vs_short', { day: fmtDay(day, { weekday: true, year: 'never' }) })}</span>;
}

function CoversTile({ floorToo }: { floorToo: boolean }): React.JSX.Element {
  const { data: d } = useHome();
  if (d === null)
    return (
      <Tile label={t('hw.covers')} to="/reports">
        <Waiting />
      </Tile>
    );
  const counter = d.service_style === 'counter';
  const vs = t('hw.vs', { day: fmtDay(d.compare_day, { weekday: true }), time: time(d.now_local) });
  return (
    <Tile label={counter ? t('hw.orders') : t('hw.covers')} to="/reports" foot={floorToo && !counter ? <CoversIn /> : <span className="ro-mono ro-num">{tn('home.pulse.checks', d.now.checks)}</span>}>
      {counter ? <Figure>{count(d.now.checks)}</Figure> : <Figure>{count(d.now.covers)}</Figure>}
      {counter ? <Delta now={d.now.checks} prev={d.now.checks_prev} title={vs} /> : <Delta now={d.now.covers} prev={d.now.covers_prev} title={vs} />}
      <VsDay day={d.compare_day} />
    </Tile>
  );
}

function CoversIn(): React.JSX.Element | null {
  const { id } = useOutlet();
  const f = useFloor(id).data;
  if (f === null) return null;
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className="size-2 rounded-full" style={{ background: STATE_COLOUR.ordered }} />
      <span className="ro-num">{tn('home.pulse.in_now', f.counts.covers)}</span>
    </span>
  );
}

function TablesTile(): React.JSX.Element | null {
  const { id } = useOutlet();
  const f = useFloor(id).data;
  if (f === null)
    return (
      <Tile label={t('home.pulse.tables')} to="/service">
        <Waiting />
      </Tile>
    );
  const c = f.counts;
  if (c.tables === 0) return null;
  const busy = c.seated + c.ordered + c.printed;
  const parts = (['seated', 'ordered', 'printed', 'reserved', 'dirty', 'blocked'] as TableState[]).filter((s) => c[s] > 0);
  return (
    <Tile
      label={t('home.pulse.tables')}
      to="/service"
      foot={
        <span className="flex w-full min-w-0 flex-col gap-1.5">
          <span className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--ro-sunk)]" role="img" aria-label={parts.map((s) => `${stateWord(s)} ${c[s]}`).join(', ')}>
            {parts.map((s) => (
              <span key={s} className="h-full transition-[width] duration-300" style={{ width: `${(c[s] * 100) / c.tables}%`, background: STATE_COLOUR[s] }} />
            ))}
          </span>
          <span className="flex min-w-0 flex-wrap gap-x-2.5 gap-y-0.5">
            {BUSY.filter((s) => c[s] > 0).map((s) => (
              <span key={s} className="inline-flex items-center gap-1 whitespace-nowrap">
                <span aria-hidden className="size-2 rounded-[2px]" style={{ background: STATE_COLOUR[s] }} />
                {stateWord(s)} <span className="ro-mono ro-num">{c[s]}</span>
              </span>
            ))}
            {busy === 0 && <span>{tn('home.pulse.free', c.free)}</span>}
          </span>
        </span>
      }
    >
      <Figure>{busy}</Figure>
      <span className="ro-num text-[12px] text-[var(--ro-muted)]">{tn('home.pulse.in_use_of', c.tables) + ' · ' + tn('home.pulse.free', c.free)}</span>
    </Tile>
  );
}

function KitchenTile(): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const live = useOp<Overview>('kitchen.overview', { outlet }, ['kitchen_tickets', 'kitchen_items', 'stations', 'outlets'], { keep: true, minGap: 3000, name: 'kitchen.overview' });
  const now = useClock(15000);
  const d = live.data;
  if (d === null)
    return (
      <Tile label={t('kitchen.title')} to="/kitchen">
        <Waiting />
      </Tile>
    );
  const oldest = d.stations.map((s) => (s.oldest_fired_at !== '' ? minutesSince(s.oldest_fired_at, now) : -1)).reduce((a, b) => Math.max(a, b), -1);
  return (
    <Tile
      label={t('kitchen.title')}
      to="/kitchen"
      foot={
        <>
          {d.totals.late > 0 && <span className="font-medium text-[var(--ro-bad)]">{tn('home.pulse.late', d.totals.late)}</span>}
          <span className="ro-num ms-auto whitespace-nowrap text-[var(--ro-muted)]">{t('home.pulse.avg', { time: secsText(d.totals.avg_secs) })}</span>
        </>
      }
    >
      <Figure tone={d.totals.late > 0 ? 'bad' : undefined}>{d.totals.open}</Figure>
      <span className="text-[12px] text-[var(--ro-muted)]">{tn('home.pulse.tickets', d.totals.open)}</span>
      {oldest >= 0 && (
        <span className="flex items-center gap-1 text-[12px] text-[var(--ro-muted)]">
          {t('home.pulse.oldest')}
          <AgeChip minutes={oldest} age={ageOf(oldest, d.thresholds)} size="sm" />
        </span>
      )}
    </Tile>
  );
}

function ArrivingTile(): React.JSX.Element | null {
  const { id } = useOutlet();
  const live = useDay(id, '');
  const d = live.data;
  if (d === null)
    return (
      <Tile label={t('home.pulse.arriving')} to="/bookings">
        <Waiting />
      </Tile>
    );
  if (!d.has_shifts && d.waitlist.length === 0) return null;
  const nowMin = d.now_min;
  const coming = d.bookings.filter((b) => (b.status === 'booked' || b.status === 'confirmed' || b.status === 'late') && mins(b.time) >= nowMin - 45).sort((a, b) => mins(a.time) - mins(b.time));
  const covers = coming.reduce((s, b) => s + b.party, 0);
  const waiting = d.waitlist.filter((w) => w.status === 'waiting' || w.status === 'notified').length;
  const next = coming[0];
  return (
    <Tile
      label={t('home.pulse.arriving')}
      to="/bookings"
      foot={
        <>
          {next !== undefined ? (
            <span className="min-w-0 truncate">
              <span className="ro-mono ro-num me-1.5">{time(next.time)}</span>
              {tn('home.pulse.next', next.party, { name: next.name })}
            </span>
          ) : (
            <span className="text-[var(--ro-muted)]">{t('home.pulse.none_left')}</span>
          )}
          {waiting > 0 && <span className="ms-auto shrink-0 whitespace-nowrap font-medium">{tn('home.pulse.waiting', waiting)}</span>}
        </>
      }
    >
      <Figure>{covers}</Figure>
      <span className="text-[12px] text-[var(--ro-muted)]">{tn('home.pulse.covers_booked', coming.length)}</span>
    </Tile>
  );
}

/* -------------------------------------------------------------- the strip */

/** The outlet's clock and the shift on now ("Lunch"), ticking every 30 s. */
function LiveLabel({ withShift }: { withShift: boolean }): React.JSX.Element {
  useClock(30000);
  return (
    <span className="ro-label inline-flex min-w-0 items-center gap-2">
      <span aria-hidden className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--ro-good)] opacity-50 motion-reduce:hidden" />
        <span className="relative inline-flex size-2 rounded-full bg-[var(--ro-good)]" />
      </span>
      <span className="!text-[var(--ro-ink)]">{t('home.pulse.live')}</span>
      <span className="ro-num">{clock()}</span>
      {withShift && <ShiftNow />}
    </span>
  );
}

function ShiftNow(): React.JSX.Element | null {
  const { id } = useOutlet();
  const d = useDay(id, '').data;
  if (d === null) return null;
  const on = d.shifts.find((s) => {
    const a = mins(s.from);
    let b = mins(s.to);
    if (b <= a) b += 1440;
    return d.now_min >= a - 30 && d.now_min <= b;
  });
  return on !== undefined ? <span className="truncate">· {on.name}</span> : null;
}

export function Pulse({ className }: { className?: string | undefined }): React.JSX.Element | null {
  const who = useWho();
  const shell = useShell();
  const reports = allowed(who, 'reports:view');
  const floor = allowed(who, FLOOR_PERM) && shell.business.service_style !== 'counter';
  const kitchen = allowed(who, 'kitchen:view');
  const bookings = allowed(who, 'bookings:view');
  const tiles: ReactNode[] = [];
  if (reports) tiles.push(<SalesTile key="sales" />, <CoversTile key="covers" floorToo={floor} />);
  if (floor) tiles.push(<TablesTile key="tables" />);
  if (kitchen) tiles.push(<KitchenTile key="kitchen" />);
  if (bookings) tiles.push(<ArrivingTile key="arriving" />);
  if (tiles.length === 0) return null;
  return (
    <section className={cn('ro-panel ro-in min-w-0 overflow-hidden', className)} aria-label={t('home.pulse.label')}>
      <header className="flex min-h-10 items-center gap-2 px-4 pt-1">
        <LiveLabel withShift={bookings} />
      </header>
      {/* Hairlines between the tiles: the gap shows the hair colour behind cells of the panel's surface. */}
      <div className={cn('grid grid-cols-2 gap-px border-t border-[var(--ro-hair)] bg-[var(--ro-hair)] md:grid-cols-6', COLS[tiles.length])}>
        {tiles.map((tile, i) => (
          <div key={i} className={cn('flex min-w-0 bg-[var(--ro-panel)] [&>*]:flex-1', cellSpan(i, tiles.length))}>
            {tile}
          </div>
        ))}
      </div>
    </section>
  );
}
