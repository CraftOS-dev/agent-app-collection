/**
 * Reports, Sales: the period's figures, a chart of the chosen breakdown
 * (hour with a weekday by hour heat strip over a week or more, day stacked by
 * order type, category, item, server, order type, tender), then its table.
 * A bar, a cell or a row drills down: a day opens its hours, an hour or a
 * category its items, an item its trend, a server or an order type its
 * items or hours. Every drill-down shows as a chip that clears it.
 */
import { useMemo } from 'react';
import { BarList, Bars, C, Donut, HeatStrip, Legend } from '../../components/reports/charts.tsx';
import type { ListBar } from '../../components/reports/charts.tsx';
import { count, fmtHour, fmtHourFull, fmtShare, money, moneyShort } from '../../components/reports/format.ts';
import { baseParams, Delta, FilterChip, modeColor, modeLabel, Readouts, TablePanel, useBase, vsLabel, weekStart } from '../../components/reports/parts.tsx';
import type { Readout } from '../../components/reports/parts.tsx';
import type { SalesReport, SalesRow } from '../../components/reports/types.ts';
import { DataTable, Money, Panel, Segmented } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { addDays, fmtDay, weekday } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { exponent } from '../../lib/money.ts';
import { setQuery } from '../../lib/router.ts';
import { ReportFrame, useReport } from './Frame.tsx';

type By = SalesReport['by'];
const BYS: By[] = ['hour', 'day', 'category', 'item', 'staff', 'mode', 'tender'];
const DRILL = ['hour', 'weekday', 'mode', 'staff', 'tender', 'category', 'item'] as const;

/** Weekdays in the outlet's week order, with their short names. */
function weekRows(ws: number): { key: number; label: string }[] {
  const out: { key: number; label: string }[] = [];
  for (let i = 0; i < 7; i++) {
    const k = (ws + i) % 7;
    out.push({ key: k, label: weekday(addDays('2026-01-04', k), 'short') });
  }
  return out;
}

/** What a pick on a row of each breakdown opens. */
function drill(by: By, r: SalesRow): Record<string, string | number | undefined> {
  if (by === 'hour') return { hour: r.key as number, by: 'item' };
  if (by === 'day') return { from: String(r.key), to: String(r.key), period: undefined, by: 'hour' };
  if (by === 'category') return { category: String(r.key), by: 'item' };
  if (by === 'item') return { item: String(r.key), by: 'day' };
  if (by === 'staff') return { staff: String(r.key), by: 'item' };
  if (by === 'mode') return { mode: String(r.key), by: 'hour' };
  return { tender: String(r.key), by: 'day' };
}

function rowLabel(by: By, r: SalesRow): string {
  if (by === 'hour') return fmtHourFull(r.key as number);
  if (by === 'day') return fmtDay(String(r.key), { weekday: true });
  if (by === 'mode') return modeLabel(String(r.key));
  return r.label !== '' ? r.label : t('rep.none');
}

function Figures({ d }: { d: SalesReport }): React.JSX.Element {
  const cur = d.outlet.currency;
  const vs = vsLabel(d.period);
  const T = d.totals;
  const P = d.compare_totals;
  const dl = (now: number, prev: number | undefined, better: 'up' | 'down' = 'up'): React.ReactNode => (prev !== undefined ? <Delta now={now} prev={prev} better={better} title={vs} /> : undefined);
  let items: Readout[];
  if (d.filtered !== undefined) {
    const F = d.filtered;
    const G = d.compare_filtered ?? undefined;
    const lines = d.filters.category !== '' || d.filters.item !== '';
    items = [
      { key: 'net', label: t('rep.r.net'), value: money(F.net_minor, cur), delta: dl(F.net_minor, G?.net_minor), help: t('rep.h.net') },
      { key: 'checks', label: t('rep.r.checks'), value: count(F.checks), delta: dl(F.checks, G?.checks) },
      lines ? { key: 'qty', label: t('rep.r.qty'), value: count(F.qty), delta: dl(F.qty, G?.qty) } : { key: 'covers', label: t('rep.r.covers'), value: count(F.covers), delta: dl(F.covers, G?.covers) },
      { key: 'avg', label: t('rep.r.avg_check'), value: money(F.avg_check_minor, cur), delta: dl(F.avg_check_minor, G?.avg_check_minor), help: t('rep.h.avg_check') },
      { key: 'share', label: t('rep.r.share'), value: fmtShare(T.net_minor > 0 ? Math.round((F.net_minor * 10000) / T.net_minor) : 0) },
      { key: 'all', label: t('rep.r.all_net'), value: money(T.net_minor, cur) },
    ];
  } else
    items = [
      { key: 'net', label: t('rep.r.net'), value: money(T.net_minor, cur), delta: dl(T.net_minor, P?.net_minor), help: t('rep.h.net') },
      { key: 'checks', label: t('rep.r.checks'), value: count(T.checks), delta: dl(T.checks, P?.checks) },
      { key: 'covers', label: t('rep.r.covers'), value: count(T.covers), delta: dl(T.covers, P?.covers) },
      { key: 'avg', label: t('rep.r.avg_check'), value: money(T.avg_check_minor, cur), delta: dl(T.avg_check_minor, P?.avg_check_minor), help: t('rep.h.avg_check') },
      { key: 'disc', label: t('rep.r.discounts_comps'), value: money(T.discounts_minor + T.comps_minor, cur), delta: dl(T.discounts_minor + T.comps_minor, P !== null ? P.discounts_minor + P.comps_minor : undefined, 'down') },
      { key: 'refunds', label: t('rep.r.refunds'), value: money(T.refunds_minor, cur), delta: dl(T.refunds_minor, P?.refunds_minor, 'down'), tone: T.refunds_minor > 0 ? 'bad' : undefined },
    ];
  return <Readouts items={items} />;
}

