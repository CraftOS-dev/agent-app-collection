/**
 * Today's prep list: each prep item made in house with its par, what is on
 * hand and what to make, and Done for a batch (the item goes into stock at
 * its recipe cost and its ingredients come out). Big rows for a tablet at
 * the pass; the list is made from par with one tap.
 */
import { useState } from 'react';
import { Check, ChefHat, ListChecks } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Empty, LoadError, Loading, PageBody, PageHeader, Tag } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { DecimalInput, qtyUnit } from '../../components/stock/bits.tsx';
import type { PrepAnswer, PrepLine } from '../../components/stock/types.ts';

export function PrepPage(): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const hands = can(who, 'stock', 'edit') || can(who, 'kitchen', 'edit');
  const live = useOp<PrepAnswer>('prep.today', { outlet }, ['prep_lists', 'stock_levels', 'stock_items', 'recipes'], { keep: true, minGap: 2000 });
  const [busy, setBusy] = useState(false);
  const d = live.data;
  const make = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('prep.make', { outlet });
      changed('prep_lists');
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHeader title={d !== null && d.day !== '' ? t('stock.prep.title_day', { day: fmtDay(d.day, { weekday: true }) }) : t('stock.nav.prep')}>
        {hands && d !== null && d.lines.length > 0 && !d.saved && (
          <Button variant="primary" icon={ListChecks} busy={busy} onClick={() => void make()}>
            {t('stock.prep.make')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        {d === null ? (
          live.error !== null ? (
            <LoadError message={live.error} onRetry={live.reload} />
          ) : (
            <Loading />
          )
        ) : d.lines.length === 0 ? (
          <Empty icon={ChefHat} title={t('stock.prep.none')} action={can(who, 'stock', 'edit') ? <Button onClick={() => navigate('/stock/recipes', { tab: 'prep' })}>{t('stock.rec.tab.prep')}</Button> : undefined} />
        ) : (
          <ul className="mx-auto flex max-w-[760px] flex-col gap-2">
            {d.lines.map((l) => (
              <PrepRow key={l.stock_item} list={d.id} line={l} hands={hands && d.saved} />
            ))}
          </ul>
        )}
      </PageBody>
    </>
  );
}

export function PrepRow({ list, line, hands }: { list: string; line: PrepLine; hands: boolean }): React.JSX.Element {
  const left = Math.max(0, line.make - line.done);
  const [amount, setAmount] = useState<number | null>(left > 0 ? left : null);
  const [busy, setBusy] = useState(false);
  const done = left <= 1e-9;
  const go = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('prep.done', { list, item: line.stock_item, qty: amount ?? left });
      changed('prep_lists', 'stock_levels');
      toast.success(t('stock.prep.done_ok', { name: line.name }));
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className={cn('ro-panel flex flex-wrap items-center gap-x-4 gap-y-2 px-3.5 py-3', done && 'opacity-70')}>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="ro-wrap text-[15px] font-medium">{line.name}</span>
          {done && line.make > 0 && <Tag tone="good">{t('stock.prep.ready')}</Tag>}
          {line.recipe === '' && <Tag tone="warn">{t('stock.prep.no_recipe')}</Tag>}
        </span>
        <span className="ro-num mt-0.5 block text-[12px] text-[var(--ro-muted)]">{t('stock.prep.figures', { on: qtyUnit(line.on_hand_now, line.unit), par: qtyUnit(line.par, line.unit) })}</span>
      </span>
      <span className="ro-num text-[16px]">{done ? t('stock.prep.made_qty', { qty: qtyUnit(line.done, line.unit) }) : t('stock.prep.make_qty', { qty: qtyUnit(left, line.unit) })}</span>
      {hands && !done && (
        <span className="flex items-center gap-2">
          <DecimalInput value={amount} onChange={setAmount} label={t('stock.prep.made_of', { name: line.name })} big className="w-24" />
          <Button icon={Check} busy={busy} className="h-12 px-4" onClick={() => void go()}>
            {t('stock.prep.done')}
          </Button>
        </span>
      )}
    </li>
  );
}
