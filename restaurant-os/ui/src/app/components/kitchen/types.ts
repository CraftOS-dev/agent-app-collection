/**
 * The kitchen's shapes as its operations answer them (pb_hooks/lib_kitchen_read.js).
 */

export type Mode = 'dine_in' | 'takeaway' | 'delivery' | 'counter' | 'tab' | 'online' | 'qr';

export interface KMod {
  label: string;
  qty: number;
}

export interface KItem {
  id: string;
  line: string;
  /** '' the line itself; '1', '2' a set-meal part. */
  part: string;
  item: string;
  name: string;
  qty: number;
  mods: KMod[];
  note: string;
  /** The dish's own allergens (shown only when the outlet turns "Show dish allergens" on). */
  allergens: string[];
  /** The guest's allergy marked at the register: the red ALLERGY chip. */
  allergy: { codes: string[]; note: string } | null;
  seat: number;
  course: string;
  prep_min: number;
  state: 'open' | 'done' | 'void';
  done_at: string;
  /** Fire by prep time: not started before this ('' when it starts at once). */
  paced_until: string;
  voided_at: string;
}

export interface KTicket {
  id: string;
  check: string;
  check_status: string;
  number: number;
  table_label: string;
  name: string;
  mode: Mode | string;
  staff_name: string;
  course: string;
  note: string;
  station: string;
  station_name: string;
  fire: string;
  round: number;
  fired_at: string;
  done_at: string;
  status: 'open' | 'done';
  rush: boolean;
  recalled_at: string;
  printed_at: string;
  secs: number;
  done_by: string;
  items: KItem[];
}

export interface KStation {
  id: string;
  name: string;
  kind: 'prep' | 'bar' | 'expo' | string;
  print: boolean;
  sort: number;
}

export interface Thresholds {
  amber_min: number;
  red_min: number;
}

export interface AllDayRow {
  name: string;
  fired: number;
  held: number;
}

export interface KitchenSettings {
  outlet?: string | undefined;
  ready_by: 'stations' | 'expo';
  serve_on_bump: boolean;
  board_dwell_min: number;
  board_modes?: Mode[] | undefined;
  chime: boolean;
  /** Show each dish's own allergens on tickets and chits, small and grey (off: only guest allergies, in red). */
  show_dish_allergens: boolean;
}

interface Meta {
  outlet: { id: string; name: string };
  stations: KStation[];
  thresholds: Thresholds;
  settings: KitchenSettings;
  allergens: Record<string, string>;
  courses: Record<string, { name: string; sort: number }>;
  now: string;
  all_day: { items: AllDayRow[]; fired: number; held: number };
  counts: { open: number; rush: number; late: number; done_today: number; avg_secs: number };
}

export interface StationBoard extends Meta {
  view: 'station';
  station: KStation | null;
  tickets: KTicket[];
}

export interface ExpoStationMark {
  station: string;
  name: string;
  open: number;
  done: number;
  done_at: string;
}

export interface ExpoOrder {
  id: string;
  check: string;
  check_status: string;
  number: number;
  table_label: string;
  name: string;
  mode: Mode | string;
  staff_name: string;
  note: string;
  status: 'preparing' | 'ready' | 'collected';
  round: number;
  rush: boolean;
  fired_at: string;
  ready_at: string;
  done: boolean;
  stations: ExpoStationMark[];
  tickets: KTicket[];
}

export interface ExpoBoard extends Meta {
  view: 'expo';
  station: null;
  orders: ExpoOrder[];
}

export interface RecentStation {
  view: 'station';
  station: string;
  tickets: KTicket[];
}

export interface RecentExpo {
  view: 'expo';
  orders: { check: string; number: number; table_label: string; name: string; mode: string; status: string; ready_at: string; collected_at: string; tickets: KTicket[] }[];
}

export interface OverviewStation extends KStation {
  open: number;
  rush: number;
  amber: number;
  late: number;
  oldest_fired_at: string;
  items_open: number;
  done_today: number;
  avg_secs: number;
  screens: number;
  screens_online: number;
}

export interface Overview {
  view: 'overview';
  outlet: { id: string; name: string };
  stations: OverviewStation[];
  thresholds: Thresholds;
  settings: KitchenSettings;
  expo: { screens: number; online: number };
  board: { preparing: number; ready: number; screens: number; online: number };
  totals: { open: number; late: number; done_today: number; avg_secs: number };
  now: string;
}

export interface BoardOrders {
  outlet: { id: string; name: string };
  preparing: { number: number; mode: string; since: string }[];
  ready: { number: number; mode: string; since: string }[];
  dwell_min: number;
  modes: string[];
  now: string;
}

export interface SettingsRead {
  outlet: string;
  settings: KitchenSettings & { board_modes: Mode[] };
  thresholds: Thresholds;
  stations: KStation[];
  modes: Mode[];
}

export interface TicketRead {
  ticket: KTicket;
  outlet: { id: string; name: string };
  allergens: Record<string, string>;
  courses: Record<string, { name: string; sort: number }>;
  thresholds: Thresholds;
  show_dish_allergens: boolean;
  now: string;
}

/** What the kitchen screens reload on. */
export const KITCHEN_READS = ['kitchen_tickets', 'kitchen_items', 'kitchen_orders', 'kitchen_settings', 'stations', 'outlets', 'checks', 'check_lines'];

/** A kitchen screen's own layout, kept in its device prefs (layout: compact JSON, at most 60 characters). */
export interface ScreenLayout {
  /** The station: an id, '*' every station, '' not chosen yet. */
  st: string;
  /** Columns: 0 fits the width. */
  cols: number;
  /** 1: print chits as an image (printers without the script's fonts). */
  img: number;
}

export function readLayout(layout: string | undefined): ScreenLayout {
  const out: ScreenLayout = { st: '', cols: 0, img: 0 };
  if (layout === undefined || layout === '' || layout.charAt(0) !== '{') return out;
  try {
    const v = JSON.parse(layout) as Partial<ScreenLayout>;
    if (typeof v.st === 'string') out.st = v.st;
    if (typeof v.cols === 'number' && v.cols >= 0 && v.cols <= 10) out.cols = Math.round(v.cols);
    if (v.img === 1) out.img = 1;
  } catch {
    /* an older layout text: the defaults */
  }
  return out;
}

export function writeLayout(l: ScreenLayout): string {
  return JSON.stringify({ st: l.st, cols: l.cols, img: l.img });
}
