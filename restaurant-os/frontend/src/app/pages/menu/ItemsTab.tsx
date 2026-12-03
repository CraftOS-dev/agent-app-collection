/**
 * Items: the categories on the start side (drag the grip to reorder; a
 * strip of chips on a phone) and the items of the chosen one, as a dense
 * list (drag to reorder within a category) or as register tiles.
 */
import { useMemo, useState } from 'react';
import { BookOpen, LayoutGrid, List, Pencil, Plus, Sparkle, Upload } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Empty, IconButton, Money, Notice, Panel, SearchInput, Segmented, Tag } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { categoryIcon } from '../../components/menu/icons.tsx';
import { ItemThumb } from '../../components/menu/ItemThumb.tsx';
import { ItemTile } from '../../components/menu/ItemTile.tsx';
import { Grip, SortableList } from '../../components/menu/Sortable.tsx';
import { backWords } from '../../components/menu/EightySixBoard.tsx';
import { CategoryDialog } from './CategoryDialog.tsx';
import { MENU_READS } from './types.ts';
import type { Category, ItemRow, MenuState } from './types.ts';

type Show = 'current' | 'live' | 'draft' | 'archived';

export function ItemsTab({ state, category, edit, onOpen, onImport }: { state: MenuState; category: string; edit: boolean; onOpen: (id: string) => void; onImport: () => void }): React.JSX.Element {
  const [view, setViewState] = useState<'list' | 'tiles'>(() => {
    try {
      return localStorage.getItem('ro.menu.view') === 'tiles' ? 'tiles' : 'list';
    } catch {
      return 'list';
    }
  });
  const setView = (v: 'list' | 'tiles'): void => {
    setViewState(v);
    try {
      localStorage.setItem('ro.menu.view', v);
    } catch {
      /* a convenience only */
    }
  };
  const [q, setQ] = useState('');
  const [show, setShow] = useState<Show>('current');
  const [catEdit, setCatEdit] = useState<Category | 'new' | null>(null);
  const cur = state.outlet.currency;
  const groupsById = useMemo(() => new Map(state.groups.map((g) => [g.id, g])), [state.groups]);
  const term = q.trim().toLowerCase();
  const chosen = state.categories.find((c) => c.id === category) ?? null;

  const items = useMemo(
    () =>
      state.items
        .filter((x) => (show === 'current' ? x.status !== 'archived' : x.status === show))
        .filter((x) => chosen === null || x.category === chosen.id)
        .filter((x) => term === '' || x.name.toLowerCase().includes(term) || x.plu.toLowerCase().includes(term) || x.kitchen_name.toLowerCase().includes(term)),
    [state.items, show, chosen, term],
  );
  const catOrder = useMemo(() => new Map(state.categories.map((c, i) => [c.id, i])), [state.categories]);
  // An item without a photo shows its category's icon on a placeholder (tiles and list rows).
  const iconOf = (x: ItemRow): LucideIcon => categoryIcon(state.categories.find((c) => c.id === x.category)?.icon);
  const sorted = useMemo(() => items.slice().sort((a, b) => (catOrder.get(a.category) ?? 0) - (catOrder.get(b.category) ?? 0) || a.sort - b.sort || a.name.localeCompare(b.name)), [items, catOrder]);
  const canSort = edit && chosen !== null && term === '' && show === 'current';
  const working = state.imports.filter((x) => x.status === 'waiting' || x.status === 'working');
  const agentDrafts = state.items.filter((x) => x.status === 'draft' && x.agent_made).length;
  const pick = (id: string): void => setQuery({ category: id === '' ? null : id });

  const reorderCats = async (ids: string[]): Promise<void> => {
    try {
      await op('categories.reorder', { categories: ids });
      changed(...MENU_READS);
    } catch {
      /* the toast says why */
    }
  };
  const reorderItems = async (ids: string[]): Promise<void> => {
    if (chosen === null) return;
    try {
      await op('items.reorder', { category: chosen.id, items: ids });
      changed(...MENU_READS);
    } catch {
      /* the toast says why */
    }
  };

  const required = (x: ItemRow): boolean => x.groups.some((g) => (groupsById.get(g)?.min ?? 0) > 0);

  if (state.items.length === 0 && state.categories.length === 0) {
    return (
      <Panel>
        <Empty icon={BookOpen} title={t('menu.empty')} action={edit ? <Button icon={Upload} onClick={onImport}>{t('menu.import_menu')}</Button> : undefined} />
      </Panel>
    );
  }

  const catRow = (c: Category | null, handle: React.ComponentProps<typeof Grip>['handle']): React.JSX.Element => {
    const Icon = c === null ? BookOpen : categoryIcon(c.icon);
    const on = (c === null && chosen === null) || (c !== null && chosen?.id === c.id);
    const n = c === null ? state.items.filter((x) => x.status !== 'archived').length : c.counts.live + c.counts.draft;
    return (
      <div className={cn('group flex min-h-9 items-center gap-1 rounded-[var(--ro-radius-sm)] pe-1 transition-colors', on ? 'bg-[var(--ro-active)]' : 'hover:bg-[var(--ro-hover)]')}>
        {/* Every row keeps the same columns: the handle's room (All items has none to drag), the count, the pencil's room. */}
        {handle !== undefined && handle !== null ? <Grip handle={handle} /> : <span aria-hidden className={edit ? 'w-7 shrink-0' : 'w-1 shrink-0'} />}
        <button type="button" onClick={() => pick(c === null ? '' : c.id)} aria-current={on} className="ro-focus ro-tap flex min-w-0 flex-1 items-center gap-2 rounded-[var(--ro-radius-sm)] py-1.5 text-start text-[13px]">
          <Icon size={15} strokeWidth={1.8} aria-hidden className="shrink-0 text-[var(--ro-ink-2)]" />
          <span className={cn('ro-wrap min-w-0 flex-1', on && 'font-medium', c !== null && !c.active && 'text-[var(--ro-muted)] line-through')}>{c === null ? t('menu.all_items') : c.name}</span>
          <span className="ro-mono ro-num min-w-[3ch] shrink-0 text-end text-[12px] text-[var(--ro-muted)]">{n}</span>
        </button>
        {c === null && edit && <span aria-hidden className="size-[26px] shrink-0" />}
        {c !== null && edit && <IconButton icon={Pencil} label={t('menu.edit_category', { name: c.name })} size={26} onClick={() => setCatEdit(c)} className="opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" />}
      </div>
    );
  };

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-[232px_minmax(0,1fr)]">
      {/* Categories: a list beside the items from 768 px, a strip of chips above them on a phone. */}
      <Panel index="01" label={t('menu.categories')} aside={edit ? <IconButton icon={Plus} label={t('menu.add_category')} onClick={() => setCatEdit('new')} /> : undefined} className="hidden self-start md:flex" bodyClass="px-1.5 pb-1.5">
        {/* The figure at the end of each row is its number of items; the heading says so. */}
        <div aria-hidden className={cn('flex justify-end pb-0.5', edit ? 'pe-[34px]' : 'pe-1')}>
          <span className="ro-label !text-[10px] !text-[var(--ro-faint)]">{t('menu.cat.items_col')}</span>
        </div>
        {catRow(null, null)}
        <SortableList items={state.categories} keyOf={(c) => c.id} onReorder={reorderCats} disabled={!edit} label={t('menu.categories')} render={(c, handle) => catRow(c, handle)} />
      </Panel>
      <div className="ro-strip -mx-4 flex items-center gap-1.5 px-4 md:hidden" role="tablist" aria-label={t('menu.categories')}>
        {[null, ...state.categories].map((c) => {
          const on = (c === null && chosen === null) || (c !== null && chosen?.id === c.id);
          return (
            <button key={c?.id ?? 'all'} type="button" role="tab" aria-selected={on} onClick={() => pick(c === null ? '' : c.id)} className={cn('ro-focus ro-tap h-8 shrink-0 rounded-full border px-3 text-[13px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
              {c === null ? t('menu.all_items') : c.name}
            </button>
          );
        })}
        {edit && <IconButton icon={Plus} label={t('menu.add_category')} onClick={() => setCatEdit('new')} />}
        {edit && chosen !== null && <IconButton icon={Pencil} label={t('menu.edit_category', { name: chosen.name })} onClick={() => setCatEdit(chosen)} />}
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        {working.map((x) => (
          <Notice key={x.id} tone="agent" action={<Button size="sm" onClick={() => navigate('/menu/imports/' + x.id)}>{t('menu.open')}</Button>}>
            <span className="flex min-w-0 items-center gap-2">
              <Sparkle size={14} aria-hidden className="shrink-0" />
              <span className="ro-wrap">{t('menu.import.reading', { file: x.filename })}</span>
            </span>
          </Notice>
        ))}
        {agentDrafts > 0 && show !== 'draft' && (
          <Notice tone="agent" action={<Button size="sm" onClick={() => setShow('draft')}>{t('menu.review')}</Button>}>
            <span className="flex min-w-0 items-center gap-2">
              <Sparkle size={14} aria-hidden className="shrink-0" />
              <span className="ro-wrap">{tn('menu.agent_drafts', agentDrafts)}</span>
            </span>
          </Notice>
        )}
        <Panel
          index="02"
          label={chosen !== null ? chosen.name : t('menu.all_items')}
          aside={
            <>
              <SearchInput value={q} onChange={setQ} placeholder={t('menu.find_item')} label={t('menu.find_item')} className="w-full sm:w-52" />
              <Segmented<Show>
                size="sm"
                value={show}
                onChange={setShow}
                label={t('menu.show')}
                options={[
                  { value: 'current', label: t('menu.show.current') },
                  { value: 'live', label: t('menu.show.live') },
                  { value: 'draft', label: t('menu.show.draft') },
                  { value: 'archived', label: t('menu.show.archived') },
                ]}
              />
              <span className="flex items-center">
                <IconButton icon={List} label={t('menu.view.list')} active={view === 'list'} onClick={() => setView('list')} />
                <IconButton icon={LayoutGrid} label={t('menu.view.tiles')} active={view === 'tiles'} onClick={() => setView('tiles')} />
              </span>
            </>
          }
          flush
        >
          {sorted.length === 0 ? (
            <Empty icon={BookOpen} title={term !== '' ? t('menu.no_match') : t('menu.no_items')} />
          ) : view === 'tiles' ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-2 px-3.5 pb-3.5">
              {/* The tiles of a row stretch to one height, the price on each one's bottom line. */}
              {sorted.map((x) => (
                <ItemTile
                  key={x.id}
                  item={{ id: x.id, name: x.name, price_minor: x.price_minor, photo: x.photo, eighty_six: x.eighty_six, required: required(x) }}
                  currency={cur}
                  onClick={() => onOpen(x.id)}
                  placeholder={iconOf(x)}
                  badge={
                    x.status !== 'live' ? (
                      <>
                        {x.agent_made && <AgentDot />}
                        <Tag tone={x.status === 'archived' ? 'faint' : 'warn'}>{t('menu.status.' + x.status)}</Tag>
                      </>
                    ) : undefined
                  }
                  className={cn('h-full', x.status !== 'live' && 'border-dashed')}
                />
              ))}
            </div>
          ) : canSort ? (
            <SortableList items={sorted} keyOf={(x) => x.id} onReorder={reorderItems} label={t('menu.items')} className="px-1.5 pb-1.5" render={(x, handle) => <ItemLine item={x} cur={cur} onOpen={onOpen} handle={handle} showCat={false} catName="" icon={iconOf(x)} />} />
          ) : (
            <div role="list" className="px-1.5 pb-1.5">
              {sorted.map((x) => (
                <div role="listitem" key={x.id}>
                  <ItemLine item={x} cur={cur} onOpen={onOpen} handle={null} showCat={chosen === null} catName={state.categories.find((c) => c.id === x.category)?.name ?? ''} icon={iconOf(x)} />
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
      {catEdit !== null && <CategoryDialog state={state} category={catEdit === 'new' ? null : catEdit} onClose={() => setCatEdit(null)} onMade={(id) => pick(id)} />}
    </div>
  );
}

/** Your AI agent's mark: black and white, the Sparkle. */
export function AgentDot(): React.JSX.Element {
  return (
    <span title={t('menu.agent_made')} aria-label={t('menu.agent_made')} className="inline-flex size-[18px] shrink-0 items-center justify-center rounded-[5px] bg-[var(--ro-agent)] text-[var(--ro-agent-ink)]">
      <Sparkle size={11} strokeWidth={2.2} aria-hidden />
    </span>
  );
}

function ItemLine({ item: x, cur, onOpen, handle, showCat, catName, icon }: { item: ItemRow; cur: string; onOpen: (id: string) => void; handle: React.ComponentProps<typeof Grip>['handle']; showCat: boolean; catName: string; icon: LucideIcon }): React.JSX.Element {
  return (
    <div className="flex min-h-10 items-center gap-1 rounded-[var(--ro-radius-sm)] pe-2 transition-colors hover:bg-[var(--ro-hover)]">
      {handle !== null ? <Grip handle={handle} /> : <span className="w-1.5" />}
      <button type="button" onClick={() => onOpen(x.id)} className="ro-focus ro-tap flex min-w-0 flex-1 items-center gap-3 rounded-[var(--ro-radius-sm)] py-1.5 text-start">
        <ItemThumb item={x.id} photo={x.photo} icon={icon} dim={x.status === 'archived'} />
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
          {x.agent_made && x.status === 'draft' && <AgentDot />}
          <span className={cn('ro-wrap min-w-0 text-[13px]', x.status === 'archived' ? 'text-[var(--ro-muted)]' : 'text-[var(--ro-ink)]')}>{x.name}</span>
          {showCat && catName !== '' && <span className="ro-wrap text-[12px] text-[var(--ro-muted)]">{catName}</span>}
          {x.plu !== '' && <span className="ro-mono text-[11px] text-[var(--ro-faint)]">{t('menu.plu_short', { code: x.plu })}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {x.eighty_six !== null && <Tag tone="bad">{t('menu.tile.off') + ' · ' + backWords(x.eighty_six)}</Tag>}
          {x.status !== 'live' && <Tag tone={x.status === 'archived' ? 'faint' : 'warn'}>{t('menu.status.' + x.status)}</Tag>}
          {!x.sold_here && <Tag tone="faint">{t('menu.not_here')}</Tag>}
          <Money minor={x.price_minor} currency={cur} className="ro-mono ro-num w-[84px] text-end text-[13px] text-[var(--ro-ink-2)]" />
        </span>
      </button>
    </div>
  );
}
