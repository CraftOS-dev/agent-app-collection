/**
 * Money, E-invoices (an outlet on MyInvois): a month at a time, the
 * consolidated e-invoice as it stands (receipts, totals, what is left out
 * and why, the due day and the buyers' cut-off) with Submit (the one primary
 * action, PIN) once the month is over; the e-invoices of the month and every
 * draft or invalid one (a buyer's own, a sale above the limit, refund notes)
 * with Submit, the validation link and Cancel within 72 hours.
 *
 * Money, Month close: the month's facts the app works out and your AI
 * agent's checklist; "Review month close" asks it (once a month).
 */
import { useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, FileText, PlugZap, RefreshCw, Send, Sparkle, XCircle } from 'lucide-react';
import { AgentMark, Button, DataTable, Dialog, Disclosure, Empty, Fact, Field, IconButton, Input, LoadError, Loading, Money, Notice, Panel, StatTile, StatusDot, Tag, confirmPin, toast } from '../ui.tsx';
import type { Column, Tone } from '../ui.tsx';
import { op } from '../../lib/api.ts';
import { allowed, useWho } from '../../lib/auth.tsx';
import { addMonths, ago, fmtDay, fmtMonth } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import type { EInvoice, EInvoiceList, FiscalStatus, MonthRow, Period } from './types.ts';
import { askToast } from '../agent.tsx';
import type { AskAnswer } from '../agent.tsx';

const READS = ['einvoices', 'sales', 'refunds', 'fiscal_outlets'];

const STATUS_TONE: Record<EInvoice['status'], Tone> = { draft: 'neutral', submitted: 'warn', valid: 'good', invalid: 'bad', cancelled: 'faint', failed: 'bad' };

/** Does this outlet have e-invoices (its pack's kind or its provider is MyInvois)? The Money page shows the tab only then. */
export function useEInvoicesShown(outlet: string): boolean {
  const s = useOp<FiscalStatus>('fiscal.status', { outlet }, ['fiscal_outlets'], { minGap: 5000, call: { quiet: true } });
  return s.data !== null && (s.data.kind === 'myinvois' || s.data.provider === 'myinvois');
}

function kindWord(e: EInvoice): string {
  if (e.kind === 'consolidated') return t('fiscal.e.kind_consolidated');
  if (e.kind === 'refund_note') return t('fiscal.e.kind_refund_note');
  return e.reason === 'requested' ? t('fiscal.e.kind_requested') : t('fiscal.e.kind_over_limit');
}

function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }): React.JSX.Element {
  return (
    <div className="flex items-center gap-1">
      <IconButton icon={ChevronLeft} label={t('ui.prev_month')} onClick={() => onChange(addMonths(month + '-01', -1).slice(0, 7))} />
      <span className="ro-mono min-w-[88px] text-center text-[13px]">{fmtMonth(month)}</span>
      <IconButton icon={ChevronRight} label={t('ui.next_month')} onClick={() => onChange(addMonths(month + '-01', 1).slice(0, 7))} />
    </div>
  );
}

function CancelDialog({ e, onClose }: { e: EInvoice; onClose: () => void }): React.JSX.Element {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('einvoices.cancel', { einvoice: e.id, reason: reason.trim() }, { pin: { title: t('fiscal.e.cancel_pin', { code: e.code }) } });
      changed('einvoices');
      toast.success(t('fiscal.e.cancelled_toast'));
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
      title={t('fiscal.e.cancel_title', { code: e.code })}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="danger" busy={busy} disabled={reason.trim() === ''} onClick={() => void go()}>
            {t('fiscal.e.cancel')}
          </Button>
        </>
      }
    >
      <Field label={t('fiscal.e.cancel_reason')}>
        <Input value={reason} maxLength={300} onChange={(x) => setReason(x.target.value)} aria-label={t('fiscal.e.cancel_reason')} autoFocus />
      </Field>
    </Dialog>
  );
}

async function submit(e: EInvoice): Promise<void> {
  const pin = await confirmPin(t('fiscal.e.submit_confirm', { code: e.code }), t('fiscal.e.submit'));
  if (pin === null) return;
  try {
    const r = await op<EInvoice>('einvoices.submit', { einvoice: e.id, pin });
    changed('einvoices');
    if (r.status === 'valid') toast.success(t('fiscal.e.valid_toast', { code: r.code }));
    else if (r.status === 'invalid') toast.error(t('fiscal.e.invalid_toast', { code: r.code }));
    else toast.success(t('fiscal.e.submitted_toast', { code: r.code }));
  } catch {
    /* the toast says why */
  }
}

