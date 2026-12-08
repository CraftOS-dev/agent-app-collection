/**
 * Home: UP NEXT. Who is still to come today, in the order they come: the
 * next bookings (time, name, party, their table, late ones flagged, an
 * occasion or an allergy marked) and the waitlist with each party's wait
 * against its quote. A row opens the booking (or the waitlist) on the
 * Bookings page. Shown once the outlet takes bookings.
 */
import { CakeSlice, CalendarCheck, TriangleAlert, Users } from 'lucide-react';
import { useDay, useNow } from '../../components/bookings/useDay.ts';
import { QuoteTimer, StatusChip, mins } from '../../components/bookings/util.tsx';
import type { Booking, WaitEntry } from '../../components/bookings/types.ts';
import { Empty, LoadError, Loading, Panel } from '../../components/ui.tsx';
import { useOutlet } from '../../lib/auth.tsx';
import type { HomeWidgetProps } from '../../lib/contract.ts';
import { time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { navigate } from '../../lib/router.ts';

const SHOW = 6;

function Party({ n }: { n: number }): React.JSX.Element {
  return (
    <span className="ro-mono ro-num inline-flex shrink-0 items-center gap-1 text-[12px] text-[var(--ro-ink-2)]" title={t('bk.home.party', { n })}>
      <Users size={12} aria-hidden />
      {n}
    </span>
  );
}

function BookingRow({ b }: { b: Booking }): React.JSX.Element {
  const allergy = (b.allergies?.codes?.length ?? 0) > 0 || (b.allergies?.note ?? '') !== '';
  return (
    <li className="border-t border-[var(--ro-hair)]">
      <button type="button" onClick={() => navigate('/bookings', { booking: b.id })} className="ro-focus grid min-h-11 w-full cursor-pointer grid-cols-[3.75rem_minmax(0,1fr)_auto] items-center gap-x-3 px-3.5 py-1.5 text-start transition-colors hover:bg-[var(--ro-hover)]">
        <span className="ro-mono ro-num text-[13px] font-medium">{time(b.time)}</span>
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-[13px] font-medium">{b.name}</span>
          <Party n={b.party} />
          {b.occasion !== '' && <CakeSlice size={13} aria-label={t('bk.home.occasion')} className="shrink-0 text-[var(--ro-ink-2)]" />}
          {allergy && <TriangleAlert size={13} aria-label={t('bk.home.allergy')} className="shrink-0 text-[var(--ro-bad)]" />}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {b.status === 'late' ? <StatusChip status="late" size="sm" /> : <span className="ro-mono ro-num text-[12px] text-[var(--ro-muted)]">{b.table_labels.join('+')}</span>}
        </span>
      </button>
    </li>
  );
}

function WaitRow({ w, now }: { w: WaitEntry; now: number }): React.JSX.Element {
  return (
    <li className="border-t border-[var(--ro-hair)]">
      <button type="button" onClick={() => navigate('/bookings', { tab: 'waitlist' })} className="ro-focus grid min-h-11 w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3.5 py-1.5 text-start transition-colors hover:bg-[var(--ro-hover)]">
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-[13px] font-medium">{w.name}</span>
          <Party n={w.party} />
        </span>
        <QuoteTimer w={w} now={now} />
      </button>
    </li>
  );
}

export function UpNextWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const { id } = useOutlet();
  const live = useDay(id, '');
  const d = live.data;
  const now = useNow(d?.now);
  if (d === null)
    return (
      <Panel index={index} label={t('bk.home.up_next')} className="h-full">
        {live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}
      </Panel>
    );
  const coming = d.bookings.filter((b) => (b.status === 'booked' || b.status === 'confirmed' || b.status === 'late') && mins(b.time) >= d.now_min - 45).sort((a, b) => mins(a.time) - mins(b.time));
  const waiting = d.waitlist.filter((w) => w.status === 'waiting' || w.status === 'notified');
  const room = Math.max(2, SHOW - Math.min(waiting.length, 3));
  return (
    <Panel
      index={index}
      label={t('bk.home.up_next')}
      flush
      className="h-full"
      aside={
        coming.length > 0 ? (
          <a href="#/bookings" className="ro-focus ro-label ro-link hit rounded-[3px] hover:!text-[var(--ro-ink)]">
            {t('home.all_n', { n: coming.length })}
          </a>
        ) : undefined
      }
    >
      {coming.length === 0 && waiting.length === 0 ? (
        <Empty icon={CalendarCheck} title={t('bk.home.none_left')} className="min-h-[132px]" />
      ) : (
        <>
          {coming.length > 0 && <ul>{coming.slice(0, room).map((b) => <BookingRow key={b.id} b={b} />)}</ul>}
          {waiting.length > 0 && (
            <>
              <div className="ro-label border-t border-[var(--ro-hair)] px-3.5 pb-1 pt-2.5">{t('bk.home.waitlist', { n: waiting.length })}</div>
              <ul>
                {waiting.slice(0, 3).map((w) => (
                  <WaitRow key={w.id} w={w} now={now} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Panel>
  );
}
