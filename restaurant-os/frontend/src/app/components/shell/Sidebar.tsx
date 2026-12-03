/**
 * The back office sidebar: the app's name as plain text next to the lucide
 * UtensilsCrossed icon, the outlet switch (two or more outlets), one strong
 * black action ("New order" once the register ships), the places of the
 * shipped modules in their fixed order, and at the foot your AI agent (black
 * and white with a star) and Settings. It folds to a rail and back by its own
 * toggle (remembered per browser).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ChevronDown, ChevronRight, ChevronsUpDown, PanelLeftClose, PanelLeftOpen, Plus, Settings, Store, UtensilsCrossed, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { allowed, chooseOutlet, useModules, useShell, useWho } from '../../lib/auth.tsx';
import type { NavTree, PrimaryAction } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { navigate, under, useRoute } from '../../lib/router.ts';
import { MODULE_EXPORTS, navChildren, places, primaryDefs } from '../../routes.tsx';
import type { Place } from '../../routes.tsx';
import { Count, MenuItem, MenuLabel, Popover } from '../ui.tsx';
import { AgentCard } from './AgentPanel.tsx';
import { useShellCounts } from './counts.ts';

const OPEN_KEY = 'ro.nav.open';

function readOpen(): Record<string, boolean> {
  try {
    return JSON.parse(window.localStorage.getItem(OPEN_KEY) ?? '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
}

function NavRow({ icon: Icon, label, to, active, count, collapsed, strong, onClick, busy, aside, title }: { icon: LucideIcon; label: string; to?: string | undefined; active?: boolean | undefined; count?: number | undefined; collapsed: boolean; strong?: boolean | undefined; onClick?: (() => void) | undefined; busy?: boolean | undefined; aside?: React.ReactNode; title?: string | undefined }): React.JSX.Element {
  const cls = cn(
    'ro-focus ro-tap group relative flex h-9 w-full shrink-0 items-center gap-2.5 rounded-[var(--ro-radius-sm)] px-2.5 text-[13px] transition-colors',
    strong === true ? 'bg-[var(--ro-ink)] font-semibold text-[var(--ro-on-ink)] hover:brightness-125 dark:hover:brightness-90' : active === true ? 'bg-[var(--ro-active)] font-semibold text-[var(--ro-ink)]' : 'text-[var(--ro-ink)] hover:bg-[var(--ro-hover)]',
    collapsed && 'justify-center px-0',
    busy === true && 'opacity-70',
  );
  const inner = (
    <>
      {active === true && strong !== true && <span aria-hidden className="absolute start-0 top-2 h-5 w-[2px] rounded-full bg-[var(--ro-ink)]" />}
      <Icon size={16} strokeWidth={1.8} aria-hidden className="shrink-0" />
      {!collapsed && <span className="min-w-0 flex-1 truncate text-start">{label}</span>}
      {!collapsed && count !== undefined && <Count n={count} tone="neutral" />}
      {collapsed && count !== undefined && count > 0 && <span aria-hidden className="absolute end-2 top-1.5 size-1.5 rounded-full bg-[var(--ro-ink)]" />}
    </>
  );
  const el =
    to !== undefined ? (
      <a href={'#' + to} title={collapsed ? label : undefined} aria-current={active === true ? 'page' : undefined} className={cls}>
        {inner}
      </a>
    ) : (
      <button type="button" title={collapsed ? (title ?? label) : title !== undefined && title !== label ? title : undefined} onClick={onClick} disabled={busy} className={cls}>
        {inner}
      </button>
    );
  if (aside === undefined || collapsed) return el;
  return (
    <div className="group/row relative shrink-0">
      {el}
      <div className="absolute end-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5">{aside}</div>
    </div>
  );
}

/** A small square button on a nav row (expand, "+"). */
function RowButton({ icon: Icon, label, onClick, visible }: { icon: LucideIcon; label: string; onClick: () => void; visible?: boolean | undefined }): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      className={cn('ro-focus hit flex size-6 items-center justify-center rounded-[4px] text-[var(--ro-muted)] transition-opacity hover:bg-[var(--ro-raised)] hover:text-[var(--ro-ink)] focus-visible:opacity-100 group-hover/row:opacity-100', visible === true ? 'opacity-100' : 'hover-only opacity-0')}
    >
      <Icon size={14} strokeWidth={1.9} aria-hidden className={Icon === ChevronRight ? 'rtl:-scale-x-100' : undefined} />
    </button>
  );
}