function Chart({ d }: { d: SalesReport }): React.JSX.Element {
  const cur = d.outlet.currency;
  const by = d.by;
  const cmp = d.period.compare !== null;
  const fmt = (v: number): string => money(v, cur);
  const tick = (v: number): string => moneyShort(v, cur);
  const floor = 100 * 10 ** exponent(cur);
  const pick = (r: SalesRow | undefined): void => {
    if (r !== undefined) setQuery(drill(by, r));
  };
  const legend: { label: string; color: string; line?: boolean }[] = [];
  if (by === 'hour' || by === 'day') {
    const rows = d.rows;
    const labels = rows.map((r) => (by === 'hour' ? fmtHour(r.key as number) : fmtDay(String(r.key))));
    const stack = by === 'day' && d.stack !== undefined && d.stack.keys.length > 0 ? d.stack : null;
    const series = stack !== null ? stack.keys.map((m, k) => ({ key: m, label: modeLabel(m), color: modeColor(m), values: stack.rows.map((x) => x.values[k] ?? 0) })) : [{ key: 'net', label: t('rep.l.period'), color: C.rh, values: rows.map((r) => r.net_minor) }];
    for (const s of series) legend.push({ label: s.label, color: s.color });
    if (cmp) legend.push({ label: t('rep.l.compare'), color: C.ink, line: true });
    const sel = by === 'hour' && d.filters.hour !== null ? rows.findIndex((r) => r.key === d.filters.hour) : null;
    const ws = weekStart();
    return (
      <>
        <Panel index="01" label={t('rep.p.' + by)} aside={<Legend items={legend} />}>
          <Bars
            labels={labels}
            series={series}
            line={cmp ? { key: 'compare', label: t('rep.l.compare'), values: rows.map((r) => r.compare_minor) } : undefined}
            format={fmt}
            tickFormat={tick}
            floor={floor}
            height={230}
            label={t('rep.p.' + by)}
            selected={sel}
            tipTitle={(i) => (by === 'hour' ? fmtHourFull(rows[i]?.key as number) : fmtDay(String(rows[i]?.key ?? ''), { weekday: true, year: 'auto' }))}
            minLabel={by === 'day' ? 48 : 34}
            onPick={(i) => pick(rows[i])}
          />
        </Panel>
        {by === 'hour' && d.heat !== undefined && d.heat.length > 0 && (
          <Panel index="02" label={t('rep.p.heat')}>
            <HeatStrip
              rows={weekRows(ws)}
              hours={rows.map((r) => r.key as number)}
              cells={d.heat.map((c) => ({ row: c.weekday, hour: c.hour, value: c.avg_minor }))}
              format={fmt}
              label={t('rep.p.heat')}
              hourLabel={fmtHour}
              onPick={(wd, h) => setQuery({ weekday: wd, hour: h, by: 'item' })}
            />
          </Panel>
        )}
      </>
    );
  }
  const top = d.rows.slice(0, by === 'item' ? 15 : 12);
  const list: ListBar[] = top.map((r) => ({ key: String(r.key), label: rowLabel(by, r), value: by === 'tender' ? (r.amount_minor ?? 0) : r.net_minor, sub: t('rep.share_of_sales', { pct: fmtShare(r.share_bp) }), compare: r.compare_minor, color: by === 'mode' ? modeColor(String(r.key)) : undefined }));
  const pickKey = (key: string): void => pick(d.rows.find((r) => String(r.key) === key));
  if (cmp) legend.push({ label: t('rep.l.compare'), color: C.ink, line: true });
  if (by === 'mode' || by === 'tender') {
    const total = d.rows.reduce((s, r) => s + (by === 'tender' ? (r.amount_minor ?? 0) : r.net_minor), 0);
    const tenderColor = (i: number): string => [C.rh, C.lh, C.ink2, C.muted, C.grey][Math.min(i, 4)] ?? C.grey;
    return (
      <Panel index="01" label={t('rep.p.' + by)} aside={cmp ? <Legend items={legend} /> : undefined}>
        <div className="flex min-w-0 flex-col gap-4 md:flex-row md:items-center">
          <div className="flex justify-center md:w-[200px] md:shrink-0">
            <Donut parts={d.rows.map((r, i) => ({ key: String(r.key), label: rowLabel(by, r), value: by === 'tender' ? (r.amount_minor ?? 0) : r.net_minor, color: by === 'mode' ? modeColor(String(r.key)) : tenderColor(i) }))} format={fmt} label={t('rep.p.' + by)} onPick={pickKey} size={156} center={<span className="ro-mono ro-num text-[13px]">{tick(total)}</span>} />
          </div>
          <div className="min-w-0 flex-1">
            <BarList rows={list.map((x, i) => (by === 'tender' ? { ...x, color: tenderColor(i) } : x))} format={fmt} label={t('rep.p.' + by)} onPick={pickKey} empty={3} />
          </div>
        </div>
      </Panel>
    );
  }
  const sel = by === 'category' ? d.filters.category : by === 'staff' ? d.filters.staff : by === 'item' ? d.filters.item : undefined;
  return (
    <Panel index="01" label={t('rep.p.' + by)} aside={cmp ? <Legend items={legend} /> : undefined}>
      <BarList rows={list} format={fmt} label={t('rep.p.' + by)} onPick={pickKey} selected={sel} empty={4} />
    </Panel>
  );
}

