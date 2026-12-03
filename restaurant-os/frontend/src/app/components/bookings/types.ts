/**
 * Bookings as the operations answer them (pb_hooks/lib_bookings*.js).
 * Days are 'YYYY-MM-DD' and times 'HH:MM' on the outlet's clock; *_at are
 * PocketBase UTC dates.
 */

export type BookingStatus = 'booked' | 'confirmed' | 'late' | 'seated' | 'finished' | 'cancelled' | 'no_show';
export type BookingSource = 'phone' | 'walk_in' | 'online' | 'agent' | 'google' | 'other';
export type WaitStatus = 'waiting' | 'notified' | 'seated' | 'left' | 'cancelled';
export type Band = '1-2' | '3-4' | '5-6' | '7+';
export type Occasion = 'birthday' | 'anniversary' | 'date' | 'business' | 'celebration';
export type DepositStatus = 'none' | 'requested' | 'taken' | 'refunded' | 'forfeited';

export interface Allergies {
  codes: string[];
  note: string;
}

export interface Deposit {
  status: DepositStatus;
  policy?: string | undefined;
  amount_minor?: number | undefined;
  currency?: string | undefined;
  ref?: string | undefined;
}

export interface Reminder {
  at: string;
  channel?: string | undefined;
  status?: string | undefined;
  skipped?: string | undefined;
  error?: string | undefined;
}

export interface Booking {
  id: string;
  outlet: string;
  guest: string;
  name: string;
  phone: string;
  email: string;
  party: number;
  day: string;
  time: string;
  end: string;
  shift: string;
  tables: string[];
  table_labels: string[];
  status: BookingStatus;
  source: BookingSource;
  note: string;
  occasion: Occasion | '';
  allergies: Allergies;
  deposit: Deposit;
  check: string;
  seated_at: string;
  finished_at: string;
  starts_at: string;
  ends_at: string;
  turn_min: number;
  quote_min: number;
  quoted_at: string;
  ready_at: string;
  reminders: Record<string, Reminder>;
  offer: { check: string; number: number; table: string; at: string } | null;
  by_name: string;
  status_at: string;
  created: string;
  token?: string | undefined;
}

export interface BookingFull extends Booking {
  guest_profile: { id: string; name: string; visits: number; no_shows: number; vip: boolean; notes: string; allergies: Allergies } | null;
  history: { at: string; who: string; summary: string }[];
}

export interface Pacing {
  default_covers: number | null;
  per_slot: Record<string, number>;
}

export interface Shift {
  id: string;
  outlet: string;
  name: string;
  days: number[];
  from: string;
  to: string;
  slot_min: number;
  pacing: Pacing;
  turn: Record<Band, number>;
  max_party: number;
  online: boolean;
  active: boolean;
  sort: number;
}

export interface SlotLoad {
  time: string;
  pacing: number | null;
  booked: number;
  seated: number;
}

export interface DayShift extends Shift {
  slots: SlotLoad[];
  capacity: number;
}

export interface BTable {
  id: string;
  label: string;
  area: string;
  area_name: string;
  kind: 'table' | 'bar_seat';
  seats: number;
  seats_min: number;
  availability: 'online' | 'in_house' | 'walk_in';
  combinable: boolean;
}

export interface Block {
  id: string;
  day: string;
  from: string;
  to: string;
  tables: string[];
  reason: string;
  by_name?: string | undefined;
}

export interface WaitEntry {
  id: string;
  outlet: string;
  guest: string;
  name: string;
  phone: string;
  party: number;
  quote_min: number;
  first_quote_min: number;
  quoted_at: string;
  status: WaitStatus;
  notified_at: string;
  seated_at: string;
  left_at: string;
  table: string;
  table_label: string;
  source: 'walk_in' | 'remote';
  note: string;
  day: string;
  actual_min: number;
  booking: string;
  reminders: Record<string, Reminder>;
  created: string;
  token?: string | undefined;
}

export interface Prompt {
  kind: 'late' | 'no_show' | 'offer';
  booking: string;
  check?: string | undefined;
  number?: number | undefined;
  table?: string | undefined;
}

export interface DayCounts {
  bookings: number;
  covers: number;
  seated: number;
  finished: number;
  late: number;
  no_show: number;
  cancelled: number;
  walk_ins: number;
  waiting: number;
}

export interface DayData {
  outlet: { id: string; name: string; currency: string; timezone: string; slug: string };
  day: string;
  today: string;
  now: string;
  now_min: number;
  /** The last seating after midnight of a shift past midnight on this day (minutes on the clock), or -1: earlier times are its night. */
  night_until?: number | undefined;
  shifts: DayShift[];
  has_shifts: boolean;
  tables: BTable[];
  areas: { id: string; name: string }[];
  bookings: Booking[];
  blocks: Block[];
  waitlist: WaitEntry[];
  counts: DayCounts;
  prompts: Prompt[];
  settings: { late_after_min: number; no_show_after_min: number };
}

export interface Slot {
  time: string;
  shift: string;
  shift_name: string;
  end?: string | undefined;
  turn?: number | undefined;
  ok: boolean;
  /** The time is after midnight: the guest comes the calendar day after the booking's day. */
  next_day?: boolean | undefined;
  reason: '' | 'past' | 'lead' | 'blocked' | 'closed' | 'party' | 'tables' | 'pacing';
  tables_free?: number | undefined;
  covers_left?: number | null | undefined;
  tables?: string[] | undefined;
}

export interface Quote {
  quote_min: number | null;
  ready: boolean;
  table: string;
  table_label: string;
  ahead: number;
  party: number;
}

export interface Policies {
  late_after_min: number;
  no_show_after_min: number;
  reminder_hours: number[];
  confirmation: boolean;
  channels: ('whatsapp' | 'sms' | 'email')[];
  cancel_hours: number;
  deposit: { on: boolean; min_party: number; amount_minor: number; per: 'person' | 'booking' };
  slow_fill_pct: number;
}

export interface PublicSettings {
  on: boolean;
  lead_min: number;
  days_ahead: number;
  note: string;
  waitlist: boolean;
}

export interface BookingSettings {
  outlet: string;
  policies: Policies;
  public: PublicSettings;
  slug: string;
  base: string;
  book_path: string;
  wait_path: string;
  book_link: string;
  wait_link: string;
  currency: string;
}

export interface ShiftList {
  shifts: Shift[];
  measured: Record<Band, { n: number; median: number | null; avg: number | null }>;
  defaults: { turn: Record<Band, number>; pacing: number; slot_min: number };
}

export interface Week {
  outlet: string;
  today: string;
  has_shifts: boolean;
  days: { day: string; covers: number; bookings: number; capacity: number }[];
  shifts: { shift: string; name: string; from: string; to: string; booked: number; seated: number; walk_ins: number; capacity: number }[];
}

export interface Seated {
  booking: Booking;
  check: { id: string; number: number; table: string };
}

export interface GuestHit {
  id: string;
  name: string;
  phone: string;
  email: string;
  visits?: number | undefined;
  no_shows?: number | undefined;
  vip?: boolean | undefined;
  allergies?: Allergies | undefined;
}

export const BOOKING_READS = ['bookings', 'waitlist', 'booking_shifts', 'booking_blocks', 'booking_settings', 'checks', 'floor_items', 'areas'];
export const BANDS: Band[] = ['1-2', '3-4', '5-6', '7+'];
export const OCCASIONS: Occasion[] = ['birthday', 'anniversary', 'date', 'business', 'celebration'];
export const WAITING: BookingStatus[] = ['booked', 'confirmed', 'late'];
