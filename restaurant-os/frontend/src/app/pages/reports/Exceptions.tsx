/**
 * Reports, Exceptions: voids, comps, discounts and refunds by day (stacked
 * amounts), by person and by reason, then every exception with who, the
 * approver and why. A day, a person, a reason or a kind narrows the list.
 */
import { useMemo, useState } from 'react';
import { BarList, Bars, C, Legend } from '../../components/reports/charts.tsx';
import { count, money, moneyShort } from '../../components/reports/format.ts';
import { baseParams, Delta, FilterChip, kindLabel, Readouts, TablePanel, useBase, vsLabel } from '../../components/reports/parts.tsx';
import type { ExceptionRow, ExceptionsReport } from '../../components/reports/types.ts';
import { DataTable, Money, Panel, Select, Tag } from '../../components/ui.tsx';
import type { Column, Tone } from '../../components/ui.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { fmtDay, time } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { exponent } from '../../lib/money.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { ReportFrame, useReport } from './Frame.tsx';

const KINDS = ['void', 'comp', 'discount', 'refund', 'no_sale', 'cash_diff', 'reopen'];
const STACK: { key: 'void' | 'comp' | 'discount' | 'refund'; color: string }[] = [
  { key: 'void', color: C.bad },
  { key: 'refund', color: 'color-mix(in srgb, var(--ro-bad), transparent 55%)' },
  { key: 'comp', color: C.warn },
  { key: 'discount', color: C.ink2 },
];
const TONE: Record<string, Tone> = { void: 'bad', refund: 'bad', comp: 'warn', discount: 'neutral', no_sale: 'faint', cash_diff: 'warn', reopen: 'faint' };

const PAGE = 60;

