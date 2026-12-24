/**
 * Temperatures: every point with its readings over the period on a chart
 * (the safe band shaded), the last reading and its state, then the log
 * itself: each reading with its corrective action and who took it. A log
 * is never edited; a note can be added to it.
 */
import { useMemo, useState } from 'react';
import { MessageSquarePlus, Pencil, Plus, Thermometer, TriangleAlert } from 'lucide-react';
import { op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { addDays, ago, fmtDateTime } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';
import { Button, DataTable, DateRange, Empty, IconButton, LoadError, Loading, PageBody, PageHeader, Panel, Sheet, SheetHeader } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { POINT_ICON, READS, StateChip, TempBig, actionText, fmtTemp, limitText, pointLook } from '../../components/safety/bits.tsx';
import { PointDialog } from '../../components/safety/PointDialog.tsx';
import { TempChart } from '../../components/safety/TempChart.tsx';
import { LogPicker } from './Today.tsx';
import { ReadingDialog } from '../../components/safety/TempEntry.tsx';
import { logReading } from '../../components/safety/TodayView.tsx';
import { Annotations } from '../../components/safety/RunView.tsx';
import type { PageProps } from '../../lib/contract.ts';
import type { Point, PointNow, PointsAnswer, TempLog } from '../../components/safety/types.ts';

interface LogsAnswer {
  outlet: string;
  from: string;
  to: string;
  points: Point[];
  logs: TempLog[];
  out: number;
}

function LogSheet({ log, point, onClose }: { log: TempLog; point: Point | undefined; onClose: () => void }): React.JSX.Element {
  const who = useWho();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [cur, setCur] = useState(log);
  const add = async (): Promise<void> => {
    setBusy(true);
    try {
      const next = await op<TempLog>('temps.annotate', { log: cur.id, text: text.trim() });
      setCur(next);
      setText('');
      changed('temp_logs');
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open onClose={onClose} width={460} label={point?.name ?? ''}>
      <SheetHeader title={point?.name ?? t('safety.temps.log')} onClose={onClose} />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-4">
          <div className={`rounded-[var(--ro-radius)] border px-4 py-3 ${cur.ok ? 'border-[var(--ro-line)]' : 'border-[var(--ro-bad)] bg-[var(--ro-bad-soft)]'}`}>
            <TempBig v={cur.value} unit={cur.unit} size={32} className={cur.ok ? '' : 'text-[var(--ro-bad)]'} />
            <div className="mt-1 text-[12px] text-[var(--ro-muted)]">{[fmtDateTime(cur.at), cur.staff, point !== undefined ? limitText(point) : ''].filter((x) => x !== '').join(' · ')}</div>
            {!cur.ok && (
              <div className="mt-2 flex items-start gap-1.5 text-[13px] text-[var(--ro-bad)]">
                <TriangleAlert size={14} aria-hidden className="mt-0.5 shrink-0" />
                <span className="ro-wrap">{actionText(cur.action_code, cur.action)}</span>
              </div>
            )}
          </div>
          <Annotations list={cur.annotations} />
          {can(who, 'safety', 'edit') && (
            <div className="flex flex-col gap-2">
              <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} aria-label={t('safety.run.add_note')} placeholder={t('safety.temps.note_ph')} className="ro-focus ro-wrap w-full resize-none rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-2.5 py-2 text-[13px]" />
              <div className="flex justify-end">
                <Button icon={MessageSquarePlus} busy={busy} disabled={text.trim() === ''} onClick={() => void add()}>
                  {t('safety.run.add_note')}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}

export function TempsPage({ query }: PageProps): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const full = can(who, 'safety', 'full');
  const doer = can(who, 'safety', 'edit');
  const pts = useOp<PointsAnswer>('temps.points', { outlet }, READS.temps, { keep: true, name: 'safety.points' });
  const today = pts.data?.day ?? '';
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const to = range?.to ?? today;
  const from = range?.from ?? (today !== '' ? addDays(today, -6) : '');
  const focus = query.get('point') ?? '';
  const logs = useOp<LogsAnswer>('temps.logs', { outlet, from, to }, READS.temps, { keep: true, skip: from === '' });
  const [edit, setEdit] = useState<Point | null | 'new'>(null);
  const [reading, setReading] = useState<PointNow | null>(null);
  const [sheet, setSheet] = useState<TempLog | null>(null);
  const [picking, setPicking] = useState(false);
  const byPoint = useMemo(() => {
    const m: Record<string, TempLog[]> = {};
    for (const l of logs.data?.logs ?? []) (m[l.point] = m[l.point] ?? []).push(l);
    return m;
  }, [logs.data]);
  const allPoints = useMemo(() => {
    const m: Record<string, Point> = {};
    for (const p of logs.data?.points ?? []) m[p.id] = p;
    return m;
  }, [logs.data]);
  const points = (pts.data?.points ?? []).filter((p) => focus === '' || p.id === focus);
  const [shown, setShown] = useState(60);
  const all = (logs.data?.logs ?? []).filter((l) => focus === '' || l.point === focus).slice().reverse();
  const rows = all.slice(0, shown);
  const columns: Column<TempLog>[] = [
    { key: 'at', label: t('safety.temps.when'), width: 'minmax(130px,1fr)', render: (l) => fmtDateTime(l.at), phone: 'sub', sort: (l) => l.at },
    { key: 'point', label: t('safety.temps.point'), width: 'minmax(140px,1.4fr)', render: (l) => allPoints[l.point]?.name ?? '', phone: 'title' },
    { key: 'value', label: t('safety.temps.reading'), width: '96px', align: 'right', mono: true, render: (l) => <span className={l.ok ? '' : 'text-[var(--ro-bad)]'}>{fmtTemp(l.value, l.unit)}</span>, phone: 'end', sort: (l) => l.value },
    { key: 'action', label: t('safety.temps.action'), width: 'minmax(160px,2fr)', render: (l) => (l.ok ? '' : <span className="ro-wrap text-[var(--ro-bad)]">{actionText(l.action_code, l.action)}</span>) },
    { key: 'by', label: t('safety.temps.by'), width: 'minmax(100px,1fr)', render: (l) => l.staff, hideBelow: 'lg' },
    { key: 'notes', label: t('safety.temps.notes'), width: '96px', align: 'right', render: (l) => (l.annotations.length > 0 ? tn('safety.temps.notes_n', l.annotations.length) : ''), hideBelow: 'lg' },
  ];
  return (
    <>
      <PageHeader title={t('safety.nav.temps')}>
        {full && (
          <Button icon={Plus} onClick={() => setEdit('new')}>
            {t('safety.point.new')}
          </Button>
        )}
        {doer && (pts.data?.points ?? []).length > 0 && (
          <Button variant="primary" icon={Thermometer} onClick={() => setPicking(true)}>
            {t('safety.today.log')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        {pts.data === null ? (
          pts.error !== null ? (
            <LoadError message={pts.error} onRetry={pts.reload} />
          ) : (
            <Loading />
          )
        ) : pts.data.points.length === 0 ? (
          <Empty icon={Thermometer} title={t('safety.today.no_points')} action={full ? <Button icon={Plus} onClick={() => setEdit('new')}>{t('safety.point.new')}</Button> : undefined} />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <DateRange
                from={from}
                to={to}
                onChange={(f, tt) => setRange({ from: f, to: tt })}
                label={t('safety.temps.period')}
                presets={[
                  { label: t('safety.range.today'), from: today, to: today },
                  { label: t('safety.range.7'), from: addDays(today, -6), to: today },
                  { label: t('safety.range.30'), from: addDays(today, -29), to: today },
                ]}
              />
              {focus !== '' && (
                <Button size="sm" onClick={() => setQuery({ point: null })}>
                  {t('safety.temps.all_points')}
                </Button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {points.map((p, i) => {
                const Icon = POINT_ICON[p.kind];
                const outNow = p.last !== null && !p.last.ok;
                return (
                  <Panel
                    key={p.id}
                    index={String(i + 1).padStart(2, '0')}
                    label={
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <Icon size={13} aria-hidden className="shrink-0" />
                        {p.name}
                      </span>
                    }
                    aside={full ? <IconButton icon={Pencil} label={t('safety.point.edit')} onClick={() => setEdit(p)} /> : undefined}
                  >
                    <div className="flex flex-wrap items-end justify-between gap-2 pb-2">
                      <div className="min-w-0">
                        <TempBig v={p.last?.value} unit={p.unit} size={26} className={outNow ? 'text-[var(--ro-bad)]' : ''} />
                        <div className="mt-1 text-[12px] text-[var(--ro-muted)]">{[limitText(p), p.last !== null ? t('safety.temps.read_ago', { when: ago(p.last.at) }) : ''].filter((x) => x !== '').join(' · ')}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <StateChip look={pointLook(p.state, outNow)} />
                        {doer && (
                          <Button size="sm" icon={Thermometer} onClick={() => setReading(p)}>
                            {t('safety.temps.take')}
                          </Button>
                        )}
                      </div>
                    </div>
                    <TempChart logs={byPoint[p.id] ?? []} min={p.min} max={p.max} unit={p.unit} from={from} to={to} label={t('safety.temps.chart', { name: p.name })} />
                  </Panel>
                );
              })}
            </div>
            <Panel index={String(points.length + 1).padStart(2, '0')} label={t('safety.temps.log')} aside={(logs.data?.out ?? 0) > 0 ? <span className="text-[12px] text-[var(--ro-bad)]">{t('safety.temps.out_n', { n: logs.data?.out ?? 0 })}</span> : undefined} flush>
              <DataTable columns={columns} rows={rows} rowKey={(l) => l.id} onRowClick={(l) => setSheet(l)} hasMore={all.length > rows.length} onMore={() => setShown(shown + 60)} label={t('safety.temps.log')} empty={<Empty icon={Thermometer} title={t('safety.temps.no_readings')} className="py-8" />} rowClass={(l) => (l.ok ? '' : 'bg-[var(--ro-bad-soft)]')} />
            </Panel>
          </div>
        )}
      </PageBody>
      {edit !== null && <PointDialog point={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {reading !== null && <ReadingDialog band={reading} save={(v, code, action) => logReading(reading.id, v, code, action)} onClose={() => setReading(null)} />}
      {picking && <LogPicker points={pts.data?.points ?? []} onClose={() => setPicking(false)} />}
      {sheet !== null && <LogSheet log={sheet} point={allPoints[sheet.point]} onClose={() => setSheet(null)} />}
    </>
  );
}

