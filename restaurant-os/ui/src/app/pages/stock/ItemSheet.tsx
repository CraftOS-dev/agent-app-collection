/**
 * One stock item (a sheet). The surface: name, count unit, cost per count
 * unit, category, storage, and par with the reorder point at this outlet;
 * on hand and value on top, the cost history as a chart. More options: the
 * kind, other units ("1 case = 12 each", "750 ml = 1 bottle"), density, the
 * yield on receipt, allergens, auto-86 and notes. Below: its suppliers with
 * pack prices, the recipes that use it, the last moves, and an adjustment.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Check, MoreHorizontal, Plus, RotateCcw, Scale, Star, Trash2 } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Dialog, Disclosure, Field, IconButton, Input, LoadError, Loading, Menu, MenuItem, Money, MoneyInput, Notice, Panel, Picker, Row, Select, Sheet, SheetHeader, Tag, Textarea, Toggle, confirmAsk, majorParam } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { ago, fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { formatMoney } from '../../lib/money.ts';
import { TrendLine } from '../../components/stock/charts.tsx';
import { AgentMark, DecimalInput, qty, qtyUnit, unitName } from '../../components/stock/bits.tsx';
import { COUNT_UNITS } from '../../components/stock/units.ts';
import type { ItemFullAnswer, StockSettings, Supplier } from '../../components/stock/types.ts';

interface UnitRow {
  name: string;
  a: number | null;
  b: number | null;
}

interface Form {
  name: string;
  count_unit: string;
  cost: number | null;
  category: string;
  storage: string;
  par: number | null;
  reorder_at: number | null;
  kind: string;
  units: UnitRow[];
  density: number | null;
  yield_pct: number | null;
  allergens: string[];
  auto86: boolean;
  notes: string;
}

const KINDS = ['ingredient', 'prep', 'packaging', 'drink', 'other'];

function unitRows(units: { name: string; to_count: number }[]): UnitRow[] {
  return units.map((u) => (u.to_count >= 0.1 ? { name: u.name, a: 1, b: Math.round(u.to_count * 1e6) / 1e6 } : { name: u.name, a: Math.round((1 / u.to_count) * 1e4) / 1e4, b: 1 }));
}

function formOf(it: ItemFullAnswer | null): Form {
  return {
    name: it?.name ?? '',
    count_unit: it?.count_unit ?? 'kg',
    cost: it !== null && it.cost_e4 > 0 ? Number(it.cost_text) : null,
    category: it?.category ?? '',
    storage: it?.storage ?? '',
    par: it?.par ?? null,
    reorder_at: it?.reorder_at ?? null,
    kind: it?.kind ?? 'ingredient',
    units: unitRows(it?.units ?? []),
    density: it?.density_g_per_ml ?? null,
    yield_pct: it !== null && it.yield_pct !== 100 ? it.yield_pct : null,
    allergens: it?.allergens ?? [],
    auto86: it?.auto86 ?? false,
    notes: it?.notes ?? '',
  };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export function ItemSheet({ id, outlet, edit, categories, storages, onClose, onOpen }: { id: string; outlet: string; edit: boolean; categories: string[]; storages: string[]; onClose: () => void; onOpen: (id: string) => void }): React.JSX.Element {
  const isNew = id === 'new';
  const full = useOp<ItemFullAnswer>('stock.item', { item: id, outlet }, ['stock_items', 'stock_levels', 'stock_moves', 'supplier_items', 'price_history', 'recipes'], { skip: isNew });
  const allergens = useOp<{ allergens: { code: string; name: string }[] }>('allergens.list', { outlet }, [], {});
  const it = isNew ? null : full.data;
  const [form, setForm] = useState<Form | null>(isNew ? formOf(null) : null);
  const base = useRef<Form | null>(isNew ? formOf(null) : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [linking, setLinking] = useState(false);
  useEffect(() => {
    if (it !== null && base.current === null) {
      const f = formOf(it);
      base.current = f;
      setForm(f);
    }
  }, [it]);
  const set = <K extends keyof Form>(k: K, v: Form[K]): void => setForm((f) => (f === null ? f : { ...f, [k]: v }));
  const title = isNew ? t('stock.items.new') : (it?.name ?? t('stock.items.item'));
  if (form === null || base.current === null)
    return (
      <Sheet open onClose={onClose} label={title} width={640}>
        <SheetHeader title={title} onClose={onClose} />
        {full.error !== null ? <LoadError message={full.error} onRetry={full.reload} /> : <Loading />}
      </Sheet>
    );
  const b = base.current;
  const dirty = (Object.keys(form) as (keyof Form)[]).filter((k) => !same(form[k], b[k]));
  const cur = it?.currency ?? '';
  const valid = form.name.trim() !== '' && form.count_unit.trim() !== '' && form.units.every((u) => u.name.trim() !== '' && (u.a ?? 0) > 0 && (u.b ?? 0) > 0);

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const p: Record<string, unknown> = { outlet };
      const want = (k: keyof Form): boolean => isNew || dirty.includes(k);
      if (want('name')) p['name'] = form.name.trim();
      if (want('count_unit')) p['count_unit'] = form.count_unit.trim();
      if (want('cost') && form.cost !== null) p['cost'] = String(form.cost);
      if (want('category') && (form.category !== '' || !isNew)) p['category'] = form.category.trim();
      if (want('storage') && (form.storage !== '' || !isNew)) p['storage'] = form.storage.trim();
      if ((want('par') || want('reorder_at')) && (form.par !== null || form.reorder_at !== null)) {
        if (form.par !== null) p['par'] = form.par;
        if (form.reorder_at !== null) p['reorder_at'] = form.reorder_at;
      } else if (!isNew && (dirty.includes('par') || dirty.includes('reorder_at'))) p['clear_par'] = true;
      if (want('kind')) p['kind'] = form.kind;
      if (want('units') && (form.units.length > 0 || !isNew)) p['units'] = form.units.map((u) => ({ name: u.name.trim(), to_count: (u.b ?? 1) / (u.a ?? 1) }));
      if (want('density') && form.density !== null) p['density'] = form.density;
      if (want('yield_pct') && (form.yield_pct !== null || !isNew)) p['yield_pct'] = form.yield_pct ?? 100;
      if (want('allergens') && (form.allergens.length > 0 || !isNew)) p['allergens'] = form.allergens;
      if (want('auto86') && (form.auto86 || !isNew)) p['auto86'] = form.auto86;
      if (want('notes') && (form.notes !== '' || !isNew)) p['notes'] = form.notes;
      if (isNew) {
        const made = await op<{ id: string; proposed?: boolean }>('stock-edit.add', p);
        changed('stock_items');
        toast.success(t('stock.items.added'));
        if (made.proposed === true) onClose();
        else onOpen(made.id);
      } else {
        await op('stock-edit.update', { ...p, item: id });
        changed('stock_items');
        toast.success(t('stock.items.saved'));
        base.current = form;
        setForm({ ...form });
      }
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const archive = async (on: boolean): Promise<void> => {
    if (!on && !(await confirmAsk(t('stock.items.archive_q', { name: form.name }), t('stock.items.archive')))) return;
    try {
      await op(on ? 'stock-edit.restore' : 'stock-edit.archive', { item: id });
      changed('stock_items');
      onClose();
    } catch (err) {
      toast.error(errMessage(err));
    }
  };

  return (
    <Sheet open onClose={onClose} label={title} width={640}>
      <SheetHeader
        title={
          <span className="flex min-w-0 items-center gap-2">
            <span className="ro-wrap">{title}</span>
            {it?.agent_made === true && <AgentMark />}
            {it !== null && !it.active && <Tag tone="faint">{t('stock.items.archived')}</Tag>}
          </span>
        }
        onClose={onClose}
        actions={
          !isNew && edit && it !== null ? (
            <Menu icon={MoreHorizontal} label={t('ui.more')} width={220}>
              {(close) => (
                <>
                  <MenuItem icon={Scale} onClick={() => (close(), setAdjusting(true))}>
                    {t('stock.adj.title')}
                  </MenuItem>
                  {it.active ? (
                    <MenuItem icon={Archive} onClick={() => (close(), void archive(false))}>
                      {t('stock.items.archive')}
                    </MenuItem>
                  ) : (
                    <MenuItem icon={RotateCcw} onClick={() => (close(), void archive(true))}>
                      {t('stock.items.restore')}
                    </MenuItem>
                  )}
                </>
              )}
            </Menu>
          ) : undefined
        }
      />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-4">
          {it !== null && (
            <div className="ro-panel grid grid-cols-2 gap-x-5 gap-y-3 px-3.5 py-3 sm:grid-cols-4">
              <Fig label={t('stock.items.on_hand')} value={qtyUnit(it.here, it.count_unit)} tone={it.below ? 'warn' : undefined} />
              <Fig label={t('stock.items.cost_per', { unit: unitName(it.count_unit) })} value={it.cost_e4 > 0 ? <Money minor={it.cost_minor} currency={cur} /> : t('stock.items.no_cost')} />
              <Fig label={t('stock.items.value')} value={<Money minor={it.value_minor} currency={cur} />} />
              <Fig label={t('stock.items.reorder_at')} value={it.reorder_at !== null ? qtyUnit(it.reorder_at, it.count_unit) : ''} />
              <Fig label={t('stock.items.fill_to')} value={it.par !== null ? qtyUnit(it.par, it.count_unit) : ''} />
            </div>
          )}
          {it !== null && it.reorder !== null && <Notice tone="warn">{it.reorder.why}</Notice>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('stock.f.name')} className="sm:col-span-2">
              <Input value={form.name} disabled={!edit} onChange={(e) => set('name', e.target.value)} autoFocus={isNew} aria-label={t('stock.f.name')} maxLength={120} />
            </Field>
            <Field label={t('stock.f.count_unit')} help={t('stock.help.count_unit')}>
              <Input value={form.count_unit} disabled={!edit} list="ro-count-units" onChange={(e) => set('count_unit', e.target.value)} aria-label={t('stock.f.count_unit')} maxLength={30} />
              <datalist id="ro-count-units">
                {COUNT_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </Field>
            <Field label={t('stock.f.cost_per', { unit: unitName(form.count_unit) })} unit={cur} help={t('stock.help.cost')}>
              <DecimalInput value={form.cost} onChange={(v) => set('cost', v)} label={t('stock.f.cost_per', { unit: unitName(form.count_unit) })} />
            </Field>
            <Field label={t('stock.f.category')}>
              <Input value={form.category} disabled={!edit} list="ro-stock-cats" onChange={(e) => set('category', e.target.value)} aria-label={t('stock.f.category')} maxLength={60} />
              <datalist id="ro-stock-cats">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label={t('stock.f.storage')}>
              <Input value={form.storage} disabled={!edit} list="ro-stock-stores" onChange={(e) => set('storage', e.target.value)} aria-label={t('stock.f.storage')} maxLength={60} />
              <datalist id="ro-stock-stores">
                {storages.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label={t('stock.f.reorder_at')} unit={unitName(form.count_unit)} help={t('stock.help.reorder_at')}>
              <DecimalInput value={form.reorder_at} onChange={(v) => set('reorder_at', v)} label={t('stock.f.reorder_at')} />
            </Field>
            <Field label={t('stock.f.par')} unit={unitName(form.count_unit)} help={t('stock.help.par')}>
              <DecimalInput value={form.par} onChange={(v) => set('par', v)} label={t('stock.f.par')} />
            </Field>
          </div>
          <Disclosure summary={[t('stock.kind.' + form.kind), form.units.map((u) => u.name).join(', '), form.yield_pct !== null ? t('stock.f.yield_short', { pct: qty(form.yield_pct) }) : ''].filter((x) => x !== '').join(' · ')}>
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label={t('stock.f.kind')}>
                  <Select value={form.kind} disabled={!edit} onChange={(e) => set('kind', e.target.value)} aria-label={t('stock.f.kind')}>
                    {KINDS.map((k) => (
                      <option key={k} value={k}>
                        {t('stock.kind.' + k)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('stock.f.yield')} unit="%" help={t('stock.help.yield')}>
                  <DecimalInput value={form.yield_pct} onChange={(v) => set('yield_pct', v)} label={t('stock.f.yield')} placeholder="100" />
                </Field>
                <Field label={t('stock.f.density')} unit="g/ml" help={t('stock.help.density')}>
                  <DecimalInput value={form.density} onChange={(v) => set('density', v)} label={t('stock.f.density')} />
                </Field>
              </div>
              <Field label={t('stock.f.units')} help={t('stock.help.units')}>
                <div className="flex flex-col gap-1.5">
                  {form.units.map((u, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-1.5">
                      <DecimalInput value={u.a} onChange={(v) => set('units', form.units.map((x, j) => (j === i ? { ...x, a: v } : x)))} label={t('stock.f.unit_qty')} className="w-20" />
                      <Input value={u.name} onChange={(e) => set('units', form.units.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} aria-label={t('stock.f.unit_name')} className="w-28" maxLength={30} placeholder={t('stock.f.unit_name')} />
                      <span className="text-[13px] text-[var(--ro-muted)]">=</span>
                      <DecimalInput value={u.b} onChange={(v) => set('units', form.units.map((x, j) => (j === i ? { ...x, b: v } : x)))} label={t('stock.f.unit_count')} className="w-24" />
                      <span className="text-[13px]">{unitName(form.count_unit)}</span>
                      {edit && <IconButton icon={Trash2} size={28} label={t('stock.f.unit_remove')} onClick={() => set('units', form.units.filter((_, j) => j !== i))} />}
                    </div>
                  ))}
                  {edit && (
                    <Button size="sm" variant="ghost" icon={Plus} className="self-start" onClick={() => set('units', [...form.units, { name: '', a: 1, b: null }])}>
                      {t('stock.f.unit_add')}
                    </Button>
                  )}
                </div>
              </Field>
              <Field label={t('stock.f.allergens')}>
                <div role="group" aria-label={t('stock.f.allergens')} className="flex flex-wrap gap-1.5">
                  {(allergens.data?.allergens ?? []).map((a) => {
                    const on = form.allergens.includes(a.code);
                    return (
                      <button key={a.code} type="button" aria-pressed={on} disabled={!edit} onClick={() => set('allergens', on ? form.allergens.filter((x) => x !== a.code) : [...form.allergens, a.code])} className={cn('ro-focus ro-tap h-7 rounded-full border px-2.5 text-[12px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                        {allergenName(a.code, a.name)}
                      </button>
                    );
                  })}
                </div>
              </Field>
              <div className="ro-panel px-3">
                <Row label={t('stock.f.auto86')} help={t('stock.help.auto86')}>
                  <Toggle checked={form.auto86} onChange={(v) => set('auto86', v)} label={t('stock.f.auto86')} disabled={!edit} />
                </Row>
              </div>
              <Field label={t('stock.f.notes')}>
                <Textarea value={form.notes} disabled={!edit} onChange={(e) => set('notes', e.target.value)} aria-label={t('stock.f.notes')} maxLength={500} minRows={2} />
              </Field>
            </div>
          </Disclosure>
          {it !== null && (
            <Panel label={t('stock.items.suppliers')} flush aside={edit ? <Button size="sm" icon={Plus} onClick={() => setLinking(true)}>{t('stock.items.link_supplier')}</Button> : undefined}>
              {it.suppliers.length === 0 ? (
                <p className="px-3.5 pb-3 text-[13px] text-[var(--ro-muted)]">{t('stock.items.no_suppliers')}</p>
              ) : (
                <ul>
                  {it.suppliers.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--ro-hair)] px-3.5 py-2">
                      {s.preferred ? <Star size={13} aria-label={t('stock.items.preferred')} className="shrink-0 fill-current text-[var(--ro-ink-2)]" /> : <span className="w-[13px]" />}
                      <button type="button" onClick={() => navigate('/stock/suppliers', { supplier: s.supplier })} className="ro-focus ro-link min-w-0 flex-1 text-start text-[13px]">
                        {s.supplier_name}
                      </button>
                      <span className="text-[13px]">{t('stock.items.price_per', { price: formatMoney(s.price_minor, cur), pack: s.pack || qtyUnit(s.pack_to_count, it.count_unit) })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          {it !== null && it.cost_history.length > 0 && (
            <Panel label={t('stock.items.cost_history')}>
              <TrendLine points={it.cost_history.map((h) => ({ x: fmtDay(h.at.slice(0, 10), { year: 'never' }), y: h.unit_cost_minor }))} format={(v) => formatCost(v, cur)} label={t('stock.items.cost_per', { unit: unitName(it.count_unit) })} tipTitle={(i) => fmtDay((it.cost_history[i]?.at ?? '').slice(0, 10))} height={150} area={false} step />
            </Panel>
          )}
          {it !== null && it.used_in.length > 0 && (
            <Panel label={t('stock.items.used_in')} flush>
              <ul>
                {it.used_in.map((r) => (
                  <li key={r.recipe}>
                    <button type="button" onClick={() => navigate('/stock/recipes', r.item !== '' ? { item: r.item } : r.stock_item !== '' ? { prep: r.stock_item } : { recipe: r.recipe })} className="ro-focus flex min-h-9 w-full items-center gap-2 border-t border-[var(--ro-hair)] px-3.5 py-1.5 text-start text-[13px] transition-colors hover:bg-[var(--ro-hover)]">
                      <span className="ro-wrap min-w-0 flex-1">{r.name}</span>
                      <span className="text-[12px] text-[var(--ro-muted)]">{t('stock.rec.kind.' + r.kind)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {it !== null && it.moves.length > 0 && (
            <Disclosure label={t('stock.items.moves')}>
              <ul className="flex flex-col">
                {it.moves.map((m) => (
                  <li key={m.id} className="flex items-baseline gap-2 border-t border-[var(--ro-hair)] py-1.5 text-[12px] first:border-t-0">
                    <span className="min-w-0 flex-1 text-[var(--ro-ink-2)]">{m.reverses !== '' ? t('stock.moves.reversal') : t('stock.move.' + m.kind)}</span>
                    <span className="ro-mono ro-num">{(m.qty > 0 ? '+' : '') + qtyUnit(m.qty, m.count_unit)}</span>
                    <span className="w-20 shrink-0 text-end text-[var(--ro-muted)]">{ago(m.at)}</span>
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
          {error !== null && <Notice tone="bad">{error}</Notice>}
        </div>
      </div>
      {edit && (
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--ro-line)] px-4 py-3">
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={isNew ? Plus : Check} busy={busy} disabled={!valid || (!isNew && dirty.length === 0)} onClick={() => void save()}>
            {isNew ? t('stock.items.add') : t('ui.save')}
          </Button>
        </footer>
      )}
      {adjusting && it !== null && <AdjustDialog item={it} outlet={outlet} onClose={() => setAdjusting(false)} />}
      {linking && it !== null && <LinkDialog item={it} cur={cur} onClose={() => setLinking(false)} />}
    </Sheet>
  );
}

function formatCost(minor: number, cur: string): string {
  return formatMoney(Math.round(minor), cur);
}

function Fig({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'warn' | undefined }): React.JSX.Element {
  return (
    <div className="min-w-0">
      <div className="ro-label truncate">{label}</div>
      <div className={cn('ro-mono ro-num mt-1 truncate text-[15px]', tone === 'warn' && 'text-[var(--ro-warn)]')}>{value}</div>
    </div>
  );
}

function AdjustDialog({ item, outlet, onClose }: { item: ItemFullAnswer; outlet: string; onClose: () => void }): React.JSX.Element {
  const [dir, setDir] = useState<'add' | 'take'>('add');
  const [amount, setAmount] = useState<number | null>(null);
  const [unit, setUnit] = useState(item.count_unit);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await op('stock-edit.adjust', { item: item.id, outlet, qty: (dir === 'add' ? 1 : -1) * (amount ?? 0), unit, reason: reason.trim() });
      changed('stock_levels', 'stock_moves');
      toast.success(t('stock.adj.done'));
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
      title={t('stock.adj.title')}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={(amount ?? 0) <= 0 || reason.trim() === ''} onClick={() => void go()}>
            {t('stock.adj.go')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-[auto_1fr_auto] items-end gap-2">
          <Select value={dir} onChange={(e) => setDir(e.target.value as 'add' | 'take')} aria-label={t('stock.adj.dir')}>
            <option value="add">{t('stock.adj.add')}</option>
            <option value="take">{t('stock.adj.take')}</option>
          </Select>
          <DecimalInput value={amount} onChange={setAmount} label={t('stock.rec.qty')} autoFocus />
          <Select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label={t('stock.rec.unit')}>
            {item.unit_choices.map((u) => (
              <option key={u} value={u}>
                {unitName(u)}
              </option>
            ))}
          </Select>
        </div>
        <Field label={t('stock.adj.reason')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} aria-label={t('stock.adj.reason')} maxLength={200} />
        </Field>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

function LinkDialog({ item, cur, onClose }: { item: ItemFullAnswer; cur: string; onClose: () => void }): React.JSX.Element {
  const sups = useOp<{ suppliers: Supplier[] }>('suppliers.list', {}, ['suppliers'], {});
  const settings = useOp<StockSettings>('stock.settings', {}, [], {});
  const [supplier, setSupplier] = useState('');
  const [pack, setPack] = useState('');
  const [packQty, setPackQty] = useState<number | null>(1);
  const [price, setPrice] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const items = useMemo(() => (sups.data?.suppliers ?? []).map((s) => ({ value: s.id, label: s.name })), [sups.data]);
  const go = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const p: Record<string, unknown> = { supplier, item: item.id, pack: pack.trim(), pack_qty: packQty ?? 1 };
      const major = majorParam(price, cur);
      if (major !== undefined) p['price'] = major;
      await op('suppliers.item-save', p);
      changed('supplier_items');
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
      title={t('stock.items.link_supplier')}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={Plus} busy={busy} disabled={supplier === ''} onClick={() => void go()}>
            {t('stock.items.link')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('stock.sup.supplier')}>
          <Picker value={supplier} onChange={(v) => setSupplier(v)} items={items} label={t('stock.sup.supplier')} placeholder={t('stock.sup.pick')} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label={t('stock.sup.pack')}>
            <Input value={pack} onChange={(e) => setPack(e.target.value)} aria-label={t('stock.sup.pack')} placeholder={t('stock.sup.pack_eg')} maxLength={60} />
          </Field>
          <Field label={t('stock.sup.pack_qty')} unit={unitName(item.count_unit)}>
            <DecimalInput value={packQty} onChange={setPackQty} label={t('stock.sup.pack_qty')} />
          </Field>
          <Field label={t('stock.sup.price')}>
            <MoneyInput value={price} onChange={setPrice} currency={cur || settings.data?.currency || 'USD'} label={t('stock.sup.price')} />
          </Field>
        </div>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}
