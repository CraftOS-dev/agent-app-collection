/**
 * Home's FEEDBACK panel: the guests' score by week (8 weeks), the low scores
 * still to answer, and the public reviews of the last 30 days per site with
 * their average and the replies waiting. Shown once there is any of it.
 */
import { ChevronRight } from 'lucide-react';
import { Panel, Tag } from '../ui.tsx';
import { Bars, C, Legend } from '../reports/charts.tsx';
import type { HomeWidgetProps } from '../../lib/contract.ts';
import { fmtDay, number } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { href } from '../../lib/router.ts';
import { Stars, platformName } from './Stars.tsx';
import type { ReachSummary } from './types.ts';

const READS = ['feedback', 'reviews'];

function useSummary(): ReachSummary | null {
  return useOp<ReachSummary>('reach.summary', {}, READS, { name: 'reach.summary', minGap: 5000 }).data;
}

/** Home shows the panel once there is feedback or a review (HomeWidget.useShow). */
export function useFeedbackShown(): boolean {
  return useSummary()?.has_data === true;
}

export function FeedbackWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const s = useSummary();
  const weeks = s?.weeks ?? [];
  const n = weeks.reduce((a, w) => a + w.count, 0);
  const avg = n > 0 ? weeks.reduce((a, w) => a + (w.avg ?? 0) * w.count, 0) / n : null;
  return (
    <Panel
      index={index}
      label={t('re.w.title')}
      aside={
        <a href={href('/reach/feedback')} aria-label={t('re.tab.feedback')} className="ro-focus inline-flex size-7 items-center justify-center rounded-[var(--ro-radius-sm)] text-[var(--ro-muted)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]">
          <ChevronRight size={15} aria-hidden className="rtl:-scale-x-100" />
        </a>
      }
    >
      {s === null ? (
        <div className="h-[150px]" />
      ) : (
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="ro-mono ro-num text-[26px] font-light leading-8">{avg !== null ? avg.toFixed(1) : '0.0'}</span>
            <span className="text-[12px] text-[var(--ro-muted)]">{t('re.w.of5', { n: number(n) })}</span>
            {s.open_low > 0 && (
              <a className="ro-link ms-auto text-[12px] text-[var(--ro-bad)]" href={href('/reach/feedback', { filter: 'open' })}>
                {t('re.w.open_low', { n: s.open_low })}
              </a>
            )}
          </div>
          <Legend items={[{ label: t('re.fb.legend_avg'), color: C.good }]} />
          <Bars
            labels={weeks.map((w) => fmtDay(w.week))}
            series={[{ key: 'avg', label: t('re.fb.avg'), color: C.rh, values: weeks.map((w) => w.avg ?? 0) }]}
            colorOf={(i, v) => (weeks[i]?.count === 0 ? C.grey : v < 3.5 ? C.bad : v >= 4 ? C.good : C.warn)}
            format={(v) => v.toFixed(1)}
            tickFormat={(v) => v.toFixed(0)}
            floor={5}
            height={110}
            minLabel={44}
            label={t('re.fb.by_week')}
          />
          {s.reviews.length > 0 && (
            <ul className="flex flex-col divide-y divide-[var(--ro-hair)] border-t border-[var(--ro-hair)]">
              {s.reviews.map((r) => (
                // One grid for every site: name, stars, rating, count and the to-reply tag each in its own column.
                <li key={r.platform} className="grid min-w-0 grid-cols-[minmax(4.5rem,1fr)_2.25rem_auto_auto] items-center gap-x-2 py-1.5 text-[12px] sm:grid-cols-[minmax(0,1fr)_auto_2.25rem_5.5rem_6.75rem]">
                  <span className="min-w-0 truncate font-medium">{platformName(r.platform)}</span>
                  <span className="hidden sm:inline-flex">
                    <Stars rating={r.avg} size={11} />
                  </span>
                  <span className="ro-mono ro-num text-end">{r.avg.toFixed(1)}</span>
                  <span className="whitespace-nowrap text-end text-[var(--ro-muted)]">{t('re.rev.count', { n: r.count })}</span>
                  <span className="flex justify-end">{r.waiting > 0 && <Tag tone="warn">{t('re.rev.waiting_n', { n: r.waiting })}</Tag>}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}