function Table({ d }: { d: SalesReport }): React.JSX.Element {
  const cur = d.outlet.currency;
  const by = d.by;
  const cmp = d.period.compare !== null;
  const lines = by === 'category' || by === 'item' || d.filters.category !== '' || d.filters.item !== '';
  const cols = useMemo(() => {
    const out: Column<SalesRow>[] = [{ key: 'label', label: t('rep.by.' + by), width: 'minmax(150px,1.6fr)', phone: 'title', sort: (r) => (by === 'hour' || by === 'day' ? String(r.key) : rowLabel(by, r)), render: (r) => <span className="ro-wrap">{rowLabel(by, r)}</span> }];
    if (by === 'tender') {
      out.push({ key: 'amount', label: t('rep.c.amount'), align: 'right', mono: true, width: 'minmax(120px,1fr)', phone: 'end', sort: (r) => r.amount_minor ?? 0, render: (r) => <Money minor={r.amount_minor ?? 0} currency={cur} /> });
      out.push({ key: 'count', label: t('rep.c.payments'), align: 'right', mono: true, width: '96px', sort: (r) => r.count ?? 0, render: (r) => count(r.count ?? 0) });
      out.push({ key: 'tips', label: t('rep.c.tips'), align: 'right', mono: true, width: 'minmax(100px,0.8fr)', sort: (r) => r.tips_minor ?? 0, render: (r) => <Money minor={r.tips_minor ?? 0} currency={cur} /> });
      out.push({ key: 'share', label: t('rep.c.share'), align: 'right', mono: true, width: '80px', sort: (r) => r.share_bp, render: (r) => fmtShare(r.share_bp) });
      return out;
    }
    out.push({ key: 'net', label: t('rep.c.net'), align: 'right', mono: true, width: 'minmax(120px,1fr)', phone: 'end', sort: (r) => r.net_minor, render: (r) => <Money minor={r.net_minor} currency={cur} /> });
    out.push({ key: 'share', label: t('rep.c.share'), align: 'right', mono: true, width: '80px', sort: (r) => r.share_bp, render: (r) => fmtShare(r.share_bp) });
    if (lines) out.push({ key: 'qty', label: t('rep.c.qty'), align: 'right', mono: true, width: '80px', sort: (r) => r.qty, render: (r) => count(r.qty) });
    out.push({ key: 'checks', label: t('rep.c.checks'), align: 'right', mono: true, width: '88px', sort: (r) => r.checks, render: (r) => count(r.checks) });
    if (!lines) out.push({ key: 'covers', label: t('rep.c.covers'), align: 'right', mono: true, width: '88px', hideBelow: 'lg', sort: (r) => r.covers, render: (r) => count(r.covers) });
    if (cmp) {
      out.push({ key: 'compare', label: t('rep.c.compare'), align: 'right', mono: true, width: 'minmax(110px,0.9fr)', hideBelow: 'lg', sort: (r) => r.compare_minor ?? 0, render: (r) => (r.compare_minor === null ? '' : <Money minor={r.compare_minor} currency={cur} />) });
      out.push({ key: 'change', label: t('rep.c.change'), align: 'right', width: '96px', phone: 'hide', sort: (r) => (r.compare_minor ? (r.net_minor - r.compare_minor) / Math.abs(r.compare_minor) : 0), render: (r) => (r.compare_minor !== null ? <Delta now={r.net_minor} prev={r.compare_minor} /> : null) });
    }
    return out;
  }, [by, cur, cmp, lines]);
  const total = by === 'tender' ? d.rows.reduce((s, r) => s + (r.amount_minor ?? 0), 0) : d.rows.reduce((s, r) => s + r.net_minor, 0);
  return (
    <TablePanel>
      <DataTable
        columns={cols}
        rows={d.rows}
        rowKey={(r) => String(r.key)}
        onRowClick={(r) => setQuery(drill(by, r))}
        label={t('rep.p.' + by)}
        initialSort={by === 'hour' || by === 'day' ? undefined : { key: by === 'tender' ? 'amount' : 'net', dir: 'desc' }}
        empty={<p className="px-3.5 py-6 text-center text-[13px] text-[var(--ro-muted)]">{t('rep.no_sales')}</p>}
        foot={
          d.rows.length > 0 ? (
            <div className="flex items-center justify-between gap-3 px-3 py-2.5 text-[13px] font-semibold">
              <span>{t('rep.total')}</span>
              <span className="ro-mono ro-num">{money(total, cur)}</span>
            </div>
          ) : undefined
        }
      />
    </TablePanel>
  );
}

