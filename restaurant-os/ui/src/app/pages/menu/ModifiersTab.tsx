/**
 * Modifiers: the library of choice groups (Size, Add-ons, Set drink) and
 * their options, reused across items. A group is required when a choice
 * must be made; "More options" holds the kitchen name, the least choices,
 * the free choices, and per option its kitchen label, the item it stands
 * for in a set meal (the kitchen gets it at that item's station) and its
 * allergens.
 */
import { useEffect, useMemo, useState } from 'react';
import { Check, Layers, ListPlus, Plus, Settings2, Trash2, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Dialog, Disclosure, Empty, Field, IconButton, Input, MoneyInput, Panel, Picker, Row, Select, Tag, Toggle, confirmAsk } from '../../components/ui.tsx';
import { formatMoney } from '../../lib/money.ts';
import { errMessage, op } from '../../lib/api.ts';
import { t, tn } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import { changed } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import { Grip, SortableList } from '../../components/menu/Sortable.tsx';
import { MENU_READS } from './types.ts';
import type { Group, MenuState, Option } from './types.ts';

function rule(g: { min: number; max: number; free: number }): string {
  const parts = [g.min > 0 ? (g.max === 1 ? t('menu.rule.pick_one') : tn('menu.rule.required', g.min)) : g.max > 0 ? tn('menu.rule.up_to', g.max) : t('menu.rule.any')];
  if (g.free > 0) parts.push(t('menu.rule.free', { n: g.free }));
  return parts.join(' · ');
}

