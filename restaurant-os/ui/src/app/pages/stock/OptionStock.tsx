/**
 * Recipes, Options: every modifier option with what one choice of it takes
 * from stock (an extra shot: 18 g of coffee beans; a side of fries: one
 * batch of the fries prep). A row opens the link: a stock item with how
 * much and its unit, or a prep or base recipe in batches. Set-meal parts
 * (options that stand for a menu item) use that item's recipe and say so.
 * Sales deplete the link with the line the option was chosen on.
 */
import { useMemo, useState } from 'react';
import { Link2, ListPlus } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, DataTable, Dialog, Empty, Field, LoadError, Loading, Notice, Picker, Tag } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import { DecimalInput, qty, unitName } from '../../components/stock/bits.tsx';
import { choices } from '../../components/stock/units.ts';
import type { ItemsAnswer, RecipesList } from '../../components/stock/types.ts';

interface OptionUse {
  stock_item: string;
  recipe: string;
  qty: number;
  unit: string;
  name: string;
}
interface OptionRow {
  option: string;
  name: string;
  group: string;
  group_name: string;
  part_of: { item: string; name: string } | null;
  uses: OptionUse | null;
}

function usesWords(u: OptionUse): string {
  return u.stock_item !== '' ? qty(u.qty) + ' ' + unitName(u.unit) + ' ' + u.name : t('stock.opt.batches', { n: qty(u.qty), name: u.name });
}

function LinkDialog({ row, outlet, recipes, onClose }: { row: OptionRow; outlet: string; recipes: RecipesList | null; onClose: () => void }): React.JSX.Element {
  const items = useOp<ItemsAnswer>('stock.items', { outlet }, ['stock_items'], { keep: true });
  const start = row.uses !== null ? (row.uses.stock_item !== '' ? 's:' + row.uses.stock_item : 'r:' + row.uses.recipe) : '';
  const [pick, setPick] = useState(start);
  const [amount, setAmount] = useState<number | null>(row.uses?.qty ?? null);
  const [unit, setUnit] = useState(row.uses?.stock_item ? row.uses.unit : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stock = items.data?.items ?? [];
  const subs = useMemo(() => [...(recipes?.prep ?? []).filter((r) => r.recipe !== ''), ...(recipes?.base ?? [])], [recipes]);
  const list = useMemo(
    () => [
      ...stock.map((i) => ({ value: 's:' + i.id, label: i.name, sub: unitName(i.count_unit) })),
      ...subs.map((r) => ({ value: 'r:' + r.recipe, label: r.name, sub: t('stock.opt.recipe') })),
    ],
    [stock, subs],
  );
  const item = pick.startsWith('s:') ? stock.find((i) => i.id === pick.slice(2)) : undefined;
  const units = item !== undefined ? choices(item) : [];
  const save = async (clear: boolean): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const p: Record<string, unknown> = { option: row.option };
      if (clear) p['clear'] = true;
      else if (pick.startsWith('s:')) Object.assign(p, { stock_item: pick.slice(2), qty: amount, unit: unit !== '' ? unit : (item?.count_unit ?? '') });
      else Object.assign(p, { recipe: pick.slice(2), qty: amount });
      await op('recipes.option-save', p, { quiet: true });
      changed('modifier_options');
      toast.success(t('stock.opt.saved'));
      onClose();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={row.name}
      width={480}
      footer={
        <>
          {row.uses !== null && (
            <Button variant="ghost" onClick={() => void save(true)} disabled={busy} className="me-auto">
              {t('stock.opt.clear')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={Link2} busy={busy} disabled={pick === '' || (amount ?? 0) <= 0} onClick={() => void save(false)}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('stock.opt.uses')}>
          <Picker value={pick} onChange={(v) => (setPick(v), setUnit(''))} items={list} label={t('stock.opt.uses')} placeholder={t('stock.opt.pick')} />
        </Field>
        <div className="flex flex-wrap items-end gap-2">
          <Field label={pick.startsWith('r:') ? t('stock.opt.batches_label') : t('stock.rec.qty')}>
            <DecimalInput value={amount} onChange={setAmount} label={t('stock.rec.qty')} className="w-28" />
          </Field>
          {item !== undefined && units.length > 1 && (
            <div role="radiogroup" aria-label={t('stock.rec.unit')} className="flex flex-wrap gap-1 pb-0.5">
              {units.slice(0, 6).map((u) => {
                const on = (unit !== '' ? unit : item.count_unit) === u;
                return (
                  <button key={u} type="button" role="radio" aria-checked={on} onClick={() => setUnit(u)} className={cn('ro-focus h-8 min-w-10 cursor-pointer rounded-[var(--ro-radius-sm)] border px-2.5 text-[13px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                    {unitName(u)}
                  </button>
                );
              })}
            </div>
          )}
          {item !== undefined && units.length <= 1 && <span className="pb-1.5 text-[13px] text-[var(--ro-muted)]">{unitName(item.count_unit)}</span>}
        </div>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

export function OptionStockTab({ outlet, edit, q, recipes }: { outlet: string; edit: boolean; q: string; recipes: RecipesList | null }): React.JSX.Element {
  const live = useOp<{ options: OptionRow[] }>('recipes.options', {}, ['modifier_options', 'modifier_groups', 'stock_items', 'recipes'], { keep: true });
  const [open, setOpen] = useState<OptionRow | null>(null);
  const n = q.trim().toLowerCase();
  const rows = (live.data?.options ?? []).filter((r) => n === '' || r.name.toLowerCase().includes(n) || r.group_name.toLowerCase().includes(n));
  const cols: Column<OptionRow>[] = [
    {
      key: 'name',
      label: t('stock.opt.option'),
      width: 'minmax(160px,1.4fr)',
      phone: 'title',
      render: (r) => <span className="ro-wrap min-w-0">{r.name}</span>,
    },
    { key: 'group', label: t('stock.opt.group'), width: 'minmax(120px,1fr)', phone: 'sub', render: (r) => r.group_name },
    {
      key: 'uses',
      label: t('stock.opt.uses'),
      width: 'minmax(160px,1.6fr)',
      phone: 'end',
      render: (r) => (r.part_of !== null ? <Tag tone="faint">{t('stock.opt.part', { name: r.part_of.name })}</Tag> : r.uses !== null ? <span className="ro-wrap min-w-0">{usesWords(r.uses)}</span> : <span className="text-[var(--ro-muted)]">{t('stock.opt.nothing')}</span>),
    },
  ];
  if (live.data === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />;
  return (
    <>
      <DataTable columns={cols} rows={rows} rowKey={(r) => r.option} onRowClick={edit ? (r) => (r.part_of === null ? setOpen(r) : undefined) : undefined} label={t('stock.rec.tab.options')} empty={<Empty icon={ListPlus} title={t('stock.opt.none')} className="py-8" />} />
      {open !== null && <LinkDialog row={open} outlet={outlet} recipes={recipes} onClose={() => setOpen(null)} />}
    </>
  );
}
