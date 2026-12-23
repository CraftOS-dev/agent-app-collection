/**
 * Open checks and today's receipts, in one sheet: open a check; reprint,
 * refund or reopen a paid one. The refund dialog takes lines with
 * quantities (or everything left), the tender and the reason; a manager's
 * PIN is asked when the person's role may not refund.
 */
import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Printer, Receipt, RotateCcw, Sparkle, Undo2 } from 'lucide-react';
import { Button, Dialog, Empty, Field, IconButton, Money, SearchInput, Segmented, Select, Sheet, SheetHeader, Tabs, Tag, Toggle, toast } from '../ui.tsx';
import { op } from '../../lib/api.ts';
import { ago, tableName, time } from '../../lib/format.ts';
import { useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { t } from '../../lib/i18n.ts';
import { checkTitle } from './CheckPanel.tsx';
import { useRegister } from './useRegister.tsx';
import type { Reason, SaleSummary, SaleView, Tender } from './types.ts';

/** Money back on a sale: lines with quantities or everything left, a tender, a reason. */
/** What each line of a sale took from stock (stock.refund-lines): the default of its "Back to stock". */
interface RefundStock {
  unopened_back: boolean;
  return_reasons: string[];
  lines: { key: string; name: string; depleted: boolean; unopened: boolean }[];
}

export function RefundDialog({ sale, tenders, reasons, canRefund, onClose, onDone }: { sale: SaleView | null; tenders: Tender[]; reasons: Reason[]; canRefund: boolean; onClose: () => void; onDone: (s: SaleView) => void }): React.JSX.Element | null {
  const [all, setAll] = useState(true);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [tender, setTender] = useState('');
  const [reason, setReason] = useState('');
  const [back, setBack] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const stock = useOp<RefundStock>('stock.refund-lines', { sale: sale?.id ?? '' }, ['stock_moves', 'stock_settings'], { skip: sale === null, call: { quiet: true } });
  useEffect(() => {
    if (sale === null) return;
    setAll(true);
    setQty({});
    setTender(sale.payments[0]?.tender ?? tenders[0]?.code ?? '');
    setReason('');
    setBack({});
  }, [sale, tenders]);
  if (sale === null) return null;
  const st = stock.data;
  // A line goes back to stock when the person says so; until then: unopened goods (when the stock settings say), or a reason the stock settings list.
  const backOf = (key: string): boolean => {
    if (back[key] !== undefined) return back[key];
    const l = st?.lines.find((x) => x.key === key);
    if (st === null || l === undefined || !l.depleted) return false;
    return (st.unopened_back && l.unopened) || (reason !== '' && st.return_reasons.includes(reason));
  };
  const done = new Map<string, number>();
  for (const rf of sale.refunds) for (const l of rf.lines) done.set(l.key, (done.get(l.key) ?? 0) + l.qty);
  const lines = sale.lines.map((l) => ({ ...l, left: l.qty - (done.get(l.key) ?? 0) })).filter((l) => l.left > 0);
  const picked = Object.entries(qty).filter(([, n]) => n > 0);
  const valid = sale.refundable_minor > 0 && (all || picked.length > 0) && tender !== '' && (!canRefund || reason !== '');
  // The refunded lines that took stock: each with its Back to stock choice.
  const stocked = (st?.lines ?? []).filter((x) => x.depleted && (all ? lines.some((l) => l.key === x.key) : (qty[x.key] ?? 0) > 0));
  const go = async (): Promise<void> => {
    setBusy(true);
    try {
      const backTo = st !== null ? { back_to_stock: stocked.filter((x) => backOf(x.key)).map((x) => x.key) } : {};
      const out = await op<SaleView>('sales.refund', { sale: sale.id, tender, ...(all ? { full: true } : { lines: picked.map(([key, n]) => ({ key, qty: n })) }), ...(reason !== '' ? { refund_reason: reason } : {}), ...backTo });
      toast.success(t('register.refunded'));
      onDone(out);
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
      title={t('register.refund_receipt', { n: sale.receipt_no })}
      width={520}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={Undo2} disabled={!valid} busy={busy} onClick={() => void go()}>
            {t('register.refund')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Segmented
          value={all ? 'all' : 'lines'}
          onChange={(v) => setAll(v === 'all')}
          label={t('register.refund_what')}
          options={[
            { value: 'all', label: t('register.refund_all') },
            { value: 'lines', label: t('register.refund_items') },
          ]}
        />
        {all ? (
          <div className="flex items-center justify-between rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] px-3 py-2">
            <span className="ro-label">{t('register.refund_amount')}</span>
            <Money minor={sale.refundable_minor} currency={sale.currency} className="text-[18px]" />
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {lines.map((l) => (
              <div key={l.key} className="ro-row flex min-h-11 items-center gap-2">
                <span className="ro-wrap min-w-0 flex-1 text-[14px]">{l.name}</span>
                <IconButton icon={Minus} label={t('register.less')} onClick={() => setQty({ ...qty, [l.key]: Math.max(0, (qty[l.key] ?? 0) - 1) })} />
                <span className="ro-num w-16 text-center text-[13px]">{t('register.qty_of', { n: qty[l.key] ?? 0, of: l.left })}</span>
                <IconButton icon={Plus} label={t('register.more_qty')} onClick={() => setQty({ ...qty, [l.key]: Math.min(l.left, (qty[l.key] ?? 0) + 1) })} />
              </div>
            ))}
          </div>
        )}
        {stocked.length > 0 && (
          <Field label={t('stock.back_to_stock')}>
            <div className="flex flex-col">
              {stocked.map((x) => (
                <label key={x.key} className="ro-row flex min-h-11 cursor-pointer items-center gap-2 border-b border-[var(--ro-hair)] last:border-b-0">
                  <span className="ro-wrap min-w-0 flex-1 text-[14px]">{x.name}</span>
                  <Toggle checked={backOf(x.key)} onChange={(v) => setBack({ ...back, [x.key]: v })} label={t('register.back_to_stock_of', { name: x.name })} />
                </label>
              ))}
            </div>
          </Field>
        )}
        <Field label={t('register.refund_to')}>
          <Select value={tender} onChange={(e) => setTender(e.target.value)} aria-label={t('register.refund_to')}>
            {tenders.map((x) => (
              <option key={x.code} value={x.code}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
        {canRefund && (
          <Field label={t('register.reason')}>
            <Select value={reason} onChange={(e) => setReason(e.target.value)} aria-label={t('register.reason')}>
              <option value="">{t('register.pick_reason')}</option>
              {reasons.map((x) => (
                <option key={x.code} value={x.code}>
                  {x.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
    </Dialog>
  );
}

export function ChecksSheet({ open, onClose }: { open: boolean; onClose: () => void }): React.JSX.Element | null {
  const r = useRegister();
  const [tab, setTab] = useState<'open' | 'paid'>('open');
  const [mine, setMine] = useState(false);
  const [q, setQ] = useState('');
  const [refund, setRefund] = useState<SaleView | null>(null);
  const sales = useOp<{ sales: SaleSummary[] }>('sales.list', { ...r.outletParam, day: r.st.day.day, q, limit: 100 }, ['sales', 'refunds'], { skip: !open || tab !== 'paid', keep: true });
  const shown = useMemo(() => r.open.filter((c) => (!mine || c.staff === r.st.me.staff) && (q === '' || c.label.toLowerCase().includes(q.toLowerCase()))), [r.open, mine, q, r.st.me.staff]);
  const canRefund = r.st.me.limits.refund === true;
  if (!open) return null;
  const startRefund = async (id: string): Promise<void> => {
    const s = await op<SaleView>('sales.get', { sale: id });
    setRefund(s);
  };
  const reopen = async (check: string): Promise<void> => {
    try {
      await op('checks.reopen', { check });
      onClose();
      await r.openCheck(check);
      toast.success(t('register.reopened'));
    } catch {
      /* the toast says why */
    }
  };
  return (
    <Sheet open onClose={onClose} label={t('register.checks')} width={560}>
      <SheetHeader title={t('register.checks')} onClose={onClose} />
      <div className="flex shrink-0 flex-col gap-2 border-b border-[var(--ro-hair)] px-4 pb-2 pt-1">
        <Tabs
          value={tab}
          onChange={setTab}
          label={t('register.checks')}
          tabs={[
            { value: 'open', label: t('register.open_checks'), count: r.open.length },
            { value: 'paid', label: t('register.paid_today') },
          ]}
        />
        <div className="flex items-center gap-2">
          <SearchInput value={q} onChange={setQ} label={t('register.search_checks')} placeholder={tab === 'open' ? t('register.search_checks') : t('register.search_receipts')} />
          {tab === 'open' && r.st.me.staff !== '' && (
            <Segmented
              size="sm"
              value={mine ? 'mine' : 'all'}
              onChange={(v) => setMine(v === 'mine')}
              label={t('register.whose')}
              options={[
                { value: 'all', label: t('register.all') },
                { value: 'mine', label: t('register.mine') },
              ]}
            />
          )}
        </div>
      </div>
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto p-2">
        {tab === 'open' ? (
          shown.length === 0 ? (
            <Empty icon={Receipt} title={t('register.no_open_checks')} />
          ) : (
            shown.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onClose();
                  void r.openCheck(c.id);
                }}
                className="ro-focus ro-row group flex w-full min-w-0 items-center gap-3 rounded-[var(--ro-radius-sm)] px-3 py-2 text-start transition-colors hover:bg-[var(--ro-hover)]"
              >
                <span className="ro-mono w-10 shrink-0 text-[13px] text-[var(--ro-muted)]">#{c.number}</span>
                <span className="min-w-0 flex-1">
                  <span className="ro-wrap flex items-center gap-1.5 text-[14px] font-medium">
                    {checkTitle(c)}
                    {c.agent_draft && (
                      <Tag tone="agent">
                        <Sparkle size={10} aria-hidden className="me-1" />
                        {t('register.agent_short')}
                      </Tag>
                    )}
                  </span>
                  <span className="block truncate text-[12px] text-[var(--ro-muted)]">
                    {c.staff_name} · {ago(c.opened_at)}
                    {c.counts.held > 0 ? ' · ' + t('register.n_unsent', { n: c.counts.held }) : ''}
                  </span>
                </span>
                <Money minor={c.balance_minor} currency={r.currency} className="text-[14px]" />
              </button>
            ))
          )
        ) : (sales.data?.sales ?? []).length === 0 ? (
          <Empty icon={Receipt} title={t('register.no_receipts')} />
        ) : (
          (sales.data?.sales ?? []).map((s) => (
            <div key={s.id} className="ro-row flex min-w-0 flex-wrap items-center gap-2 rounded-[var(--ro-radius-sm)] px-3 py-2 hover:bg-[var(--ro-hover)]">
              <span className="min-w-0 flex-1">
                <span className="ro-mono block text-[13px] font-medium">{s.receipt_no}</span>
                <span className="block truncate text-[12px] text-[var(--ro-muted)]">
                  {time(s.closed_at)} · {s.table_label !== '' ? tableName(s.table_label) + ' · ' : ''}
                  {s.tenders.join(', ')}
                </span>
              </span>
              {s.refunded_minor > 0 && <Tag tone="warn">{t('register.refunded_tag')}</Tag>}
              {s.training && <Tag tone="warn">{t('register.training')}</Tag>}
              <Money minor={s.total_minor + s.rounding_minor} currency={s.currency} className="text-[14px]" />
              <span className="flex w-full justify-end gap-1.5 sm:w-auto">
                <Button size="sm" icon={Printer} onClick={() => navigate(`/print/register/receipt/${s.id}`)}>
                  {t('register.reprint')}
                </Button>
                <Button size="sm" icon={Undo2} disabled={s.refunded_minor >= s.total_minor + s.rounding_minor} onClick={() => void startRefund(s.id)}>
                  {t('register.refund')}
                </Button>
                <Button size="sm" icon={RotateCcw} disabled={s.refunded_minor > 0} onClick={() => void reopen(s.check)}>
                  {t('register.reopen')}
                </Button>
              </span>
            </div>
          ))
        )}
      </div>
      <RefundDialog sale={refund} tenders={r.st.outlet.tenders} reasons={r.st.reasons.refund} canRefund={canRefund} onClose={() => setRefund(null)} onDone={() => setRefund(null)} />
    </Sheet>
  );
}
