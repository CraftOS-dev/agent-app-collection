/**
 * Receiving against an order, phone first: one card per line with what is
 * still to come, a big stepper for the packs that arrived (filled with what
 * was ordered), and the exceptions one tap away: damaged packs, a different
 * price, a substitute. Short, damaged, substituted and dearer lines become a
 * credit request. The primary action receives.
 */
import { useEffect, useMemo, useState } from 'react';
import { Minus, PackageCheck, Plus } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Field, LoadError, Loading, Money, MoneyInput, Notice, PageBody, PageHeader, Picker, Toggle, majorParam } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { useOutlet } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { formatMoney } from '../../lib/money.ts';
import { DecimalInput, qty } from '../../components/stock/bits.tsx';
import type { ItemsAnswer, PoFull } from '../../components/stock/types.ts';

interface Got {
  received: number | null;
  damaged: number | null;
  price: number | null;
  substitute: string;
  open: 'damaged' | 'price' | 'substitute' | null;
}

export function ReceivePage({ params }: PageProps): React.JSX.Element {
  const id = params['id'] ?? '';
  const { id: outlet } = useOutlet();
  const live = useOp<PoFull>('orders.get', { order: id }, ['purchase_orders', 'receipts_in'], {});
  const items = useOp<ItemsAnswer>('stock.items', { outlet }, ['stock_items'], { keep: true });
  const po = live.data;
  const [got, setGot] = useState<Record<string, Got>>({});
  const [close, setClose] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = useMemo(() => (po?.lines ?? []).map((l) => ({ l, left: Math.max(0, l.qty_packs - (l.received_packs || 0)) })).filter((x) => x.left > 0), [po]);
  useEffect(() => {
    if (po === null) return;
    const g: Record<string, Got> = {};
    for (const x of left) g[x.l.key] = { received: x.left, damaged: null, price: null, substitute: '', open: null };
    setGot(g);
  }, [po, left]);
  if (po === null) return <PageBody>{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</PageBody>;
  const short = left.some((x) => (got[x.l.key]?.received ?? 0) + (got[x.l.key]?.damaged ?? 0) < x.left);
  const set = (k: string, patch: Partial<Got>): void => setGot((g) => ({ ...g, [k]: { ...(g[k] as Got), ...patch } }));
  const go = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const lines = left.map((x) => {
        const g = got[x.l.key] as Got;
        const out: Record<string, unknown> = { key: x.l.key, received: g.received ?? 0 };
        if ((g.damaged ?? 0) > 0) out['damaged'] = g.damaged;
        if (g.price !== null) out['price'] = majorParam(g.price, po.currency);
        if (g.substitute !== '') out['substitute'] = g.substitute;
        return out;
      });
      const r = await op<{ receipt: { credit_request: { total_minor: number } | null } }>('receiving.receive', { order: id, lines, close: short && close });
      changed('purchase_orders', 'receipts_in', 'stock_levels');
      toast.success(r.receipt.credit_request !== null && r.receipt.credit_request.total_minor > 0 ? t('stock.rcv.done_credit') : t('stock.rcv.done'));
      navigate('/stock/orders', { order: id });
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const stockItems = (items.data?.items ?? []).map((i) => ({ value: i.id, label: i.name, sub: i.count_unit }));
  return (
    <>
      <PageHeader title={t('stock.rcv.head', { number: po.number, supplier: po.supplier_name })} back={'#/stock/orders?order=' + id} />
      <PageBody>
        {left.length === 0 ? (
          <Notice tone="good">{t('stock.rcv.all_in')}</Notice>
        ) : (
          <div className="mx-auto flex max-w-[640px] flex-col gap-2.5">
            {left.map(({ l, left: n }) => {
              const g = got[l.key];
              if (g === undefined) return null;
              const off = (g.received ?? 0) + (g.damaged ?? 0) < n;
              return (
                <section key={l.key} className={cn('ro-panel px-3.5 py-3', off && 'border-[var(--ro-warn)]')}>
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="ro-wrap min-w-0 flex-1 text-[15px] font-medium">{l.name}</span>
                    <span className="text-[12px] text-[var(--ro-muted)]">{l.pack}</span>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-[13px] text-[var(--ro-muted)]">{tn('stock.rcv.ordered', n)}</span>
                    <button type="button" aria-label={t('stock.rcv.less', { name: l.name })} onClick={() => set(l.key, { received: Math.max(0, (g.received ?? 0) - 1) })} className="ro-focus flex size-12 items-center justify-center rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] transition-colors hover:bg-[var(--ro-hover)]">
                      <Minus size={18} aria-hidden />
                    </button>
                    <DecimalInput value={g.received} onChange={(v) => set(l.key, { received: v })} label={t('stock.rcv.received_of', { name: l.name })} big className="w-20" />
                    <button type="button" aria-label={t('stock.rcv.more', { name: l.name })} onClick={() => set(l.key, { received: (g.received ?? 0) + 1 })} className="ro-focus flex size-12 items-center justify-center rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] transition-colors hover:bg-[var(--ro-hover)]">
                      <Plus size={18} aria-hidden />
                    </button>
                    <span className="text-[12px] text-[var(--ro-muted)]">{t('stock.rcv.received_word')}</span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {(['damaged', 'price', 'substitute'] as const).map((k) => (
                      <button key={k} type="button" aria-pressed={g.open === k} onClick={() => set(l.key, { open: g.open === k ? null : k })} className={cn('ro-focus h-9 rounded-full border px-3 text-[13px] transition-colors', g.open === k || (k === 'damaged' && (g.damaged ?? 0) > 0) || (k === 'price' && g.price !== null) || (k === 'substitute' && g.substitute !== '') ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                        {t('stock.rcv.opt.' + k)}
                      </button>
                    ))}
                  </div>
                  {g.open === 'damaged' && (
                    <Field label={t('stock.rcv.damaged')} unit={t('stock.rcv.packs')} className="mt-2.5">
                      <DecimalInput value={g.damaged} onChange={(v) => set(l.key, { damaged: v })} label={t('stock.rcv.damaged')} big />
                    </Field>
                  )}
                  {g.open === 'price' && (
                    <Field label={t('stock.rcv.price')} className="mt-2.5">
                      <div className="flex items-center gap-2">
                        <MoneyInput value={g.price ?? l.price_minor} onChange={(v) => set(l.key, { price: v })} currency={po.currency} label={t('stock.rcv.price')} />
                        <span className="shrink-0 text-[12px] text-[var(--ro-muted)]">{t('stock.rcv.ordered_at', { price: formatMoney(l.price_minor, po.currency) })}</span>
                      </div>
                    </Field>
                  )}
                  {g.open === 'substitute' && (
                    <Field label={t('stock.rcv.substitute')} className="mt-2.5">
                      <Picker value={g.substitute} onChange={(v) => set(l.key, { substitute: v })} items={stockItems.filter((s) => s.value !== l.stock_item)} label={t('stock.rcv.substitute')} placeholder={t('stock.rcv.pick_item')} clearable />
                    </Field>
                  )}
                  {off && <div className="mt-2 text-[12px] text-[var(--ro-warn)]">{t('stock.rcv.short_by', { n: qty(n - (g.received ?? 0) - (g.damaged ?? 0)) })}</div>}
                </section>
              );
            })}
            {error !== null && <Notice tone="bad">{error}</Notice>}
          </div>
        )}
      </PageBody>
      {left.length > 0 && (
        <div className="px-4 pb-6 md:px-6">
          <div className="mx-auto flex max-w-[640px] flex-wrap items-center justify-end gap-3">
            {short && (
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[13px]">
                <Toggle checked={close} onChange={setClose} label={t('stock.rcv.close')} />
                {t('stock.rcv.close')}
              </label>
            )}
            <Button variant="primary" icon={PackageCheck} busy={busy} className="h-12 px-5 text-[15px]" onClick={() => void go()}>
              {t('stock.rcv.go')}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

