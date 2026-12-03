/**
 * The Stock place opens on its figures: stock value over 30 days (a chart),
 * what to order now grouped by supplier (each line opens its reason in
 * plain words), the biggest supplier price moves, and the work waiting
 * (open counts, orders, invoices). The primary action drafts the orders.
 */
import { useState } from 'react';
import { ChevronDown, ClipboardList, FileText, Package, Plus, Settings2, ShoppingCart, Truck } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Empty, IconButton, LoadError, Money, PageBody, PageHeader, Panel, Skeleton } from '../../components/ui.tsx';
import { StockSettingsDialog } from './SettingsDialog.tsx';
import { Readouts } from '../../components/reports/parts.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { fmtDay } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { formatMoney } from '../../lib/money.ts';
import { TrendLine } from '../../components/stock/charts.tsx';
import { ChangeChip, qtyUnit } from '../../components/stock/bits.tsx';
import type { Overview, ReorderGroup } from '../../components/stock/types.ts';
import { STOCK_READS } from '../../components/stock/types.ts';

export function OverviewPage(): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const edit = can(who, 'stock', 'edit');
  const ov = useOp<Overview>('stock.overview', { outlet }, STOCK_READS, { keep: true, minGap: 2000 });
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(false);
  const d = ov.data;
  const draftAll = async (groups: ReorderGroup[]): Promise<void> => {
    setBusy(true);
    let n = 0;
    try {
      for (const g of groups) {
        if (g.supplier === '') continue;
        await op('orders.draft', { supplier: g.supplier, outlet });
        n++;
      }
      changed('purchase_orders');
      toast.success(tn('stock.ov.drafted', n));
      navigate('/stock/orders', { status: 'draft' });
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const withSupplier = (d?.reorder ?? []).filter((g) => g.supplier !== '');
  return (
    <>
      <PageHeader title={t('stock.title')}>
        {can(who, 'stock', 'full') && <IconButton icon={Settings2} label={t('stock.set.title')} onClick={() => setSettings(true)} />}
        {edit && withSupplier.length > 0 && (
          <Button variant="primary" icon={ShoppingCart} busy={busy} onClick={() => void draftAll(withSupplier)}>
            {t('stock.ov.draft_orders')}
          </Button>
        )}
      </PageHeader>
      {settings && <StockSettingsDialog onClose={() => setSettings(false)} />}
      <PageBody>
        {d === null ? (
          ov.error !== null ? (
            <LoadError message={ov.error} onRetry={ov.reload} />
          ) : (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-[220px] w-full" />
            </div>
          )
        ) : d.items === 0 ? (
          <Empty
            icon={Package}
            title={t('stock.ov.empty')}
            action={
              edit ? (
                <>
                  <Button variant="primary" icon={Plus} onClick={() => navigate('/stock/items', { item: 'new' })}>
                    {t('stock.items.add')}
                  </Button>
                  <Button onClick={() => navigate('/stock/recipes')}>{t('stock.ov.cost_a_dish')}</Button>
                </>
              ) : undefined
            }
          />
        ) : (
          <div className="flex flex-col gap-3">
            <Readouts
              items={[
                { key: 'value', label: t('stock.ov.value'), value: formatMoney(d.value_minor, d.currency) },
                { key: 'items', label: t('stock.ov.items'), value: String(d.items) },
                { key: 'below', label: t('stock.ov.to_order'), value: String(d.below), tone: d.below > 0 ? 'warn' : undefined },
                { key: 'orders', label: t('stock.ov.orders_open'), value: String(d.orders.draft + d.orders.approved + d.orders.sent + d.orders.partial) },
                { key: 'invoices', label: t('stock.ov.invoices_open'), value: String(d.invoices.waiting + d.invoices.read + d.invoices.matched) },
                { key: 'count', label: t('stock.ov.last_count'), value: d.counts.last !== null ? fmtDay(d.counts.last.done_at.slice(0, 10)) : t('stock.ov.never') },
              ]}
            />
            <Panel index="01" label={t('stock.ov.value_trend')}>
              <TrendLine points={d.trend.map((p) => ({ x: fmtDay(p.day, { year: 'never' }), y: p.value_minor }))} format={(v) => formatMoney(Math.round(v), d.currency)} label={t('stock.ov.value')} tipTitle={(i) => fmtDay(d.trend[i]?.day ?? '', { weekday: true })} height={200} />
            </Panel>
            <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <Panel index="02" label={t('stock.ov.reorder')} flush>
                {d.reorder.length === 0 ? <Empty icon={ShoppingCart} title={t('stock.ov.nothing_to_order')} className="py-8" /> : d.reorder.map((g) => <Group key={g.supplier || 'none'} g={g} cur={d.currency} outlet={outlet} edit={edit} />)}
              </Panel>
              <div className="flex min-w-0 flex-col gap-3">
                <Panel index="03" label={t('stock.ov.movers')} flush>
                  {d.movers.length === 0 ? (
                    <Empty icon={Truck} title={t('stock.ov.no_movers')} className="py-8" />
                  ) : (
                    <ul>
                      {d.movers.map((m) => (
                        <li key={m.link}>
                          <button type="button" onClick={() => navigate('/stock/items', { item: m.item })} className="ro-focus flex min-h-10 w-full items-center gap-2 border-t border-[var(--ro-hair)] px-3.5 py-2 text-start transition-colors first:border-t-0 hover:bg-[var(--ro-hover)]">
                            <span className="min-w-0 flex-1">
                              <span className="ro-wrap block text-[13px]">{m.name}</span>
                              <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{m.supplier}</span>
                            </span>
                            <Money minor={m.price_minor} currency={d.currency} className="text-[13px]" />
                            <ChangeChip bp={m.change_bp} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
                <Panel index="04" label={t('stock.ov.waiting')} flush>
                  <ul>
                    <Work icon={ClipboardList} label={t('stock.ov.open_counts')} n={d.counts.open.length} to={d.counts.open.length === 1 ? '/stock/counts/' + (d.counts.open[0]?.id ?? '') : '/stock/counts'} />
                    <Work icon={ShoppingCart} label={t('stock.ov.drafts')} n={d.orders.draft} to="/stock/orders" query={{ status: 'draft' }} />
                    <Work icon={Truck} label={t('stock.ov.to_receive')} n={d.orders.sent + d.orders.partial} to="/stock/orders" query={{ status: 'sent' }} />
                    <Work icon={FileText} label={t('stock.ov.to_check')} n={d.invoices.read + d.invoices.matched} to="/stock/invoices" />
                    <Work icon={Package} label={t('stock.ov.transfers_in')} n={d.transfers_in} to="/stock/items" query={{ tab: 'transfers' }} />
                  </ul>
                </Panel>
              </div>
            </div>
          </div>
        )}
      </PageBody>
    </>
  );
}

function Work({ icon: Icon, label, n, to, query }: { icon: typeof Package; label: string; n: number; to: string; query?: Record<string, string> | undefined }): React.JSX.Element {
  return (
    <li>
      <button type="button" onClick={() => navigate(to, query)} className="ro-focus flex min-h-10 w-full items-center gap-2.5 border-t border-[var(--ro-hair)] px-3.5 py-2 text-start transition-colors first:border-t-0 hover:bg-[var(--ro-hover)]">
        <Icon size={14} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
        <span className="min-w-0 flex-1 text-[13px]">{label}</span>
        <span className={cn('ro-mono ro-num text-[13px]', n === 0 && 'text-[var(--ro-faint)]')}>{n}</span>
      </button>
    </li>
  );
}

function Group({ g, cur, outlet, edit }: { g: ReorderGroup; cur: string; outlet: string; edit: boolean }): React.JSX.Element {
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const draft = async (): Promise<void> => {
    setBusy(true);
    try {
      const po = await op<{ id: string }>('orders.draft', { supplier: g.supplier, outlet });
      changed('purchase_orders');
      navigate('/stock/orders', { order: po.id });
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="border-t border-[var(--ro-hair)] first:border-t-0">
      <header className="flex min-h-10 flex-wrap items-center gap-2 bg-[var(--ro-sunk)] px-3.5 py-1.5">
        <span className="ro-wrap min-w-0 flex-1 text-[13px] font-medium">{g.supplier_name || t('stock.ov.no_supplier')}</span>
        {g.lead_days > 0 && <span className="text-[12px] text-[var(--ro-muted)]">{tn('stock.ov.delivers_in', g.lead_days)}</span>}
        <span className="text-[13px]">
          <span className="text-[12px] text-[var(--ro-muted)]">{t('stock.ov.order_total')} </span>
          <Money minor={g.total_minor} currency={cur} />
        </span>
        {edit && g.supplier !== '' && (
          <Button size="sm" busy={busy} onClick={() => void draft()}>
            {t('stock.ov.draft')}
          </Button>
        )}
      </header>
      <ul>
        {g.lines.map((l) => (
          <li key={l.item} className="border-t border-[var(--ro-hair)]">
            <button type="button" aria-expanded={open === l.item} onClick={() => setOpen(open === l.item ? null : l.item)} className="ro-focus flex min-h-10 w-full flex-wrap items-center gap-x-3 gap-y-0.5 px-3.5 py-2 text-start transition-colors hover:bg-[var(--ro-hover)]">
              <span className="ro-wrap min-w-0 flex-1 text-[13px]">{l.name}</span>
              <span className="ro-num text-[12px] text-[var(--ro-muted)]">{t('stock.ov.left_at', { left: qtyUnit(l.on_hand, l.unit), at: qtyUnit(l.reorder_at, l.unit) })}</span>
              <span className="ro-num text-[13px]">{t('stock.ov.order_qty', { qty: l.packs > 0 ? l.packs + ' × ' + l.pack : qtyUnit(l.suggest, l.unit) })}</span>
              <ChevronDown size={14} aria-hidden className={cn('shrink-0 text-[var(--ro-muted)] transition-transform duration-150', open === l.item && 'rotate-180')} />
            </button>
            {open === l.item && <p className="ro-wrap px-3.5 pb-2.5 text-[12px] leading-5 text-[var(--ro-ink-2)]">{l.why}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
