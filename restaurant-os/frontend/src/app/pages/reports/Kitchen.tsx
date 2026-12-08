/**
 * Reports, Kitchen: ticket times (fire to bump) by local hour, green under
 * the outlet's amber minutes, amber under its red minutes, red past them,
 * with the number of tickets as a line; then by station, and the station
 * table (average, median, 90th percentile, longest, how many went amber or
 * red). A station narrows the hours to it.
 */
import { useMemo } from 'react';
import { BarList, Bars, C, Legend } from '../../components/reports/charts.tsx';
import { count, fmtHour, fmtHourFull, fmtSecs } from '../../components/reports/format.ts';
import { baseParams, Delta, FilterChip, Readouts, TablePanel, useBase, vsLabel } from '../../components/reports/parts.tsx';
import type { KitchenReport, StationTimes } from '../../components/reports/types.ts';
import { DataTable, Panel } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { setQuery } from '../../lib/router.ts';
import { ReportFrame, useReport } from './Frame.tsx';

function Body({ d }: { d: KitchenReport }): React.JSX.Element {
  const vs = vsLabel(d.period);
  const T = d.totals;
  const P = d.compare_totals;
  const { amber_secs: amber, red_secs: red } = d.thresholds;
  const tone = (s: number): string => (s >= red ? C.bad : s >= amber ? C.warn : C.good);
  const cols = useMemo<Column<StationTimes>[]>(
    () => [
      { key: 'name', label: t('rep.k.station'), width: 'minmax(130px,1.4fr)', phone: 'title', sort: (r) => r.name, render: (r) => <span className="ro-wrap">{r.name !== '' ? r.name : t('rep.none')}</span> },
      { key: 'tickets', label: t('rep.k.tickets'), width: '104px', align: 'right', mono: true, sort: (r) => r.tickets, render: (r) => count(r.tickets) },
      { key: 'avg', label: t('rep.k.avg'), width: '88px', align: 'right', mono: true, phone: 'end', sort: (r) => r.avg_secs, render: (r) => <span style={{ color: tone(r.avg_secs) }}>{fmtSecs(r.avg_secs)}</span> },
      { key: 'median', label: t('rep.k.median'), width: '88px', align: 'right', mono: true, sort: (r) => r.median_secs, render: (r) => fmtSecs(r.median_secs) },
      { key: 'p90', label: t('rep.k.p90_col'), width: '104px', align: 'right', mono: true, sort: (r) => r.p90_secs, render: (r) => fmtSecs(r.p90_secs) },
      { key: 'max', label: t('rep.k.max'), width: '88px', align: 'right', mono: true, hideBelow: 'lg', sort: (r) => r.max_secs, render: (r) => fmtSecs(r.max_secs) },
      { key: 'amber', label: t('rep.k.amber'), width: '80px', align: 'right', mono: true, hideBelow: 'lg', sort: (r) => r.amber, render: (r) => <span className={r.amber > 0 ? 'text-[var(--ro-warn)]' : 'text-[var(--ro-muted)]'}>{count(r.amber)}</span> },
      { key: 'red', label: t('rep.k.red'), width: '80px', align: 'right', mono: true, sort: (r) => r.red, render: (r) => <span className={r.red > 0 ? 'text-[var(--ro-bad)]' : 'text-[var(--ro-muted)]'}>{count(r.red)}</span> },
    ],
    // tone reads the thresholds
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [amber, red],
  );
  const hours = d.hours;
  return (
    <>
      <Readouts
        items={[
          { key: 'tickets', label: t('rep.k.tickets'), value: count(T.tickets), delta: P !== null ? <Delta now={T.tickets} prev={P.tickets} better="none" title={vs} /> : undefined },
          { key: 'avg', label: t('rep.k.avg'), value: fmtSecs(T.avg_secs), delta: P !== null ? <Delta now={T.avg_secs} prev={P.avg_secs} kind="secs" better="down" title={vs} /> : undefined, tone: T.tickets > 0 ? (T.avg_secs >= red ? 'bad' : T.avg_secs >= amber ? 'warn' : undefined) : undefined },
          { key: 'median', label: t('rep.k.median'), value: fmtSecs(T.median_secs) },
          { key: 'p90', label: t('rep.k.p90'), value: fmtSecs(T.p90_secs), help: t('rep.h.p90') },
          { key: 'amber', label: t('rep.k.amber_n', { min: d.outlet.kitchen.amber_min, red: d.outlet.kitchen.red_min }), value: count(T.amber), tone: T.amber > 0 ? 'warn' : undefined },
          { key: 'red', label: t('rep.k.red_n', { min: d.outlet.kitchen.red_min }), value: count(T.red), tone: T.red > 0 ? 'bad' : undefined, delta: P !== null ? <Delta now={T.red} prev={P.red} kind="count" better="down" title={vs} /> : undefined },
        ]}
      />
      <Panel index="01" label={t('rep.k.by_hour')} aside={<Legend items={[{ label: t('rep.k.on_time'), color: C.good }, { label: t('rep.k.amber'), color: C.warn }, { label: t('rep.k.red'), color: C.bad }, { label: t('rep.k.tickets'), color: C.ink, line: true }]} />}>
        <Bars
          labels={hours.map((h) => fmtHour(h.hour))}
          series={[{ key: 'avg', label: t('rep.k.avg'), color: C.good, values: hours.map((h) => h.avg_secs) }]}
          colorOf={(_i, v) => tone(v)}
          line={{ key: 'tickets', label: t('rep.k.tickets'), values: hours.map((h) => h.tickets), axis: 'right', format: (v) => count(v) }}
          format={fmtSecs}
          tickFormat={(v) => t('rep.k.min', { n: Math.round(v / 60) })}
          floor={600}
          height={210}
          label={t('rep.k.by_hour')}
          tipTitle={(i) => fmtHourFull(hours[i]?.hour ?? 0)}
        />
      </Panel>
      <Panel index="02" label={t('rep.k.by_station')}>
        <BarList rows={d.stations.map((s) => ({ key: s.station, label: s.name !== '' ? s.name : t('rep.none'), value: s.avg_secs, sub: t('rep.k.n_tickets', { n: count(s.tickets) }), color: tone(s.avg_secs) }))} format={(v) => t('rep.k.avg_v', { time: fmtSecs(v) })} label={t('rep.k.by_station')} onPick={(key) => setQuery({ station: key === d.filters.station ? undefined : key })} selected={d.filters.station} empty={2} />
      </Panel>
      <TablePanel>
        <DataTable columns={cols} rows={d.stations} rowKey={(r) => r.station} onRowClick={(r) => setQuery({ station: r.station })} label={t('rep.k.by_station')} initialSort={{ key: 'tickets', dir: 'desc' }} empty={<p className="px-3.5 py-6 text-center text-[13px] text-[var(--ro-muted)]">{t('rep.no_tickets')}</p>} />
      </TablePanel>
    </>
  );
}

export function KitchenPage({ query }: PageProps): React.JSX.Element {
  const base = useBase(query);
  const station = query.get('station') ?? '';
  const params = baseParams(base, { station });
  const live = useReport<KitchenReport>('reports.kitchen', params);
  const d = live.data;
  return (
    <ReportFrame
      tab="kitchen"
      base={base}
      period={d?.period ?? null}
      params={params}
      empty={d === null || d.stations.length === 0}
      error={live.error}
      reload={live.reload}
      stale={live.stale}
      filters={d !== null && d.filters.station !== '' ? <FilterChip label={d.filter_labels['station'] || t('rep.k.station')} onClear={() => setQuery({ station: undefined })} /> : undefined}
    >
      {d === null ? null : <Body d={d} />}
    </ReportFrame>
  );
}