function ChildRow({ label, to, active, count, onAdd, addLabel }: { label: string; to: string; active: boolean; count?: number | undefined; onAdd?: (() => void) | undefined; addLabel?: string | undefined }): React.JSX.Element {
  return (
    <div className="group/row relative shrink-0">
      <a href={'#' + to} aria-current={active ? 'page' : undefined} className={cn('ro-focus ro-tap relative flex h-8 w-full items-center gap-2 rounded-[var(--ro-radius-sm)] ps-[36px] text-[13px] transition-colors', onAdd !== undefined ? 'pe-9' : 'pe-2', active ? 'bg-[var(--ro-active)] font-medium text-[var(--ro-ink)]' : 'text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]')}>
        {active && <span aria-hidden className="absolute start-0 top-1.5 h-5 w-[2px] rounded-full bg-[var(--ro-ink)]" />}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count !== undefined && count > 0 && <span className="ro-mono ro-num text-[12px] text-[var(--ro-muted)]">{count}</span>}
      </a>
      {onAdd !== undefined && (
        <div className="absolute end-1 top-1/2 -translate-y-1/2">
          <RowButton icon={Plus} label={addLabel ?? t('ui.add')} onClick={onAdd} />
        </div>
      )}
    </div>
  );
}

function noTree(): NavTree | null {
  return null;
}

/** A place with child rows: static sub-pages (nav) and data rows (useNavTree). */
function PlaceRow({ place, collapsed, path, here, open, onToggle, count }: { place: Place; collapsed: boolean; path: string; here: string; open: boolean; onToggle: () => void; count?: number | undefined }): React.JSX.Element {
  const who = useWho();
  const mod = MODULE_EXPORTS[place.module];
  const useTree = mod?.useNavTree ?? noTree;
  const tree = useTree();
  const kids = navChildren(place.module).filter((c) => allowed(who, c.perm));
  const hasKids = kids.length > 0 || (tree !== null && tree.children.length > 0);
  const childMatch = kids.some((c) => under(path, c.to)) || (tree?.children.some((c) => here === c.to) ?? false);
  const active = under(path, place.to) && !(open && childMatch);
  const aside = collapsed ? undefined : (
    <>
      {tree?.onAdd !== undefined && <RowButton icon={Plus} label={tree.addLabel ?? t('ui.add')} onClick={tree.onAdd} />}
      {hasKids && <RowButton icon={open ? ChevronDown : ChevronRight} label={open ? t('shell.collapse_group') : t('shell.expand_group')} onClick={onToggle} visible />}
    </>
  );
  return (
    <>
      <NavRow icon={place.icon} label={place.label} to={place.to} active={active} collapsed={collapsed} count={count} aside={aside} />
      {!collapsed && open && hasKids && (
        <div className="flex shrink-0 flex-col gap-0.5 pb-1">
          {kids.map((c) => (
            <ChildRow key={c.key} label={c.label} to={c.to} active={under(path, c.to)} />
          ))}
          {tree?.children.map((c) => (
            <ChildRow key={c.id} label={c.label} to={c.to} active={here === c.to} count={c.count} onAdd={tree.addTo !== undefined ? () => tree.addTo?.(c.id) : undefined} addLabel={tree.addToLabel} />
          ))}
        </div>
      )}
    </>
  );
}

/**
 * The one strong action at the top: a module's own (its primary export), else
 * "New order" to the Register once the register ships and this role may sell.
 */
function usePrimaryAction(): PrimaryAction | null {
  const who = useWho();
  const shipped = useModules();
  const defs = useMemo(() => primaryDefs(), []);
  // Every primary hook runs on every render (stable order), so hooks stay in order.
  const actions = defs.map((d) => d.usePrimary());
  const own = actions.find((a) => a !== null) ?? null;
  if (own !== null) return own;
  if (shipped.has('register') && (MODULE_EXPORTS['register']?.routes.length ?? 0) > 0 && allowed(who, 'register:edit')) return { label: t('shell.new_order'), icon: Plus, to: '/register' };
  return null;
}

/** The outlet the back office works on: a quiet label with one outlet, a switch with two or more. */
function OutletSwitch(): React.JSX.Element | null {
  const shell = useShell();
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const list = shell.outlets;
  const cur = list.find((o) => o.id === shell.outlet) ?? list[0] ?? null;
  if (cur === null || list.length < 2) return null;
  return (
    <div className="px-2 pb-2">
      <button ref={ref} type="button" onClick={() => setOpen((v) => !v)} aria-label={t('shell.choose_outlet')} aria-haspopup="listbox" aria-expanded={open} className="ro-focus flex h-8 w-full items-center gap-2 rounded-[var(--ro-radius-sm)] px-1.5 text-start transition-colors hover:bg-[var(--ro-hover)]">
        <Store size={14} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
        <span className="ro-label min-w-0 flex-1 truncate">{cur.name}</span>
        <ChevronsUpDown size={12} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
      </button>
      <Popover anchor={ref} open={open} onClose={close} width={260} label={t('shell.choose_outlet')}>
        <MenuLabel>{t('shell.outlets')}</MenuLabel>
        {list.map((o) => (
          <MenuItem key={o.id} selected={o.id === cur.id} hint={o.currency} onClick={() => (chooseOutlet(o.id), close())}>
            {o.name}
          </MenuItem>
        ))}
      </Popover>
    </div>
  );
}

