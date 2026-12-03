/**
 * Reports, Z history: every closed register shift (Z report) of the period
 * with its float, expected and counted cash and the difference; the chart
 * shows each Z's over (amber) or short (red) around zero. A Z opens its
 * printed report.
 */
import { useMemo } from 'react';
import { Bars, C, Legend } from '../../components/reports/charts.tsx';
import { count, money, moneyShort } from '../../components/reports/format.ts';
import { baseParams, Delta, Readouts, TablePanel, useBase, vsLabel } from '../../components/reports/parts.tsx';
import type { ZReport, ZShift } from '../../components/reports/types.ts';
import { DataTable, Money, Panel } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { fmtDateTime, fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { exponent } from '../../lib/money.ts';
import { navigate } from '../../lib/router.ts';
import { ReportFrame, useReport } from './Frame.tsx';

function Body({ d }: { d: ZReport }): React.JSX.Element {
  const cur = d.outlet.currency;
  const fmt = (v: number): string => money(v, cur);
  const vs = vsLabel(d.period);
  const T = d.totals;
  const P = d.compare_totals;
  const open = (s: ZShift | undefined): void => {
    if (s !== undefined) navigate('/print/register/shift/' + s.id);
  };
  const cols = useMemo<Column<ZShift>[]>(
    () => [
      { key: 'z', label: t('rep.z.z'), width: '104px', mono: true, phone: 'title', sort: (r) => r.z_number, render: (r) => '#' + r.z_number },
      { key: 'day', label: t('rep.z.day'), width: '104px', mono: true, sort: (r) => r.day, render: (r) => fmtDay(r.day) },
      { key: 'device', label: t('rep.z.register'), width: 'minmax(110px,1fr)', sort: (r) => r.device_name, render: (r) => <span className="ro-wrap">{r.device_name !== '' ? r.device_name : t('rep.z.back_office')}</span> },
      { key: 'opened_by', label: t('rep.z.opened_by'), width: 'minmax(96px,0.8fr)', hideBelow: 'xl', sort: (r) => r.opened_by_name, render: (r) => <span className="ro-wrap">{r.opened_by_name}</span> },
      { key: 'closed_by', label: t('rep.z.closed_by'), width: 'minmax(96px,0.8fr)', hideBelow: 'lg', sort: (r) => r.closed_by_name, render: (r) => <span className="ro-wrap">{r.closed_by_name}</span> },
      { key: 'closed_at', label: t('rep.z.closed_at'), width: '156px', mono: true, hideBelow: 'xl', sort: (r) => r.closed_at, render: (r) => fmtDateTime(r.closed_at) },
      { key: 'expected', label: t('rep.z.expected'), width: 'minmax(104px,0.9fr)', align: 'right', mono: true, sort: (r) => r.expected_minor, render: (r) => <Money minor={r.expected_minor} currency={cur} /> },
      { key: 'counted', label: t('rep.z.counted'), width: 'minmax(104px,0.9fr)', align: 'right', mono: true, sort: (r) => r.counted_minor, render: (r) => <Money minor={r.counted_minor} currency={cur} /> },
      { key: 'diff', label: t('rep.z.diff'), width: 'minmax(96px,0.8fr)', align: 'right', mono: true, phone: 'end', sort: (r) => r.diff_minor, render: (r) => <span className={r.diff_minor < 0 ? 'text-[var(--ro-bad)]' : r.diff_minor > 0 ? 'text-[var(--ro-warn)]' : 'text-[var(--ro-muted)]'}>{money(r.diff_minor, cur)}</span> },
    ],
    [cur],
  );
  const shifts = [...d.shifts].sort((a, b) => a.z_number - b.z_number);
  return (
    <>
      <Readouts
        items={[
          { key: 'shifts', label: t('rep.z.shifts'), value: count(T.shifts) },
          { key: 'expected', label: t('rep.z.expected'), value: money(T.expected_minor, cur) },
          { key: 'counted', label: t('rep.z.counted'), value: money(T.counted_minor, cur) },
          { key: 'over', label: t('rep.z.over'), value: money(T.over_minor, cur), tone: T.over_minor > 0 ? 'warn' : undefined },
          { key: 'short', label: t('rep.z.short'), value: money(T.short_minor, cur), tone: T.short_minor > 0 ? 'bad' : undefined, delta: P !== null ? <Delta now={T.short_minor} prev={P.short_minor} better="down" title={vs} /> : undefined },
          { key: 'off', label: t('rep.z.off'), value: t('rep.z.off_of', { n: count(T.off), of: count(T.shifts) }) },
        ]}
      />
      <Panel index="01" label={t('rep.z.chart')} aside={<Legend items={[{ label: t('rep.z.over'), color: C.warn }, { label: t('rep.z.short'), color: C.bad }]} />}>
        <Bars
          labels={shifts.map((s) => '#' + s.z_number)}
          series={[{ key: 'diff', label: t('rep.z.diff'), color: C.ink2, values: shifts.map((s) => s.diff_minor) }]}
          colorOf={(_i, v) => (v < 0 ? C.bad : C.warn)}
          format={fmt}
          tickFormat={(v) => moneyShort(v, cur)}
          floor={10 * 10 ** exponent(cur)}
          height={190}
          minLabel={40}
          label={t('rep.z.chart')}
          tipTitle={(i) => t('register.z_report_n', { n: shifts[i]?.z_number ?? '' }) + ' · ' + fmtDay(shifts[i]?.day ?? '')}
          onPick={(i) => open(shifts[i])}
        />
      </Panel>
      <TablePanel>
        <DataTable columns={cols} rows={d.shifts} rowKey={(r) => r.id} onRowClick={open} label={t('rep.tab.z')} initialSort={{ key: 'z', dir: 'desc' }} empty={<p className="px-3.5 py-6 text-center text-[13px] text-[var(--ro-muted)]">{t('rep.no_z')}</p>} />
      </TablePanel>
    </>
  );
}

export function ZPage({ query }: PageProps): React.JSX.Element {
  const base = useBase(query, 'this_week');
  const params = baseParams(base);
  const live = useReport<ZReport>('reports.z-history', params);
  const d = live.data;
  return (
    <ReportFrame tab="z" base={base} period={d?.period ?? null} params={params} empty={d === null || d.shifts.length === 0} error={live.error} reload={live.reload} stale={live.stale}>
      {d === null ? null : <Body d={d} />}
    </ReportFrame>
  );
}
