/**
 * The menu grid: the category strip, search, and item tiles (name, price,
 * 86 state; a photo only when the item has one). A tap adds the item to the
 * check at once; an item with a required choice opens its modifiers first.
 */
import { useEffect, useMemo, useState } from 'react';
import { Star, UtensilsCrossed } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Dialog, Empty, SearchInput, Tag, toast } from '../ui.tsx';
import { ItemTile } from '../menu/ItemTile.tsx';
import { fmtDateTime } from '../../lib/format.ts';
import { formatMoney } from '../../lib/money.ts';
import { t } from '../../lib/i18n.ts';
import { priceOf, useRegister } from './useRegister.tsx';
import type { PendingMod } from './useRegister.tsx';
import type { MenuItem, ModifierGroup, ModifierOption } from './types.ts';

const FAV = '__fav';

/** The modifiers of an item: one choice per group with a maximum of one, several otherwise. */
export function ModifierDialog({ item, groups, options, currency, mode, initial, ok, onClose, onDone }: { item: MenuItem | null; groups: ModifierGroup[]; options: ModifierOption[]; currency: string; mode: string; initial?: PendingMod[] | undefined; ok: string; onClose: () => void; onDone: (mods: PendingMod[]) => void }): React.JSX.Element | null {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (item === null) return;
    const start = new Set<string>((initial ?? []).map((m) => m.option));
    if (initial === undefined) for (const o of options) if (o.default === true && (item.groups ?? []).includes(o.group)) start.add(o.id);
    setPicked(start);
    // Only a new item resets the picks (the parent passes a fresh `initial` on every render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);
  if (item === null) return null;
  const mine = (item.groups ?? []).map((id) => groups.find((g) => g.id === id)).filter((g): g is ModifierGroup => g !== undefined);
  const countIn = (g: ModifierGroup): number => options.filter((o) => o.group === g.id && picked.has(o.id)).length;
  const missing = mine.filter((g) => countIn(g) < g.min);
  const toggle = (g: ModifierGroup, o: ModifierOption): void => {
    const next = new Set(picked);
    if (next.has(o.id)) next.delete(o.id);
    else {
      if (g.max === 1) for (const x of options) if (x.group === g.id) next.delete(x.id);
      else if (g.max > 0 && countIn(g) >= g.max) return;
      next.add(o.id);
    }
    setPicked(next);
  };
  const mods = (): PendingMod[] => options.filter((o) => picked.has(o.id)).map((o) => ({ group: o.group, option: o.id, name: o.name, delta_minor: o.delta_minor }));
  const unit = priceOf(item, mode) + mods().reduce((s, m) => s + m.delta_minor, 0);
  return (
    <Dialog
      open
      onClose={onClose}
      title={item.name}
      width={560}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" disabled={missing.length > 0} onClick={() => onDone(mods())}>
            {ok} · {formatMoney(unit, currency)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {mine.map((g) => (
          <fieldset key={g.id} className="min-w-0">
            <legend className="mb-2 flex w-full items-center gap-2">
              <span className="ro-label flex-1">{g.name}</span>
              {g.min > 0 && <Tag tone={countIn(g) < g.min ? 'warn' : 'faint'}>{g.min === 1 && g.max === 1 ? t('register.pick_one') : t('register.pick_min', { n: g.min })}</Tag>}
              {g.max > 1 && <Tag tone="faint">{t('register.pick_max', { n: g.max })}</Tag>}
            </legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {options
                .filter((o) => o.group === g.id)
                .map((o) => {
                  const on = picked.has(o.id);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role={g.max === 1 ? 'radio' : 'checkbox'}
                      aria-checked={on}
                      onClick={() => toggle(g, o)}
                      className={cn('ro-focus ro-tap ro-press flex min-h-12 min-w-0 flex-col items-start justify-center rounded-[var(--ro-radius-sm)] border px-3 py-1.5 text-start transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]')}
                    >
                      <span className="ro-wrap text-[14px] font-medium leading-5">{o.name}</span>
                      {o.delta_minor !== 0 && <span className={cn('ro-mono text-[12px]', on ? 'opacity-80' : 'text-[var(--ro-muted)]')}>+{formatMoney(o.delta_minor, currency)}</span>}
                    </button>
                  );
                })}
            </div>
          </fieldset>
        ))}
      </div>
    </Dialog>
  );
}

