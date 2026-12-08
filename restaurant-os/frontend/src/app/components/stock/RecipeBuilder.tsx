/**
 * The recipe builder (a sheet): type an ingredient, give its quantity and
 * unit, and the cost, margin and allergens follow as you type (the server's
 * own costing, recipes.preview). Costs that are missing are flagged on the
 * line, never blocking. An ingredient not in stock yet stays as a name, or
 * is added to stock on the spot with a count unit and a cost. Sub-recipes:
 * prep items made in house and base recipes appear in the same list. More
 * options holds portions or batch yield, the cooking yield, prep loss per
 * line and the method.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Plus, Sparkle, Trash2 } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Dialog, Disclosure, Field, IconButton, Input, LoadError, Loading, Money, Notice, Select, Sheet, SheetHeader, Tag, Textarea } from '../ui.tsx';
import { AgentAskStatus } from '../agent.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { t, tn } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import { changed, useOp } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import { AgentMark, DecimalInput, IngredientInput, pct, qty, unitName } from './bits.tsx';
import type { Pickable } from './bits.tsx';
import { choices, COUNT_UNITS } from './units.ts';
import type { CostBlock, ItemsAnswer, RecipeAnswer, RecipeLine, RecipesList, StockRow } from './types.ts';

export interface BuilderTarget {
  item?: string | undefined;
  stock_item?: string | undefined;
  recipe?: string | undefined;
  base?: boolean | undefined;
}

interface Line extends RecipeLine {
  k: string;
}

let seq = 0;
const key = (): string => 'l' + ++seq;

const READS = ['recipes', 'stock_items', 'supplier_items', 'menu_items'];

export function RecipeBuilder({ target, outlet, edit, onClose }: { target: BuilderTarget; outlet: string; edit: boolean; onClose: () => void }): React.JSX.Element {
  const params = target.item !== undefined ? { item: target.item } : target.stock_item !== undefined ? { stock_item: target.stock_item } : target.recipe !== undefined ? { recipe: target.recipe } : {};
  const isNewBase = target.base === true;
  const got = useOp<RecipeAnswer>('recipes.get', { ...params, outlet }, READS, { skip: isNewBase });
  const stock = useOp<ItemsAnswer>('stock.items', { outlet }, ['stock_items'], { keep: true });
  const subs = useOp<RecipesList>('recipes.list', { outlet }, ['recipes'], { keep: true });
  const [lines, setLines] = useState<Line[] | null>(isNewBase ? [] : null);
  const [name, setName] = useState('');
  const [yieldQty, setYieldQty] = useState<number | null>(isNewBase ? 1 : null);
  const [yieldUnit, setYieldUnit] = useState(isNewBase ? 'kg' : '');
  const [cooking, setCooking] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<CostBlock | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const loaded = useRef(false);

  const d = got.data;
  useEffect(() => {
    if (d === null || loaded.current) return;
    loaded.current = true;
    const r = d.recipe;
    setLines((r?.lines ?? []).map((l) => ({ ...l, k: key() })));
    setName(r?.name ?? d.name);
    setYieldQty(r !== null ? (r.yield_qty > 0 ? r.yield_qty : null) : d.kind === 'dish' ? 1 : null);
    setYieldUnit(r?.yield_unit ?? (d.kind === 'prep' ? (d.count_unit ?? '') : d.kind === 'dish' ? 'portion' : 'kg'));
    setCooking(r !== null && r.cooking_yield_pct !== 100 ? r.cooking_yield_pct : null);
    setNote(r?.note ?? '');
    setPreview(d.cost);
  }, [d]);

  const kind = isNewBase ? 'base' : (d?.kind ?? 'dish');
  const items = stock.data?.items ?? [];
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const pickables: Pickable[] = useMemo(() => {
    const own = target.stock_item ?? '';
    const ownRecipe = d?.recipe?.id ?? target.recipe ?? '';
    const a: Pickable[] = items.filter((i) => i.id !== own).map((i) => ({ id: i.id, name: i.name, sub: unitName(i.count_unit) + (i.cost_minor > 0 ? '' : ' ?'), kind: 'stock' as const }));
    const b: Pickable[] = (subs.data?.base ?? []).filter((r) => r.recipe !== ownRecipe).map((r) => ({ id: r.recipe, name: r.name, sub: unitName(r.yield_unit), kind: 'recipe' as const }));
    return a.concat(b).sort((x, y) => x.name.localeCompare(y.name));
  }, [items, subs.data, target.stock_item, target.recipe, d]);

  // Live cost: the server's costing, a moment after the last keystroke.
  const body = JSON.stringify({ lines: (lines ?? []).map(strip), yieldQty, yieldUnit, cooking });
  useEffect(() => {
    if (lines === null) return;
    const h = setTimeout(() => {
      const p: Record<string, unknown> = { ...params, outlet, lines: (lines ?? []).filter((l) => l.qty > 0).map(strip) };
      if (isNewBase) p['name'] = name || 'Base';
      if (yieldQty !== null) p['yield_qty'] = yieldQty;
      if (yieldUnit !== '') p['yield_unit'] = yieldUnit;
      if (cooking !== null) p['cooking_yield_pct'] = cooking;
      op<{ cost: CostBlock }>('recipes.preview', p, { quiet: true })
        .then((r) => setPreview(r.cost))
        .catch(() => undefined);
    }, 220);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body]);

  const title = isNewBase ? t('stock.rec.new_base') : d === null ? t('stock.rec.title') : d.name || d.recipe?.name || t('stock.rec.title');
  if (!isNewBase && d === null)
    return (
      <Sheet open onClose={onClose} label={title} width={720}>
        <SheetHeader title={title} onClose={onClose} />
        {got.error !== null ? <LoadError message={got.error} onRetry={got.reload} /> : <Loading />}
      </Sheet>
    );
  const cur = d?.currency ?? stock.data?.currency ?? '';
  const status = d?.recipe?.status ?? null;
  const names = new Map((d?.allergen_names ?? []).map((a) => [a.code, allergenName(a.code, a.name)]));

  const set = (k: string, patch: Partial<Line>): void => setLines((ls) => (ls ?? []).map((l) => (l.k === k ? { ...l, ...patch } : l)));
  const addStock = (s: StockRow): void => setLines((ls) => [...(ls ?? []), { k: key(), stock_item: s.id, qty: 0, unit: s.count_unit === 'kg' ? 'g' : s.count_unit === 'l' ? 'ml' : s.count_unit }]);
  const addPick = (p: Pickable): void => {
    if (p.kind === 'stock') {
      const s = byId.get(p.id);
      if (s !== undefined) addStock(s);
    } else {
      const r = (subs.data?.base ?? []).find((x) => x.recipe === p.id);
      setLines((ls) => [...(ls ?? []), { k: key(), recipe: p.id, qty: 0, unit: r !== undefined && r.yield_unit === 'kg' ? 'g' : (r?.yield_unit ?? '') }]);
    }
  };

  const save = async (live: boolean | null): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const p: Record<string, unknown> = { ...params, outlet, lines: (lines ?? []).filter((l) => l.qty > 0).map(strip), note };
      if (isNewBase) p['name'] = name.trim();
      if (yieldQty !== null) p['yield_qty'] = yieldQty;
      if (yieldUnit !== '' && kind !== 'dish') p['yield_unit'] = yieldUnit;
      if (cooking !== null) p['cooking_yield_pct'] = cooking;
      if (live !== null) p['status'] = live ? 'live' : 'draft';
      if (status === 'live' && d?.recipe !== null && d?.recipe !== undefined) {
        delete p['item'];
        delete p['stock_item'];
        p['recipe'] = d.recipe.id;
        delete p['status'];
        delete p['outlet'];
        await op('recipes.change', p);
      } else await op('recipes.save', p);
      changed('recipes', 'stock_items');
      toast.success(t('stock.rec.saved'));
      onClose();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const askAgent = async (): Promise<void> => {
    if (target.item === undefined) return;
    setAsking(true);
    try {
      await op('recipes.ask', { item: target.item });
      changed('menu_items');
      got.reload();
      toast.success(t('stock.panel.asked'));
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setAsking(false);
    }
  };

  const c = preview;
  const lineCost = (i: number): CostBlock['lines'][number] | undefined => c?.lines.find((x) => x.index === i);
  const shown = (lines ?? []).filter((l) => l.qty > 0);
  const valid = (lines ?? []).length > 0 && (!isNewBase || name.trim() !== '') && (kind === 'dish' || (yieldQty ?? 0) > 0 || cooking !== null);

  return (
    <Sheet open onClose={onClose} label={title} width={760}>
      <SheetHeader
        title={
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            {isNewBase ? (
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('stock.rec.base_name')} aria-label={t('stock.rec.base_name')} className="h-8 max-w-[280px]" autoFocus maxLength={120} />
            ) : (
              <span className="ro-wrap">{title}</span>
            )}
            {status === 'draft' && <Tag tone="faint">{t('stock.rec.draft')}</Tag>}
            {d?.recipe?.agent_made === true && <AgentMark />}
          </span>
        }
        onClose={onClose}
        actions={
          kind === 'dish' && edit && target.item !== undefined && d?.recipe === null ? (
            <Button size="sm" icon={Sparkle} busy={asking} disabled={d?.ask?.open === true} onClick={() => void askAgent()}>
              {t('stock.rec.cost_this')}
            </Button>
          ) : undefined
        }
      />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-4">
          <CostStrip c={c} cur={cur} kind={kind} />
          {d?.ask !== null && d?.ask !== undefined && <AgentAskStatus ask={d.ask} reads={READS} collection="menu_items" />}
          <section className="ro-panel flex min-w-0 flex-col">
            <div className="hidden grid-cols-[minmax(0,1fr)_110px_96px_88px_30px] items-center gap-2 border-b border-[var(--ro-hair)] px-3 py-2 sm:grid">
              <span className="ro-label">{t('stock.rec.ingredient')}</span>
              <span className="ro-label text-end">{t('stock.rec.qty')}</span>
              <span className="ro-label">{t('stock.rec.unit')}</span>
              <span className="ro-label text-end">{t('stock.rec.cost')}</span>
              <span />
            </div>
            {(lines ?? []).map((l) => {
              const idx = shown.indexOf(l);
              const lc = idx >= 0 ? lineCost(idx) : undefined;
              const s = l.stock_item !== undefined ? byId.get(l.stock_item) : undefined;
              const sub = l.recipe !== undefined ? (subs.data?.base ?? []).find((r) => r.recipe === l.recipe) : undefined;
              const label = s?.name ?? sub?.name ?? l.name ?? lc?.name ?? '';
              const opts = s !== undefined ? choices(s) : sub !== undefined ? [sub.yield_unit, ...['g', 'kg', 'ml', 'l', 'each'].filter((u) => u !== sub.yield_unit)] : ['g', 'kg', 'ml', 'l', 'each', 'tsp', 'tbsp', 'cup'];
              const problem = lc !== undefined && !lc.known ? lc.problem : '';
              return (
                <div key={l.k} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 border-b border-[var(--ro-hair)] px-3 py-2 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_110px_96px_88px_30px]">
                  <div className="col-span-2 flex min-w-0 items-center gap-1.5 sm:col-span-1">
                    {problem !== '' && <AlertTriangle size={13} className="shrink-0 text-[var(--ro-warn)]" aria-label={t('stock.rec.problem.' + problem)} />}
                    <span className="ro-wrap min-w-0 text-[13px]">{label}</span>
                    {l.recipe !== undefined && <Tag tone="faint">{t('stock.rec.sub')}</Tag>}
                    {s !== undefined && s.kind === 'prep' && <Tag tone="faint">{t('stock.kind.prep')}</Tag>}
                    {problem !== '' && <span className="hidden text-[12px] text-[var(--ro-warn)] md:inline">{t('stock.rec.problem.' + problem)}</span>}
                  </div>
                  <DecimalInput value={l.qty > 0 ? l.qty : null} onChange={(v) => set(l.k, { qty: v ?? 0 })} label={t('stock.rec.qty_of', { name: label })} invalid={l.qty <= 0} />
                  <Select value={l.unit} onChange={(e) => set(l.k, { unit: e.target.value })} aria-label={t('stock.rec.unit_of', { name: label })} disabled={!edit}>
                    {(opts.includes(l.unit) ? opts : [l.unit, ...opts]).filter((u) => u !== '').map((u) => (
                      <option key={u} value={u}>
                        {unitName(u)}
                      </option>
                    ))}
                  </Select>
                  <span className={cn('ro-mono ro-num text-end text-[13px]', lc !== undefined && !lc.known && 'text-[var(--ro-muted)]')}>{lc !== undefined && lc.known ? <Money minor={lc.cost_minor} currency={cur} /> : lc !== undefined ? t('stock.rec.no_cost') : ''}</span>
                  {edit ? <IconButton icon={Trash2} size={28} label={t('stock.rec.remove', { name: label })} onClick={() => setLines((ls) => (ls ?? []).filter((x) => x.k !== l.k))} /> : <span />}
                </div>
              );
            })}
            {edit && (
              <div className="flex items-center gap-2 px-3 py-2.5">
                <Plus size={14} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
                <div className="min-w-0 flex-1">
                  <IngredientInput items={pickables} label={t('stock.rec.add_ingredient')} placeholder={t('stock.rec.add_ingredient')} autoFocus={d !== null && (d.recipe === null || d.recipe.lines.length === 0)} onPick={addPick} onName={(n) => setLines((ls) => [...(ls ?? []), { k: key(), name: n, qty: 0, unit: 'g' }])} onAdd={(n) => setAdding(n)} />
                </div>
              </div>
            )}
          </section>
          {c !== null && c.allergens.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="ro-label me-1">{t('stock.rec.allergens')}</span>
              {c.allergens.map((a) => (
                <Tag key={a} tone="warn">
                  {names.get(a) ?? a}
                </Tag>
              ))}
            </div>
          )}
          <Disclosure summary={kind === 'dish' ? tn('stock.rec.n_portions', yieldQty ?? 1) : yieldQty !== null ? qty(yieldQty) + ' ' + unitName(yieldUnit) : ''}>
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label={kind === 'dish' ? t('stock.rec.portions') : t('stock.rec.yield')} help={kind === 'dish' ? t('stock.help.portions') : t('stock.help.batch')}>
                  <DecimalInput value={yieldQty} onChange={setYieldQty} label={kind === 'dish' ? t('stock.rec.portions') : t('stock.rec.yield')} />
                </Field>
                {kind !== 'dish' && (
                  <Field label={t('stock.rec.yield_unit')}>
                    <Select value={yieldUnit} onChange={(e) => setYieldUnit(e.target.value)} aria-label={t('stock.rec.yield_unit')}>
                      {(kind === 'prep' && d?.count_unit !== undefined ? [d.count_unit, ...COUNT_UNITS.filter((x) => x !== d.count_unit)] : ['kg', 'g', 'l', 'ml', 'each', 'portion']).map((u) => (
                        <option key={u} value={u}>
                          {unitName(u)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                <Field label={t('stock.rec.cooking_yield')} unit="%" help={t('stock.help.cooking_yield')}>
                  <DecimalInput value={cooking} onChange={setCooking} label={t('stock.rec.cooking_yield')} placeholder="100" />
                </Field>
              </div>
              {(lines ?? []).length > 0 && (
                <Field label={t('stock.rec.prep_loss')} help={t('stock.help.prep_loss')}>
                  <div className="flex flex-col gap-1.5">
                    {(lines ?? []).map((l) => {
                      const s = l.stock_item !== undefined ? byId.get(l.stock_item) : undefined;
                      const label = s?.name ?? l.name ?? (subs.data?.base ?? []).find((r) => r.recipe === l.recipe)?.name ?? '';
                      return (
                        <div key={l.k} className="flex items-center gap-2">
                          <span className="ro-wrap min-w-0 flex-1 text-[13px]">{label}</span>
                          <DecimalInput value={l.yield_pct ?? null} onChange={(v) => set(l.k, { yield_pct: v ?? undefined })} label={t('stock.rec.yield_of', { name: label })} placeholder="100" className="w-24" />
                          <span className="w-4 text-[12px] text-[var(--ro-muted)]">%</span>
                        </div>
                      );
                    })}
                  </div>
                </Field>
              )}
              <Field label={t('stock.rec.method')}>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} aria-label={t('stock.rec.method')} maxLength={1000} minRows={2} />
              </Field>
            </div>
          </Disclosure>
          {error !== null && <Notice tone="bad">{error}</Notice>}
        </div>
      </div>
      {edit && (
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--ro-line)] px-4 py-3">
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          {status === 'draft' && (
            <Button busy={busy} disabled={!valid} onClick={() => void save(false)}>
              {t('stock.rec.save_draft')}
            </Button>
          )}
          <Button variant="primary" icon={Check} busy={busy} disabled={!valid} onClick={() => void save(status === 'live' ? null : true)}>
            {status === 'draft' ? t('stock.rec.put_live') : t('ui.save')}
          </Button>
        </footer>
      )}
      {adding !== null && (
        <QuickAdd
          name={adding}
          cur={cur}
          outlet={outlet}
          onClose={() => setAdding(null)}
          onDone={(s) => {
            setAdding(null);
            addStock(s);
            stock.reload();
          }}
        />
      )}
    </Sheet>
  );
}

function strip(l: Line): RecipeLine {
  const out: RecipeLine = { qty: l.qty, unit: l.unit };
  if (l.stock_item !== undefined) out.stock_item = l.stock_item;
  else if (l.recipe !== undefined) out.recipe = l.recipe;
  else out.name = l.name;
  if (l.yield_pct !== undefined && l.yield_pct > 0 && l.yield_pct < 100) out.yield_pct = l.yield_pct;
  if (l.note !== undefined && l.note !== '') out.note = l.note;
  return out;
}

/** The figures of a recipe as it is typed: plate cost, margin, food cost (a dish) or batch cost (prep, base). */
function CostStrip({ c, cur, kind }: { c: CostBlock | null; cur: string; kind: string }): React.JSX.Element {
  const cell = (label: string, value: React.ReactNode, tone?: string): React.JSX.Element => (
    <div className="min-w-0">
      <div className="ro-label truncate">{label}</div>
      <div className={cn('ro-mono ro-num mt-1 truncate text-[18px] leading-tight', tone)}>{value}</div>
    </div>
  );
  if (c === null) return <div className="ro-panel h-[68px]" />;
  return (
    <div className="ro-panel grid grid-cols-2 gap-x-5 gap-y-3 px-3.5 py-3 sm:grid-cols-4">
      {kind === 'dish' ? (
        <>
          {cell(t('stock.panel.cost'), c.per_portion_minor !== null ? <Money minor={c.per_portion_minor} currency={cur} /> : '')}
          {cell(t('stock.rec.price'), c.net_minor !== null ? <Money minor={c.net_minor} currency={cur} /> : '')}
          {cell(t('stock.panel.margin'), pct(c.margin_bp))}
          {cell(t('stock.panel.food_cost'), pct(c.food_cost_bp))}
        </>
      ) : (
        <>
          {cell(t('stock.rec.batch_cost'), <Money minor={c.total_minor} currency={cur} />)}
          {cell(t('stock.rec.makes'), qty(c.yield_qty) + ' ' + unitName(c.yield_unit))}
          {cell(t('stock.rec.per_unit', { unit: unitName(c.yield_unit) }), c.per_unit_minor !== null ? <Money minor={c.per_unit_minor} currency={cur} /> : '')}
          {cell(t('stock.rec.lines'), String(c.lines.length))}
        </>
      )}
      {!c.known && c.lines.length > 0 && <div className="col-span-full text-[12px] text-[var(--ro-warn)]">{tn('stock.rec.n_missing', c.missing.length)}</div>}
    </div>
  );
}