export function Sidebar({ collapsed, onCollapse, drawer, onCloseDrawer }: { collapsed: boolean; onCollapse: (v: boolean) => void; drawer?: boolean | undefined; onCloseDrawer?: (() => void) | undefined }): React.JSX.Element {
  const who = useWho();
  const shipped = useModules();
  const { path, query } = useRoute();
  const here = path + (query.toString() !== '' ? '?' + query.toString() : '');
  const counts = useShellCounts();
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(readOpen);
  const primary = usePrimaryAction();
  const [busy, setBusy] = useState(false);
  const shown = places(shipped).filter((p) => allowed(who, p.perm));
  // The place you are in shows its children; you can still fold it while there.
  const current = shown.find((p) => under(path, p.to))?.module ?? '';
  const [foldedHere, setFoldedHere] = useState('');
  useEffect(() => setFoldedHere(''), [current]);
  const isOpen = (k: string): boolean => (k === current ? foldedHere !== k : (openMap[k] ?? false));
  const toggle = (k: string): void => {
    if (k === current) {
      setFoldedHere((f) => (f === k ? '' : k));
      return;
    }
    setOpenMap((m) => {
      const next = { ...m, [k]: !(m[k] ?? false) };
      try {
        window.localStorage.setItem(OPEN_KEY, JSON.stringify(next));
      } catch {
        /* a convenience */
      }
      return next;
    });
  };
  const runPrimary = (): void => {
    if (primary === null) return;
    if (primary.to !== undefined) {
      const [p, q] = primary.to.split('?');
      navigate(p ?? '/', Object.fromEntries(new URLSearchParams(q ?? '')));
      return;
    }
    if (primary.run !== undefined) {
      setBusy(true);
      void Promise.resolve(primary.run()).finally(() => setBusy(false));
    }
  };
  return (
    <nav
      aria-label={t('shell.main')}
      onClick={drawer === true ? (e) => (e.target as HTMLElement).closest('a') !== null && onCloseDrawer?.() : undefined}
      className={cn('flex h-full shrink-0 flex-col bg-[var(--ro-side)] transition-[width] duration-200', drawer === true ? 'w-full' : cn('border-e border-[var(--ro-line)]', collapsed ? 'w-[60px]' : 'w-[232px]'))}
    >
      <div className={cn('flex h-14 shrink-0 items-center gap-2 px-3.5', collapsed && 'justify-center px-0')}>
        {!collapsed && (
          <>
            <UtensilsCrossed size={18} strokeWidth={1.9} aria-hidden className="shrink-0 text-[var(--ro-ink)]" />
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]">{t('app.name')}</span>
          </>
        )}
        {drawer === true ? (
          <button type="button" aria-label={t('shell.close_menu')} onClick={onCloseDrawer} className="ro-focus flex size-9 items-center justify-center rounded-[var(--ro-radius-sm)] text-[var(--ro-muted)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]">
            <X size={18} aria-hidden />
          </button>
        ) : (
          <button type="button" aria-label={collapsed ? t('shell.expand') : t('shell.collapse')} title={collapsed ? t('shell.expand') : t('shell.collapse')} onClick={() => onCollapse(!collapsed)} className="ro-focus flex size-7 items-center justify-center rounded-[var(--ro-radius-sm)] text-[var(--ro-muted)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]">
            {collapsed ? <PanelLeftOpen size={16} aria-hidden className="rtl:-scale-x-100" /> : <PanelLeftClose size={16} aria-hidden className="rtl:-scale-x-100" />}
          </button>
        )}
      </div>
      {!collapsed && <OutletSwitch />}

      <div className="ro-scroll flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden px-2 pb-2">
        {primary !== null && (
          <>
            <NavRow icon={primary.icon} label={primary.short ?? primary.label} title={primary.label} strong collapsed={collapsed} onClick={runPrimary} busy={busy || primary.busy === true} />
            <div className="h-2" />
          </>
        )}
        {shown.map((p) => (
          <PlaceRow key={p.module} place={p} collapsed={collapsed} path={path} here={here} open={isOpen(p.module)} onToggle={() => toggle(p.module)} count={p.module === 'inbox' ? counts.inbox : undefined} />
        ))}
      </div>

      <div className="shrink-0 border-t border-[var(--ro-hair)] px-2 py-2">
        <AgentCard collapsed={collapsed} />
        <NavRow icon={Settings} label={t('nav.settings')} to="/settings" active={under(path, '/settings')} collapsed={collapsed} />
      </div>
    </nav>
  );
}
