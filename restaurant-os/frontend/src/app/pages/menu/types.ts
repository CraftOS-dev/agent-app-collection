/**
 * The menu's shapes as the operations answer them (pb_hooks/lib_menu*.js).
 */
import type { AgentAsk } from '../../components/agent.tsx';
import { outletLocale } from '../../lib/format.ts';

export type Channel = 'dine_in' | 'takeaway' | 'delivery' | 'online' | 'qr';
export type Level = 'default' | 'takeaway' | 'delivery' | 'online';
export type Status = 'draft' | 'live' | 'archived';
export type Prices = Partial<Record<Level, number>>;

export const CHANNELS: Channel[] = ['dine_in', 'takeaway', 'delivery', 'online', 'qr'];
export const LEVELS: Level[] = ['default', 'takeaway', 'delivery', 'online'];

/** Every collection the Menu place reads (a change to any reloads it). */
export const MENU_READS = ['menu_items', 'menu_categories', 'modifier_groups', 'modifier_options', 'stations', 'courses', 'menus', 'price_windows', 'eighty_six', 'menu_imports', 'item_outlets'];

export interface Category {
  id: string;
  name: string;
  sort: number;
  icon: string;
  station: string;
  routes: Record<string, string>;
  course: string;
  active: boolean;
  station_here: string;
  counts: { live: number; draft: number; archived: number };
}

export interface SixMark {
  id: string;
  until: string;
  back_kind: string;
  reason?: string | undefined;
}

export interface ItemRow {
  id: string;
  category: string;
  name: string;
  kitchen_name: string;
  status: Status;
  price_minor: number | null;
  prices: Prices;
  outlet_prices: Prices | null;
  groups: string[];
  allergens: string[];
  diets: string[];
  plu: string;
  station: string;
  favourite: boolean;
  agent_made: boolean;
  import: string;
  photo: string;
  sort: number;
  sold_here: boolean;
  eighty_six: SixMark | null;
}

export interface Option {
  id: string;
  group: string;
  name: string;
  kitchen_label: string;
  delta_minor: number;
  item: string;
  allergens: string[];
  sort: number;
  default: boolean;
  eighty_six?: { id: string; until: string } | null | undefined;
}

export interface Group {
  id: string;
  name: string;
  kitchen_name: string;
  min: number;
  max: number;
  free: number;
  sort: number;
  options: string[];
  used_by: number;
  live: boolean;
}

export interface Station {
  id: string;
  outlet: string;
  name: string;
  kind: 'prep' | 'bar' | 'expo';
  sort: number;
  print: boolean;
  active: boolean;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  sort: number;
}

export interface Window {
  days: number[];
  from: string;
  to: string;
}

export interface MenuDef {
  id: string;
  outlet: string;
  name: string;
  channels: Channel[];
  windows: Window[];
  categories: string[];
  sort: number;
  active: boolean;
  open?: boolean | undefined;
}

export interface PriceWindow {
  id: string;
  outlet: string;
  name: string;
  days: number[];
  from: string;
  to: string;
  kind: 'pct' | 'amount';
  value: number;
  scope: { categories: string[]; items: string[] };
  levels: Level[];
  active: boolean;
  open?: boolean | undefined;
}

export interface ImportRow {
  id: string;
  status: 'waiting' | 'working' | 'done' | 'failed';
  filename: string;
  kind: 'photo' | 'pdf' | 'sheet';
  created: string;
}

export interface MenuState {
  outlet: { id: string; name: string; currency: string; locale: string; allergen_list: string };
  currency: string;
  outlets: { id: string; name: string; currency: string }[];
  categories: Category[];
  items: ItemRow[];
  groups: Group[];
  options: Option[];
  stations: Station[];
  default_station: string;
  courses: Course[];
  menus: MenuDef[];
  windows: PriceWindow[];
  eighty_six: { id: string; item: string; option: string; until: string; back_kind: string; reason: string }[];
  imports: ImportRow[];
  allergens: { code: string; name: string }[];
  diets: { code: string; name: string }[];
  icons: string[];
  tax_classes: { id: string; code: string; name: string }[];
  counts: { live: number; draft: number; archived: number; agent_drafts: number };
}

/** items.get */
export interface ItemFull {
  id: string;
  category: string;
  category_name: string;
  name: string;
  kitchen_name: string;
  description: string;
  photo: string;
  prices: Prices;
  outlet_prices: Record<string, Prices>;
  tax_class: string;
  tax_class_code: string;
  station: string;
  routes: Record<string, string>;
  course: string;
  prep_min: number;
  allergens: string[];
  diets: string[];
  plu: string;
  barcode: string;
  channels: Channel[];
  modifier_groups: string[];
  status: Status;
  outlets: string[];
  favourite: boolean;
  agent_made: boolean;
  import: string;
  published_at: string;
  at_outlet: { outlet: string; currency: string; prices: Prices | null; sold: boolean; station: string; station_name: string; station_own: string; category_station: string; course: string; eighty_six: SixMark | null };
  history: { at: string; who: string; actor_kind: string; summary: string }[];
}

/** menu-imports.get */
export interface ImportFull {
  id: string;
  outlet: string;
  filename: string;
  kind: 'photo' | 'pdf' | 'sheet';
  status: 'waiting' | 'working' | 'done' | 'failed';
  note: string;
  result: { summary?: string; added?: number; reason?: string };
  by_name: string;
  drafts: number;
  items: number;
  ask: AgentAsk | null;
  created: string;
  currency: string;
  draft_items: { id: string; name: string; category: string; category_name: string; status: Status; price_minor: number | null; description: string; allergens: string[]; diets: string[]; modifier_groups: string[]; agent_made: boolean }[];
}

/** One row of a CSV check. */
export interface CsvRow {
  line: number;
  action: 'add' | 'update' | 'unchanged' | 'skip';
  id: string;
  name: string;
  category: string;
  category_new: boolean;
  price_minor: number | null;
  status: string;
  problems: string[];
  changes?: string[] | undefined;
}

export interface CsvCheck {
  rows: CsvRow[];
  counts: { add: number; update: number; unchanged: number; skip: number };
  categories_new: string[];
  columns: string[];
  unknown_columns: string[];
}

/** Days 1 (Monday) to 7 as short names in the outlet's language. */
export function dayShort(d: number): string {
  // 2026-11-16 is a Monday.
  const date = new Date(Date.UTC(2026, 10, 15 + d, 12));
  return new Intl.DateTimeFormat(outletLocale(), { weekday: 'short', timeZone: 'UTC' }).format(date);
}
