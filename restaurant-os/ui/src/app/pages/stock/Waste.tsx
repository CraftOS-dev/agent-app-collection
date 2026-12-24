/**
 * Waste: a quick log made for a phone at the pass (pick a stock item or a
 * dish, the amount with its unit, a reason, Log), then the cost of the last
 * 14 days by day and by reason, and the entries (a manager removes one
 * logged by mistake; its stock comes back). WasteForm is the log alone, for
 * the kitchen screen's Stock panel too.
 */
import { useMemo, useState } from 'react';
import { Trash2, Undo2 } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Empty, IconButton, LoadError, Loading, Money, Notice, PageBody, PageHeader, Panel, Picker, Segmented, confirmAsk } from '../../components/ui.tsx';
import { BarList, Bars, C } from '../../components/reports/charts.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { ago, fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { toast } from '../../lib/toast.ts';
import { DecimalInput, qtyUnit, unitName } from '../../components/stock/bits.tsx';
import { choices } from '../../components/stock/units.ts';
import type { ItemsAnswer, RecipesList, WasteAnswer } from '../../components/stock/types.ts';

const REASONS = ['spoiled', 'dropped', 'overcooked', 'returned', 'expired', 'other'];

/** Log waste: a stock item or a dish, how much (with its unit), why. Touch sized (48 px). */
export function WasteForm({ outlet }: { outlet: string }): React.JSX.Element {
  const who = useWho();
  const items = useOp<ItemsAnswer>('stock.items', { outlet }, ['stock_items'], { keep: true });
  const dishes = useOp<RecipesList>('recipes.list', { outlet }, ['recipes'], { keep: true, skip: !can(who, 'stock', 'view') && !can(who, 'menu', 'view') });
  const [what, setWhat] = useState<'item' | 'dish'>('item');
  const [pick, setPick] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [unit, setUnit] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stock = items.data?.items ?? [];
  const item = stock.find((i) => i.id === pick);
  const units = item !== undefined ? choices(item) : [];
  const dishItems = useMemo(() => (dishes.data?.dishes ?? []).filter((x) => x.recipe !== null).map((x) => ({ value: x.item, label: x.name })), [dishes.data]);
  const go = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const p: Record<string, unknown> = { outlet, qty: amount, reason };
      if (what === 'item') {
        p['item'] = pick;
        p['unit'] = unit !== '' ? unit : (item?.count_unit ?? '');
      } else p['dish'] = pick;
      await op('waste.log', p);
      changed('waste', 'stock_levels');
      toast.success(t('stock.waste.logged'));
      setPick('');
      setAmount(null);
      setReason('');
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <Segmented value={what} onChange={(v) => (setWhat(v), setPick(''))} label={t('stock.waste.what')} options={[{ value: 'item', label: t('stock.waste.item') }, { value: 'dish', label: t('stock.waste.dish') }]} />
      <div className="grid grid-cols-1 gap-2 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
        <Picker value={pick} onChange={(v) => (setPick(v), setUnit(''))} items={what === 'item' ? stock.map((i) => ({ value: i.id, label: i.name, sub: unitName(i.count_unit) })) : dishItems} label={what === 'item' ? t('stock.waste.item') : t('stock.waste.dish')} placeholder={what === 'item' ? t('stock.waste.pick_item') : t('stock.waste.pick_dish')} className="h-12 text-[15px]" />
        <DecimalInput value={amount} onChange={setAmount} label={t('stock.rec.qty')} big placeholder={what === 'dish' ? t('stock.waste.portions') : ''} />
        {what === 'item' && units.length > 1 ? (
          <div role="radiogroup" aria-label={t('stock.rec.unit')} className="flex flex-wrap gap-1">
            {units.slice(0, 4).map((u) => {
              const on = (unit !== '' ? unit : item?.count_unit) === u;
              return (
                <button key={u} type="button" role="radio" aria-checked={on} onClick={() => setUnit(u)} className={cn('ro-focus h-12 min-w-12 cursor-pointer rounded-[var(--ro-radius)] border px-3 text-[14px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                  {unitName(u)}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="flex h-12 items-center text-[14px] text-[var(--ro-muted)]">{what === 'item' && item !== undefined ? unitName(item.count_unit) : what === 'dish' ? t('stock.waste.portions') : ''}</span>
        )}
      </div>
      <div role="radiogroup" aria-label={t('stock.waste.reason')} className="flex flex-wrap gap-1.5">
        {REASONS.map((r) => (
          <button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => setReason(r)} className={cn('ro-focus h-11 cursor-pointer rounded-full border px-4 text-[14px] transition-colors', reason === r ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
            {t('stock.waste.r.' + r)}
          </button>
        ))}
      </div>
      {error !== null && <Notice tone="bad">{error}</Notice>}
      <div className="flex justify-end">
        <Button variant="primary" icon={Trash2} busy={busy} disabled={pick === '' || (amount ?? 0) <= 0 || reason === ''} onClick={() => void go()} className="h-12 px-6 text-[15px]">
          {t('stock.waste.go')}
        </Button>
      </div>
    </div>
  );
}

export function WastePage(): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const log = can(who, 'stock', 'edit') || can(who, 'kitchen', 'edit');
  const remove = can(who, 'stock', 'edit');
  const list = useOp<WasteAnswer>('waste.list', { outlet }, ['waste'], { keep: true });
  const d = list.data;
  const undo = async (id: string): Promise<void> => {
    if (!(await confirmAsk(t('stock.waste.remove_q'), t('stock.waste.remove')))) return;
    try {
      await op('waste.remove', { entry: id });
      changed('waste', 'stock_levels');
    } catch (err) {
      toast.error(errMessage(err));
    }
  };
  const cur = d?.currency ?? '';
  return (
    <>
      <PageHeader title={t('stock.nav.waste')} />
      <PageBody>
        <div className="flex flex-col gap-3">
          {log && (
            <Panel index="01" label={t('stock.waste.log')}>
              <WasteForm outlet={outlet} />
            </Panel>
          )}
          {d === null ? (
            list.error !== null ? (
              <LoadError message={list.error} onRetry={list.reload} />
            ) : (
              <Loading />
            )
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <Panel index="02" label={t('stock.waste.by_day')} aside={
                    <span className="text-[13px]">
                      <span className="text-[12px] text-[var(--ro-muted)]">{t('stock.waste.total')} </span>
                      <Money minor={d.total_minor} currency={cur} />
                    </span>
                  }
                >
                  <Bars labels={d.by_day.map((x) => fmtDay(x.day, { year: 'never' }))} series={[{ key: 'waste', label: t('stock.nav.waste'), color: C.bad, values: d.by_day.map((x) => x.cost_minor) }]} format={(v) => formatMoney(Math.round(v), cur)} tipTitle={(i) => fmtDay(d.by_day[i]?.day ?? '', { weekday: true })} height={190} label={t('stock.waste.by_day')} />
                </Panel>
                <Panel index="03" label={t('stock.waste.by_reason')}>
                  <BarList rows={d.by_reason.map((r) => ({ key: r.reason, label: t('stock.waste.r.' + r.reason), value: r.cost_minor }))} format={(v) => formatMoney(v, cur)} label={t('stock.waste.by_reason')} color={C.bad} />
                </Panel>
              </div>
              <Panel index="04" label={t('stock.waste.entries')} flush>
                {d.entries.length === 0 ? (
                  <Empty icon={Trash2} title={t('stock.waste.none')} className="py-8" />
                ) : (
                  <ul>
                    {d.entries.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0">
                        <span className="min-w-0 flex-1">
                          <span className="ro-wrap block text-[13px]">{e.name}</span>
                          <span className="block text-[12px] text-[var(--ro-muted)]">{[t('stock.waste.r.' + e.reason), e.staff, ago(e.at)].filter((x) => x !== '').join(' · ')}</span>
                        </span>
                        <span className="ro-mono ro-num text-[13px]">{e.unit === 'portion' ? qtyUnit(e.qty, 'portion') : qtyUnit(e.qty, e.unit)}</span>
                        <Money minor={e.cost_minor} currency={cur} className="w-24 text-end text-[13px]" />
                        {remove && <IconButton icon={Undo2} size={30} label={t('stock.waste.remove')} onClick={() => void undo(e.id)} />}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </>
          )}
        </div>
      </PageBody>
    </>
  );
}