function Body({ d }: { d: ExceptionsReport }): React.JSX.Element {
  const cur = d.outlet.currency;
  // The rows come in pages of 60 as the list scrolls.
  const [shown, setShown] = useState(PAGE);
  const fmt = (v: number): string => money(v, cur);
  const vs = vsLabel(d.period);
  const k = d.totals.kinds;
  const p = d.compare_totals?.kinds;
  const fig = (key: string, label: string): { key: string; label: string; value: React.ReactNode; delta?: React.ReactNode } => ({
    key,
    label,
    value: (
      <>
        {money(k[key]?.amount_minor ?? 0, cur)}
        <span className="ms-1.5 text-[12px] text-[var(--ro-muted)]">{tn('rep.ex.times_n', k[key]?.count ?? 0, { n: count(k[key]?.count ?? 0) })}</span>
      </>
    ),
    delta: p !== undefined ? <Delta now={k[key]?.amount_minor ?? 0} prev={p[key]?.amount_minor ?? 0} better="down" title={vs} /> : undefined,
  });
  const cols = useMemo<Column<ExceptionRow>[]>(
    () => [
      { key: 'when', label: t('rep.ex.when'), width: '156px', mono: true, phone: 'sub', sort: (r) => r.at, render: (r) => fmtDay(r.day) + ' ' + time(r.at) },
      { key: 'kind', label: t('rep.ex.kind'), width: '120px', phone: 'sub', sort: (r) => r.kind, render: (r) => <Tag tone={TONE[r.kind] ?? 'neutral'}>{kindLabel(r.kind)}</Tag> },
      { key: 'label', label: t('rep.ex.what'), width: 'minmax(160px,1.6fr)', phone: 'title', sort: (r) => r.label, render: (r) => <span className="ro-wrap">{r.label}</span> },
      { key: 'amount', label: t('rep.ex.amount'), width: 'minmax(104px,0.8fr)', align: 'right', mono: true, phone: 'end', sort: (r) => r.amount_minor, render: (r) => <Money minor={r.amount_minor} currency={cur} className={r.over ? 'text-[var(--ro-bad)]' : undefined} /> },
      { key: 'by', label: t('rep.ex.by'), width: 'minmax(100px,0.8fr)', sort: (r) => r.staff_name, render: (r) => <span className="ro-wrap">{r.staff_name}</span> },
      { key: 'approver', label: t('rep.ex.approver'), width: 'minmax(100px,0.8fr)', hideBelow: 'lg', sort: (r) => r.approver, render: (r) => <span className="ro-wrap">{r.approver}</span> },
      { key: 'reason', label: t('rep.ex.reason'), width: 'minmax(120px,1fr)', sort: (r) => r.reason, render: (r) => <span className="ro-wrap">{r.reason}</span> },
      { key: 'note', label: t('rep.ex.note'), width: 'minmax(140px,1.4fr)', hideBelow: 'xl', phone: 'hide', render: (r) => <span className="ro-wrap text-[var(--ro-muted)]">{r.note}</span> },
    ],
    [cur],
  );
  const legend = STACK.map((s) => ({ label: kindLabel(s.key), color: s.color }));
  return (
    <>
      <Readouts items={[fig('void', t('rep.r.voids')), fig('comp', t('rep.r.comps')), fig('discount', t('rep.r.discounts')), fig('refund', t('rep.r.refunds')), { key: 'no_sale', label: t('rep.r.no_sales'), value: tn('rep.ex.times_n', k['no_sale']?.count ?? 0, { n: count(k['no_sale']?.count ?? 0) }) }, { key: 'cash', label: t('rep.r.cash_diff'), value: tn('rep.ex.shifts_n', k['cash_diff']?.count ?? 0, { n: count(k['cash_diff']?.count ?? 0) }), tone: (k['cash_diff']?.count ?? 0) > 0 ? 'warn' : undefined }]} />
      <Panel index="01" label={t('rep.ex.by_day')} aside={<Legend items={legend} />}>
        <Bars
          labels={d.days.map((x) => fmtDay(x.day))}
          series={STACK.map((s) => ({ key: s.key, label: kindLabel(s.key), color: s.color, values: d.days.map((x) => x[s.key]) }))}
          format={fmt}
          tickFormat={(v) => moneyShort(v, cur)}
          floor={100 * 10 ** exponent(cur)}
          height={200}
          minLabel={48}
          label={t('rep.ex.by_day')}
          tipTitle={(i) => fmtDay(d.days[i]?.day ?? '', { weekday: true })}
          onPick={(i) => setQuery({ from: d.days[i]?.day, to: d.days[i]?.day, period: undefined })}
        />
      </Panel>
      <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
        <Panel index="02" label={t('rep.ex.by_person')}>
          <BarList rows={d.by_staff.slice(0, 10).map((x) => ({ key: x.staff !== '' ? x.staff : 'name:' + x.name, label: x.name !== '' ? x.name : t('rep.none'), value: x.amount_minor, sub: tn('rep.ex.times_n', x.count, { n: count(x.count) }), color: C.ink2 }))} format={fmt} label={t('rep.ex.by_person')} onPick={(key) => (key.startsWith('name:') ? undefined : setQuery({ staff: key }))} selected={d.filters.staff} empty={3} />
        </Panel>
        <Panel index="03" label={t('rep.ex.by_reason')}>
          <BarList rows={d.by_reason.map((x) => ({ key: x.reason, label: x.reason, value: x.count, sub: money(x.amount_minor, cur), color: C.ink2 }))} format={(v) => tn('rep.ex.times_n', v, { n: count(v) })} label={t('rep.ex.by_reason')} onPick={(key) => setQuery({ reason: key })} selected={d.filters.reason} empty={3} />
        </Panel>
      </div>
      <TablePanel>
        <DataTable columns={cols} rows={d.rows.slice(0, shown)} hasMore={shown < d.rows.length} onMore={() => setShown((n) => n + PAGE)} rowKey={(r) => r.id} onRowClick={(r) => (r.sale !== '' ? navigate('/money/sales/' + r.sale) : undefined)} label={t('rep.tab.exceptions')} initialSort={{ key: 'when', dir: 'desc' }} empty={<p className="px-3.5 py-6 text-center text-[13px] text-[var(--ro-muted)]">{t('rep.no_exceptions')}</p>} />
      </TablePanel>
    </>
  );
}

export function ExceptionsPage({ query }: PageProps): React.JSX.Element {
  const base = useBase(query);
  const kind = KINDS.includes(query.get('kind') ?? '') ? (query.get('kind') ?? '') : '';
  const extra = { kind, staff: query.get('staff') ?? '', reason: query.get('reason') ?? '' };
  const params = baseParams(base, extra);
  const live = useReport<ExceptionsReport>('reports.exceptions', params);
  const d = live.data;
  return (
    <ReportFrame
      tab="exceptions"
      base={base}
      period={d?.period ?? null}
      params={params}
      empty={d === null || d.rows.length === 0}
      error={live.error}
      reload={live.reload}
      stale={live.stale}
      filters={
        <>
          <Select value={kind} onChange={(e) => setQuery({ kind: e.target.value === '' ? undefined : e.target.value })} aria-label={t('rep.ex.kind')} className="w-full sm:w-[170px]">
            <option value="">{t('rep.ex.all_kinds')}</option>
            {KINDS.map((x) => (
              <option key={x} value={x}>
                {kindLabel(x)}
              </option>
            ))}
          </Select>
          {d !== null && d.filters.staff !== '' && <FilterChip label={d.filter_labels['staff'] || t('rep.ex.by')} onClear={() => setQuery({ staff: undefined })} />}
          {d !== null && d.filters.reason !== '' && <FilterChip label={d.filters.reason} onClear={() => setQuery({ reason: undefined })} />}
        </>
      }
    >
      {d === null ? null : <Body d={d} />}
    </ReportFrame>
  );
}