export function SalesPage({ query }: PageProps): React.JSX.Element {
  const base = useBase(query);
  const by = (BYS.includes(query.get('by') as By) ? query.get('by') : 'hour') as By;
  const drillParams: Record<string, string> = {};
  for (const k of DRILL) {
    const v = query.get(k);
    if (v !== null && v !== '') drillParams[k] = v;
  }
  const params = baseParams(base, { by, ...drillParams });
  const live = useReport<SalesReport>('reports.sales', params);
  const d = live.data;
  const L = d?.filter_labels ?? {};
  const chips: { key: string; label: string }[] = [];
  if (d !== null) {
    const f = d.filters;
    if (f.weekday !== null) chips.push({ key: 'weekday', label: weekday(addDays('2026-01-04', f.weekday), 'long') });
    if (f.hour !== null) chips.push({ key: 'hour', label: fmtHourFull(f.hour) });
    if (f.mode !== '') chips.push({ key: 'mode', label: modeLabel(f.mode) });
    if (f.staff !== '') chips.push({ key: 'staff', label: L['staff'] || t('rep.by.staff') });
    if (f.tender !== '') chips.push({ key: 'tender', label: L['tender'] || f.tender });
    if (f.category !== '') chips.push({ key: 'category', label: L['category'] || t('rep.by.category') });
    if (f.item !== '') chips.push({ key: 'item', label: L['item'] || t('rep.by.item') });
  }
  return (
    <ReportFrame
      tab="sales"
      base={base}
      period={d?.period ?? null}
      params={params}
      empty={d === null || d.rows.length === 0}
      error={live.error}
      reload={live.reload}
      stale={live.stale}
      filters={
        <>
          <Segmented value={by} onChange={(v) => setQuery({ by: v === 'hour' ? undefined : v })} options={BYS.map((b) => ({ value: b, label: t('rep.by.' + b) }))} label={t('rep.f.by')} size="sm" className="max-w-full overflow-x-auto" />
          {chips.map((c) => (
            <FilterChip key={c.key} label={c.label} onClear={() => setQuery({ [c.key]: undefined })} />
          ))}
        </>
      }
    >
      {d === null ? null : (
        <>
          <Figures d={d} />
          <Chart d={d} />
          <Table d={d} />
        </>
      )}
    </ReportFrame>
  );
}
