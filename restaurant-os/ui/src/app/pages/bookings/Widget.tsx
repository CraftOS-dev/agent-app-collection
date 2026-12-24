/**
 * Home: BOOKINGS. The next seven days as columns of covers booked against
 * each day's capacity (the line), and today by shift (booked, seated,
 * walk-ins against capacity). A day opens the Bookings timeline. Shown once
 * the outlet has booking shifts.
 */
import { Bars, C, Legend } from '../../components/reports/charts.tsx';
import type { Week } from '../../components/bookings/types.ts';
import { BOOKING_READS } from '../../components/bookings/types.ts';
import { span } from '../../components/bookings/util.tsx';
import { LoadError, Loading, Panel } from '../../components/ui.tsx';
import { useOutlet } from '../../lib/auth.tsx';
import type { HomeWidgetProps } from '../../lib/contract.ts';
import { fmtDay, number, weekday } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import type { Live } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';

function useWeek(): Live<Week> {
  const { id: outlet } = useOutlet();
  return useOp<Week>('bookings.week', { outlet }, BOOKING_READS, { keep: true, minGap: 5000, name: 'bookings.week' });
}

/** Home shows the panel once the outlet has booking shifts. */
export function useBookingsShown(): boolean {
  const w = useWeek();
  return w.data !== null && w.data.has_shifts;
}

export function BookingsWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const live = useWeek();
  const w = live.data;
  return (
    <Panel index={index} label={t('bk.home.title')} aside={w !== null ? <Legend items={[{ label: t('bk.home.covers'), color: C.rh }, { label: t('bk.home.capacity'), color: C.ink2, line: true, dashed: true }]} /> : undefined}>
      {w === null ? (
        live.error !== null ? (
          <LoadError message={live.error} onRetry={live.reload} />
        ) : (
          <Loading />
        )
      ) : (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
          <Bars
            labels={w.days.map((x) => (x.day === w.today ? t('bk.today') : weekday(x.day)))}
            series={[{ key: 'covers', label: t('bk.home.covers'), color: C.rh, values: w.days.map((x) => x.covers) }]}
            line={{ key: 'capacity', label: t('bk.home.capacity'), values: w.days.map((x) => (x.capacity > 0 ? x.capacity : null)), color: C.ink2, dashed: true }}
            format={(v) => number(v)}
            height={170}
            label={t('bk.home.title')}
            tipTitle={(i) => fmtDay(w.days[i]?.day ?? '', { weekday: true })}
            onPick={(i) => navigate('/bookings', { day: w.days[i]?.day === w.today ? null : (w.days[i]?.day ?? null) })}
            floor={10}
          />
          <div className="flex flex-col gap-2" data-today-shifts="">
            <span className="ro-label">{t('bk.today')}</span>
            {w.shifts.length === 0 ? (
              <span className="text-[13px] text-[var(--ro-muted)]">{t('bk.home.no_shift_today')}</span>
            ) : (
              w.shifts.map((s) => {
                const all = s.booked + s.walk_ins;
                const pct = s.capacity > 0 ? Math.min(100, Math.round((all * 100) / s.capacity)) : 0;
                return (
                  <button key={s.shift} type="button" onClick={() => navigate('/bookings')} className="ro-focus flex flex-col gap-1 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] px-3 py-2 text-start transition-colors hover:bg-[var(--ro-hover)]">
                    <span className="flex items-baseline gap-2">
                      <span className="text-[13px] font-semibold">{s.name}</span>
                      <span className="ro-mono ro-num text-[11px] text-[var(--ro-muted)]">{span(s.from, s.to)}</span>
                      <span className="ro-num ms-auto whitespace-nowrap text-[13px] font-semibold">{t('bk.home.of_capacity', { n: all, cap: s.capacity })}</span>
                    </span>
                    <span className="relative h-1.5 overflow-hidden rounded-full bg-[var(--ro-sunk)]">
                      <span className="absolute inset-y-0 start-0 rounded-full bg-[var(--ro-rh)]" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="ro-mono ro-num flex gap-3 text-[11px] text-[var(--ro-ink-2)]">
                      <span>{t('bk.home.booked', { n: s.booked })}</span>
                      <span>{t('bk.home.seated', { n: s.seated })}</span>
                      {s.walk_ins > 0 && <span>{t('bk.home.walk_ins', { n: s.walk_ins })}</span>}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
