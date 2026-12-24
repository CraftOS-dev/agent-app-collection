/**
 * The recipe cost of a dish, for the menu item editor (under More options):
 * plate cost, margin and food cost at the outlet's net price, the costs
 * still missing, and the allergens that come from the recipe beside the
 * ones set by hand. Without a recipe: "Cost this dish" asks your AI agent to
 * draft one, or a person writes it in the recipe builder.
 */
import { useState } from 'react';
import { ArrowUpRight, Sparkle } from 'lucide-react';
import { Button, Money, Skeleton, Tag } from '../ui.tsx';
import { AgentAskStatus } from '../agent.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { t, tn } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { pct } from './bits.tsx';
import type { RecipeAnswer } from './types.ts';

export function RecipeCostPanel({ item, outlet, edit, manual }: { item: string; outlet: string; edit: boolean; manual?: string[] | undefined }): React.JSX.Element | null {
  const live = useOp<RecipeAnswer>('recipes.get', { item, outlet }, ['recipes', 'stock_items', 'menu_items', 'supplier_items'], { skip: item === '' || item === 'new' });
  const [busy, setBusy] = useState(false);
  if (item === '' || item === 'new') return null;
  const d = live.data;
  const box = 'rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2.5';
  if (d === null)
    return (
      <div className={box}>
        <div className="ro-label mb-2">{t('stock.panel.title')}</div>
        {live.error !== null ? <span className="text-[12px] text-[var(--ro-bad)]">{live.error}</span> : <Skeleton className="h-10 w-full" />}
      </div>
    );
  const open = (): void => navigate('/stock/recipes', { item });
  const ask = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('recipes.ask', { item });
      changed('menu_items');
      toast.success(t('stock.panel.asked'));
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const c = d.cost;
  const names = new Map(d.allergen_names.map((a) => [a.code, allergenName(a.code, a.name)]));
  const fromRecipe = c !== null ? c.allergens.filter((a) => !(manual ?? []).includes(a)) : [];
  return (
    <div className={box}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="ro-label flex-1">{t('stock.panel.title')}</span>
        {d.recipe !== null && d.recipe.status === 'draft' && <Tag tone="faint">{t('stock.rec.draft')}</Tag>}
        {d.recipe !== null && (
          <Button size="sm" variant="ghost" iconRight={ArrowUpRight} onClick={open}>
            {t('stock.panel.open')}
          </Button>
        )}
      </div>
      {d.recipe === null || c === null ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-[var(--ro-muted)]">{t('stock.panel.none')}</span>
          {edit && (
            <>
              <Button size="sm" icon={Sparkle} busy={busy} disabled={d.ask !== null && d.ask.open} onClick={() => void ask()}>
                {t('stock.rec.cost_this')}
              </Button>
              <Button size="sm" variant="ghost" onClick={open}>
                {t('stock.rec.write')}
              </Button>
            </>
          )}
          <AgentAskStatus ask={d.ask} reads={['menu_items', 'recipes']} collection="menu_items" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Figure label={t('stock.panel.cost')} value={c.per_portion_minor !== null ? <Money minor={c.per_portion_minor} currency={d.currency} /> : ''} />
            <Figure label={t('stock.panel.margin')} value={pct(c.margin_bp)} />
            <Figure label={t('stock.panel.food_cost')} value={pct(c.food_cost_bp)} />
          </div>
          {!c.known && (
            <button type="button" onClick={open} className="ro-focus ro-link mt-2 text-[12px] text-[var(--ro-warn)]">
              {tn('stock.rec.n_missing', c.missing.length)}
            </button>
          )}
          {fromRecipe.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] text-[var(--ro-muted)]">{t('stock.panel.from_recipe')}</span>
              {fromRecipe.map((a) => (
                <Tag key={a} tone="warn">
                  {names.get(a) ?? a}
                </Tag>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Figure({ label, value }: { label: string; value: React.ReactNode }): React.JSX.Element {
  return (
    <div className="min-w-0">
      <div className="text-[12px] text-[var(--ro-muted)]">{label}</div>
      <div className="ro-mono ro-num truncate text-[15px]">{value}</div>
    </div>
  );
}