export function ModifiersTab({ state, edit, adding }: { state: MenuState; edit: boolean; adding: number }): React.JSX.Element {
  const [open, setOpen] = useState<Group | 'new' | null>(null);
  useEffect(() => {
    if (adding > 0) setOpen('new');
  }, [adding]);
  const optionsById = useMemo(() => new Map(state.options.map((o) => [o.id, o])), [state.options]);
  const cur = state.currency;

  const reorder = async (ids: string[]): Promise<void> => {
    try {
      await op('modifiers.reorder', { groups: ids });
      changed(...MENU_READS);
    } catch {
      /* the toast says why */
    }
  };

  return (
    <>
      <Panel index="01" label={t('menu.groups')} flush>
        {state.groups.length === 0 ? (
          <Empty icon={Layers} title={t('menu.no_groups')} action={edit ? <Button icon={ListPlus} onClick={() => setOpen('new')}>{t('menu.new_group')}</Button> : undefined} />
        ) : (
          <SortableList
            items={state.groups}
            keyOf={(g) => g.id}
            onReorder={reorder}
            disabled={!edit}
            label={t('menu.groups')}
            className="px-1.5 pb-1.5"
            render={(g, handle) => (
              <div className="flex min-h-12 items-center gap-1 rounded-[var(--ro-radius-sm)] pe-2 transition-colors hover:bg-[var(--ro-hover)]">
                {handle !== null ? <Grip handle={handle} /> : <span className="w-1.5" />}
                <button type="button" onClick={() => setOpen(g)} className="ro-focus ro-tap flex min-w-0 flex-1 flex-col gap-0.5 rounded-[var(--ro-radius-sm)] py-2 text-start sm:flex-row sm:items-center sm:gap-3">
                  <span className="flex min-w-0 items-center gap-2 sm:w-56 sm:shrink-0">
                    <span className="ro-wrap min-w-0 text-[13px] font-medium">{g.name}</span>
                    {g.min > 0 && <Tag>{t('menu.required')}</Tag>}
                  </span>
                  <span className="ro-wrap min-w-0 flex-1 text-[12px] text-[var(--ro-muted)]">
                    {g.options
                      .map((id) => optionsById.get(id))
                      .filter((o): o is Option => o !== undefined)
                      .map((o) => o.name + (o.delta_minor !== 0 ? ' ' + formatMoney(o.delta_minor, cur, { sign: true }) : ''))
                      .join(', ')}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-[12px] text-[var(--ro-muted)]">
                    <span>{rule(g)}</span>
                    <span className="ro-num">{tn('menu.used_by', g.used_by)}</span>
                  </span>
                </button>
              </div>
            )}
          />
        )}
      </Panel>
      {open !== null && <GroupDialog state={state} group={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}

interface OptForm {
  key: string;
  id: string;
  name: string;
  delta: number | null;
  kitchen_label: string;
  item: string;
  allergens: string[];
  default: boolean;
  more: boolean;
}

let seq = 0;
function blankOption(): OptForm {
  seq += 1;
  return { key: 'n' + seq, id: '', name: '', delta: 0, kitchen_label: '', item: '', allergens: [], default: false, more: false };
}

export function GroupDialog({ state, group, onClose, onMade }: { state: MenuState; group: Group | null; onClose: () => void; onMade?: ((id: string) => void) | undefined }): React.JSX.Element {
  const cur = state.currency;
  const exp = new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits ?? 2;
  const [name, setName] = useState(group?.name ?? '');
  const [kitchen, setKitchen] = useState(group?.kitchen_name ?? '');
  const [min, setMin] = useState(group?.min ?? 0);
  const [max, setMax] = useState(group?.max ?? 0);
  const [free, setFree] = useState(group?.free ?? 0);
  const [opts, setOpts] = useState<OptForm[]>(() =>
    group === null
      ? [blankOption(), blankOption()]
      : group.options
          .map((id) => state.options.find((o) => o.id === id))
          .filter((o): o is Option => o !== undefined)
          .map((o) => ({ key: o.id, id: o.id, name: o.name, delta: o.delta_minor, kitchen_label: o.kitchen_label, item: o.item, allergens: o.allergens, default: o.default, more: false })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const filled = opts.filter((o) => o.name.trim() !== '');
  const valid = name.trim() !== '' && filled.length > 0 && filled.every((o) => o.delta !== null) && (max === 0 || min <= max);
  const items = state.items.filter((x) => x.status !== 'archived');
  const setOpt = (key: string, patch: Partial<OptForm>): void => setOpts((list) => list.map((o) => (o.key === key ? { ...o, ...patch } : o)));
  const toMajor = (minor: number): string => {
    const s = String(Math.abs(minor)).padStart(exp + 1, '0');
    return (minor < 0 ? '-' : '') + (exp === 0 ? s : `${s.slice(0, -exp)}.${s.slice(-exp)}`);
  };

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const options = filled.map((o) => ({ ...(o.id !== '' ? { id: o.id } : {}), name: o.name.trim(), price: toMajor(o.delta ?? 0), kitchen_label: o.kitchen_label.trim(), item: o.item, allergens: o.allergens, default: o.default }));
    const fields = { name: name.trim(), kitchen_name: kitchen.trim(), min, max, free, options, outlet: state.outlet.id };
    try {
      if (group === null) {
        const r = await op<{ id: string }>('modifiers.add-group', fields, { quiet: true });
        onMade?.(r.id);
      } else await op('modifiers.update-group', { group: group.id, ...fields }, { quiet: true });
      changed(...MENU_READS);
      toast.success(t('ui.saved'));
      onClose();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (): Promise<void> => {
    if (group === null) return;
    if (!(await confirmAsk(group.used_by > 0 ? tn('menu.group.delete_used_q', group.used_by, { name: group.name }) : t('menu.group.delete_q', { name: group.name }), t('menu.delete')))) return;
    try {
      await op('modifiers.delete-group', { group: group.id });
      changed(...MENU_READS);
      onClose();
    } catch {
      /* the toast says why */
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={group === null ? t('menu.new_group') : group.name}
      width={640}
      footer={
        <>
          {group !== null && (
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} className="me-auto">
              {t('menu.delete')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={group === null ? Plus : Check} busy={busy} disabled={!valid} onClick={() => void save()}>
            {group === null ? t('menu.new_group') : t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_160px]">
          <Field label={t('menu.field.name')}>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus={group === null} placeholder={t('menu.group.name_example')} aria-label={t('menu.field.name')} maxLength={80} />
          </Field>
          <Field label={t('menu.field.most')}>
            <Select value={String(max)} onChange={(e) => setMax(Number(e.target.value))} aria-label={t('menu.field.most')}>
              <option value="0">{t('menu.rule.any')}</option>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="ro-panel px-3">
          <Row label={t('menu.field.required')} help={t('menu.help.required')}>
            <Toggle checked={min > 0} onChange={(v) => setMin(v ? Math.max(1, max > 0 ? Math.min(1, max) : 1) : 0)} label={t('menu.field.required')} />
          </Row>
        </div>

        <Field label={t('menu.field.options')}>
          <div className="flex flex-col gap-1.5">
            {opts.map((o, i) => (
              <div key={o.key} className="rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-1.5">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <Input value={o.name} onChange={(e) => setOpt(o.key, { name: e.target.value })} placeholder={i === 0 ? t('menu.option.example') : t('menu.option.name')} aria-label={t('menu.option.name')} className="min-w-[10rem] flex-1" maxLength={80} />
                  <MoneyInput value={o.delta} onChange={(v) => setOpt(o.key, { delta: v })} currency={cur} label={t('menu.option.price')} className="w-36 shrink-0 max-sm:flex-1" />
                  <IconButton icon={Settings2} size={28} label={t('menu.option.more', { name: o.name || t('menu.option.name') })} active={o.more} onClick={() => setOpt(o.key, { more: !o.more })} />
                  <IconButton icon={X} size={28} label={t('menu.option.remove', { name: o.name || t('menu.option.name') })} onClick={() => setOpts((list) => list.filter((x) => x.key !== o.key))} />
                </div>
                {o.more && (
                  <div className="ro-fade grid grid-cols-1 gap-3 px-1 pb-1 pt-3 sm:grid-cols-2">
                    <Field label={t('menu.option.kitchen_label')}>
                      <Input value={o.kitchen_label} onChange={(e) => setOpt(o.key, { kitchen_label: e.target.value })} placeholder={o.name} aria-label={t('menu.option.kitchen_label')} maxLength={80} />
                    </Field>
                    <Field label={t('menu.option.item')} help={t('menu.help.set_part')}>
                      <Picker value={o.item} onChange={(v) => setOpt(o.key, { item: v })} items={items.map((x) => ({ value: x.id, label: x.name, sub: state.categories.find((c) => c.id === x.category)?.name }))} label={t('menu.option.item')} placeholder={t('menu.none')} clearable />
                    </Field>
                    <Field label={t('menu.field.allergens')} className="sm:col-span-2">
                      <div className="flex flex-wrap gap-1.5">
                        {state.allergens.map((a) => {
                          const on = o.allergens.includes(a.code);
                          return (
                            <button key={a.code} type="button" aria-pressed={on} onClick={() => setOpt(o.key, { allergens: on ? o.allergens.filter((x) => x !== a.code) : [...o.allergens, a.code] })} className={cn('ro-focus ro-tap h-7 rounded-full border px-2.5 text-[12px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                              {allergenName(a.code, a.name)}
                            </button>
                          );
                        })}
                      </div>
                    </Field>
                  </div>
                )}
              </div>
            ))}
            <Button icon={Plus} variant="ghost" onClick={() => setOpts((list) => [...list, blankOption()])} className="self-start">
              {t('menu.option.add')}
            </Button>
          </div>
        </Field>

        <Disclosure>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t('menu.field.kitchen_name')}>
              <Input value={kitchen} onChange={(e) => setKitchen(e.target.value)} placeholder={name} aria-label={t('menu.field.kitchen_name')} maxLength={80} />
            </Field>
            <Field label={t('menu.field.least')}>
              <Select value={String(min)} onChange={(e) => setMin(Number(e.target.value))} aria-label={t('menu.field.least')}>
                {Array.from({ length: 11 }, (_, i) => i).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('menu.field.free')} help={t('menu.help.free')}>
              <Select value={String(free)} onChange={(e) => setFree(Number(e.target.value))} aria-label={t('menu.field.free')}>
                {Array.from({ length: 11 }, (_, i) => i).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Disclosure>
        {max > 0 && min > max && <span className="text-[12px] text-[var(--ro-bad)]">{t('menu.group.min_over_max')}</span>}
        {error !== null && (
          <span className="text-[12px] text-[var(--ro-bad)]" role="alert">
            {error}
          </span>
        )}
      </div>
    </Dialog>
  );
}
