/**
 * Kernel shapes as the operations answer them (reference/notes/kernel-contract.md).
 * Modules keep their own types next to their pages.
 */

export type Level = 'none' | 'view' | 'edit' | 'full';

/** Modules for permission levels (BUILD_SPEC 3.1). */
export type Module = 'service' | 'register' | 'kitchen' | 'menu' | 'bookings' | 'guests' | 'reach' | 'channels' | 'stock' | 'safety' | 'team' | 'money' | 'reports' | 'admin';

export const MODULES: Module[] = ['service', 'register', 'kitchen', 'menu', 'bookings', 'guests', 'reach', 'channels', 'stock', 'safety', 'team', 'money', 'reports', 'admin'];

/** What a paired device is for (BUILD_SPEC 3.3.3). */
export type DeviceKind = 'register' | 'handheld' | 'kitchen' | 'expo' | 'host' | 'kiosk' | 'board' | 'display';

export const DEVICE_KINDS: DeviceKind[] = ['register', 'handheld', 'kitchen', 'expo', 'host', 'kiosk', 'board', 'display'];

/** Device kinds that open on the staff tiles: a person switches in with their PIN before working (kitchen, expo, board and display work without one). */
export const PERSON_KINDS: ReadonlySet<DeviceKind> = new Set<DeviceKind>(['register', 'handheld', 'host', 'kiosk']);

export type ServiceStyle = 'counter' | 'tables' | 'both';

export type TaxMode = 'inclusive' | 'exclusive';

export interface RoleRef {
  code: string;
  name: string;
}

/** What a role may do at the point of action (BUILD_SPEC 3.3.4). */
export interface RoleLimits {
  discount_pct_max?: number | null | undefined;
  comp_minor_max?: number | null | undefined;
  refund?: boolean | undefined;
  void_after_fire?: boolean | undefined;
  cash?: boolean | undefined;
  approve?: boolean | undefined;
  drawer_x?: boolean | undefined;
}

/** An outlet as the shell lists it. */
export interface OutletRef {
  id: string;
  name: string;
  code: string;
  country: string;
  currency: string;
  locale: string;
  timezone: string;
  tax_mode: TaxMode;
  /** The language guest pages and texts use ('en', 'ar', 'ms'); staff screens default to it. */
  language?: string | undefined;
}

export interface MemberWho {
  id: string;
  name: string;
  email: string;
  role: RoleRef | null;
  levels: Partial<Record<Module, Level>>;
  limits?: RoleLimits | undefined;
  /** Outlet ids this member is limited to; empty means all. */
  outlets: string[];
  owner?: boolean | undefined;
  admin?: boolean | undefined;
  /** The staff record this member also is ('' when none). */
  staff?: string | undefined;
  lands_on?: string | undefined;
  /** The language this member chose (Your account); '' follows the outlet. */
  language?: string | undefined;
}

/** A device's own settings (devices.prefs). */
export interface DevicePrefs {
  /** 'host' follows the host theme. */
  theme?: 'host' | 'light' | 'dark' | undefined;
  text_size?: 'normal' | 'large' | 'larger' | undefined;
  layout?: string | undefined;
  printer?: string | undefined;
  language?: string | undefined;
  receipt_width?: 58 | 80 | undefined;
  /** Minutes idle before the person is switched out; 0 or null never. */
  auto_lock_min?: number | null | undefined;
}

export interface DeviceWho {
  id: string;
  name: string;
  kind: DeviceKind;
  outlet: string;
  station: string;
  prefs: DevicePrefs;
}

/** The person switched in on a device. */
export interface StaffWho {
  id: string;
  name: string;
  display_name: string;
  /** One of the 12 staff colours (1 to 12). */
  colour: number;
  role: RoleRef | null;
  levels: Partial<Record<Module, Level>>;
  limits: RoleLimits;
  /** Training mode: their sales never count. */
  training?: boolean | undefined;
}

export type SetupStepKey = 'menu' | 'floor' | 'devices' | 'staff' | 'outlet';

export interface SetupStep {
  key: SetupStepKey | string;
  /** The server's words for the step (the screen uses its own when it knows the key). */
  label: string;
  done: boolean;
  /** A hash route ('#/menu', '#/settings/devices'). */
  to: string;
}

/** app.shell: everything the frame needs, in one read. */
export interface Shell {
  who: {
    kind: 'member' | 'device' | 'agent';
    member?: MemberWho | undefined;
    device?: DeviceWho | undefined;
    staff?: StaffWho | null | undefined;
  };
  business: { name: string; service_style: ServiceStyle; setup: { done: boolean; steps: SetupStep[] } };
  outlets: OutletRef[];
  /** The current outlet's id. */
  outlet: string;
  /** Shipped modules (a module is shipped when any cat_<module>_*.js is loaded). */
  modules: string[];
  counts: { inbox: number; proposals: number; asks_open: number; alerts: number };
  agent: { connected: boolean; last_seen: string; open_asks: number };
  /** The current outlet's trading day, 'YYYY-MM-DD'. */
  today: string;
  now: string;
}

export interface Ref {
  id: string;
  name: string;
}
