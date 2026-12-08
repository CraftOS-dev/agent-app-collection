/**
 * Records: what an inspector asks for, for any period. Every checklist run
 * with each answer, who signed and when, late and missed ones with their
 * notes; every temperature reading with its corrective action; who did
 * what; the HACCP plan versions; the certificates. Printable on A4 and
 * exportable as CSV.
 */
import { useState } from 'react';
import { BadgeCheck, ChevronDown, ChevronRight, ClipboardList, Download, History, Printer, ShieldCheck, Thermometer, TriangleAlert } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { download } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { addDays, fmtDateTime, fmtDay, today as tradingToday } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { Button, DataTable, DateRange, Empty, LoadError, Loading, Menu, MenuItem, PageBody, PageHeader, Panel, Segmented, StatTile } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { ExpiryChip, READS, StateChip, actionText, fmtTemp, runLook } from '../../components/safety/bits.tsx';
import { Annotations } from '../../components/safety/RunView.tsx';
import type { Records, Run, TempLog } from '../../components/safety/types.ts';

export function answerText(r: Run, id: string): string {
  const a = r.answers[id];
  const it = r.items.find((i) => i.id === id);
  if (a === undefined || it === undefined) return '';
  if (it.kind === 'check') return a.value === 'yes' ? t('safety.run.yes') : a.value === 'no' ? t('safety.run.no') : t('safety.run.na');
  if (it.kind === 'temp') return fmtTemp(Number(a.value), a.unit ?? 'c');
  if (it.kind === 'photo') return a.value === '' ? t('safety.run.skipped') : t('safety.run.photo_taken');
  return `${String(a.value ?? '')}${it.kind === 'number' && a.unit ? ' ' + a.unit : ''}`;
}

