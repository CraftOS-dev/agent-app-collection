/**
 * The module page contract (documented in full at the top of routes.tsx).
 * Each module's `pages/<module>/index.tsx` exports values of these types.
 */
import type { ComponentType, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { DeviceKind, DeviceWho, OutletRef, StaffWho } from './types.ts';

export interface PageProps {
  /** ':name' segments of the route path. */
  params: Record<string, string>;
  query: URLSearchParams;
}

export type Paper = 'a4' | '80' | '58';

export interface RouteDef {
  /** '/menu' or '/menu/items/:id'. Module paths start with the module's own segment. */
  path: string;
  page: ComponentType<PageProps>;
  /** The browser tab title (plain words, already through t()). */
  title: string;
  /** Who may open it, as in the catalog: 'menu:view', 'admin', 'owner', 'signed' (default), alternatives with '|'. */
  perm?: string | undefined;
  /** 'print' renders the page alone on paper (no shell), for #/print/... routes. */
  frame?: 'app' | 'print' | undefined;
  /** Print routes: the paper sizes the page fits, the first is the default ('80', '58' receipt rolls, 'a4' sheets). */
  paper?: Paper[] | undefined;
}

/** A static sub-page shown as a child row under the module's place in the sidebar. */
export interface NavChild {
  key: string;
  label: string;
  to: string;
  perm?: string | undefined;
}

/** Dynamic children (areas, menus) with an inline "+" on the parent row. */
export interface NavTree {
  children: { id: string; label: string; to: string; count?: number | undefined }[];
  onAdd?: (() => void) | undefined;
  addLabel?: string | undefined;
  addTo?: ((id: string) => void) | undefined;
  addToLabel?: string | undefined;
}

/** The one strong black action at the top of the sidebar. */
export interface PrimaryAction {
  label: string;
  /** One or two words for the sidebar's black row; `label` is the tooltip. */
  short?: string | undefined;
  icon: LucideIcon;
  to?: string | undefined;
  run?: (() => void | Promise<void>) | undefined;
  busy?: boolean | undefined;
}

export interface PrimaryDef {
  /** A hook (called once per render of the sidebar) returning the action, or null to let the next one speak. */
  usePrimary: () => PrimaryAction | null;
  order?: number | undefined;
}

/** One thing waiting for the viewer (a task, an 86'd item coming back, a count to finish). */
export interface InboxItem {
  id: string;
  /** One line: what to do ("Count the walk-in"). */
  title: string;
  /** A short fact after the title (a table, a station, an amount): never a sentence. */
  sub?: string | undefined;
  /** Where the row goes ('#/stock/counts/abc'); the whole row opens it. */
  link?: string | undefined;
  /** 'YYYY-MM-DD': shown as "due in 3 days", red when past. */
  due?: string | undefined;
  /** A person the item is about (an initials chip). */
  person?: string | undefined;
  actions?: InboxAction[] | undefined;
}

/** What a decision on a row comes to (components/decision.tsx draws it). */
export type Outcome = 'approved' | 'accepted' | 'rejected' | 'declined' | 'dismissed' | 'done';

export interface InboxAction {
  label: string;
  run: () => unknown;
  primary?: boolean | undefined;
  outcome?: Outcome | undefined;
}

/** A module's block in the Inbox ("For you" view) and Home's "Needs you"; its count adds to the Inbox badge. */
export interface InboxSection {
  key: string;
  label: string;
  /**
   * A hook returning the viewer's open items, kept live (null while loading). The shell runs it
   * only for a viewer `perm` allows (its own probe component), so it may call its operations
   * without checking the viewer's rights again.
   */
  useItems: () => InboxItem[] | null;
  order?: number | undefined;
  perm?: string | undefined;
}

/**
 * What the Home host passes to a widget: `index`, its place in Home's reading
 * order ("03"), for its Panel (`<Panel index={index} ...>`).
 */
export interface HomeWidgetProps {
  index?: string | undefined;
}

/**
 * A panel on Home. `order` places it among the kernel's own panels (setup 0,
 * Needs you 30, briefing 40); `size` is its width on a wide screen (wide: the
 * whole row, narrow: half, third: a third). `slot: 'briefing'` replaces the
 * kernel's briefing panel (the home-reports builder's briefing).
 *
 * `useShow` (optional) is a hook that says whether the widget has anything
 * to show here (a floor panel for an outlet that serves no tables, a channel
 * mix with one channel): Home calls it before it places and numbers the
 * panels, so a widget answering false takes no grid cell and no panel
 * number. Call only hooks inside it, the same ones on every render, and
 * answer at once (from the shell or a cheap read; while a read loads, answer
 * what is most likely). Without it the widget always takes its place.
 */
export interface HomeWidget {
  key: string;
  component: ComponentType<HomeWidgetProps>;
  order?: number | undefined;
  size: 'wide' | 'narrow' | 'third';
  perm?: string | undefined;
  slot?: 'briefing' | 'hero' | undefined;
  useShow?: (() => boolean) | undefined;
}

/** What the device frame passes to a device view. */
export interface DeviceViewProps {
  device: DeviceWho;
  outlet: OutletRef;
  /** The person switched in (null on kitchen, expo, board and display screens nobody switched into). */
  staff: StaffWho | null;
}

export interface ModuleExports {
  routes: RouteDef[];
  /**
   * Pages that open before anyone signs in (a public booking page, a QR
   * order page). Rendered alone, without a shell or a session; their
   * operations must be `perm: 'public'`.
   */
  publicRoutes?: RouteDef[] | undefined;
  nav?: NavChild[] | undefined;
  useNavTree?: (() => NavTree | null) | undefined;
  primary?: PrimaryDef[] | undefined;
  inboxSections?: InboxSection[] | undefined;
  homeWidgets?: HomeWidget[] | undefined;
  /** The full-screen job of a paired device, by kind (register: register, handheld, display; kitchen: kitchen, expo, board). */
  deviceViews?: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> | undefined;
}

export type { ReactNode };
