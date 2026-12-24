/**
 * Home's stock panels (shown once the outlet has stock items):
 *   FOOD COST     theoretical food cost since the last count (what sales
 *                 should have used, over net sales) beside the actual of the
 *                 last counted period, with its waste and variance
 *   PRICE MOVERS  the biggest supplier price changes of the last 30 days
 * Both read stock.home once (one shared live read).
 */
import { ArrowUpRight, Truck } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Empty, LoadError, Money, Panel, Skeleton } from '../../components/ui.tsx';
import type { HomeWidgetProps } from '../../lib/contract.ts';
import { useOutlet } from '../../lib/auth.tsx';
import { ago } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import type { Live } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { ChangeChip, pct } from '../../components/stock/bits.tsx';
import type { HomeStock } from '../../components/stock/types.ts';

function useStockHome(): Live<HomeStock> {
  const { id: outlet } = useOutlet();
  return useOp<HomeStock>('stock.home', { outlet }, ['stock_moves', 'price_history', 'counts', 'stock_items'], { name: 'stock.home', minGap: 5000, keep: true });
}

/** Food cost shows once the business has stock items. */
export function useStockShown(): boolean {
  const live = useStockHome();
  return live.data !== null && live.data.items > 0;
}

/** Price movers shows once a supplier price moved in the last 30 days (Home leaves no empty panel). */
export function useMoversShown(): boolean {
  const live = useStockHome();
  return live.data !== null && live.data.items > 0 && live.data.movers.length > 0;
}

export function FoodCostWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const live = useStockHome();
  const d = live.data;
  const go = (): void => navigate('/stock/variance');
  return (
    <Panel index={index} label={t('stock.home.food_cost')} aside={<button type="button" onClick={go} aria-label={t('stock.nav.variance')} className="ro-focus rounded-[var(--ro-radius-sm)] p-1 text-[var(--ro-muted)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]"><ArrowUpRight size={15} aria-hidden /></button>}>
      {d === null ? (
        live.error !== null ? (
          <LoadError message={live.error} onRetry={live.reload} />
        ) : (
          <Skeleton className="h-24 w-full" />
        )
      ) : d.food_cost === null || !d.food_cost.has_data ? (
        <Empty icon={Truck} title={t('stock.home.no_food_cost')} className="py-6" />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Big label={t('stock.home.theo')} value={pct(d.food_cost.theo_bp)} sub={d.food_cost.since !== '' ? t('stock.home.since', { when: ago(d.food_cost.since) }) : ''} />
            <Big label={t('stock.home.actual')} value={d.food_cost.last_period !== null ? pct(d.food_cost.last_period.actual_bp) : ''} tone={d.food_cost.last_period !== null && d.food_cost.last_period.actual_bp !== null && d.food_cost.last_period.theo_bp !== null && d.food_cost.last_period.actual_bp - d.food_cost.last_period.theo_bp > 100 ? 'bad' : undefined} />
          </div>
          {d.food_cost.last_period !== null && (
            <div className="grid grid-cols-2 gap-3 border-t border-[var(--ro-hair)] pt-2.5 text-[12px]">
              <span className="flex justify-between gap-2">
                <span className="text-[var(--ro-muted)]">{t('stock.var.waste')}</span>
                <Money minor={d.food_cost.last_period.waste_minor} currency={d.currency} />
              </span>
              <span className="flex justify-between gap-2">
                <span className="text-[var(--ro-muted)]">{t('stock.var.var')}</span>
                <Money minor={d.food_cost.last_period.var_minor} currency={d.currency} className={d.food_cost.last_period.var_minor > 0 ? 'text-[var(--ro-bad)]' : ''} />
              </span>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

function Big({ label, value, sub, tone }: { label: string; value: string; sub?: string | undefined; tone?: 'bad' | undefined }): React.JSX.Element {
  return (
    <div className="min-w-0">
      <div className="text-[12px] text-[var(--ro-muted)]">{label}</div>
      <div className={cn('ro-mono ro-num mt-0.5 text-[26px] font-light leading-none tracking-tight', tone === 'bad' && 'text-[var(--ro-bad)]')}>{value}</div>
      {sub !== undefined && sub !== '' && <div className="mt-1 text-[12px] text-[var(--ro-muted)]">{sub}</div>}
    </div>
  );
}

export function MoversWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const live = useStockHome();
  const d = live.data;
  return (
    <Panel index={index} label={t('stock.home.movers')} flush>
      {d === null ? (
        <div className="px-3.5 pb-3.5">{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Skeleton className="h-24 w-full" />}</div>
      ) : d.movers.length === 0 ? (
        <Empty icon={Truck} title={t('stock.ov.no_movers')} className="py-6" />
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
  );
}