function Consolidated({ outlet, m, currency, canSubmit }: { outlet: string; m: MonthRow; currency: string; canSubmit: boolean }): React.JSX.Element {
  const d = m.document;
  const p = m.plan;
  const totals = d !== null && d.status !== 'draft' ? d.totals : (p?.totals ?? null);
  const receipts = d !== null && d.status !== 'draft' ? d.receipts : (p?.receipts ?? 0);
  const status = d !== null ? d.status : null;
  return (
    <Panel
      index="01"
      label={t('fiscal.e.consolidated', { month: fmtMonth(m.month) })}
      aside={status !== null ? <Tag tone={STATUS_TONE[status]}>{t('fiscal.e.status_' + status)}</Tag> : m.overdue ? <Tag tone="bad">{t('fiscal.e.overdue')}</Tag> : m.closed ? <Tag tone="warn">{t('fiscal.e.due_tag', { day: fmtDay(m.due) })}</Tag> : <Tag tone="faint">{t('fiscal.e.month_open')}</Tag>}
      bodyClass="flex flex-col gap-4"
    >
      {receipts === 0 && (d === null || d.status === 'draft') ? (
        <Empty icon={FileText} title={t('fiscal.e.no_receipts')} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Fact label={t('fiscal.e.receipts')} mono>
              {receipts}
            </Fact>
            <Fact label={t('fiscal.e.excl')} mono>
              <Money minor={totals?.excl_minor ?? 0} currency={currency} />
            </Fact>
            <Fact label={t('fiscal.e.tax')} mono>
              <Money minor={totals?.tax_minor ?? 0} currency={currency} />
            </Fact>
            <Fact label={t('fiscal.e.total')} mono>
              <Money minor={totals?.payable_minor ?? 0} currency={currency} />
            </Fact>
            <Fact label={t('fiscal.e.due')}>{fmtDay(m.due)}</Fact>
            <Fact label={t('fiscal.e.cutoff')}>{fmtDay(m.cutoff)}</Fact>
            {p !== null && (
              <Fact label={t('fiscal.e.left_out')} mono>
                {p.excluded}
              </Fact>
            )}
            {d !== null && d.status === 'valid' && d.link !== '' && (
              <Fact label={t('fiscal.e.link')}>
                <a href={d.link} target="_blank" rel="noreferrer" className="ro-focus ro-link inline-flex items-center gap-1">
                  {d.code} <ExternalLink size={12} aria-hidden />
                </a>
              </Fact>
            )}
          </div>
          {p !== null && p.excluded_list.length > 0 && (
            <Disclosure label={t('fiscal.e.left_out_list', { n: p.excluded })}>
              <div className="flex flex-col pt-1">
                {p.excluded_list.map((x) => (
                  <div key={x.sale} className="flex min-h-9 items-center gap-2 border-b border-[var(--ro-hair)] text-[12.5px] last:border-0">
                    <a href={`#/money/sales/${x.sale}`} className="ro-focus ro-link ro-mono">
                      {x.receipt_no}
                    </a>
                    <Tag tone="faint">{t('fiscal.e.why_' + x.why)}</Tag>
                    <span className="flex-1" />
                    <Money minor={x.total_minor} currency={currency} />
                  </div>
                ))}
              </div>
            </Disclosure>
          )}
          {d !== null && d.errors.length > 0 && <Notice tone="bad">{d.errors.map((x) => x.message).join(' · ')}</Notice>}
          {canSubmit && m.closed && (d === null || d.status === 'draft' || d.status === 'invalid') && receipts > 0 && (
            <div className="flex justify-end">
              <Button
                icon={Send}
                onClick={() =>
                  void (async () => {
                    const doc = d ?? (await op<{ document: EInvoice | null }>('einvoices.prepare', { outlet, month: m.month })).document;
                    if (doc !== null) await submit(doc);
                  })()
                }
              >
                {t('fiscal.e.submit_month')}
              </Button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

export function EInvoices({ outlet, query }: { outlet: string; query: URLSearchParams }): React.JSX.Element {
  const who = useWho();
  const canSubmit = allowed(who, 'money:full|admin:full');
  const qm = query.get('month') ?? '';
  const l = useOp<EInvoiceList>('einvoices.list', qm !== '' ? { outlet, month: qm } : { outlet }, READS, { minGap: 1500, keep: true });
  const [cancel, setCancel] = useState<EInvoice | null>(null);
  const [busy, setBusy] = useState(false);
  if (l.data === null) return l.error !== null ? <LoadError message={l.error} onRetry={l.reload} /> : <Loading />;
  const v = l.data;
  const month = v.month;
  if (!v.connected)
    return (
      <Empty
        icon={FileText}
        title={t('fiscal.e.not_connected')}
        action={
          allowed(who, 'admin:full') ? (
            <Button icon={PlugZap} onClick={() => navigate(`/settings/outlets/${outlet}`, { tab: 'fiscal' })}>
              {t('fiscal.connect')}
            </Button>
          ) : undefined
        }
      />
    );
  const m = v.months.find((x) => x.month === month) ?? v.months[0];
  const docs = v.documents.filter((d) => d.kind !== 'consolidated');
  const waiting = v.documents.some((d) => d.status === 'submitted');
  const refresh = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('einvoices.refresh', { outlet });
      changed('einvoices');
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  const cols: Column<EInvoice>[] = [
    { key: 'code', label: t('fiscal.e.code'), width: 'minmax(130px,1fr)', mono: true, phone: 'title', render: (e) => e.code },
    { key: 'kind', label: t('fiscal.e.kind'), render: (e) => kindWord(e) },
    { key: 'receipt', label: t('fiscal.e.receipt'), mono: true, render: (e) => (e.sale !== '' ? <a href={`#/money/sales/${e.sale}`} className="ro-focus ro-link">{e.receipt_no}</a> : '') },
    { key: 'buyer', label: t('fiscal.e.buyer'), render: (e) => <span className="ro-wrap">{e.buyer !== null ? e.buyer.name : t('fiscal.e.general_public')}</span> },
    { key: 'total', label: t('fiscal.e.total'), align: 'right', mono: true, render: (e) => <Money minor={e.totals.payable_minor ?? 0} currency={v.currency} /> },
    {
      key: 'status',
      label: t('fiscal.e.status'),
      phone: 'end',
      render: (e) => (
        <span className="flex flex-wrap items-center gap-1.5">
          <Tag tone={STATUS_TONE[e.status]} title={e.errors.map((x) => x.message).join(' · ')}>
            {t('fiscal.e.status_' + e.status)}
          </Tag>
          {e.cancel_suggested && <Tag tone="warn">{t('fiscal.e.refunded_full')}</Tag>}
        </span>
      ),
    },
    {
      key: 'act',
      label: '',
      align: 'right',
      phone: 'sub',
      render: (e) => (
        <span className="flex flex-wrap items-center justify-end gap-1.5">
          {e.status === 'valid' && e.link !== '' && (
            <a href={e.link} target="_blank" rel="noreferrer" className="ro-focus ro-link inline-flex items-center gap-1 text-[12px]">
              {t('fiscal.e.open')} <ExternalLink size={12} aria-hidden />
            </a>
          )}
          {canSubmit && (e.status === 'draft' || e.status === 'invalid') && (
            <Button size="sm" icon={Send} onClick={() => void submit(e)}>
              {t('fiscal.e.submit')}
            </Button>
          )}
          {canSubmit && e.can_cancel && (
            <Button size="sm" variant="ghost" icon={XCircle} onClick={() => setCancel(e)}>
              {t('fiscal.e.cancel')}
            </Button>
          )}
        </span>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <MonthPicker month={month} onChange={(x) => setQuery({ month: x })} />
        <span className="flex-1" />
        {v.env !== '' && <Tag tone="neutral">{t('fiscal.env.' + v.env)}</Tag>}
        {waiting && (
          <Button size="sm" icon={RefreshCw} busy={busy} onClick={() => void refresh()}>
            {t('fiscal.e.refresh')}
          </Button>
        )}
      </div>
      {m !== undefined && <Consolidated outlet={outlet} m={m} currency={v.currency} canSubmit={canSubmit} />}
      <Panel index="02" label={t('fiscal.e.documents')} aside={v.requests !== undefined && v.requests > 0 ? <span className="ro-mono text-[11px] text-[var(--ro-muted)]">{t('fiscal.e.requests_n', { n: v.requests })}</span> : undefined} flush>
        {docs.length === 0 ? <Empty icon={FileText} title={t('fiscal.e.none')} /> : <DataTable label={t('fiscal.e.documents')} rows={docs} columns={cols} rowKey={(e) => e.id} />}
      </Panel>
      {cancel !== null && <CancelDialog e={cancel} onClose={() => setCancel(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------ month close */

const AREA_ORDER = ['consolidation', 'einvoices', 'fiscal', 'days', 'cash', 'tips', 'payroll', 'counts', 'variance', 'other'];

export function MonthClose({ outlet, query }: { outlet: string; query: URLSearchParams }): React.JSX.Element {
  const qm = query.get('month') ?? '';
  const p = useOp<Period>('fiscal.period', qm !== '' ? { outlet, month: qm } : { outlet }, ['fiscal_periods', 'sales', 'einvoices', 'days', 'fiscal_tx', 'asks'], { minGap: 1500, keep: true });
  const [busy, setBusy] = useState(false);
  if (p.data === null) return p.error !== null ? <LoadError message={p.error} onRetry={p.reload} /> : <Loading />;
  const v = p.data;
  const month = v.month;
  const f = v.facts;
  const cur = f.currency;
  const ask = async (): Promise<void> => {
    setBusy(true);
    try {
      const r = await op<Period & { agent_ask?: AskAnswer }>('fiscal.period-ask', { outlet, month });
      changed('fiscal_periods');
      askToast(r, t('fiscal.m.asked'), t('fiscal.m.already'));
      p.reload();
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  const items = [...v.checklist].sort((a, b) => AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area));
  const ex = (k: string): { count: number; amount_minor: number } => f.exceptions.find((x) => x.kind === k) ?? { count: 0, amount_minor: 0 };
  const open = v.ask !== null && v.ask.open;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <MonthPicker month={month} onChange={(x) => setQuery({ month: x })} />
        <span className="flex-1" />
        {v.status === 'reviewed' ? (
          <StatusDot tone="good" label={t('fiscal.m.reviewed', { at: ago(v.reviewed_at) })} />
        ) : open ? (
          <span className="flex items-center gap-2 text-[12.5px]">
            <AgentMark size={20} working />
            {t('fiscal.m.working')}
          </span>
        ) : (
          <Button variant="agent" icon={Sparkle} busy={busy} onClick={() => void ask()}>
            {t('fiscal.m.review')}
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile index="01" label={t('fiscal.m.sales')} value={<Money minor={f.sales.total_minor} currency={cur} />} />
        <StatTile label={t('fiscal.m.receipts')} value={f.sales.count} />
        <StatTile label={t('fiscal.m.refunds')} value={<Money minor={f.sales.refunded_minor} currency={cur} />} />
        <StatTile label={f.days.open.length > 0 ? t('fiscal.m.days_open', { n: f.days.open.length }) : t('fiscal.m.days')} value={f.days.traded} tone={f.days.open.length > 0 ? 'warn' : undefined} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel index="02" label={t('fiscal.m.fiscal')} bodyClass="grid grid-cols-2 content-start gap-3">
          {f.tse !== undefined && (
            <>
              <Fact label={t('fiscal.m.signed')} mono>
                {f.tse.signed}
              </Fact>
              <Fact label={t('fiscal.m.unsigned')} mono>
                {f.tse.unsigned > 0 ? <Tag tone="bad">{f.tse.unsigned}</Tag> : 0}
              </Fact>
              <Fact label={t('fiscal.outages')} mono>
                {f.tse.outages}
              </Fact>
            </>
          )}
          {f.einvoices !== undefined && f.einvoices !== null && (
            <>
              <Fact label={t('fiscal.m.consolidated')}>{f.einvoices.consolidated !== null ? <Tag tone={STATUS_TONE[f.einvoices.consolidated.status as EInvoice['status']] ?? 'neutral'}>{t('fiscal.e.status_' + f.einvoices.consolidated.status)}</Tag> : <Tag tone="faint">{t('fiscal.m.not_built')}</Tag>}</Fact>
              <Fact label={t('fiscal.e.due')}>{fmtDay(f.einvoices.due)}</Fact>
              <Fact label={t('fiscal.m.drafts')} mono>
                {f.einvoices.drafts}
              </Fact>
              <Fact label={t('fiscal.m.invalid')} mono>
                {f.einvoices.invalid > 0 ? <Tag tone="bad">{f.einvoices.invalid}</Tag> : 0}
              </Fact>
            </>
          )}
          {f.external && <Fact label={t('fiscal.state')}>{t('fiscal.external.word')}</Fact>}
          <Fact label={t('fiscal.m.cash_diff')} mono>
            <Money minor={ex('cash_diff').amount_minor} currency={cur} tone="auto" />
          </Fact>
          <Fact label={t('fiscal.m.voids')} mono>
            {ex('void').count}
          </Fact>
          <Fact label={t('fiscal.m.tips')} mono>
            <Money minor={f.sales.tips_minor} currency={cur} />
          </Fact>
        </Panel>
        <Panel index="03" label={t('fiscal.m.checklist')} aside={v.status === 'reviewed' ? <AgentMark size={18} /> : undefined}>
          {items.length === 0 ? (
            <Empty icon={Sparkle} title={open ? t('fiscal.m.working') : t('fiscal.m.no_review')} />
          ) : (
            <div className="flex flex-col">
              {items.map((x, i) => (
                <div key={i} className="flex min-h-10 items-start gap-2 border-b border-[var(--ro-hair)] py-2 text-[13px] last:border-0">
                  <Tag tone={x.state === 'done' ? 'good' : x.state === 'attention' ? 'bad' : 'warn'}>{t('fiscal.m.state_' + x.state)}</Tag>
                  <span className="ro-label shrink-0 pt-0.5">{t('fiscal.m.area_' + x.area)}</span>
                  <span className="ro-wrap min-w-0 flex-1">{x.text}</span>
                </div>
              ))}
              {v.summary !== '' && <p className="ro-wrap pt-2 text-[13px] text-[var(--ro-ink-2)]">{v.summary}</p>}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
