/**
 * Reports, Tax: the tax of the period's sales by day, stacked by rate, then
 * the rates with their taxable base and tax, the tax given back on refunds
 * and the net. Included and added taxes are marked per rate.
 */
import { useMemo } from 'react';
import { Bars, C, Legend } from '../../components/reports/charts.tsx';
import { count, money, moneyShort } from '../../components/reports/format.ts';
import { baseParams, Delta, Readouts, TablePanel, useBase, vsLabel } from '../../components/reports/parts.tsx';
import type { TaxRate, TaxReport } from '../../components/reports/types.ts';
import { DataTable, Money, Panel, Tag } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { fmtDay, percentBp } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { exponent } from '../../lib/money.ts';
import { setQuery } from '../../lib/router.ts';
import { ReportFrame, useReport } from './Frame.tsx';

const RATE_COLORS = [C.rh, C.lh, C.ink2, C.muted, C.grey];

function Body({ d }: { d: TaxReport }): React.JSX.Element {
  const cur = d.outlet.currency;
  const fmt = (v: number): string => money(v, cur);
  const vs = vsLabel(d.period);
  const T = d.totals;
  const P = d.compare_totals;
  const cmp = P !== null;
  const cols = useMemo<Column<TaxRate>[]>(() => {
    const out: Column<TaxRate>[] = [
      { key: 'name', label: t('rep.tax.name'), width: 'minmax(140px,1.4fr)', phone: 'title', sort: (r) => r.name, render: (r) => <span className="ro-wrap">{r.name}</span> },
      { key: 'label', label: t('rep.tax.label'), width: 'minmax(90px,0.8fr)', hideBelow: 'lg', sort: (r) => r.label, render: (r) => <span className="ro-wrap">{r.label}</span> },
      { key: 'rate', label: t('rep.tax.rate'), width: '84px', align: 'right', mono: true, sort: (r) => r.rate_bp, render: (r) => percentBp(r.rate_bp) },
      { key: 'how', label: t('rep.tax.how'), width: '96px', sort: (r) => (r.inclusive ? 1 : 0), render: (r) => <Tag tone="faint">{r.inclusive ? t('rep.tax.included') : t('rep.tax.added')}</Tag> },
      { key: 'sales', label: t('rep.tax.sales'), width: '80px', align: 'right', mono: true, hideBelow: 'lg', sort: (r) => r.sales, render: (r) => count(r.sales) },
      { key: 'base', label: t('rep.tax.base'), width: 'minmax(120px,1fr)', align: 'right', mono: true, sort: (r) => r.base_minor, render: (r) => <Money minor={r.base_minor} currency={cur} /> },
      { key: 'tax', label: t('rep.tax.tax'), width: 'minmax(110px,1fr)', align: 'right', mono: true, phone: 'end', sort: (r) => r.tax_minor, render: (r) => <Money minor={r.tax_minor} currency={cur} /> },
    ];
    if (cmp) out.push({ key: 'change', label: t('rep.c.change'), width: '96px', align: 'right', phone: 'hide', sort: (r) => r.tax_minor - (r.compare_minor ?? 0), render: (r) => (r.compare_minor !== null ? <Delta now={r.tax_minor} prev={r.compare_minor} better="none" /> : null) });
    return out;
  }, [cur, cmp]);
  const legend = d.rates.slice(0, 5).map((r, i) => ({ label: r.label !== '' ? r.label : r.name, color: RATE_COLORS[i] ?? C.grey }));
  return (
    <>
      <Readouts
        items={[
          { key: 'sales', label: t('rep.tax.sales_tax'), value: money(T.sales_tax_minor, cur), delta: cmp ? <Delta now={T.sales_tax_minor} prev={P.sales_tax_minor} better="none" title={vs} /> : undefined },
          { key: 'refunds', label: t('rep.tax.refund_tax'), value: money(T.refunds_tax_minor, cur) },
          { key: 'net', label: t('rep.tax.net'), value: money(T.net_tax_minor, cur), delta: cmp ? <Delta now={T.net_tax_minor} prev={P.net_tax_minor} better="none" title={vs} /> : undefined },
          { key: 'service', label: t('rep.tax.service'), value: money(T.service_minor, cur) },
          { key: 'rates', label: t('rep.tax.rates'), value: tn('rep.tax.rates_n', d.rates.length, { n: count(d.rates.length) }) },
          { key: 'mode', label: t('rep.tax.mode'), value: d.tax_mode === 'inclusive' ? t('rep.tax.included') : t('rep.tax.added') },
        ]}
      />
      <Panel index="01" label={t('rep.tax.by_day')} aside={legend.length > 1 ? <Legend items={legend} /> : undefined}>
        <Bars
          labels={d.days.map((x) => fmtDay(x.day))}
          series={(d.rates.length > 0 ? d.rates.slice(0, 5) : [{ key: 'none', name: t('rep.tax.tax'), label: '' } as TaxRate]).map((r, i) => ({ key: r.key, label: r.label !== '' ? r.label : r.name, color: RATE_COLORS[i] ?? C.grey, values: d.days.map((x) => x.values[i] ?? 0) }))}
          format={fmt}
          tickFormat={(v) => moneyShort(v, cur)}
          floor={10 * 10 ** exponent(cur)}
          height={200}
          minLabel={48}
          label={t('rep.tax.by_day')}
          tipTitle={(i) => fmtDay(d.days[i]?.day ?? '', { weekday: true })}
          onPick={(i) => setQuery({ from: d.days[i]?.day, to: d.days[i]?.day, period: undefined })}
        />
      </Panel>
      <TablePanel>
        <DataTable
          columns={cols}
          rows={d.rates}
          rowKey={(r) => r.key}
          label={t('rep.tax.rates')}
          initialSort={{ key: 'tax', dir: 'desc' }}
          empty={<p className="px-3.5 py-6 text-center text-[13px] text-[var(--ro-muted)]">{t('rep.no_sales')}</p>}
          foot={
            <div className="flex flex-col gap-1 px-3 py-2.5 text-[13px]">
              <div className="flex items-center justify-between gap-3">
                <span>{t('rep.tax.refunds_row', { n: count(T.refunds) })}</span>
                <span className="ro-mono ro-num">{money(-T.refunds_tax_minor, cur)}</span>
              </div>
              <div className="flex items-center justify-between gap-3 font-semibold">
                <span>{t('rep.tax.net')}</span>
                <span className="ro-mono ro-num">{money(T.net_tax_minor, cur)}</span>
              </div>
            </div>
          }
        />
      </TablePanel>
    </>
  );
}

export function TaxPage({ query }: PageProps): React.JSX.Element {
  const base = useBase(query, 'this_month');
  const params = baseParams(base);
  const live = useReport<TaxReport>('reports.tax', params);
  const d = live.data;
  return (
    <ReportFrame tab="tax" base={base} period={d?.period ?? null} params={params} empty={d === null || d.rates.length === 0} error={live.error} reload={live.reload} stale={live.stale}>
      {d === null ? null : <Body d={d} />}
    </ReportFrame>
  );
}