/** Add an ingredient to stock from the builder: name, count unit and an optional cost. */
function QuickAdd({ name, cur, outlet, onClose, onDone }: { name: string; cur: string; outlet: string; onClose: () => void; onDone: (s: StockRow) => void }): React.JSX.Element {
  const [n, setN] = useState(name);
  const [unit, setUnit] = useState('kg');
  const [cost, setCost] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const p: Record<string, unknown> = { name: n.trim(), count_unit: unit, outlet };
      if (cost !== null) p['cost'] = String(cost);
      const made = await op<{ id: string; name: string; count_unit: string; cost_minor: number; cost_e4: number }>('stock-edit.add', p);
      changed('stock_items');
      onDone({ id: made.id, name: made.name, count_unit: made.count_unit, cost_minor: made.cost_minor, cost_e4: made.cost_e4, kind: 'ingredient', category: '', units: [], density_g_per_ml: null, yield_pct: 100, storage: '', shelf: 0, allergens: [], active: true, agent_made: false, auto86: false, suppliers: 0, on_hand: {}, here: 0, value_minor: 0, par: null, reorder_at: null, below: false });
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
      title={t('stock.rec.add_title')}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={Plus} busy={busy} disabled={n.trim() === ''} onClick={() => void go()}>
            {t('stock.items.add')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('stock.f.name')}>
          <Input value={n} onChange={(e) => setN(e.target.value)} aria-label={t('stock.f.name')} maxLength={120} autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('stock.f.count_unit')} help={t('stock.help.count_unit')}>
            <Select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label={t('stock.f.count_unit')}>
              {COUNT_UNITS.map((u) => (
                <option key={u} value={u}>
                  {unitName(u)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('stock.f.cost_per', { unit: unitName(unit) })} unit={cur} optional>
            <DecimalInput value={cost} onChange={setCost} label={t('stock.f.cost_per', { unit: unitName(unit) })} />
          </Field>
        </div>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}
