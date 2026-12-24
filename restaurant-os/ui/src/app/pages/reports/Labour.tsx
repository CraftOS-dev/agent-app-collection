/**
 * Reports, Labour (team module): scheduled against worked hours by day
 * first, then labour cost as a share of sales against the target band, the
 * figures (sales, labour cost and %, SPLH, overtime), hours by role and the
 * table by day. Period, outlet and compare as every report.
 */
import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { BarList, Bars, C, Legend } from '../../components/reports/charts.tsx';
import { baseParams, Delta, Readouts, TablePanel, useBase, vsLabel } from '../../components/reports/parts.tsx';
import type { Period } from '../../components/reports/types.ts';
import { TEAM_READS } from '../../components/team/types.ts';
import type { LabourReport } from '../../components/team/types.ts';
import { STATUS_COLOUR, dur, money, pct, targetText } from '../../components/team/util.tsx';
import { Button, DataTable, Panel } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { op, saveText } from '../../lib/api.ts';
import type { OpName } from '../../lib/api.ts';
import type { PageProps } from '../../lib/contract.ts';
import { fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useLive } from '../../lib/live.ts';
import { toast } from '../../components/ui.tsx';
import { ReportFrame } from './Frame.tsx';

type Report = LabourReport & { period: Period; compare: { from: string; to: string; totals: LabourReport['totals']; days: { day: string; pct_bp?: number | null; actual_min: number }[] } | null };

type Row = Report['days'][number];

function ExportLabour({ params, disabled }: { params: Record<string, string>; disabled: boolean }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const run = (): void => {
    setBusy(true);
    void op<{ csv: string; file_name: string }>('labour.export' as OpName, params)
      .then((r) => saveText(r.csv, r.file_name))
      .catch((err: unknown) => toast.error(String((err as Error).message)))
      .finally(() => setBusy(false));
  };
  return (
    <Button icon={Download} onClick={run} busy={busy} disabled={disabled}>
      {t('rep.export')}
    </Button>
  );
}

