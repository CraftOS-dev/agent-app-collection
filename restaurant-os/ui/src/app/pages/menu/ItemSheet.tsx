/**
 * The item editor (a sheet at the end edge). The photo leads (a wide stage:
 * tap or drop an image to set it, its category's icon while there is none),
 * then what every item needs: name, price, category, on sale and favourite,
 * and its choices (modifier groups); the register tile, as staff will see
 * it, folds under its own heading.
 * "More options" holds the kitchen name, online description, prices per
 * level, tax class, station, course, prep minutes, PLU, barcode, channels,
 * outlets, allergens and diets. Saving sends only what changed.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Archive, Check, Copy, ImagePlus, MoreHorizontal, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Disclosure, Field, IconButton, Input, LoadError, Loading, Menu, MenuItem, MoneyInput, Notice, Picker, Row, Select, Sheet, SheetHeader, Tag, Textarea, Toggle, confirmAsk } from '../../components/ui.tsx';
import { errMessage, op, opForm } from '../../lib/api.ts';
import { ago } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { ItemTile } from '../../components/menu/ItemTile.tsx';
import { categoryIcon } from '../../components/menu/icons.tsx';
import { shrinkPhoto, useItemPhoto } from '../../components/menu/photo.ts';
import { AgentDot } from './ItemsTab.tsx';
import { RecipeCostPanel } from '../../components/stock/RecipeCostPanel.tsx';
import { CHANNELS, MENU_READS } from './types.ts';
import type { Channel, ItemFull, Level, MenuState } from './types.ts';

interface Form {
  name: string;
  category: string;
  price: number | null;
  live: boolean;
  favourite: boolean;
  groups: string[];
  kitchen_name: string;
  description: string;
  levels: Partial<Record<Level, number | undefined>>;
  tax_class: string;
  station: string;
  course: string;
  prep_min: string;
  plu: string;
  barcode: string;
  channels: Channel[];
  outlets: string[];
  outlet_prices: Record<string, number | null>;
  allergens: string[];
  diets: string[];
}

function formOf(it: ItemFull | null, state: MenuState, category: string): Form {
  const food = state.tax_classes.find((c) => c.code === 'food')?.id ?? '';
  const op0: Record<string, number | null> = {};
  for (const o of state.outlets) op0[o.id] = it?.outlet_prices[o.id]?.default ?? null;
  return {
    name: it?.name ?? '',
    category: it?.category ?? (category !== '' ? category : (state.categories[0]?.id ?? '')),
    price: it?.prices.default ?? null,
    live: it === null ? true : it.status === 'live',
    favourite: it?.favourite ?? false,
    groups: it?.modifier_groups ?? [],
    kitchen_name: it?.kitchen_name ?? '',
    description: it?.description ?? '',
    levels: { takeaway: it?.prices.takeaway, delivery: it?.prices.delivery, online: it?.prices.online },
    tax_class: it?.tax_class ?? food,
    station: it?.at_outlet.station_own ?? '',
    course: it?.course ?? '',
    prep_min: it !== null && it.prep_min > 0 ? String(it.prep_min) : '',
    plu: it?.plu ?? '',
    barcode: it?.barcode ?? '',
    channels: it?.channels ?? [],
    outlets: it?.outlets ?? [],
    outlet_prices: op0,
    allergens: it?.allergens ?? [],
    diets: it?.diets ?? [],
  };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Major-unit text of minor units (the ops take major units). */
function major(minor: number | null | undefined, exp: number): string | null {
  if (minor === null || minor === undefined) return null;
  const s = String(Math.abs(minor)).padStart(exp + 1, '0');
  return (minor < 0 ? '-' : '') + (exp === 0 ? s : `${s.slice(0, -exp)}.${s.slice(-exp)}`);
}

