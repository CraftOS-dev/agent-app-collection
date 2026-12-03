/**
 * Every page of Restaurant OS, gathered from the modules.
 *
 * THE MODULE PAGE CONTRACT
 * ------------------------
 * Each module owns `frontend/src/app/pages/<module>/index.tsx` and every file
 * in that folder. The folder name is the module ('menu', 'service',
 * 'register', 'kitchen', 'reports', ...). This file finds every index by
 * itself (import.meta.glob): a module never edits routes.tsx. The index
 * exports (types in lib/contract.ts):
 *
 *   export const routes: RouteDef[] = [
 *     { path: '/menu', page: MenuPage, get title() { return t('menu.title'); }, perm: 'menu:view' },
 *     { path: '/menu/items/:id', page: ItemPage, get title() { return t('menu.item'); }, perm: 'menu:view' },
 *     { path: '/print/register/receipt/:id', page: ReceiptPrint, get title() { return t('register.receipt'); }, frame: 'print', paper: ['80', '58', 'a4'] },
 *   ];
 *   export const nav: NavChild[] = [ { key: 'modifiers', get label() { return t('menu.modifiers'); }, to: '/menu/modifiers', perm: 'menu:view' } ];
 *   export const useNavTree = (): NavTree | null => ...;          // optional dynamic children with "+"
 *   export const primary: PrimaryDef[] = [ { usePrimary: useNewOrder } ];
 *   export const inboxSections: InboxSection[] = [
 *     { key: 'eighty_six', get label() { return t('menu.back_soon'); }, useItems: useEightySixed, order: 30, perm: 'menu:view' },
 *   ];
 *   export const homeWidgets: HomeWidget[] = [
 *     { key: 'now', component: NowReadouts, order: 10, size: 'wide', perm: 'reports:view' },
 *   ];
 *   export const deviceViews = { register: RegisterScreen, handheld: RegisterScreen, display: CustomerDisplay };
 *   export const publicRoutes: RouteDef[] = [
 *     { path: '/book/:slug', page: BookingPage, get title() { return t('bookings.public'); } },   // before sign-in, no shell
 *   ];
 *
 * Rules:
 *  - Words in these exports are getters (`get title() { return t(...); }`), never
 *    `title: t(...)`: a value computed when the module loads would stay in the
 *    language of that moment (lib/i18n.ts).
 *  - Paths start with the module's own segment ('/menu/...'); print pages
 *    start with '/print/<module>/...' and carry frame: 'print' and paper.
 *  - The place in the sidebar (label, icon, order, who sees it) is the
 *    kernel's (PLACES below). A place shows only when the server ships the
 *    module (app.shell.modules); Home and Inbox always show.
 *  - deviceViews: the full-screen job of a paired device kind (register:
 *    register, handheld, display; kitchen: kitchen, expo, board; service:
 *    host until bookings ships; team: kiosk). A device kind whose view is
 *    not registered by a shipped module cannot be paired (Settings, Devices
 *    greys it out with "Needs <place>"). The view gets { device, outlet,
 *    staff } and fills the screen under the device's top bar.
 *  - `perm` is checked on the screen only to hide what a role cannot use;
 *    the server refuses it anyway. On a device the switched-in person's
 *    role is checked.
 *  - Pages are wrapped by the shell; start them with <PageHeader> (a title
 *    and actions, nothing under the title) and put the content in
 *    <PageBody>. Read with useOp(), write with op() / act(). A manager
 *    approval (409 needs_approval) is asked inside op(): nothing to wire.
 *  - A page remounts when its route params change; query changes (?tab=,
 *    filters) keep it mounted. useOp empties when its params change; pass
 *    { keep: true } for filters so the old rows stay while new ones load.
 *  - All copy goes through t('key') with keys in i18n/<module>.en.ts.
 *  - inboxSections render in the Inbox "For you" view and in Home's "Needs
 *    you"; their item counts add to the sidebar Inbox badge. useItems is a
 *    hook (it may call useOp) returning the viewer's open items only; it
 *    runs once per refresh in the shell's one provider
 *    (components/shell/counts.ts), and only for a viewer the section's
 *    `perm` allows (so a server never asks a stock or reach operation).
 *    Never call it yourself; read useShellCounts(). A home widget's hooks
 *    (useShow and the component) run only when its `perm` allows: give the
 *    widget the perm of the operations it reads.
 *  - homeWidgets are placed by Home in `order` among the kernel's own panels
 *    (setup 0, Needs you 30, briefing 40) with `size` (wide, narrow, third).
 *    The host passes each widget { index } ("03") for its Panel so Home is
 *    numbered 01, 02, 03 throughout. `slot: 'briefing'` replaces the
 *    kernel's briefing panel.
 *  - publicRoutes open before sign-in in any session state once the business
 *    is set up: the page renders alone; its operations must be perm 'public'.
 */
