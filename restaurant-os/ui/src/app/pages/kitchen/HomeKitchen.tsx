/**
 * Home: the kitchen now (a third of a row), as a compact table with its
 * column labels: each station, its open tickets, its oldest ticket's age and
 * today's average ticket time (fire to bump). A row opens the Kitchen place.
 * In a narrow panel (a third of a 1024 px row) each station's name has its
 * own line above its figures, so names never break letter by letter; from
 * 320 px the name sits beside them.
 */
import { ChefHat, Wine } from 'lucide-react';
import { LoadError, Loading, Panel } from '../../components/ui.tsx';
import type { HomeWidgetProps } from '../../lib/contract.ts';
import { AgeChip, ageOf, minutesSince, useClock } from '../../components/kitchen/look.tsx';
import type { Overview } from '../../components/kitchen/types.ts';
import { useOutlet } from '../../lib/auth.tsx';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { minutes } from '../../lib/format.ts';

/** Station, open, oldest, average time. */
const COLS = 'grid grid-cols-[minmax(0,1fr)_2.5rem_4.25rem_4rem] items-center gap-x-2';

export function HomeKitchen({ index }: HomeWidgetProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const live = useOp<Overview>('kitchen.overview', { outlet }, ['kitchen_tickets', 'kitchen_items', 'stations', 'outlets'], { keep: true, minGap: 3000, name: 'kitchen.overview' });
  const now = useClock(15000);
  const d = live.data;
  return (
    <Panel index={index} label={t('kitchen.title')} flush>
      {d === null ? (
        live.error !== null ? (
          <LoadError message={live.error} onRetry={live.reload} />
        ) : (
          <Loading />
        )
      ) : (
        <div role="table" aria-label={t('kitchen.title')} className="@container flex flex-col">
          <div role="row" className={`${COLS} px-3.5 pb-1.5 pt-0.5`}>
            <span role="columnheader" className="ro-label hidden truncate @min-[320px]:block">
              {t('kitchen.home.station')}
            </span>
            <span role="columnheader" className="ro-label col-start-2 whitespace-nowrap text-end">
              {t('kitchen.home.open')}
            </span>
            <span role="columnheader" className="ro-label whitespace-nowrap text-end">
              {t('kitchen.home.oldest')}
            </span>
            <span role="columnheader" className="ro-label whitespace-nowrap text-end" title={t('kitchen.avg_today')}>
              {t('kitchen.home.avg')}
            </span>
          </div>
          {d.stations.map((s) => {
            const Icon = s.kind === 'bar' ? Wine : ChefHat;
            const oldest = s.oldest_fired_at !== '' ? minutesSince(s.oldest_fired_at, now) : -1;
            return (
              <button key={s.id} role="row" type="button" onClick={() => navigate('/kitchen')} className={`${COLS} ro-focus min-h-11 w-full gap-y-0.5 border-t border-[var(--ro-hair)] px-3.5 py-1.5 text-start transition-colors hover:bg-[var(--ro-hover)]`}>
                <span role="rowheader" className="col-span-4 flex min-w-0 items-center gap-1.5 @min-[320px]:col-span-1" title={s.name}>
                  <Icon size={14} strokeWidth={1.9} aria-hidden className="shrink-0 text-[var(--ro-ink-2)]" />
                  <span className="min-w-0 truncate text-[13px] font-medium">{s.name}</span>
                </span>
                <span role="cell" className="ro-mono ro-num col-start-2 text-end text-[14px]">
                  {s.open}
                </span>
                <span role="cell" className="flex justify-end">
                  {oldest >= 0 ? <AgeChip minutes={oldest} age={ageOf(oldest, d.thresholds)} size="sm" /> : null}
                </span>
                <span role="cell" className="ro-num whitespace-nowrap text-end text-[13px] text-[var(--ro-ink-2)]">
                  {minutes(Math.round(s.avg_secs / 60))}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
