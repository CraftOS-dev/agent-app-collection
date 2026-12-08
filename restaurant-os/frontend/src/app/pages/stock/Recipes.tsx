/**
 * Recipes: every dish with its plate cost, net price, margin and food cost
 * (dishes without a recipe and costs still missing stand out); prep items
 * made in house and base sub-recipes in their own tabs. A row opens the
 * recipe builder. Options: what each modifier option takes from stock.
 */
import { useMemo, useState } from 'react';
import { BookOpen, ChefHat, Layers, Link2, Plus, Sparkle } from 'lucide-react';
import { Button, DataTable, Empty, LoadError, Loading, Money, PageBody, PageHeader, SearchInput, Tabs, Tag } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { Readouts } from '../../components/reports/parts.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { AgentMark, pct, qty, unitName } from '../../components/stock/bits.tsx';
import { RecipeBuilder } from '../../components/stock/RecipeBuilder.tsx';
import type { BuilderTarget } from '../../components/stock/RecipeBuilder.tsx';
import type { DishRow, ItemsAnswer, RecipesList, SubRow } from '../../components/stock/types.ts';
import { OptionStockTab } from './OptionStock.tsx';

type Tab = 'dishes' | 'prep' | 'base' | 'options';

export function RecipesPage({ query }: PageProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const edit = can(who, 'stock', 'edit');
  const tabQ = query.get('tab') ?? 'dishes';
  const tab: Tab = tabQ === 'prep' || tabQ === 'base' || tabQ === 'options' ? tabQ : 'dishes';
  const [q, setQ] = useState('');
  const list = useOp<RecipesList>('recipes.list', { outlet }, ['recipes', 'stock_items', 'menu_items', 'supplier_items'], { keep: true, minGap: 1500 });
  const prepItems = useOp<ItemsAnswer>('stock.items', { outlet, kind: 'prep' }, ['stock_items'], { keep: true, skip: tab !== 'prep' });
  const d = list.data;
  const target: BuilderTarget | null = query.get('item') !== null ? { item: query.get('item') ?? '' } : query.get('prep') !== null ? { stock_item: query.get('prep') ?? '' } : query.get('recipe') !== null ? { recipe: query.get('recipe') ?? '' } : query.get('base') !== null ? { base: true } : null;
  const close = (): void => setQuery({ item: null, prep: null, recipe: null, base: null });
  const [asking, setAsking] = useState(false);
  const cur = d?.currency ?? '';
  const n = q.trim().toLowerCase();
  const dishes = useMemo(() => (d?.dishes ?? []).filter((x) => n === '' || x.name.toLowerCase().includes(n)), [d, n]);
  const uncosted = (d?.dishes ?? []).filter((x) => x.recipe === null && x.item_status === 'live');

  const askAll = async (): Promise<void> => {
    setAsking(true);
    let k = 0;
    try {
      for (const x of uncosted.slice(0, 30)) {
        const r = await op<{ already: boolean }>('recipes.ask', { item: x.item });
        if (!r.already) k++;
      }
      changed('menu_items');
      toast.success(tn('stock.rec.asked_n', k));
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setAsking(false);
    }
  };

  const dishCols: Column<DishRow>[] = [
    {
      key: 'name',
      label: t('stock.rec.dish'),
      width: 'minmax(180px,2fr)',
      phone: 'title',
      sort: (r) => r.name.toLowerCase(),
      render: (r) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="ro-wrap min-w-0">{r.name}</span>
          {r.agent_made && <AgentMark />}
          {r.recipe === null ? <Tag tone="faint">{t('stock.rec.none')}</Tag> : r.status === 'draft' ? <Tag tone="faint">{t('stock.rec.draft')}</Tag> : null}
          {r.recipe !== null && !r.known && <Tag tone="warn">{tn('stock.rec.n_missing_short', r.missing)}</Tag>}
        </span>
      ),
    },
    { key: 'category', label: t('stock.f.category'), width: 'minmax(100px,1fr)', hideBelow: 'lg', sort: (r) => r.category_name, render: (r) => r.category_name },
    { key: 'cost', label: t('stock.panel.cost'), width: '110px', align: 'right', mono: true, sort: (r) => r.cost_minor ?? -1, render: (r) => (r.cost_minor !== null ? <Money minor={r.cost_minor} currency={cur} /> : '') },
    { key: 'price', label: t('stock.rec.price'), width: '110px', align: 'right', mono: true, hideBelow: 'lg', render: (r) => (r.net_minor !== null ? <Money minor={r.net_minor} currency={cur} /> : '') },
    { key: 'margin', label: t('stock.panel.margin'), width: '90px', align: 'right', mono: true, phone: 'end', sort: (r) => r.margin_bp ?? -100000, render: (r) => pct(r.margin_bp) },
    { key: 'fc', label: t('stock.panel.food_cost'), width: '90px', align: 'right', mono: true, hideBelow: 'xl', sort: (r) => (r.margin_bp !== null ? 10000 - r.margin_bp : -1), render: (r) => (r.margin_bp !== null ? pct(10000 - r.margin_bp) : '') },
  ];
  const subCols = (prep: boolean): Column<SubRow>[] => [
    {
      key: 'name',
      label: prep ? t('stock.rec.prep_item') : t('stock.rec.base'),
      width: 'minmax(180px,2fr)',
      phone: 'title',
      render: (r) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="ro-wrap min-w-0">{r.name}</span>
          {r.agent_made && <AgentMark />}
          {r.status === 'draft' && <Tag tone="faint">{t('stock.rec.draft')}</Tag>}
          {!r.known && <Tag tone="warn">{tn('stock.rec.n_missing_short', r.missing)}</Tag>}
        </span>
      ),
    },
    { key: 'yield', label: t('stock.rec.makes'), width: '120px', align: 'right', mono: true, render: (r) => qty(r.yield_qty) + ' ' + unitName(r.yield_unit) },
    { key: 'cost', label: t('stock.rec.batch_cost'), width: '120px', align: 'right', mono: true, hideBelow: 'lg', render: (r) => <Money minor={r.total_minor} currency={cur} /> },
    { key: 'unit', label: t('stock.rec.per_unit_short'), width: '120px', align: 'right', mono: true, phone: 'end', render: (r) => (r.per_unit_minor !== null ? <Money minor={r.per_unit_minor} currency={cur} /> : '') },
  ];

  const prepRows: SubRow[] = useMemo(() => {
    const withRecipe = new Map((d?.prep ?? []).map((r) => [r.stock_item, r]));
    const out: SubRow[] = [...(d?.prep ?? [])];
    for (const it of prepItems.data?.items ?? []) if (!withRecipe.has(it.id)) out.push({ recipe: '', stock_item: it.id, name: it.name, status: 'none', agent_made: false, yield_qty: 0, yield_unit: it.count_unit, total_minor: 0, per_unit_minor: null, known: true, missing: 0 });
    return out.filter((r) => n === '' || r.name.toLowerCase().includes(n));
  }, [d, prepItems.data, n]);

  return (
    <>
      <PageHeader title={t('stock.nav.recipes')}>
        {tab === 'dishes' && edit && uncosted.length > 0 && (
          <Button icon={Sparkle} busy={asking} onClick={() => void askAll()}>
            {tn('stock.rec.ask_all', Math.min(30, uncosted.length))}
          </Button>
        )}
        {tab === 'base' && edit && (
          <Button variant="primary" icon={Plus} onClick={() => setQuery({ base: 'new' })}>
            {t('stock.rec.new_base')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        <Tabs
          value={tab}
          onChange={(v) => setQuery({ tab: v === 'dishes' ? null : v })}
          label={t('stock.nav.recipes')}
          className="mb-3"
          tabs={[
            { value: 'dishes', label: t('stock.rec.tab.dishes'), icon: BookOpen },
            { value: 'prep', label: t('stock.rec.tab.prep'), icon: ChefHat },
            { value: 'base', label: t('stock.rec.tab.base'), icon: Layers },
            { value: 'options', label: t('stock.rec.tab.options'), icon: Link2 },
          ]}
        />
        {d === null ? (
          list.error !== null ? (
            <LoadError message={list.error} onRetry={list.reload} />
          ) : (
            <Loading />
          )
        ) : (
          <div className="flex flex-col gap-3">
            {tab === 'dishes' && (
              <Readouts
                items={[
                  { key: 'costed', label: t('stock.rec.costed'), value: t('stock.rec.costed_of', { n: d.counts.costed, of: d.counts.dishes }) },
                  { key: 'missing', label: t('stock.rec.missing_costs'), value: String(d.counts.missing), tone: d.counts.missing > 0 ? 'warn' : undefined },
                  { key: 'fc', label: t('stock.rec.avg_food_cost'), value: d.avg_food_cost_bp !== null ? pct(d.avg_food_cost_bp) : '' },
                ]}
                className="lg:grid-cols-3"
              />
            )}
            <SearchInput value={q} onChange={setQ} label={t('stock.rec.search')} placeholder={t('stock.rec.search')} className="w-full sm:w-64" />
            <div className="ro-panel">
              {tab === 'dishes' && <DataTable columns={dishCols} rows={dishes} rowKey={(r) => r.item} onRowClick={(r) => setQuery({ item: r.item })} label={t('stock.rec.tab.dishes')} empty={<Empty icon={BookOpen} title={t('stock.rec.no_dishes')} className="py-8" />} />}
              {tab === 'prep' && <DataTable columns={subCols(true)} rows={prepRows} rowKey={(r) => r.stock_item} onRowClick={(r) => setQuery({ prep: r.stock_item })} label={t('stock.rec.tab.prep')} empty={<Empty icon={ChefHat} title={t('stock.rec.no_prep')} className="py-8" />} />}
              {tab === 'options' && <OptionStockTab outlet={outlet} edit={edit} q={q} recipes={d} />}
              {tab === 'base' && <DataTable columns={subCols(false)} rows={d.base.filter((r) => n === '' || r.name.toLowerCase().includes(n))} rowKey={(r) => r.recipe} onRowClick={(r) => setQuery({ recipe: r.recipe })} label={t('stock.rec.tab.base')} empty={<Empty icon={Layers} title={t('stock.rec.no_base')} className="py-8" />} />}
            </div>
          </div>
        )}
      </PageBody>
      {target !== null && <RecipeBuilder key={JSON.stringify(target)} target={target} outlet={outlet} edit={edit} onClose={close} />}
    </>
  );
}