function RunRow({ r }: { r: Run }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <li className="border-t border-[var(--ro-hair)] first:border-t-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="ro-focus flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2 text-start transition-colors hover:bg-[var(--ro-hover)]">
        {open ? <ChevronDown size={14} aria-hidden className="shrink-0" /> : <ChevronRight size={14} aria-hidden className="shrink-0 rtl:-scale-x-100" />}
        <span className="ro-mono w-24 shrink-0 text-[12px] text-[var(--ro-muted)]">{fmtDay(r.day, { weekday: true, year: 'never' })}</span>
        <span className="ro-wrap min-w-0 flex-1 text-[13px] font-medium">{r.name}</span>
        <span className="text-[12px] text-[var(--ro-muted)]">{r.status === 'done' ? t('safety.rec.signed', { name: r.staff, when: fmtDateTime(r.done_at) }) : t('safety.rec.answered', { a: r.answered, n: r.total })}</span>
        {r.problems > 0 && <span className="text-[12px] text-[var(--ro-bad)]">{tn('safety.today.problems', r.problems)}</span>}
        <StateChip look={runLook(r.status === 'done' ? (r.late ? 'late' : 'done') : r.status === 'missed' ? 'missed' : 'open')} />
      </button>
      {open && (
        <div className="px-3.5 pb-3">
          <table className="w-full border-collapse text-[12px]">
            <tbody>
              {r.items.map((it) => {
                const a = r.answers[it.id];
                return (
                  <tr key={it.id} className={cn('border-t border-[var(--ro-hair)]', a !== undefined && !a.ok && 'text-[var(--ro-bad)]')}>
                    <td className="ro-wrap py-1 pe-3">{it.text}</td>
                    <td className="ro-mono whitespace-nowrap py-1 pe-3 text-end">{answerText(r, it.id)}</td>
                    <td className="ro-wrap py-1 pe-3">{a !== undefined && !a.ok ? actionText(a.action_code, a.action) : ''}</td>
                    <td className="whitespace-nowrap py-1 text-end text-[var(--ro-muted)]">{a !== undefined ? `${a.by} · ${fmtDateTime(a.at)}` : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {r.annotations.length > 0 && (
            <div className="mt-2">
              <Annotations list={r.annotations} />
            </div>
          )}
          <div className="mt-2">
            <Button size="sm" onClick={() => navigate(`/safety/run/${r.id}`)}>
              {t('safety.rec.open_run')}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

export function RecordsPage(): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const day = tradingToday();
  const [range, setRange] = useState({ from: addDays(day, -6), to: day });
  const live = useOp<Records>('safety.records', { outlet, from: range.from, to: range.to }, READS.today.concat(['audit']), { keep: true });
  const d = live.data;
  const [outOnly, setOutOnly] = useState(false);
  const [shown, setShown] = useState(80);
  const logs = (d?.logs ?? []).filter((l) => !outOnly || !l.ok);
  const cols: Column<TempLog>[] = [
    { key: 'at', label: t('safety.temps.when'), width: 'minmax(130px,1fr)', render: (l) => fmtDateTime(l.at), phone: 'sub', sort: (l) => l.at },
    { key: 'point', label: t('safety.temps.point'), width: 'minmax(130px,1.2fr)', render: (l) => l.point_name ?? '', phone: 'title' },
    { key: 'value', label: t('safety.temps.reading'), width: '96px', align: 'right', mono: true, render: (l) => <span className={l.ok ? '' : 'text-[var(--ro-bad)]'}>{fmtTemp(l.value, l.unit)}</span>, phone: 'end' },
    {
      key: 'action',
      label: t('safety.temps.action'),
      width: 'minmax(180px,2fr)',
      render: (l) =>
        l.ok ? (
          ''
        ) : (
          <span className="ro-wrap inline-flex items-start gap-1 text-[var(--ro-bad)]">
            <TriangleAlert size={12} aria-hidden className="mt-0.5 shrink-0" />
            {actionText(l.action_code, l.action)}
          </span>
        ),
    },
    { key: 'by', label: t('safety.temps.by'), width: 'minmax(100px,1fr)', render: (l) => l.staff },
    { key: 'notes', label: t('safety.temps.notes'), width: 'minmax(120px,1.5fr)', render: (l) => l.annotations.map((a) => a.text).join(' | '), hideBelow: 'xl' },
  ];
  const q = { from: range.from, to: range.to };
  return (
    <>
      <PageHeader title={t('safety.nav.records')} back="/safety">
        {can(who, 'safety', 'full') && (
          <Menu icon={Download} label={t('safety.rec.export')}>
            {(close) => (
              <>
                {(['runs', 'temps', 'labels', 'activity'] as const).map((w) => (
                  <MenuItem key={w} icon={Download} onClick={() => (close(), void download('safety.export', { outlet, what: w, ...q }, 'save', `${w}.csv`))}>
                    {t(`safety.rec.csv.${w}`)}
                  </MenuItem>
                ))}
              </>
            )}
          </Menu>
        )}
        <Button variant="primary" icon={Printer} onClick={() => navigate('/print/safety/records', q)}>
          {t('safety.rec.print')}
        </Button>
      </PageHeader>
      <PageBody>
        <div className="flex flex-col gap-3">
          <DateRange
            from={range.from}
            to={range.to}
            onChange={(from, to) => setRange({ from, to })}
            label={t('safety.rec.period')}
            presets={[
              { label: t('safety.range.7'), from: addDays(day, -6), to: day },
              { label: t('safety.range.30'), from: addDays(day, -29), to: day },
              { label: t('safety.range.90'), from: addDays(day, -89), to: day },
            ]}
          />
          {d === null ? (
            live.error !== null ? (
              <LoadError message={live.error} onRetry={live.reload} />
            ) : (
              <Loading />
            )
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                <StatTile label={t('safety.rec.runs')} value={String(d.summary.done)} sub={t('safety.rec.of_n', { n: d.summary.runs })} />
                <StatTile label={t('safety.rec.signed_late')} value={String(d.summary.late)} sub={tn('safety.rec.lists_word', d.summary.late)} tone={d.summary.late > 0 ? 'warn' : undefined} />
                <StatTile label={t('safety.rec.missed')} value={String(d.summary.missed)} sub={tn('safety.rec.lists_word', d.summary.missed)} tone={d.summary.missed > 0 ? 'bad' : undefined} />
                <StatTile label={t('safety.rec.readings')} value={String(d.summary.logs)} />
                <StatTile label={t('safety.rec.out')} value={String(d.summary.out)} tone={d.summary.out > 0 ? 'bad' : undefined} />
              </div>
              <Panel index="01" label={t('safety.today.checklists')} flush>
                {d.runs.length === 0 ? (
                  <Empty icon={ClipboardList} title={t('safety.rec.no_runs')} className="py-8" />
                ) : (
                  <ul>
                    {d.runs.map((r) => (
                      <RunRow key={r.id} r={r} />
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel index="02" label={t('safety.today.temps')} aside={<Segmented size="sm" value={outOnly ? 'out' : 'all'} onChange={(v) => setOutOnly(v === 'out')} label={t('safety.rec.show')} options={[{ value: 'all', label: t('safety.rec.all_readings') }, { value: 'out', label: t('safety.rec.out_only') }]} />} flush>
                <DataTable columns={cols} rows={logs.slice(0, shown)} hasMore={logs.length > shown} onMore={() => setShown(shown + 80)} rowKey={(l) => l.id} label={t('safety.today.temps')} rowClass={(l) => (l.ok ? '' : 'bg-[var(--ro-bad-soft)]')} empty={<Empty icon={Thermometer} title={t('safety.temps.no_readings')} className="py-8" />} />
              </Panel>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <Panel index="03" label={t('safety.rec.who')} flush>
                  {d.activity.length === 0 ? (
                    <Empty icon={History} title={t('safety.rec.no_activity')} className="py-8" />
                  ) : (
                    <ul className="ro-scroll max-h-[420px] overflow-y-auto">
                      {d.activity.map((a) => (
                        <li key={a.id} className="flex flex-col gap-0.5 border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0">
                          <span className="ro-wrap text-[13px]">{a.summary}</span>
                          <span className="text-[12px] text-[var(--ro-muted)]">{[a.who, fmtDateTime(a.created)].join(' · ')}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
                <div className="flex flex-col gap-3">
                  <Panel index="04" label={t('safety.nav.haccp')} flush>
                    {d.plans.length === 0 ? (
                      <Empty icon={ShieldCheck} title={t('safety.haccp.none')} className="py-6" />
                    ) : (
                      <ul>
                        {d.plans.map((p) => (
                          <li key={p.id} className="flex min-h-11 flex-wrap items-center gap-x-3 border-t border-[var(--ro-hair)] px-3.5 py-2 text-[13px] first:border-t-0">
                            <span>{t('safety.haccp.version', { n: p.version })}</span>
                            <span className="min-w-0 flex-1 text-[12px] text-[var(--ro-muted)]">{p.activated_at !== '' ? t('safety.haccp.activated_by', { name: p.activated_by, when: fmtDateTime(p.activated_at) }) : t('safety.haccp.is_draft')}</span>
                            <span className="text-[12px]">{t(`safety.haccp.status.${p.status}`)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                  <Panel index="05" label={t('safety.nav.certs')} flush>
                    {d.certificates.length === 0 ? (
                      <Empty icon={BadgeCheck} title={t('safety.cert.none')} className="py-6" />
                    ) : (
                      <ul>
                        {d.certificates.map((c) => (
                          <li key={c.id} className="flex min-h-11 flex-wrap items-center gap-x-3 border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0">
                            <span className="ro-wrap min-w-0 flex-1 text-[13px]">
                              {c.name}
                              {c.staff_name !== '' && <span className="text-[var(--ro-muted)]">{` · ${c.staff_name}`}</span>}
                            </span>
                            <ExpiryChip state={c.state} days={c.days_left} expires={c.expires} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                  <Panel index="06" label={t('safety.nav.labels')}>
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="ro-mono ro-num text-[26px] font-light leading-none">{d.summary.labels}</span>
                      <span className="text-[12px] text-[var(--ro-muted)]">{tn('safety.rec.labels_word', d.summary.labels)}</span>
                    </div>
                  </Panel>
                </div>
              </div>
            </>
          )}
        </div>
      </PageBody>
    </>
  );
}