function expOf(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

function Chips({ value, onChange, options, label, allWhenEmpty }: { value: string[]; onChange: (v: string[]) => void; options: { value: string; label: string }[]; label: string; allWhenEmpty?: boolean | undefined }): React.JSX.Element {
  const all = allWhenEmpty === true && value.length === 0;
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = all || value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => {
              const cur = all ? options.map((x) => x.value) : value;
              const next = on ? cur.filter((x) => x !== o.value) : [...cur, o.value];
              onChange(allWhenEmpty === true && next.length === options.length ? [] : next);
            }}
            className={cn('ro-focus ro-tap h-7 rounded-full border px-2.5 text-[12px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function ItemSheet({ id, state, edit, category, onClose, onOpen }: { id: string; state: MenuState; edit: boolean; category: string; onClose: () => void; onOpen: (id: string) => void }): React.JSX.Element {
  const isNew = id === 'new';
  const outlet = state.outlet.id;
  const full = useOp<ItemFull>('items.get', { item: id, outlet }, ['menu_items', 'item_outlets', 'eighty_six', 'modifier_groups', 'modifier_options'], { skip: isNew });
  const item = isNew ? null : full.data;
  const [form, setForm] = useState<Form | null>(isNew ? formOf(null, state, category) : null);
  const base = useRef<Form | null>(isNew ? formOf(null, state, category) : null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoGone, setPhotoGone] = useState(false);
  const [localUrl, setLocalUrl] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [newCat, setNewCat] = useState(state.categories.length === 0);
  const [priceTouched, setPriceTouched] = useState(!isNew);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const storedUrl = useItemPhoto(item?.id ?? '', photoGone ? '' : item?.photo);

  useEffect(() => {
    if (item !== null && base.current === null) {
      const f = formOf(item, state, category);
      base.current = f;
      setForm(f);
    }
  }, [item]);
  useEffect(() => () => (localUrl !== undefined ? URL.revokeObjectURL(localUrl) : undefined), [localUrl]);

  const cur = state.currency;
  const exp = useMemo(() => expOf(cur), [cur]);
  const groupsById = useMemo(() => new Map(state.groups.map((g) => [g.id, g])), [state.groups]);
  const optionsById = useMemo(() => new Map(state.options.map((o) => [o.id, o])), [state.options]);
  const set = <K extends keyof Form>(k: K, v: Form[K]): void => setForm((f) => (f === null ? f : { ...f, [k]: v }));

  if (!isNew && full.error !== null && item === null)
    return (
      <Sheet open onClose={onClose} label={t('menu.item')} width={560}>
        <SheetHeader title={t('menu.item')} onClose={onClose} />
        <LoadError message={full.error} onRetry={full.reload} />
      </Sheet>
    );
  if (form === null || base.current === null)
    return (
      <Sheet open onClose={onClose} label={t('menu.item')} width={560}>
        <SheetHeader title={t('menu.item')} onClose={onClose} />
        <Loading />
      </Sheet>
    );

  const b = base.current;
  const dirtyFields = (Object.keys(form) as (keyof Form)[]).filter((k) => !same(form[k], b[k]));
  const dirty = dirtyFields.length > 0 || photoFile !== null || photoGone;
  const valid = form.name.trim() !== '' && form.category.trim() !== '' && (!form.live || form.price !== null);
  const required = form.groups.some((g) => (groupsById.get(g)?.min ?? 0) > 0);
  const archived = item?.status === 'archived';
  const multi = state.outlets.length > 1;

  const params = (): Record<string, unknown> => {
    const p: Record<string, unknown> = {};
    const want = (k: keyof Form): boolean => isNew || dirtyFields.includes(k);
    if (want('name')) p['name'] = form.name.trim();
    if (want('category')) p['category'] = form.category.trim();
    if (want('price') || want('levels')) {
      const prices: Record<string, string | null> = { default: major(form.price, exp) };
      for (const l of ['takeaway', 'delivery', 'online'] as Level[]) prices[l] = major(form.levels[l] ?? null, exp);
      if (isNew) for (const k of Object.keys(prices)) if (prices[k] === null) delete prices[k];
      p['prices'] = prices;
    }
    if (want('favourite') && (!isNew || form.favourite)) p['favourite'] = form.favourite;
    if (want('groups') && (!isNew || form.groups.length > 0)) p['modifier_groups'] = form.groups;
    if (want('kitchen_name') && (!isNew || form.kitchen_name !== '')) p['kitchen_name'] = form.kitchen_name.trim();
    if (want('description') && (!isNew || form.description !== '')) p['description'] = form.description.trim();
    if (want('tax_class') && form.tax_class !== '') p['tax_class'] = state.tax_classes.find((c) => c.id === form.tax_class)?.code ?? '';
    if (want('station') && (!isNew || form.station !== '')) p['station'] = form.station;
    if (want('course') && (!isNew || form.course !== '')) p['course'] = form.course;
    if (want('prep_min') && (!isNew || form.prep_min !== '')) p['prep_min'] = form.prep_min === '' ? 0 : Number(form.prep_min);
    if (want('plu') && (!isNew || form.plu !== '')) p['plu'] = form.plu.trim();
    if (want('barcode') && (!isNew || form.barcode !== '')) p['barcode'] = form.barcode.trim();
    if (want('channels') && (!isNew || form.channels.length > 0)) p['channels'] = form.channels;
    if (want('outlets') && (!isNew || form.outlets.length > 0)) p['outlets'] = form.outlets;
    if (want('outlet_prices') && multi) {
      const m: Record<string, { default: string } | null> = {};
      for (const o of state.outlets) {
        if (same(form.outlet_prices[o.id], b.outlet_prices[o.id]) && !isNew) continue;
        const v = form.outlet_prices[o.id] ?? null;
        if (isNew && v === null) continue;
        m[o.id] = v === null ? null : { default: major(v, expOf(o.currency)) ?? '0' };
      }
      if (Object.keys(m).length > 0) p['outlet_prices'] = m;
    }
    if (want('allergens') && (!isNew || form.allergens.length > 0)) p['allergens'] = form.allergens;
    if (want('diets') && (!isNew || form.diets.length > 0)) p['diets'] = form.diets;
    return p;
  };

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      let itemId = id;
      if (isNew) {
        const r = await op<{ id: string }>('items.add', { ...params(), outlet, status: form.live ? 'live' : 'draft' }, { quiet: true });
        itemId = r.id;
      } else {
        const p = params();
        if (Object.keys(p).length > 0) await op('items.update', { item: id, outlet, ...p }, { quiet: true });
        if (form.live !== b.live && !archived) await op(form.live ? 'items.publish' : 'items.unpublish', { item: id }, { quiet: true });
      }
      if (photoFile !== null) await opForm('items.set-photo', { item: itemId }, { photo: photoFile }, { quiet: true });
      else if (photoGone && !isNew) await op('items.set-photo', { item: itemId, remove: true }, { quiet: true });
      changed(...MENU_READS);
      toast.success(isNew ? t('menu.item_added', { name: form.name.trim() }) : t('ui.saved'));
      onClose();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const run = async (name: 'items.archive' | 'items.restore' | 'items.delete' | 'items.duplicate', ask?: string): Promise<void> => {
    if (item === null) return;
    if (ask !== undefined && !(await confirmAsk(ask, name === 'items.delete' ? t('menu.delete') : t('menu.archive')))) return;
    try {
      const r = await op<{ id?: string }>(name, name === 'items.duplicate' ? { item: item.id, name: t('menu.copy_of', { name: item.name }) } : { item: item.id });
      changed(...MENU_READS);
      if (name === 'items.duplicate' && r.id !== undefined) onOpen(r.id);
      else if (name !== 'items.restore') onClose();
    } catch {
      /* the toast says why */
    }
  };

  const choosePhoto = async (f: File): Promise<void> => {
    const small = await shrinkPhoto(f);
    if (localUrl !== undefined) URL.revokeObjectURL(localUrl);
    setLocalUrl(URL.createObjectURL(small));
    setPhotoFile(small);
    setPhotoGone(false);
  };
  const shownUrl = localUrl ?? (photoGone ? undefined : storedUrl);
  const groupRule = (gid: string): string => {
    const g = groupsById.get(gid);
    if (g === undefined) return '';
    return g.min > 0 ? (g.max === 1 ? t('menu.rule.pick_one') : tn('menu.rule.required', g.min)) : g.max > 0 ? tn('menu.rule.up_to', g.max) : t('menu.rule.any');
  };
  const catOf = state.categories.find((c) => c.id === form.category);
  const stationName = (sid: string): string => state.stations.find((s) => s.id === sid)?.name ?? '';
  const catStation = catOf?.station_here !== undefined && catOf.station_here !== '' ? catOf.station_here : state.default_station;
  const courseName = (code: string): string => state.courses.find((c) => c.code === code)?.name ?? code;

  return (
    <Sheet open onClose={onClose} label={isNew ? t('menu.new_item') : form.name} width={580}>
      <SheetHeader
        title={isNew ? t('menu.new_item') : b.name}
        onClose={onClose}
        actions={
          !isNew && edit && item !== null ? (
            <Menu icon={MoreHorizontal} label={t('ui.more')} width={220}>
              {(close) => (
                <>
                  <MenuItem icon={Copy} onClick={() => (close(), void run('items.duplicate'))}>
                    {t('menu.duplicate')}
                  </MenuItem>
                  {archived ? (
                    <MenuItem icon={RotateCcw} onClick={() => (close(), void run('items.restore'))}>
                      {t('menu.restore')}
                    </MenuItem>
                  ) : (
                    <MenuItem icon={Archive} onClick={() => (close(), void run('items.archive', t('menu.archive_q', { name: item.name })))}>
                      {t('menu.archive')}
                    </MenuItem>
                  )}
                  {item.published_at === '' && (
                    <MenuItem icon={Trash2} danger onClick={() => (close(), void run('items.delete', t('menu.delete_q', { name: item.name })))}>
                      {t('menu.delete')}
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
          {item !== null && (item.agent_made || archived || item.at_outlet.eighty_six !== null) && (
            <div className="flex flex-wrap items-center gap-2">
              {item.agent_made && (
                <span className="flex items-center gap-1.5 text-[12px] text-[var(--ro-ink-2)]">
                  <AgentDot />
                  {t('menu.agent_made')}
                </span>
              )}
              {item.import !== '' && (
                <button type="button" className="ro-link ro-focus text-[12px] text-[var(--ro-ink-2)]" onClick={() => navigate('/menu/imports/' + item.import)}>
                  {t('menu.from_file')}
                </button>
              )}
              {archived && <Tag tone="faint">{t('menu.status.archived')}</Tag>}
              {item.at_outlet.eighty_six !== null && <Tag tone="bad">{t('menu.tile.off')}</Tag>}
            </div>
          )}

          {/* The photo leads: the dish as guests and staff will see it; a tap or a drop sets it. */}
          <PhotoStage
            url={shownUrl}
            icon={categoryIcon(catOf?.icon)}
            edit={edit}
            onPick={() => fileInput.current?.click()}
            onDrop={(f) => void choosePhoto(f)}
            onRemove={() => {
              if (localUrl !== undefined) URL.revokeObjectURL(localUrl);
              setLocalUrl(undefined);
              setPhotoFile(null);
              setPhotoGone(item?.photo !== undefined && item.photo !== '');
            }}
          />
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f !== undefined) void choosePhoto(f);
            }}
          />

          <div className="flex flex-col gap-3">
            <Field label={t('menu.field.name')}>
              <Input value={form.name} disabled={!edit} onChange={(e) => set('name', e.target.value)} autoFocus={isNew} aria-label={t('menu.field.name')} maxLength={120} />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('menu.field.price')} error={form.live && form.price === null && priceTouched ? t('menu.need_price') : null}>
                <span className="contents" onBlur={() => setPriceTouched(true)}>
                  <MoneyInput value={form.price} onChange={(v) => set('price', v)} currency={cur} label={t('menu.field.price')} />
                </span>
              </Field>
              <Field label={t('menu.field.category')}>
                {newCat ? (
                  <span className="flex min-w-0 items-center gap-1">
                    <Input value={form.category} onChange={(e) => set('category', e.target.value)} placeholder={t('menu.new_category_name')} aria-label={t('menu.field.category')} maxLength={80} />
                    {state.categories.length > 0 && <IconButton icon={X} size={28} label={t('ui.cancel')} onClick={() => (setNewCat(false), set('category', b.category))} />}
                  </span>
                ) : (
                  <Picker
                    value={form.category}
                    onChange={(v) => set('category', v)}
                    disabled={!edit}
                    items={state.categories.map((c) => ({ value: c.id, label: c.name }))}
                    label={t('menu.field.category')}
                    footer={edit ? (close) => <Button size="sm" variant="ghost" icon={Plus} onClick={() => (close(), setNewCat(true), set('category', ''))}>{t('menu.add_category')}</Button> : undefined}
                  />
                )}
              </Field>
            </div>
          </div>

          <div className="ro-panel divide-y divide-[var(--ro-hair)] px-3">
            <Row label={t('menu.field.on_sale')}>
              <Toggle checked={form.live} onChange={(v) => set('live', v)} label={t('menu.field.on_sale')} disabled={!edit || archived} />
            </Row>
            <Row label={t('menu.field.favourite')} help={t('menu.help.favourite')}>
              <Toggle checked={form.favourite} onChange={(v) => set('favourite', v)} label={t('menu.field.favourite')} disabled={!edit} />
            </Row>
          </div>

          <Field label={t('menu.field.choices')}>
            <div className="flex flex-col gap-1.5">
              {form.groups.map((gid, i) => {
                const g = groupsById.get(gid);
                if (g === undefined) return null;
                const opts = g.options.map((o) => optionsById.get(o)?.name ?? '').filter((x) => x !== '');
                return (
                  <div key={gid} className="flex min-h-10 items-center gap-2 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-2.5 py-1.5">
                    <span className="min-w-0 flex-1">
                      <span className="ro-wrap block text-[13px] font-medium">{g.name}</span>
                      <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{[groupRule(gid), opts.join(', ')].filter((x) => x !== '').join(' · ')}</span>
                    </span>
                    {edit && (
                      <IconButton
                        icon={X}
                        size={26}
                        label={t('menu.remove_group', { name: g.name })}
                        onClick={() => set(
                          'groups',
                          form.groups.filter((_, j) => j !== i),
                        )}
                      />
                    )}
                  </div>
                );
              })}
              {edit && state.groups.some((g) => !form.groups.includes(g.id)) && (
                <Picker value="" onChange={(v) => v !== '' && set('groups', [...form.groups, v])} items={state.groups.filter((g) => !form.groups.includes(g.id)).map((g) => ({ value: g.id, label: g.name, sub: groupRule(g.id) }))} label={t('menu.add_group')} placeholder={t('menu.add_group')} />
              )}
              {state.groups.length === 0 && <span className="text-[12px] text-[var(--ro-muted)]">{t('menu.no_groups_yet')}</span>}
            </div>
          </Field>

          <Disclosure label={t('menu.tile_preview')}>
            <div className="w-[160px]">
              <ItemTile item={{ id: item?.id ?? 'new', name: form.name.trim() === '' ? t('menu.new_item') : form.name, price_minor: form.price, eighty_six: item?.at_outlet.eighty_six ?? null, required }} currency={cur} photoUrl={shownUrl ?? ''} photos={shownUrl !== undefined} />
            </div>
          </Disclosure>
          <Disclosure summary={[form.kitchen_name, stationName(form.station), form.allergens.length > 0 ? tn('menu.n_allergens', form.allergens.length) : ''].filter((x) => x !== '').join(' · ')}>
            <div className="flex flex-col gap-4">
              <RecipeCostPanel item={item?.id ?? 'new'} outlet={outlet} edit={edit} manual={form.allergens} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label={t('menu.field.kitchen_name')} help={t('menu.help.kitchen_name')}>
                  <Input value={form.kitchen_name} disabled={!edit} onChange={(e) => set('kitchen_name', e.target.value)} placeholder={form.name} aria-label={t('menu.field.kitchen_name')} maxLength={60} />
                </Field>
                <Field label={t('menu.field.tax_class')}>
                  <Select value={form.tax_class} disabled={!edit} onChange={(e) => set('tax_class', e.target.value)} aria-label={t('menu.field.tax_class')}>
                    {state.tax_classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field label={t('menu.field.description')}>
                <Textarea value={form.description} disabled={!edit} onChange={(e) => set('description', e.target.value)} aria-label={t('menu.field.description')} maxLength={1000} minRows={2} />
              </Field>
              <Field label={t('menu.field.level_prices')} help={t('menu.help.levels')}>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(['takeaway', 'delivery', 'online'] as Level[]).map((l) => (
                    <div key={l} className="flex min-w-0 flex-col gap-1">
                      <span className="text-[12px] text-[var(--ro-muted)]">{t('menu.level.' + l)}</span>
                      <MoneyInput value={form.levels[l] ?? null} onChange={(v) => set('levels', { ...form.levels, [l]: v ?? undefined })} currency={cur} label={t('menu.level.' + l)} />
                    </div>
                  ))}
                </div>
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label={t('menu.field.station')}>
                  <Select value={form.station} disabled={!edit} onChange={(e) => set('station', e.target.value)} aria-label={t('menu.field.station')}>
                    <option value="">{t('menu.category_default', { name: stationName(catStation) || t('menu.none') })}</option>
                    {state.stations
                      .filter((s) => s.active || s.id === form.station)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </Select>
                </Field>
                <Field label={t('menu.field.course')}>
                  <Select value={form.course} disabled={!edit} onChange={(e) => set('course', e.target.value)} aria-label={t('menu.field.course')}>
                    <option value="">{t('menu.category_default', { name: catOf?.course ? courseName(catOf.course) : t('menu.none') })}</option>
                    {state.courses.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label={t('menu.field.prep_min')} unit={t('menu.unit.min')} help={t('menu.help.prep_min')}>
                  <Input value={form.prep_min} disabled={!edit} inputMode="numeric" onChange={(e) => set('prep_min', e.target.value.replace(/[^\d]/g, '').slice(0, 3))} aria-label={t('menu.field.prep_min')} className="ro-mono" />
                </Field>
                <Field label={t('menu.field.plu')}>
                  <Input value={form.plu} disabled={!edit} onChange={(e) => set('plu', e.target.value)} aria-label={t('menu.field.plu')} className="ro-mono" maxLength={30} />
                </Field>
                <Field label={t('menu.field.barcode')}>
                  <Input value={form.barcode} disabled={!edit} onChange={(e) => set('barcode', e.target.value)} aria-label={t('menu.field.barcode')} className="ro-mono" maxLength={60} />
                </Field>
              </div>
              <Field label={t('menu.field.channels')}>
                <Chips value={form.channels} onChange={(v) => set('channels', v as Channel[])} allWhenEmpty options={CHANNELS.map((c) => ({ value: c, label: t('menu.channel.' + c) }))} label={t('menu.field.channels')} />
              </Field>
              {multi && (
                <Field label={t('menu.field.outlets')}>
                  <div className="flex flex-col gap-1.5">
                    {state.outlets.map((o) => {
                      const sold = form.outlets.length === 0 || form.outlets.includes(o.id);
                      return (
                        <div key={o.id} className="flex flex-wrap items-center gap-2">
                          <Toggle
                            checked={sold}
                            label={t('menu.sold_at', { name: o.name })}
                            disabled={!edit}
                            onChange={(v) => {
                              const curList = form.outlets.length === 0 ? state.outlets.map((x) => x.id) : form.outlets;
                              const next = v ? [...curList, o.id] : curList.filter((x) => x !== o.id);
                              set('outlets', next.length === state.outlets.length ? [] : next);
                            }}
                          />
                          <span className="ro-wrap min-w-0 flex-1 text-[13px]">{o.name}</span>
                          <MoneyInput value={form.outlet_prices[o.id] ?? null} onChange={(v) => set('outlet_prices', { ...form.outlet_prices, [o.id]: v })} currency={o.currency} label={t('menu.price_at', { name: o.name })} placeholder={o.currency === cur ? (major(form.price, exp) ?? '') : ''} className="w-40" />
                        </div>
                      );
                    })}
                  </div>
                </Field>
              )}
              <Field label={t('menu.field.allergens')}>
                <Chips value={form.allergens} onChange={(v) => set('allergens', v)} options={state.allergens.map((a) => ({ value: a.code, label: allergenName(a.code, a.name) }))} label={t('menu.field.allergens')} />
              </Field>
              <Field label={t('menu.field.diets')}>
                <Chips value={form.diets} onChange={(v) => set('diets', v)} options={state.diets.map((d) => ({ value: d.code, label: t('menu.diet.' + d.code) }))} label={t('menu.field.diets')} />
              </Field>
            </div>
          </Disclosure>

          {item !== null && item.history.length > 0 && (
            <Disclosure label={t('menu.history')}>
              <ul className="flex flex-col">
                {item.history.map((h, i) => (
                  <li key={i} className="flex items-baseline gap-2 border-t border-[var(--ro-hair)] py-1.5 text-[12px] first:border-t-0">
                    {h.actor_kind === 'agent' && <AgentDot />}
                    <span className="ro-wrap min-w-0 flex-1 text-[var(--ro-ink-2)]">{h.summary}</span>
                    <span className="shrink-0 text-[var(--ro-muted)]">{ago(h.at)}</span>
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
          <Button variant="primary" icon={isNew ? Plus : Check} busy={busy} disabled={!valid || (!isNew && !dirty)} onClick={() => void save()}>
            {isNew ? t('menu.add_item') : t('ui.save')}
          </Button>
        </footer>
      )}
    </Sheet>
  );
}

/** The item's photo across the sheet: the picture with Change and Remove on it, or a dashed stage with its category's icon, Add photo, and room to drop an image. */
function PhotoStage({ url, icon: Icon, edit, onPick, onDrop, onRemove }: { url: string | undefined; icon: LucideIcon; edit: boolean; onPick: () => void; onDrop: (f: File) => void; onRemove: () => void }): React.JSX.Element {
  const [over, setOver] = useState(false);
  const drop = edit
    ? {
        onDragOver: (e: React.DragEvent) => {
          e.preventDefault();
          setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop: (e: React.DragEvent) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files[0];
          if (f !== undefined && ['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) onDrop(f);
        },
      }
    : {};
  if (url !== undefined)
    return (
      <div {...drop} className={cn('relative h-[220px] w-full overflow-hidden rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-sunk)]', over && 'ring-2 ring-[var(--ro-rh)]')}>
        <img src={url} alt="" className="size-full object-cover" draggable={false} />
        {edit && (
          <div className="absolute bottom-2.5 end-2.5 flex items-center gap-1.5">
            <Button size="sm" icon={ImagePlus} onClick={onPick} className="shadow-[var(--ro-shadow)]">
              {t('menu.photo.change')}
            </Button>
            <Button size="sm" icon={X} onClick={onRemove} className="shadow-[var(--ro-shadow)]">
              {t('menu.photo.remove')}
            </Button>
          </div>
        )}
      </div>
    );
  return (
    <div {...drop} className={cn('flex h-[180px] w-full flex-col items-center justify-center gap-2.5 rounded-[var(--ro-radius)] border border-dashed bg-[var(--ro-sunk)] transition-colors', over ? 'border-[var(--ro-rh)] bg-[var(--ro-rh-soft)]' : 'border-[var(--ro-line-2)]')}>
      <Icon size={30} strokeWidth={1.5} aria-hidden className="text-[var(--ro-faint)]" />
      {edit && (
        <>
          <Button size="sm" icon={ImagePlus} onClick={onPick}>
            {t('menu.photo.add')}
          </Button>
          <span className="text-[12px] text-[var(--ro-muted)]">{t('menu.photo.drop')}</span>
        </>
      )}
    </div>
  );
}