export function MenuPanel(): React.JSX.Element {
  const r = useRegister();
  const { st, currency, check, ui } = r;
  const menu = st.menu;
  const favs = menu.items.filter((i) => i.favourite === true);
  const cats = useMemo(() => [...menu.categories].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)), [menu.categories]);
  const [cat, setCat] = useState<string>(() => (favs.length > 0 ? FAV : (cats[0]?.id ?? '')));
  const [q, setQ] = useState('');
  const [modal, setModal] = useState<MenuItem | null>(null);
  const out = useMemo(() => new Map(menu.eighty_six.filter((e) => e.item !== '' && e.item !== undefined).map((e) => [e.item, e.until ?? ''])), [menu.eighty_six]);
  const mode = check?.mode ?? (ui.mode === 'tabs' ? 'tab' : ui.away ? 'takeaway' : 'counter');

  useEffect(() => {
    if (cat !== FAV && !cats.some((c) => c.id === cat) && cats[0] !== undefined) setCat(cats[0].id);
  }, [cats, cat]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle !== '') return menu.items.filter((i) => i.name.toLowerCase().includes(needle));
    if (cat === FAV) return favs;
    return menu.items.filter((i) => i.category === cat);
  }, [menu.items, q, cat, favs]);

  const tap = (item: MenuItem): void => {
    if (out.has(item.id)) {
      const until = out.get(item.id) ?? '';
      toast.info(until !== '' ? t('register.eighty_six_until', { name: item.name, when: fmtDateTime(until) }) : t('register.eighty_six', { name: item.name }));
      return;
    }
    const required = item.required === true || (item.groups ?? []).some((gid) => (menu.groups.find((g) => g.id === gid)?.min ?? 0) > 0);
    if (required) setModal(item);
    else r.addItem(item, []);
  };

  if (menu.items.length === 0)
    return (
      <div className="flex h-full items-center justify-center">
        <Empty icon={UtensilsCrossed} title={t('register.no_menu')} />
      </div>
    );

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label={t('register.menu')}>
      <div className="flex shrink-0 flex-col gap-2 border-b border-[var(--ro-hair)] px-3 py-2">
        <SearchInput value={q} onChange={setQ} label={t('register.search_menu')} placeholder={t('register.search_menu')} />
        {q === '' && (
          <div className="ro-strip -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="tablist" aria-label={t('register.categories')}>
            {favs.length > 0 && (
              <button type="button" role="tab" aria-selected={cat === FAV} onClick={() => setCat(FAV)} className={cn('ro-focus ro-tap inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[var(--ro-radius-sm)] border px-3 text-[14px] font-medium transition-colors', cat === FAV ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
                <Star size={14} aria-hidden />
                {t('register.favourites')}
              </button>
            )}
            {cats.map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} onClick={() => setCat(c.id)} className={cn('ro-focus ro-tap inline-flex h-10 shrink-0 items-center rounded-[var(--ro-radius-sm)] border px-3 text-[14px] font-medium transition-colors', cat === c.id ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
                {c.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto p-3">
        {shown.length === 0 ? (
          <Empty icon={UtensilsCrossed} title={t('register.no_items_here')} />
        ) : (
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))' }}>
            {shown.map((item) => {
              const gone = out.has(item.id);
              const level = mode === 'takeaway' || mode === 'delivery' || mode === 'online';
              return (
                <ItemTile
                  key={item.id}
                  currency={currency}
                  onClick={() => tap(item)}
                  item={{
                    id: item.id,
                    name: item.name,
                    price_minor: priceOf(item, mode),
                    photo: item.photo,
                    required: item.required === true,
                    base_minor: level ? undefined : item.base_minor,
                    eighty_six: gone ? { until: out.get(item.id) ?? '' } : null,
                  }}
                />
              );
            })}
          </div>
        )}
      </div>
      <ModifierDialog
        item={modal}
        groups={menu.groups}
        options={menu.options}
        currency={currency}
        mode={mode}
        ok={t('register.add')}
        onClose={() => setModal(null)}
        onDone={(mods) => {
          if (modal !== null) r.addItem(modal, mods);
          setModal(null);
        }}
      />
    </section>
  );
}