import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Armchair, Bike, BookOpen, CalendarDays, ChartColumn, ChefHat, Clock3, ConciergeBell, HandPlatter, House, IdCard, Inbox, MonitorPlay, Package, Presentation, Receipt, ShieldCheck, Smartphone, Users } from 'lucide-react';
import type { DeviceViewProps, HomeWidget, InboxSection, ModuleExports, NavChild, PrimaryDef, RouteDef } from './lib/contract.ts';
import { t } from './lib/i18n.ts';
import type { DeviceKind } from './lib/types.ts';

const found = import.meta.glob<Partial<ModuleExports>>('./pages/*/index.tsx', { eager: true });

/** Every module's exports, by folder name. */
export const MODULE_EXPORTS: Record<string, ModuleExports> = {};
for (const [file, mod] of Object.entries(found)) {
  const key = /\.\/pages\/([^/]+)\/index\.tsx$/.exec(file)?.[1];
  if (key === undefined) continue;
  MODULE_EXPORTS[key] = { ...mod, routes: mod.routes ?? [] };
}

/** The places of the sidebar, in their fixed order. */
export type PlaceKey = 'home' | 'service' | 'register' | 'kitchen' | 'bookings' | 'guests' | 'menu' | 'stock' | 'safety' | 'team' | 'channels' | 'reports' | 'inbox';

export interface Place {
  module: PlaceKey;
  label: string;
  icon: LucideIcon;
  to: string;
  /** Who sees the place (see auth.allowed). */
  perm: string;
}

/** Home and Inbox are the kernel's; the others show when their module ships. */
const KERNEL_PLACES: ReadonlySet<PlaceKey> = new Set<PlaceKey>(['home', 'inbox']);

/** Every place, in order. Settings sits at the foot of the sidebar. */
export function allPlaces(): Place[] {
  return [
    { module: 'home', label: t('nav.home'), icon: House, to: '/home', perm: 'signed' },
    { module: 'service', label: t('nav.service'), icon: Armchair, to: '/service', perm: 'service:view' },
    { module: 'register', label: t('nav.register'), icon: Receipt, to: '/register', perm: 'register:view' },
    { module: 'kitchen', label: t('nav.kitchen'), icon: ChefHat, to: '/kitchen', perm: 'kitchen:view' },
    { module: 'bookings', label: t('nav.bookings'), icon: CalendarDays, to: '/bookings', perm: 'bookings:view' },
    { module: 'guests', label: t('nav.guests'), icon: Users, to: '/guests', perm: 'guests:view' },
    { module: 'menu', label: t('nav.menu'), icon: BookOpen, to: '/menu', perm: 'menu:view' },
    { module: 'stock', label: t('nav.stock'), icon: Package, to: '/stock', perm: 'stock:view' },
    { module: 'safety', label: t('nav.safety'), icon: ShieldCheck, to: '/safety', perm: 'safety:view' },
    { module: 'team', label: t('nav.team'), icon: IdCard, to: '/team', perm: 'team:view' },
    { module: 'channels', label: t('nav.channels'), icon: Bike, to: '/channels', perm: 'channels:view' },
    { module: 'reports', label: t('nav.reports'), icon: ChartColumn, to: '/reports', perm: 'reports:view' },
    { module: 'inbox', label: t('nav.inbox'), icon: Inbox, to: '/inbox', perm: 'signed' },
  ];
}

