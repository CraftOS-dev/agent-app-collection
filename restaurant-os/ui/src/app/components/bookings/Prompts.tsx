/**
 * What the host must decide now, from plain code: a party late past the
 * grace (still coming, or a no-show), a no-show to mark, and a check opened
 * on a table a booking is about to use (seat that booking there, or not).
 */
import { AlarmClock, Armchair, Receipt, UserX } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { act, patch } from '../../lib/live.ts';
import { Button } from '../ui.tsx';
import type { Booking, DayData } from './types.ts';
import { BOOKING_READS } from './types.ts';
import { mins } from './util.tsx';

export function Prompts({ data, nowMin, touch, canEdit, strip, className }: { data: DayData; nowMin: number; touch?: boolean | undefined; canEdit: boolean; strip?: boolean | undefined; className?: string | undefined }): React.JSX.Element | null {
  if (data.prompts.length === 0 || !canEdit) return null;
  const byId = new Map(data.bookings.map((b) => [b.id, b]));
  const labels = new Map(data.tables.map((x) => [x.id, x.label]));
  const size = touch === true ? 'lg' : 'sm';
  const still = (b: Booking): Promise<unknown> => act([patch(b.id, { reminders: { ...b.reminders, snooze: { at: new Date().toISOString() } } })], () => op('bookings.confirm', { booking: b.id }), BOOKING_READS);
  const noShow = (b: Booking): Promise<unknown> => act([patch(b.id, { status: 'no_show' })], () => op('bookings.no-show', { booking: b.id }), BOOKING_READS);
  return (
    <div className={cn(strip === true ? 'ro-strip flex gap-2 overflow-x-auto' : 'flex flex-col gap-1.5', className)} data-prompts="">
      {data.prompts.map((p) => {
        const b = byId.get(p.booking);
        if (b === undefined) return null;
        const late = Math.max(0, nowMin - mins(b.time));
        const offer = p.kind === 'offer';
        const Icon = offer ? Receipt : p.kind === 'no_show' ? UserX : AlarmClock;
        return (
          <div key={p.kind + p.booking} data-prompt={p.kind} className={cn('ro-in flex min-h-11 items-center gap-x-3 gap-y-1.5 rounded-[var(--ro-radius)] border px-3 py-1.5', strip === true ? 'shrink-0 flex-nowrap' : 'flex-wrap', offer ? 'border-[var(--ro-line)] bg-[var(--ro-raised)]' : p.kind === 'no_show' ? 'border-transparent bg-[var(--ro-bad-soft)]' : 'border-transparent bg-[var(--ro-warn-soft)]')}>
            <Icon size={16} strokeWidth={2} aria-hidden className={cn('shrink-0', offer ? 'text-[var(--ro-ink-2)]' : p.kind === 'no_show' ? 'text-[var(--ro-bad)]' : 'text-[var(--ro-warn)]')} />
            <span className={cn('min-w-0 text-[13px] font-medium', strip === true ? 'max-w-[300px] truncate' : 'ro-wrap flex-1')}>
              {offer ? t('bk.prompt.offer', { table: labels.get(p.table ?? '') ?? '', n: p.number ?? '', name: b.name, party: b.party, time: time(b.time) }) : p.kind === 'no_show' ? t('bk.prompt.no_show', { name: b.name, party: b.party, time: time(b.time), m: late }) : t('bk.prompt.late', { name: b.name, party: b.party, time: time(b.time), m: late })}
            </span>
            <span className="flex shrink-0 flex-wrap items-center gap-1.5">
              {offer ? (
                <>
                  <Button size={size} onClick={() => void act([patch(b.id, { offer: null })], () => op('bookings.dismiss', { booking: b.id }), BOOKING_READS)}>
                    {t('bk.prompt.not_them')}
                  </Button>
                  <Button size={size} icon={Armchair} onClick={() => void act([patch(b.id, { status: 'seated', offer: null })], () => op('bookings.seat', { booking: b.id, check: p.check ?? '' }), [...BOOKING_READS, 'check_lines'])}>
                    {t('bk.prompt.seat_them')}
                  </Button>
                </>
              ) : (
                <>
                  <Button size={size} onClick={() => void still(b)}>
                    {t('bk.still_coming')}
                  </Button>
                  <Button size={size} variant={p.kind === 'no_show' ? 'danger' : 'default'} icon={UserX} onClick={() => void noShow(b)}>
                    {t('bk.no_show')}
                  </Button>
                </>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}
