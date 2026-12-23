/**
 * The day's bookings by time: an hour heading, then each party (time, name,
 * guests, tables, status, where it came from, allergies and occasion as
 * icons) with Seat for the ones still to come. A row opens the booking.
 * Below 640 px a row stacks.
 */
import { useMemo, useState } from 'react';
import { Armchair, CalendarDays, Cake, Sparkle, TriangleAlert, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { Button, Empty, Segmented } from '../ui.tsx';
import type { Booking } from './types.ts';
import { WAITING } from './types.ts';
import { SOURCE_ICON, StatusChip, hhmm, mins, sourceWord } from './util.tsx';

type Filter = 'all' | 'coming' | 'seated' | 'done';

export function BookingList({ bookings, canEdit, onOpen, onSeat, touch, className }: { bookings: Booking[]; canEdit: boolean; onOpen: (b: Booking) => void; onSeat: (b: Booking) => void; touch?: boolean | undefined; className?: string | undefined }): React.JSX.Element {
  const [filter, setFilter] = useState<Filter>('all');
  const shown = useMemo(
    () =>
      bookings
        .filter((b) => (filter === 'all' ? true : filter === 'coming' ? WAITING.includes(b.status) : filter === 'seated' ? b.status === 'seated' : b.status === 'finished' || b.status === 'cancelled' || b.status === 'no_show'))
        .sort((a, b) => mins(a.time) - mins(b.time) || a.name.localeCompare(b.name)),
    [bookings, filter],
  );
  const hours: { h: number; list: Booking[] }[] = [];
  for (const b of shown) {
    const h = Math.floor(mins(b.time) / 60);
    const g = hours.find((x) => x.h === h);
    if (g === undefined) hours.push({ h, list: [b] });
    else g.list.push(b);
  }
  const count = (f: Filter): number => bookings.filter((b) => (f === 'all' ? true : f === 'coming' ? WAITING.includes(b.status) : f === 'seated' ? b.status === 'seated' : !WAITING.includes(b.status) && b.status !== 'seated')).length;
  return (
    <div className={cn('flex min-w-0 flex-col gap-3', className)}>
      <Segmented
        value={filter}
        onChange={setFilter}
        label={t('bk.filter')}
        options={(['all', 'coming', 'seated', 'done'] as Filter[]).map((f) => ({ value: f, label: `${t(`bk.filter.${f}`)} ${count(f)}` }))}
      />
      {shown.length === 0 ? (
        <Empty icon={CalendarDays} title={t('bk.list_empty')} />
      ) : (
        <div className="overflow-hidden rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)]">
          {hours.map((g) => (
            <section key={g.h}>
              <h3 className="ro-label sticky top-0 flex h-7 items-center border-b border-[var(--ro-hair)] bg-[var(--ro-panel)] px-3.5">{time(hhmm(g.h * 60))}</h3>
              {g.list.map((b) => {
                const Src = SOURCE_ICON[b.source];
                const allergic = b.allergies.codes.length > 0 || b.allergies.note !== '';
                return (
                  <div key={b.id} data-list-booking={b.id} role="button" tabIndex={0} onClick={() => onOpen(b)} onKeyDown={(e) => (e.key === 'Enter' ? onOpen(b) : undefined)} className="ro-row ro-focus flex min-h-12 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--ro-hair)] px-3.5 py-2 transition-colors last:border-b-0 hover:bg-[var(--ro-hover)]">
                    <span className="ro-mono ro-num w-[72px] shrink-0 whitespace-nowrap text-[13px] font-semibold">{time(b.time)}</span>
                    <span className="flex min-w-0 flex-1 basis-40 items-center gap-1.5">
                      <span className="ro-wrap min-w-0 text-[14px] font-medium">{b.name}</span>
                      {allergic && <TriangleAlert size={13} aria-label={t('bk.allergies')} className="shrink-0 text-[var(--ro-bad)]" />}
                      {b.occasion !== '' && <Cake size={13} aria-label={t(`bk.occasion.${b.occasion}`)} className="shrink-0 text-[var(--ro-ink-2)]" />}
                    </span>
                    <span className="ro-mono ro-num inline-flex w-10 shrink-0 items-center gap-1 text-[13px]">
                      <Users size={12} aria-hidden className="text-[var(--ro-muted)]" />
                      {b.party}
                    </span>
                    <span className="w-20 shrink-0 truncate text-[13px] text-[var(--ro-ink-2)]">{b.table_labels.length > 0 ? b.table_labels.join(' + ') : <span className="text-[var(--ro-warn)]">{t('bk.unassigned')}</span>}</span>
                    <span className="inline-flex w-6 shrink-0 justify-center text-[var(--ro-muted)]" title={b.source === 'agent' ? t('bk.source.agent') : sourceWord(b.source)}>
                      {b.source === 'agent' ? <Sparkle size={13} aria-label={t('bk.source.agent')} className="text-[var(--ro-ink)]" /> : <Src size={13} aria-label={sourceWord(b.source)} />}
                    </span>
                    <StatusChip status={b.status} size="sm" />
                    <span className="ms-auto flex shrink-0 items-center">
                      {canEdit && WAITING.includes(b.status) ? (
                        <Button
                          size={touch === true ? 'lg' : 'sm'}
                          icon={Armchair}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSeat(b);
                          }}
                        >
                          {t('bk.seat')}
                        </Button>
                      ) : null}
                    </span>
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