function Body({ d }: { d: Report }): React.JSX.Element {
  const cur = d.currency;
  const vs = vsLabel(d.period);
  const ct = d.compare?.totals;
  const hours = (m: number): string => dur(m);
  const cols = useMemo<Column<Row>[]>(() => {
    const out: Column<Row>[] = [
      { key: 'day', label: t('tm.rep.day'), width: '132px', mono: true, phone: 'title', sort: (r) => r.day, render: (r) => fmtDay(r.day, { weekday: true }) },
      { key: 'sales', label: t('tm.strip.sales'), width: 'minmax(110px,1fr)', align: 'right', mono: true, sort: (r) => r.sales_minor, render: (r) => money(r.sales_minor, cur) },
      { key: 'sched', label: t('tm.ts.scheduled'), width: '96px', align: 'right', mono: true, sort: (r) => r.scheduled_min, render: (r) => hours(r.scheduled_min) },
      { key: 'act', label: t('tm.ts.worked'), width: '96px', align: 'right', mono: true, phone: 'end', sort: (r) => r.actual_min, render: (r) => hours(r.actual_min) },
      { key: 'ot', label: t('tm.ts.overtime'), width: '96px', align: 'right', mono: true, hideBelow: 'xl', sort: (r) => r.ot_min, render: (r) => (r.ot_min > 0 ? <span className="text-[var(--ro-warn)]">{hours(r.ot_min)}</span> : '') },
    ];
    if (d.cost) {
      out.push({ key: 'cost', label: t('tm.strip.cost'), width: 'minmax(104px,1fr)', align: 'right', mono: true, sort: (r) => r.actual_cost_minor ?? 0, render: (r) => money(r.actual_cost_minor ?? 0, cur) });
      out.push({ key: 'pct', label: t('tm.strip.pct'), width: '120px', align: 'right', mono: true, sort: (r) => r.pct_bp ?? 0, render: (r) => <span style={{ color: STATUS_COLOUR[r.status ?? 'none'] }}>{pct(r.pct_bp)}</span> });
    }
    out.push({ key: 'splh', label: t('tm.strip.splh'), width: 'minmax(180px,1fr)', align: 'right', mono: true, hideBelow: 'xl', render: (r) => (r.splh_minor !== null ? money(r.splh_minor, cur) : '') });
    return out;
  }, [cur, d.cost]);
  const tot = d.totals;
  const items = [
    { key: 'sales', label: t('tm.strip.sales'), value: money(tot.sales_minor, cur), delta: ct !== undefined ? <Delta now={tot.sales_minor} prev={ct.sales_minor} title={vs} /> : undefined },
    ...(d.cost
      ? [
          { key: 'cost', label: t('tm.strip.cost'), value: money(tot.actual_cost_minor ?? 0, cur), delta: ct !== undefined ? <Delta now={tot.actual_cost_minor ?? 0} prev={ct.actual_cost_minor ?? 0} better="down" title={vs} /> : undefined },
          { key: 'pct', label: t('tm.strip.pct'), value: <span style={{ color: STATUS_COLOUR[tot.status ?? 'none'] }}>{pct(tot.pct_bp) || '0'}</span>, delta: ct !== undefined ? <Delta now={tot.pct_bp ?? 0} prev={ct.pct_bp ?? 0} kind="count" better="down" title={vs} /> : undefined },
        ]
      : []),
    { key: 'splh', label: t('tm.strip.splh'), value: tot.splh_minor !== null ? money(tot.splh_minor, cur) : '0', delta: ct !== undefined && ct.splh_minor !== null && tot.splh_minor !== null ? <Delta now={tot.splh_minor} prev={ct.splh_minor} title={vs} /> : undefined },
    { key: 'hours', label: t('tm.ts.worked'), value: hours(tot.actual_min), delta: ct !== undefined ? <Delta now={tot.actual_min} prev={ct.actual_min} kind="count" better="none" title={vs} /> : undefined },
    { key: 'ot', label: t('tm.ts.overtime'), value: hours(tot.ot_min), tone: tot.ot_min > 0 ? ('warn' as const) : undefined },
  ];
  const labels = d.days.map((x) => fmtDay(x.day));
  return (
    <>
      <Readouts items={items} />
      <Panel
        index="01"
        label={t('tm.rep.hours')}
        aside={
          <Legend
            items={[
              { label: t('tm.ts.worked'), color: C.lh },
              { label: t('tm.ts.scheduled'), color: C.ink2, line: true, dashed: true },
            ]}
          />
        }
      >
        <Bars labels={labels} series={[{ key: 'act', label: t('tm.ts.worked'), color: C.lh, values: d.days.map((x) => x.actual_min / 60) }]} line={{ key: 'sched', label: t('tm.ts.scheduled'), values: d.days.map((x) => x.scheduled_min / 60), dashed: true, color: C.ink2 }} format={(v) => hours(v * 60)} height={210} minLabel={44} label={t('tm.rep.hours')} tipTitle={(i) => fmtDay(d.days[i]?.day ?? '', { weekday: true })} floor={8} />
      </Panel>
      {d.cost && (
        <Panel index="02" label={t('tm.rep.pct')} aside={<span className="ro-label">{t('tm.strip.target', { v: targetText(d.target, cur) })}</span>}>
          <Bars
            labels={labels}
            series={[{ key: 'pct', label: t('tm.strip.pct'), color: C.rh, values: d.days.map((x) => (x.pct_bp ?? 0) / 100) }]}
            line={d.target.kind === 'pct' ? { key: 'target', label: t('tm.rep.target'), values: d.days.map(() => d.target.value / 100), dashed: true, color: C.ink2 } : undefined}
            colorOf={(i) => STATUS_COLOUR[d.days[i]?.status ?? 'none'] ?? C.rh}
            format={(v) => pct(Math.round(v * 100))}
            height={180}
            minLabel={44}
            label={t('tm.rep.pct')}
            tipTitle={(i) => fmtDay(d.days[i]?.day ?? '', { weekday: true })}
            floor={40}
          />
        </Panel>
      )}
      {d.by_role.length > 0 && (
        <Panel index={d.cost ? '03' : '02'} label={t('tm.rep.by_role')}>
          <BarList rows={d.by_role.map((r) => ({ key: r.role, label: r.role || t('tm.other_role'), value: r.actual_min }))} format={(v) => hours(v)} label={t('tm.rep.by_role')} color={C.lh} />
        </Panel>
      )}
      <TablePanel>
        <DataTable columns={cols} rows={d.days} rowKey={(r) => r.day} label={t('tm.rep.by_day')} />
      </TablePanel>
    </>
  );
}

export function LabourPage({ query }: PageProps): React.JSX.Element {
  const base = useBase(query, 'this_week');
  const params = baseParams(base);
  const key = JSON.stringify(params);
  const live = useLive<{ key: string; body: Report }>((signal) => op<Report>('labour.report' as OpName, JSON.parse(key) as Record<string, string>, { quiet: true, signal }).then((body) => ({ key, body })), TEAM_READS, [key], { name: 'rep.labour', keep: true, minGap: 5000 });
  const d = live.data?.body ?? null;
  const stale = live.data !== null && live.data.key !== key;
  const empty = d === null || (d.totals.actual_min === 0 && d.totals.scheduled_min === 0);
  return (
    <ReportFrame tab="labour" base={base} period={d?.period ?? null} params={params} empty={empty} error={live.error} reload={live.reload} stale={stale} exportButton={<ExportLabour params={params} disabled={empty} />}>
      {d !== null ? <Body d={d} /> : null}
    </ReportFrame>
  );
}