/** The places of the shipped modules (with a page to open). */
export function places(shipped: ReadonlySet<string>): Place[] {
  return allPlaces().filter((p) => KERNEL_PLACES.has(p.module) || (shipped.has(p.module) && (MODULE_EXPORTS[p.module]?.routes.length ?? 0) > 0));
}

/** The place label of a module ('service' reads "Floor"). */
export function placeLabel(module: string): string {
  return allPlaces().find((p) => p.module === module)?.label ?? module;
}

/** The phone bottom bar: Home, the floor or the register, Inbox, Reports, and More (the full menu). */
export function phoneBar(shipped: ReadonlySet<string>, style: 'counter' | 'tables' | 'both'): { key: string; label: string; icon: LucideIcon; to: string | 'more' }[] {
  const ps = places(shipped);
  const has = (k: PlaceKey): Place | undefined => ps.find((p) => p.module === k);
  const service = style === 'counter' ? (has('register') ?? has('service')) : (has('service') ?? has('register'));
  const out: { key: string; label: string; icon: LucideIcon; to: string | 'more' }[] = [];
  for (const p of [has('home'), service, has('inbox'), has('reports')]) if (p !== undefined) out.push({ key: p.module, label: p.label, icon: p.icon, to: p.to });
  out.push({ key: 'more', label: t('nav.more'), icon: Inbox, to: 'more' });
  return out;
}

/** Every route of every module. */
export function allRoutes(): RouteDef[] {
  const out: RouteDef[] = [];
  for (const m of Object.values(MODULE_EXPORTS)) out.push(...m.routes);
  return out;
}

/** Every module's pages that open before sign-in (no shell, no session). */
export function publicRoutes(): RouteDef[] {
  const out: RouteDef[] = [];
  for (const m of Object.values(MODULE_EXPORTS)) out.push(...(m.publicRoutes ?? []));
  return out;
}

/** The static child rows of a place. */
export function navChildren(module: string): NavChild[] {
  return MODULE_EXPORTS[module]?.nav ?? [];
}

/** Every module's primary actions, in order. */
export function primaryDefs(): PrimaryDef[] {
  return Object.values(MODULE_EXPORTS)
    .flatMap((m) => m.primary ?? [])
    .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

/** Every module's Inbox sections, in order. */
export function inboxSections(): InboxSection[] {
  const out: InboxSection[] = [];
  for (const m of Object.values(MODULE_EXPORTS)) out.push(...(m.inboxSections ?? []));
  return out.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

/** Every module's Home widgets of the shipped modules, in order. */
export function homeWidgets(shipped: ReadonlySet<string>): HomeWidget[] {
  const out: HomeWidget[] = [];
  for (const [key, m] of Object.entries(MODULE_EXPORTS)) if (shipped.has(key)) out.push(...(m.homeWidgets ?? []));
  return out.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

/* ---------------------------------------------------------------- devices */

/** The place whose module brings each device kind (for "Needs Kitchen" on the Devices form). */
export const KIND_MODULE: Record<DeviceKind, PlaceKey> = {
  register: 'register',
  handheld: 'register',
  display: 'register',
  kitchen: 'kitchen',
  expo: 'kitchen',
  board: 'kitchen',
  host: 'bookings',
  kiosk: 'team',
};

export const KIND_ICON: Record<DeviceKind, LucideIcon> = {
  register: Receipt,
  handheld: Smartphone,
  kitchen: ChefHat,
  expo: HandPlatter,
  host: ConciergeBell,
  kiosk: Clock3,
  board: Presentation,
  display: MonitorPlay,
};

/** The full-screen view a shipped module registers for a device kind, or null. */
export function deviceView(kind: DeviceKind, shipped: ReadonlySet<string>): ComponentType<DeviceViewProps> | null {
  for (const [key, m] of Object.entries(MODULE_EXPORTS)) {
    const v = m.deviceViews?.[kind];
    if (v !== undefined && shipped.has(key)) return v;
  }
  return null;
}
