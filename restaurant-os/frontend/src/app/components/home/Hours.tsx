/**
 * Home, SALES BY HOUR: today's sales by local hour as bars, the typical day
 * (per hour, the median of the last four same weekdays) as a line, and a
 * marker at now. A bar opens the hour's items in the sales report.
 */
import { LoadError, Panel, Skeleton } from '../ui.tsx';
import type { HomeWidgetProps } from '../../lib/contract.ts';
import { weekday } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { exponent } from '../../lib/money.ts';
import { navigate } from '../../lib/router.ts';
import { Bars, C, Legend } from '../reports/charts.tsx';
import { fmtHour, fmtHourFull, money, moneyShort } from '../reports/format.ts';
import { useHome } from './data.ts';

export function HoursWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const { data, error, reload } = useHome();
  if (data === null)
    return (
      <Panel index={index} label={t('hw.sales_by_hour')}>
        {error !== null ? <LoadError message={error} onRetry={reload} /> : <Skeleton className="h-[200px] w-full" />}
      </Panel>
    );
  const rows = data.hours.rows;
  const cur = data.outlet.currency;
  const typical = data.hours.typical_days > 0;
  const nowAt = rows.findIndex((r) => r.hour === Math.floor(data.now_hour));
  const marker = nowAt >= 0 ? nowAt + (data.now_hour % 1) : null;
  const typicalLabel = t('hw.typical', { weekday: weekday(data.day, 'long') });
  const legend: { label: string; color: string; line?: boolean }[] = [{ label: t('hw.today'), color: C.rh }];
  if (typical) legend.push({ label: typicalLabel, color: C.ink, line: true });
  return (
    <Panel index={index} label={t('hw.sales_by_hour')} aside={<Legend items={legend} />}>
      <Bars
        labels={rows.map((r) => fmtHour(r.hour))}
        series={[{ key: 'today', label: t('hw.today'), color: C.rh, values: rows.map((r) => r.net_minor) }]}
        line={typical ? { key: 'typical', label: typicalLabel, values: rows.map((r) => r.typical_minor) } : undefined}
        format={(v) => money(v, cur)}
        tickFormat={(v) => moneyShort(v, cur)}
        tipTitle={(i) => fmtHourFull(rows[i]?.hour ?? 0)}
        marker={marker}
        markerLabel={t('hw.now_mark')}
        floor={100 * 10 ** exponent(cur)}
        height={210}
        label={t('hw.sales_by_hour')}
        onPick={(i) => navigate('/reports', { by: 'item', hour: rows[i]?.hour })}
      />
    </Panel>
  );
}
