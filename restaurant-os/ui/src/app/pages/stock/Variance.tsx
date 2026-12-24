/**
 * Actual against theoretical between two counts (Restaurant365's food
 * variance: it ranks what to fix, it does not tie back to the penny). The
 * chart first: per category, what sales should have used, what was logged
 * as waste and what the count found missing, stacked to the actual. Then the
 * food cost of sales, and the capped table: the top 15 losses, the bottom
 * 15 gains, or every item.
 */
import { useMemo, useState } from 'react';
import { ClipboardList, Scale } from 'lucide-react';
import { Button, DataTable, Empty, Field, LoadError, Loading, Money, PageBody, PageHeader, Panel, Segmented, Select } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { Bars, C, Legend } from '../../components/reports/charts.tsx';
import { Readouts } from '../../components/reports/parts.tsx';
import { useOutlet } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { pct, qtyUnit } from '../../components/stock/bits.tsx';
import type { VarianceAnswer, VarianceItem } from '../../components/stock/types.ts';

type View = 'top' | 'bottom' | 'all';

export function VariancePage({ query }: PageProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const toCount = query.get('to') ?? '';
  const fromCount = query.get('from') ?? '';
  const show = query.get('show') ?? 'transactions';
  const [view, setView] = useState<View>('top');
  const live = useOp<VarianceAnswer>('variance.report', { outlet, to_count: toCount, from_count: fromCount, show }, ['stock_moves', 'counts', 'stock_settings'], { keep: true, minGap: 3000 });
  const d = live.data;
  const cur = d?.currency ?? '';
  const money = (v: number): string => formatMoney(Math.round(v), cur);
  const cats = d?.categories ?? [];
  const rows = useMemo(() => (view === 'top' ? (d?.top ?? []) : view === 'bottom' ? (d?.bottom ?? []) : (d?.items ?? [])), [d, view]);
  const cols: Column<VarianceItem>[] = [
    { key: 'name', label: t('stock.f.name'), width: 'minmax(160px,2fr)', phone: 'title', render: (r) => r.name },
    { key: 'category', label: t('stock.f.category'), width: 'minmax(90px,1fr)', hideBelow: 'xl', render: (r) => r.category },
    { key: 'theo', label: t('stock.var.theo'), width: '140px', align: 'right', mono: true, hideBelow: 'lg', render: (r) => qtyUnit(r.theo_qty, r.unit) },
    { key: 'waste', label: t('stock.var.waste'), width: '100px', align: 'right', mono: true, hideBelow: 'lg', render: (r) => (r.waste_qty !== 0 ? qtyUnit(r.waste_qty, r.unit) : '') },
    { key: 'var', label: t('stock.var.var_qty'), width: '140px', align: 'right', mono: true, render: (r) => (r.var_qty !== 0 ? (r.var_qty > 0 ? '-' : '+') + qtyUnit(Math.abs(r.var_qty), r.unit) : '') },
    { key: 'var_minor', label: t('stock.var.var'), width: '110px', align: 'right', mono: true, hideBelow: 'lg', render: (r) => <Money minor={r.var_minor} currency={cur} /> },
    { key: 'cap', label: t('stock.var.cap'), width: '110px', align: 'right', mono: true, hideBelow: 'xl', render: (r) => pct(r.cap_bp) },
    { key: 'after', label: t('stock.var.after_cap'), width: '160px', align: 'right', mono: true, phone: 'end', sort: (r) => r.var_after_cap_minor, render: (r) => <span className={r.var_after_cap_minor > 0 ? 'text-[var(--ro-bad)]' : r.var_after_cap_minor < 0 ? 'text-[var(--ro-good)]' : 'text-[var(--ro-muted)]'}>{money(r.var_after_cap_minor)}</span> },
  ];
  return (
    <>
      <PageHeader title={t('stock.nav.variance')}>
        <Button variant="primary" icon={ClipboardList} onClick={() => navigate('/stock/counts')}>
          {t('stock.var.count')}
        </Button>
      </PageHeader>
      <PageBody>
        {d === null ? (
          live.error !== null ? (
            <LoadError message={live.error} onRetry={live.reload} />
          ) : (
            <Loading />
          )
        ) : !d.ready ? (
          <Empty icon={Scale} title={t('stock.var.need_counts')} action={<Button onClick={() => navigate('/stock/counts')}>{t('stock.nav.counts')}</Button>} />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-2">
              <Field label={t('stock.var.from')}>
                <Select value={d.from_count?.id ?? ''} onChange={(e) => setQuery({ from: e.target.value || null })} aria-label={t('stock.var.from')} className="w-auto">
                  <option value="">{t('stock.var.start')}</option>
                  {d.counts
                    .filter((c) => d.to_count === null || c.done_at < d.to_count.done_at)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name + ' · ' + fmtDay(c.done_at.slice(0, 10))}
                      </option>
                    ))}
                </Select>
              </Field>
              <Field label={t('stock.var.to')}>
                <Select value={d.to_count?.id ?? ''} onChange={(e) => setQuery({ to: e.target.value || null, from: null })} aria-label={t('stock.var.to')} className="w-auto">
                  {d.counts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name + ' · ' + fmtDay(c.done_at.slice(0, 10))}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('stock.var.show')}>
                <Select value={show} onChange={(e) => setQuery({ show: e.target.value === 'transactions' ? null : e.target.value })} aria-label={t('stock.var.show')} className="w-auto">
                  {['transactions', 'counted', 'all'].map((s) => (
                    <option key={s} value={s}>
                      {t('stock.var.show.' + s)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {d.totals !== undefined && (
              <Readouts
                items={[
                  { key: 'theo_bp', label: t('stock.var.theo_fc'), value: pct(d.totals.theo_bp), help: t('stock.help.theo_fc') },
                  { key: 'actual_bp', label: t('stock.var.actual_fc'), value: pct(d.totals.actual_bp), tone: d.totals.actual_bp !== null && d.totals.theo_bp !== null && d.totals.actual_bp - d.totals.theo_bp > 100 ? 'bad' : undefined },
                  { key: 'theo', label: t('stock.var.theo'), value: money(d.totals.theo_minor) },
                  { key: 'waste', label: t('stock.var.waste'), value: money(d.totals.waste_minor) },
                  { key: 'var', label: t('stock.var.var'), value: money(d.totals.var_minor), tone: d.totals.var_minor > 0 ? 'bad' : undefined },
                  { key: 'after', label: t('stock.var.after_cap'), value: money(d.totals.var_after_cap_minor), tone: d.totals.var_after_cap_minor > 0 ? 'bad' : undefined },
                ]}
              />
            )}
            <Panel index="01" label={t('stock.var.by_category')} aside={<Legend items={[{ label: t('stock.var.theo'), color: C.rh }, { label: t('stock.var.waste'), color: C.warn }, { label: t('stock.var.var'), color: C.bad }]} />}>
              {cats.length === 0 ? (
                <Empty icon={Scale} title={t('stock.var.nothing')} className="py-8" />
              ) : (
                <Bars
                  labels={cats.map((c) => c.category || t('stock.var.no_category'))}
                  series={[
                    { key: 'theo', label: t('stock.var.theo'), color: C.rh, values: cats.map((c) => c.theo_minor) },
                    { key: 'waste', label: t('stock.var.waste'), color: C.warn, values: cats.map((c) => c.waste_minor) },
                    { key: 'var', label: t('stock.var.var'), color: C.bad, values: cats.map((c) => c.var_minor) },
                  ]}
                  format={money}
                  tipTitle={(i) => cats[i]?.category || t('stock.var.no_category')}
                  height={230}
                  minLabel={60}
                  label={t('stock.var.by_category')}
                />
              )}
            </Panel>
            <Panel index="02" label={t('stock.var.items')} flush aside={<Segmented value={view} onChange={setView} size="sm" label={t('stock.var.items')} options={[{ value: 'top', label: t('stock.var.top') }, { value: 'bottom', label: t('stock.var.bottom') }, { value: 'all', label: t('stock.var.all') }]} />}>
              <DataTable columns={cols} rows={rows} rowKey={(r) => r.item} onRowClick={(r) => navigate('/stock/items', { item: r.item })} label={t('stock.var.items')} empty={<Empty icon={Scale} title={view === 'all' ? t('stock.var.nothing') : t('stock.var.none_over')} className="py-8" />} />
            </Panel>
          </div>
        )}
      </PageBody>
    </>
  );
}
