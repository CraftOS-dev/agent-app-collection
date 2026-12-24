/**
 * Cash and day (managers): today's figures and what blocks the close,
 * register shifts with X and Z, receipts with reprint and refund,
 * exceptions with "Ask agent", the Z history of closed days, and the close
 * of the trading day. Register settings sit behind the settings button.
 */
import { useState } from 'react';
import { CalendarCheck, Lock, Printer, Receipt, RotateCcw, Settings2, Sparkle, TriangleAlert, Undo2 } from 'lucide-react';
import { Button, DataTable, Dialog, Empty, Fact, Field, FigureTable, Hint, LoadError, Loading, Money, MoneyInput, Notice, PageBody, PageHeader, Panel, Row, SearchInput, Segmented, Sheet, SheetHeader, StatTile, Tabs, Tag, Toggle, toast } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { ReceiptBody } from '../../components/register/ReceiptBody.tsx';
import { RefundDialog } from '../../components/register/ChecksSheet.tsx';
import { EInvoices, MonthClose, useEInvoicesShown } from '../../components/fiscal/EInvoices.tsx';
import { askToast } from '../../components/agent.tsx';
import type { AskAnswer } from '../../components/agent.tsx';
import type { Blocker, DayView, ExceptionView, RegisterSettings, SaleSummary, SaleView, Shift, Tender, Reason } from '../../components/register/types.ts';
import { op } from '../../lib/api.ts';
import { formatMoney } from '../../lib/money.ts';
import { allowed, useModules, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps, RouteDef } from '../../lib/contract.ts';
import { ago, fmtDateTime, fmtDay, tableName, time } from '../../lib/format.ts';
import { useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { t } from '../../lib/i18n.ts';

type TabKey = 'today' | 'shifts' | 'receipts' | 'exceptions' | 'history' | 'einvoices' | 'close';

interface Current extends DayView {
  blockers: NonNullable<DayView['blockers']>;
  /** The clock's trading day; after an early close `day` is the next one (where sales land now). */
  today: string;
  after_early_close: boolean;
}

const KIND_TONE: Record<ExceptionView['kind'], 'bad' | 'warn' | 'neutral'> = { void: 'bad', comp: 'warn', discount: 'neutral', refund: 'bad', no_sale: 'warn', cash_diff: 'bad', reopen: 'warn', missed_clock_out: 'warn', overtime_risk: 'warn' };

/** What holds the close, in words: "Check 241 · Table T24 · served by Liyana", "Bar register · opened by Farid 3 h ago". */
function blockerWords(b: Blocker): string {
  if (b.kind === 'check') {
    return [b.number !== undefined ? t('money.check_n', { n: b.number }) : '', tableName(b.table_label ?? ''), b.name ?? '', (b.staff_name ?? '') !== '' ? t('money.served_by', { name: b.staff_name ?? '' }) : ''].filter((x) => x !== '').join(' · ');
  }
  const reg = b.device_name !== '' && b.device_name !== undefined ? b.device_name : t('money.back_office');
  const when = ago(b.opened_at ?? '');
  const by = b.opened_by_name ?? '';
  return [reg, by !== '' ? t('money.opened_by_ago', { name: by, ago: when }) : when !== '' ? t('money.opened_ago', { ago: when }) : ''].filter((x) => x !== '').join(' · ');
}

/** An exception kind in words, with a "?" that says what it means. */
function ExName({ k }: { k: 'voids' | 'comps' | 'discounts' | 'refunds' | 'no_sales' | 'cash_diff' }): React.JSX.Element {
  return (
    <span className="inline-flex items-center gap-1.5">
      {t('money.' + k)}
      <Hint text={t('money.' + k + '_help')} />
    </span>
  );
}

function Today({ outlet }: { outlet: string }): React.JSX.Element {
  const d = useOp<Current>('days.current', { outlet }, ['sales', 'refunds', 'checks', 'cash_shifts', 'exceptions', 'days'], { minGap: 1500 });
  if (d.data === null) return d.error !== null ? <LoadError message={d.error} onRetry={d.reload} /> : <Loading />;
  const v = d.data;
  const s = v.summary;
  const cur = v.currency;
  if (s === null) return <Loading />;
  return (
    <div className="flex flex-col gap-4">
      {v.after_early_close && (
        <div>
          <Tag tone="warn">{t('money.next_trading_day', { day: fmtDay(v.day, { weekday: true }) })}</Tag>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile index="01" label={t('money.sales')} value={<Money minor={s.total_minor} currency={cur} />} />
        <StatTile label={t('money.net')} value={<Money minor={s.net_minor} currency={cur} />} />
        <StatTile label={t('money.checks')} value={s.sales} />
        <StatTile label={t('money.covers')} value={s.covers} />
        <StatTile label={t('money.avg_check')} value={<Money minor={s.avg_check_minor} currency={cur} />} />
        <StatTile label={t('money.tips')} value={<Money minor={s.tips_minor} currency={cur} />} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel index="02" label={t('money.tenders')}>
          {s.tenders.length === 0 ? (
            <Empty icon={Receipt} title={t('money.no_sales_yet')} />
          ) : (
            <FigureTable
              label={t('money.tenders')}
              head={[{ label: t('money.col.paid_by') }, { label: t('money.col.payments'), end: true }, { label: t('money.col.share'), end: true }, { label: t('money.col.amount'), end: true }]}
              rows={s.tenders.map((x) => {
                const all = s.tenders.reduce((n, y) => n + y.amount_minor, 0);
                return { key: x.tender, cells: [x.name, x.count, all > 0 ? `${Math.round((x.amount_minor * 100) / all)}%` : '', <Money minor={x.amount_minor} currency={cur} />] };
              })}
            />
          )}
        </Panel>
        <Panel index="03" label={t('money.exceptions_today')}>
          {/* Each kind says what it is (the "?"), how many times it happened and the money it moved. */}
          <FigureTable
            label={t('money.exceptions_today')}
            head={[{ label: t('money.col.what') }, { label: t('money.col.times'), end: true }, { label: t('money.col.amount'), end: true }]}
            rows={[
              { key: 'void', cells: [<ExName k="voids" />, s.voids.count, <Money minor={s.voids.amount_minor} currency={cur} />] },
              { key: 'comp', cells: [<ExName k="comps" />, s.comps.count, <Money minor={s.comps.amount_minor} currency={cur} />] },
              { key: 'discount', cells: [<ExName k="discounts" />, s.discounts.count, <Money minor={s.discounts.amount_minor} currency={cur} />] },
              { key: 'refund', cells: [<ExName k="refunds" />, s.refunds.count, <Money minor={s.refunds.amount_minor} currency={cur} />] },
              { key: 'no_sale', cells: [<ExName k="no_sales" />, s.no_sales, ''] },
              { key: 'cash', cells: [<ExName k="cash_diff" />, '', <Money minor={s.cash_diff_minor} currency={cur} tone="auto" />] },
            ]}
          />
        </Panel>
      </div>
      {v.blockers.length > 0 && (
        <Panel index="04" label={t('money.before_close')}>
          <div className="flex flex-col">
            {v.blockers.map((b) => (
              <a key={b.id} href={b.kind === 'check' ? `#/register?check=${b.id}` : `#/money?tab=shifts`} className="ro-focus group flex min-h-11 items-center gap-3 border-b border-[var(--ro-hair)] text-[13px] last:border-0 hover:bg-[var(--ro-hover)]">
                <Tag tone="warn">{b.kind === 'check' ? t('money.open_check') : t('money.open_register')}</Tag>
                <span className="ro-wrap min-w-0 flex-1">{blockerWords(b)}</span>
                {b.kind === 'check' && <Money minor={b.total_minor ?? 0} currency={cur} />}
              </a>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}

function ShiftsTab({ outlet }: { outlet: string }): React.JSX.Element {
  const [day, setDay] = useState<'today' | 'all'>('today');
  const today = useOp<{ day: string }>('days.current', { outlet }, ['days']);
  const list = useOp<{ shifts: Shift[]; currency: string }>('shifts.list', { outlet, ...(day === 'today' && today.data !== null ? { day: today.data.day } : {}), limit: 100 }, ['cash_shifts', 'cash_moves', 'payments'], { keep: true });
  const cur = list.data?.currency ?? '';
  const cols: Column<Shift>[] = [
    { key: 'reg', label: t('money.register'), width: 'minmax(140px,1.4fr)', phone: 'title', render: (s) => (s.device_name !== '' ? s.device_name : t('money.back_office')) },
    { key: 'by', label: t('money.opened_by'), render: (s) => s.opened_by_name },
    { key: 'at', label: t('money.opened'), mono: true, render: (s) => fmtDateTime(s.opened_at) },
    { key: 'status', label: t('money.status'), render: (s) => <Tag tone={s.status === 'open' ? 'good' : 'faint'}>{s.status === 'open' ? t('money.open') : t('money.closed_report', { n: s.z_number })}</Tag> },
    { key: 'float', label: t('register.float'), align: 'right', mono: true, render: (s) => <Money minor={s.float_minor} currency={cur} /> },
    { key: 'exp', label: t('register.expected'), align: 'right', mono: true, render: (s) => (s.status === 'closed' ? <Money minor={s.expected_minor ?? 0} currency={cur} /> : <Money minor={s.report?.expected_minor ?? 0} currency={cur} />) },
    { key: 'diff', label: t('register.difference'), align: 'right', mono: true, phone: 'end', render: (s) => (s.status === 'closed' ? <Money minor={s.diff_minor ?? 0} currency={cur} tone="auto" /> : '') },
  ];
  return (
    <div className="flex flex-col gap-3">
      <Segmented
        value={day}
        onChange={setDay}
        label={t('money.which_shifts')}
        options={[
          { value: 'today', label: t('money.today') },
          { value: 'all', label: t('money.all') },
        ]}
      />
      {list.data === null ? (
        list.error !== null ? (
          <LoadError message={list.error} onRetry={list.reload} />
        ) : (
          <Loading />
        )
      ) : (
        <DataTable label={t('money.shifts')} columns={cols} rows={list.data.shifts} rowKey={(s) => s.id} onRowClick={(s) => navigate(`/print/register/shift/${s.id}`)} empty={<Empty icon={Lock} title={t('money.no_shifts')} />} />
      )}
    </div>
  );
}

function ReceiptsTab({ outlet }: { outlet: string }): React.JSX.Element {
  const [q, setQ] = useState('');
  const list = useOp<{ sales: SaleSummary[]; total: number }>('sales.list', { outlet, q, limit: 200 }, ['sales', 'refunds'], { keep: true });
  const cols: Column<SaleSummary>[] = [
    { key: 'no', label: t('money.receipt'), mono: true, phone: 'title', render: (s) => s.receipt_no },
    { key: 'at', label: t('money.when'), mono: true, render: (s) => `${fmtDay(s.day)} ${time(s.closed_at)}` },
    { key: 'table', label: t('money.table'), render: (s) => s.table_label },
    { key: 'staff', label: t('money.staff'), render: (s) => s.staff_name },
    { key: 'tenders', label: t('money.paid_by'), render: (s) => s.tenders.join(', ') },
    { key: 'tags', label: '', render: (s) => (s.training ? <Tag tone="warn">{t('register.training')}</Tag> : s.refunded_minor > 0 ? <Tag tone="warn">{t('register.refunded_tag')}</Tag> : '') },
    { key: 'total', label: t('register.total'), align: 'right', mono: true, phone: 'end', render: (s) => <Money minor={s.total_minor + s.rounding_minor} currency={s.currency} /> },
  ];
  return (
    <div className="flex flex-col gap-3">
      <SearchInput value={q} onChange={setQ} label={t('register.search_receipts')} placeholder={t('register.search_receipts')} className="max-w-sm" />
      {list.data === null ? <Loading /> : <DataTable label={t('money.receipts')} columns={cols} rows={list.data.sales} rowKey={(s) => s.id} rowHref={(s) => `#/money/sales/${s.id}`} empty={<Empty icon={Receipt} title={t('register.no_receipts')} />} />}
    </div>
  );
}

function ExceptionsTab({ outlet }: { outlet: string }): React.JSX.Element {
  const [kind, setKind] = useState<'' | ExceptionView['kind']>('');
  const team = useModules().has('team');
  const list = useOp<{ exceptions: ExceptionView[]; currency: string; threshold_minor: number }>('exceptions.list', { outlet, ...(kind !== '' ? { kind } : {}), limit: 200 }, ['exceptions', 'asks'], { keep: true });
  const ask = async (id: string): Promise<void> => {
    try {
      const out = await op<ExceptionView & { already?: boolean; agent_ask?: AskAnswer }>('exceptions.ask', { exception: id });
      askToast(out, t('money.agent_asked'), t('money.agent_on_it'));
      list.reload();
    } catch {
      /* the toast says why */
    }
  };
  const cur = list.data?.currency ?? '';
  return (
    <div className="flex flex-col gap-3">
      <Segmented
        value={kind}
        onChange={setKind}
        label={t('money.kind')}
        options={[
          { value: '', label: t('money.all') },
          { value: 'void', label: t('money.kind_void') },
          { value: 'comp', label: t('money.kind_comp') },
          { value: 'discount', label: t('money.kind_discount') },
          { value: 'refund', label: t('money.kind_refund') },
          { value: 'cash_diff', label: t('money.kind_cash_diff') },
          { value: 'no_sale', label: t('money.kind_no_sale') },
          { value: 'reopen', label: t('money.kind_reopen') },
          // The team's kinds, once the team module is there to write them.
          ...(team
            ? [
                { value: 'missed_clock_out' as const, label: t('money.kind_missed_clock_out') },
                { value: 'overtime_risk' as const, label: t('money.kind_overtime_risk') },
              ]
            : []),
        ]}
      />
      {list.data === null ? (
        <Loading />
      ) : list.data.exceptions.length === 0 ? (
        <Empty icon={TriangleAlert} title={t('money.no_exceptions')} />
      ) : (
        <div className="ro-panel flex flex-col">
          {list.data.exceptions.map((e) => (
            <div key={e.id} className="flex min-w-0 flex-wrap items-start gap-3 border-b border-[var(--ro-hair)] px-3.5 py-3 last:border-0">
              <Tag tone={KIND_TONE[e.kind]}>{t('money.tag_' + e.kind)}</Tag>
              <div className="min-w-0 flex-1">
                <div className="ro-wrap text-[13px] font-medium">{e.label}</div>
                <div className="ro-wrap text-[12px] text-[var(--ro-muted)]">
                  {[e.staff_name, e.approver !== '' ? t('money.approved_by', { name: e.approver }) : '', e.reason, fmtDay(e.day) + ' ' + time(e.at)].filter((x) => x !== '').join(' · ')}
                </div>
                {e.note !== '' && (
                  <div className="ro-wrap mt-1.5 flex gap-1.5 rounded-[var(--ro-radius-sm)] bg-[var(--ro-agent-soft)] px-2 py-1.5 text-[12px]">
                    {e.note_by === 'Your AI agent' && <Sparkle size={12} aria-hidden className="mt-0.5 shrink-0" />}
                    <span>{e.note}</span>
                  </div>
                )}
              </div>
              {/* The team's kinds are about time, not money: no amount. */}
              {e.kind !== 'missed_clock_out' && e.kind !== 'overtime_risk' && <Money minor={e.amount_minor} currency={cur} className="text-[13px]" />}
              {e.note === '' && (e.ask === null || e.ask.can_retry) && (
                <Button size="sm" icon={Sparkle} onClick={() => void ask(e.id)}>
                  {t('money.ask_agent')}
                </Button>
              )}
              {e.ask !== null && e.ask.open && <Tag tone="agent">{t('money.agent_working')}</Tag>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DaySheet({ day, onClose }: { day: DayView | null; onClose: () => void }): React.JSX.Element | null {
  if (day === null) return null;
  const s = day.summary;
  const cur = day.currency;
  const ask = async (): Promise<void> => {
    try {
      const out = await op<DayView & { already?: boolean; agent_ask?: AskAnswer }>('days.ask-briefing', { outlet: day.outlet, day: day.id });
      askToast(out, t('money.agent_asked'), t('money.agent_on_it'));
    } catch {
      /* the toast says why */
    }
  };
  return (
    <Sheet open onClose={onClose} label={fmtDay(day.day)} width={520}>
      <SheetHeader title={fmtDay(day.day, { weekday: true })} onClose={onClose} />
      <div className="ro-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {s !== null && (
          <div className="grid grid-cols-2 gap-3">
            <Fact label={t('money.sales')} mono>
              <Money minor={s.total_minor} currency={cur} />
            </Fact>
            <Fact label={t('money.net')} mono>
              <Money minor={s.net_minor} currency={cur} />
            </Fact>
            <Fact label={t('money.tax')} mono>
              <Money minor={s.tax_minor} currency={cur} />
            </Fact>
            <Fact label={t('money.checks')} mono>
              {s.sales}
            </Fact>
            <Fact label={t('money.covers')} mono>
              {s.covers}
            </Fact>
            <Fact label={t('money.cash_diff')} mono>
              <Money minor={s.cash_diff_minor} currency={cur} tone="auto" />
            </Fact>
          </div>
        )}
        <Panel label={t('money.briefing')} aside={<Button size="sm" icon={Sparkle} onClick={() => void ask()} disabled={day.ask !== null && day.ask.open}>{t('money.write_briefing')}</Button>}>
          {day.briefing !== '' ? <p className="ro-wrap text-[13px] leading-5">{day.briefing}</p> : day.ask !== null && day.ask.open ? <Tag tone="agent">{t('money.agent_working')}</Tag> : <span className="text-[13px] text-[var(--ro-muted)]">{t('money.no_briefing')}</span>}
        </Panel>
        {s !== null && s.shifts.length > 0 && (
          <Panel label={t('money.z_reports')}>
            <FigureTable
              label={t('money.z_reports')}
              head={[{ label: t('money.col.report') }, { label: t('money.col.counted'), end: true }, { label: t('money.cash_diff'), end: true }]}
              rows={s.shifts.map((z) => ({ key: String(z.z_number), cells: [t('register.z_report_n', { n: z.z_number }), <Money minor={z.counted_minor} currency={cur} />, <Money minor={z.diff_minor} currency={cur} tone="auto" />] }))}
            />
          </Panel>
        )}
      </div>
    </Sheet>
  );
}

function HistoryTab({ outlet }: { outlet: string }): React.JSX.Element {
  const list = useOp<{ days: DayView[]; currency: string }>('days.list', { outlet, limit: 60 }, ['days'], { keep: true });
  const [open, setOpen] = useState<DayView | null>(null);
  const cur = list.data?.currency ?? '';
  const cols: Column<DayView>[] = [
    { key: 'day', label: t('money.day'), phone: 'title', render: (d) => fmtDay(d.day, { weekday: true }) },
    { key: 'status', label: t('money.status'), render: (d) => <Tag tone={d.status === 'closed' ? 'faint' : 'good'}>{d.status === 'closed' ? t('money.closed') : t('money.open')}</Tag> },
    { key: 'sales', label: t('money.checks'), align: 'right', mono: true, render: (d) => (d.summary !== null ? String(d.summary.sales) : '') },
    { key: 'diff', label: t('money.cash_diff'), align: 'right', mono: true, render: (d) => (d.summary !== null ? <Money minor={d.summary.cash_diff_minor} currency={cur} tone="auto" /> : '') },
    { key: 'total', label: t('money.sales'), align: 'right', mono: true, phone: 'end', render: (d) => (d.summary !== null ? <Money minor={d.summary.total_minor} currency={cur} /> : '') },
  ];
  if (list.data === null) return <Loading />;
  return (
    <>
      <DataTable label={t('money.history')} columns={cols} rows={list.data.days} rowKey={(d) => d.id} onRowClick={setOpen} empty={<Empty icon={CalendarCheck} title={t('money.no_days')} />} />
      <DaySheet day={open} onClose={() => setOpen(null)} />
    </>
  );
}

function SettingsDialog({ outlet, currency, onClose }: { outlet: string; currency: string; onClose: () => void }): React.JSX.Element {
  const cur = useOp<RegisterSettings>('register.settings', { outlet }, ['register_settings']);
  const [patch, setPatch] = useState<Partial<RegisterSettings>>({});
  const [busy, setBusy] = useState(false);
  const v = cur.data !== null ? { ...cur.data, ...patch } : null;
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('register.settings-save', { outlet, ...patch });
      toast.success(t('money.settings_saved'));
      onClose();
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('money.register_settings')}
      width={480}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={Object.keys(patch).length === 0} onClick={() => void save()}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      {v === null ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-4">
          <Field label={t('money.after_pay')}>
            <Segmented
              value={v.after_pay}
              onChange={(x) => setPatch({ ...patch, after_pay: x })}
              label={t('money.after_pay')}
              options={[
                { value: 'ask', label: t('money.after_pay_ask') },
                { value: 'print', label: t('money.after_pay_print') },
                { value: 'none', label: t('money.after_pay_none') },
              ]}
            />
          </Field>
          {/* Every switch says what it does beside it (a switch on its own is a guess). */}
          <div className="flex flex-col divide-y divide-[var(--ro-hair)] border-y border-[var(--ro-hair)]">
            <Row label={t('money.blind_close')} help={t('money.blind_close_help')}>
              <Toggle checked={v.blind_close} onChange={(x) => setPatch({ ...patch, blind_close: x })} label={t('money.blind_close')} />
            </Row>
            <Row label={t('money.pace')} help={t('money.pace_help')}>
              <Toggle checked={v.pace} onChange={(x) => setPatch({ ...patch, pace: x })} label={t('money.pace')} />
            </Row>
            <Row label={t('money.agent_auto_fire')} help={t('money.agent_auto_fire_help')}>
              <Toggle checked={v.agent_auto_fire} onChange={(x) => setPatch({ ...patch, agent_auto_fire: x })} label={t('money.agent_auto_fire')} />
            </Row>
          </div>
          <Field label={t('money.exception_threshold')} help={t('money.exception_threshold_help')}>
            <MoneyInput value={v.exception_minor} onChange={(x) => setPatch({ ...patch, exception_minor: x ?? 0 })} currency={currency} label={t('money.exception_threshold')} />
            <span className="mt-1 block text-[12px] text-[var(--ro-muted)]">{v.exception_minor > 0 ? t('money.exception_threshold_now', { amount: formatMoney(v.exception_minor, currency) }) : t('money.exception_threshold_all')}</span>
          </Field>
        </div>
      )}
    </Dialog>
  );
}

function CloseDayDialog({ outlet, onClose }: { outlet: string; onClose: () => void }): React.JSX.Element {
  const d = useOp<Current>('days.current', { outlet }, ['checks', 'cash_shifts', 'days', 'sales']);
  const [busy, setBusy] = useState(false);
  const blocked = (d.data?.blockers.length ?? 0) > 0;
  const close = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('days.close', { outlet, ...(d.data !== null ? { day: d.data.day } : {}) });
      toast.success(t('money.day_closed'));
      onClose();
    } catch {
      d.reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={d.data !== null ? t('money.close_day_n', { day: fmtDay(d.data.day, { weekday: true }) }) : t('money.close_day')}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={Lock} busy={busy} disabled={d.data === null || blocked} onClick={() => void close()}>
            {t('money.close_day')}
          </Button>
        </>
      }
    >
      {d.data === null ? (
        <Loading />
      ) : blocked ? (
        <div className="flex flex-col gap-2">
          <Notice tone="warn">{t('money.close_blocked')}</Notice>
          {d.data.blockers.map((b) => (
            <div key={b.id} className="flex min-h-9 items-center gap-2 text-[13px]">
              <Tag tone="warn">{b.kind === 'check' ? t('money.open_check') : t('money.open_register')}</Tag>
              <span className="ro-wrap min-w-0 flex-1">{blockerWords(b)}</span>
            </div>
          ))}
        </div>
      ) : (
        d.data.summary !== null && (
          <div className="grid grid-cols-2 gap-3">
            <Fact label={t('money.sales')} mono>
              <Money minor={d.data.summary.total_minor} currency={d.data.currency} />
            </Fact>
            <Fact label={t('money.checks')} mono>
              {d.data.summary.sales}
            </Fact>
          </div>
        )
      )}
    </Dialog>
  );
}

function MoneyPage({ query }: PageProps): React.JSX.Element {
  const { id, outlet } = useOutlet();
  const who = useWho();
  const tab = (query.get('tab') as TabKey | null) ?? 'today';
  const [settings, setSettings] = useState(false);
  const [closing, setClosing] = useState(false);
  const einvoices = useEInvoicesShown(id);
  const monthClose = allowed(who, 'money:view|admin:view');
  return (
    <>
      <PageHeader title={t('money.title')}>
        {allowed(who, 'register:full|admin:edit') && (
          <Button icon={Settings2} variant="ghost" onClick={() => setSettings(true)}>
            {t('money.settings')}
          </Button>
        )}
        {allowed(who, 'money:edit|register:full') && (
          <Button variant="primary" icon={Lock} onClick={() => setClosing(true)}>
            {t('money.close_day')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        <Tabs
          value={tab}
          onChange={(v) => setQuery({ tab: v === 'today' ? null : v })}
          label={t('money.title')}
          className="mb-4"
          tabs={[
            { value: 'today', label: t('money.today') },
            { value: 'shifts', label: t('money.shifts') },
            { value: 'receipts', label: t('money.receipts') },
            { value: 'exceptions', label: t('money.exceptions') },
            { value: 'history', label: t('money.history') },
            ...(einvoices ? [{ value: 'einvoices' as const, label: t('fiscal.money_tab') }] : []),
            ...(monthClose ? [{ value: 'close' as const, label: t('fiscal.close_tab') }] : []),
          ]}
        />
        {tab === 'today' && <Today outlet={id} />}
        {tab === 'shifts' && <ShiftsTab outlet={id} />}
        {tab === 'receipts' && <ReceiptsTab outlet={id} />}
        {tab === 'exceptions' && <ExceptionsTab outlet={id} />}
        {tab === 'history' && <HistoryTab outlet={id} />}
        {tab === 'einvoices' && einvoices && <EInvoices outlet={id} query={query} />}
        {tab === 'close' && monthClose && <MonthClose outlet={id} query={query} />}
      </PageBody>
      {settings && <SettingsDialog outlet={id} currency={outlet.currency} onClose={() => setSettings(false)} />}
      {closing && <CloseDayDialog outlet={id} onClose={() => setClosing(false)} />}
    </>
  );
}

interface OutletTenders {
  tenders: Tender[];
}

function SalePage({ params }: PageProps): React.JSX.Element {
  const id = params['id'] ?? '';
  const who = useWho();
  const { id: outletId } = useOutlet();
  const s = useOp<SaleView & { copy: boolean; public_base_url: string }>('sales.receipt', { sale: id }, ['sales', 'refunds']);
  const outlet = useOp<OutletTenders>('outlets.get', { outlet: outletId }, ['outlets']);
  const reasons = useOp<Reason[]>('approve.reasons', { rule: 'refund' }, []);
  const [refund, setRefund] = useState(false);
  if (s.data === null) return s.error !== null ? <LoadError message={s.error} onRetry={s.reload} /> : <Loading />;
  const v = s.data;
  const reopen = async (): Promise<void> => {
    try {
      await op('checks.reopen', { check: v.check });
      toast.success(t('register.reopened'));
      navigate('/register', { check: v.check });
    } catch {
      /* the toast says why */
    }
  };
  const canRefund = (who.member?.limits?.refund ?? false) === true;
  return (
    <>
      <PageHeader title={v.receipt_no} back="#/money?tab=receipts">
        <Button icon={Printer} onClick={() => navigate(`/print/register/receipt/${v.id}`)}>
          {t('register.reprint')}
        </Button>
        {allowed(who, 'register:edit') && (
          <>
            <Button icon={RotateCcw} disabled={v.refunded_minor > 0} onClick={() => void reopen()}>
              {t('register.reopen')}
            </Button>
            <Button variant="primary" icon={Undo2} disabled={v.refundable_minor <= 0} onClick={() => setRefund(true)}>
              {t('register.refund')}
            </Button>
          </>
        )}
      </PageHeader>
      <PageBody>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
          <Panel index="01" label={t('register.receipt')}>
            <div className="ro-mono rounded-[var(--ro-radius-sm)] bg-white p-4 text-[12px] leading-[1.45] text-[#111]" style={{ colorScheme: 'light' }}>
              <ReceiptBody r={v} copy={false} qr="" />
            </div>
          </Panel>
          <div className="flex flex-col gap-4">
            <Panel index="02" label={t('money.record')}>
              <div className="grid grid-cols-2 gap-3">
                <Fact label={t('money.day')}>{fmtDay(v.day)}</Fact>
                <Fact label={t('money.when')}>{fmtDateTime(v.closed_at)}</Fact>
                <Fact label={t('money.staff')}>{v.staff_name}</Fact>
                <Fact label={t('money.table')}>{v.table_label !== '' ? v.table_label : '·'}</Fact>
                <Fact label={t('money.hash')} mono className="col-span-2">
                  <span className="ro-wrap text-[11px]">{v.hash}</span>
                </Fact>
              </div>
            </Panel>
            {v.refunds.length > 0 && (
              <Panel index="03" label={t('money.refunds')}>
                {v.refunds.map((x) => (
                  <div key={x.id} className="flex min-h-10 flex-wrap items-center gap-2 border-b border-[var(--ro-hair)] text-[13px] last:border-0">
                    <span className="ro-mono">{x.refund_no}</span>
                    <Tag>{x.kind === 'reopen' ? t('money.kind_reopen') : x.tender}</Tag>
                    <span className="ro-wrap min-w-0 flex-1 text-[var(--ro-muted)]">{[x.staff_name, x.approver, x.reason].filter((y) => y !== '').join(' · ')}</span>
                    <Money minor={-x.amount_minor} currency={v.currency} />
                  </div>
                ))}
              </Panel>
            )}
            {v.training && <Notice tone="warn">{t('money.training_sale')}</Notice>}
          </div>
        </div>
      </PageBody>
      {refund && <RefundDialog sale={v} tenders={outlet.data?.tenders ?? []} reasons={reasons.data ?? []} canRefund={canRefund} onClose={() => setRefund(false)} onDone={() => setRefund(false)} />}
    </>
  );
}

export const routes: RouteDef[] = [
  { path: '/money', page: MoneyPage, get title() { return t('money.title'); }, perm: 'money:view|register:full' },
  { path: '/money/sales/:id', page: SalePage, get title() { return t('register.receipt'); }, perm: 'money:view|register:view|reports:view' },
];
