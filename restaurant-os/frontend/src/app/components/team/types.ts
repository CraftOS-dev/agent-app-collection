/** Shapes of the team operations (lib_team*.js). */

export const TEAM_READS = ['shifts', 'schedule_weeks', 'availability', 'time_off', 'shift_swaps', 'punches', 'labour_settings', 'work_terms', 'staff', 'sales', 'timesheets', 'tip_runs', 'tip_pools', 'team_notices'];

export type WarnCode = 'overtime' | 'max_week' | 'long_day' | 'clopening' | 'break' | 'notice' | 'minor' | 'unavailable' | 'time_off' | 'time_off_pending' | 'overlap';

export interface Warning {
  code: WarnCode;
  sev: 'warn' | 'bad';
  block: boolean;
  data: Record<string, unknown>;
  text: string;
}

export interface RoleRef {
  id: string;
  code: string;
  name: string;
}

export interface Shift {
  id: string;
  week: string;
  staff: string;
  role: string;
  station: string;
  day: string;
  start: string;
  end: string;
  break_min: number;
  note: string;
  status: 'draft' | 'published' | 'cancelled';
  changed: boolean;
  made_by: string;
  paid_min: number;
  warnings: Warning[];
}

export interface Window {
  from: string;
  to: string;
}

export type Weekly = Record<string, Window[]>;

export interface TimeOffRef {
  id: string;
  from: string;
  to: string;
  part: 'full' | 'am' | 'pm';
  status: string;
  kind: string;
}

export interface Person {
  id: string;
  name: string;
  display_name: string;
  colour: number;
  /** The stored photo file name ('' or missing: initials). */
  photo?: string | undefined;
  role: RoleRef | null;
  paid_min: number;
  warnings: WarnCode[];
  availability: Weekly | null;
  time_off: TimeOffRef[];
  minor: boolean;
  away: boolean;
  has_rate: boolean;
  cost_minor?: number;
  rate_minor?: number | null;
}

export interface StripDay {
  day: string;
  sales_minor: number;
  forecast_minor: number;
  source: 'forecast' | 'override';
  samples: number;
  covers: number;
  by_hour?: number[];
  hours_min: number;
  cost_minor?: number;
  pct_bp?: number | null;
  splh_minor: number | null;
  holiday: boolean;
  status: 'good' | 'warn' | 'bad' | 'none';
}

export interface Target {
  kind: 'pct' | 'splh';
  value: number;
  band: number;
}

export interface AskView {
  job: string;
  record: string;
  request: string;
  asked_at: string;
  by_name: string;
  note: string;
  ended_at: string;
  outcome: string;
  result: string;
  waiting: boolean;
  open: boolean;
  unanswered: boolean;
  can_retry: boolean;
}

export interface WeekData {
  outlet: { id: string; name: string; currency: string; locale: string; timezone: string; country: string };
  week: string;
  days: string[];
  today: string;
  week_start: number;
  record: { id: string; status: string; published_version: number; published_at: string; published_by: string; notes: string; ask: AskView | null } | null;
  status: 'new' | 'draft' | 'published' | 'changed';
  unpublished: number;
  roles: (RoleRef & { rank: number })[];
  people: Person[];
  shifts: Shift[];
  strip: { days: StripDay[]; week: { sales_minor: number; hours_min: number; cost_minor?: number; pct_bp?: number | null; splh_minor: number | null; status?: string }; target: Target };
  rules: { name: string; country: string; region: string; verified: boolean; notice_days: number | null; min_rest_min: number | null; max_week_min: number | null; blocking: string[] };
  waiting: { swaps: number; time_off: number };
  can: { edit: boolean; publish: boolean; cost: boolean; pay: boolean };
}

export interface Punch {
  id: string;
  staff: string;
  kind: 'in' | 'out' | 'break_start' | 'break_end';
  at: string;
  day: string;
  shift: string;
  source: 'kiosk' | 'phone' | 'manager';
  device: string;
  flagged: boolean;
  flag_reason: string;
  edited_by: string;
  edit_reason: string;
  original_at: string;
  tips_declared_minor: number;
  distance_m: number | null;
}

export interface ClockState {
  staff: { id: string; name: string; display_name: string; colour: number; role: RoleRef | null };
  outlet: string;
  state: 'out' | 'in' | 'break';
  since: string;
  last: Punch | null;
  primary: 'in' | 'out' | 'break_start' | 'break_end';
  actions: ('in' | 'out' | 'break_start' | 'break_end')[];
  shift: { id: string; day: string; start: string; end: string } | null;
  next_shifts: { id: string; day: string; start: string; end: string; outlet: string; role: string }[];
  week: { week: string; scheduled_min: number; worked_min: number };
  notices: { id: string; kind: string; title: string; body: string; at: string }[];
  geofence: boolean;
  now: string;
  punch?: Punch;
  repeated?: boolean;
}

export interface SwapView {
  id: string;
  kind: 'swap' | 'give_away' | 'pick_up';
  status: 'asked' | 'accepted' | 'approved' | 'declined' | 'cancelled';
  outlet: string;
  shift: { id: string; day: string; start: string; end: string; staff: string; role: string; status: string } | null;
  other_shift: { id: string; day: string; start: string; end: string; staff: string } | null;
  from: { id: string; display_name: string; colour: number } | null;
  to: { id: string; display_name: string; colour: number } | null;
  note: string;
  decided_by: string;
  created: string;
  waiting_for?: 'manager' | 'colleague';
  warnings?: Warning[];
}

export interface TimeOff {
  id: string;
  staff: string;
  display_name: string;
  colour: number;
  from: string;
  to: string;
  part: 'full' | 'am' | 'pm';
  kind: string;
  status: 'requested' | 'approved' | 'declined' | 'cancelled';
  note: string;
  decided_by: string;
  created: string;
}

export interface AvailabilityRow {
  staff: string;
  display_name: string;
  colour: number;
  role: string;
  weekly: Weekly | null;
  notes: string;
  terms: { birth_day: string; employment: string; contract_week_min: number; ot_exempt: boolean; note: string } | null;
}

export interface SheetDay {
  day: string;
  scheduled: { id: string; start: string; end: string; break_min: number }[];
  first_in: string;
  last_out: string;
  open: boolean;
  paid_min: number;
  break_min: number;
  regular_min: number;
  ot: Record<string, number>;
  holiday_min: number;
  holiday_ot_min: number;
  holiday: boolean;
  exceptions: string[];
  punches?: Punch[];
  tips_declared_minor: number;
}

export interface Sheet {
  id: string;
  staff: { id: string; display_name: string; name?: string; colour: number; role?: RoleRef | null };
  from: string;
  to: string;
  status: 'open' | 'approved' | 'exported';
  approved_by: string;
  approved_at: string;
  days: SheetDay[];
  totals: { paid_min: number; regular_min: number; ot: { multiplier: number; minutes: number }[]; holiday_min: number; holiday_ot_min: number; break_min: number; scheduled_min: number; tips_minor: number; tips_declared_minor?: number; cost_minor?: number };
  exceptions: { day: string; code: string; text: string }[];
  currency?: string;
}

export interface PeriodData {
  outlet: string;
  currency: string;
  from: string;
  to: string;
  multipliers: number[];
  counts: { people: number; open: number; approved: number; exported: number; exceptions: number };
  sheets: Sheet[];
  can: { approve: boolean };
}

export interface Pool {
  id: string;
  outlet: string;
  name: string;
  method: 'hours' | 'points' | 'percent';
  roles: { role: string; name: string; pct?: number; points?: number }[];
  sources: { card_tips?: boolean; cash_tips?: boolean; declared_cash?: boolean; service_bp?: number };
  active: boolean;
}

export interface Share {
  staff: string;
  name: string;
  role: string;
  role_name: string;
  minutes: number;
  hours: number;
  pct?: number;
  points?: number;
  share_minor: number;
  calc: { pct?: number; pct_total?: number; total_minor: number; role_minor?: number; minutes: number; role_minutes?: number; weight?: number; weight_total?: number; points?: number | null };
  math: string;
}

export interface RunMath {
  method: string;
  roles: { role: string; name: string; pct?: number; points?: number; present: boolean; workers: number; minutes: number }[];
  absent: string[];
  pct_total: number | null;
  unassigned_minor?: number;
}

export interface Run {
  id: string;
  pool: string;
  pool_name: string;
  method: string;
  from: string;
  to: string;
  total_minor: number;
  currency: string;
  sources: { key: string; minor: number }[];
  shares: Share[];
  math: RunMath;
  status: 'draft' | 'approved' | 'exported';
  approved_by: string;
  made_by: string;
  by_name: string;
  created: string;
}

export interface Preview {
  pool: string;
  pool_name: string;
  method: string;
  from: string;
  to: string;
  currency: string;
  total_minor: number;
  sources: { key: string; minor: number }[];
  shares: Share[];
  unassigned_minor: number;
  math: RunMath;
}

export interface Rules {
  normal_day_min: number | null;
  max_day_min: number | null;
  max_span_min: number | null;
  max_week_min: number | null;
  ot: { when: 'daily_over' | 'weekly_over'; threshold_min: number; multiplier: number }[];
  holiday: { multiplier: number; ot_multiplier: number | null } | null;
  min_rest_min: number | null;
  breaks: { after_min: number; break_min: number; paid: boolean; premium_hours: number | null }[];
  notice_days: number | null;
  notice_pay: boolean;
  minor: { under_age: number; max_day_min: number | null; max_week_min: number | null; latest_end: string | null } | null;
}

export interface LabourSettings {
  outlet: string;
  currency: string;
  country: string;
  region: string;
  regions: { code: string; name: string }[];
  countries: { code: string; name: string; verified: boolean }[];
  pack: { name: string; verified: boolean; basis: string; sources: { title: string; url: string; retrieved: string }[]; rules: Rules; week_start: number; known: boolean };
  overrides: Partial<Rules>;
  rules: Rules;
  origin: Record<string, string>;
  week_start: number;
  targets: Target;
  clock: { lat: number | null; lng: number | null; radius_m: number; missed_after_min: number; open_hours: number };
  blocking: WarnCode[];
  codes: WarnCode[];
  saved: boolean;
  can: { edit: boolean };
  today: string;
}

export interface MeData {
  staff: { id: string; name: string; display_name: string; colour: number; photo?: string | undefined; role: string };
  outlet: { id: string; name: string; currency: string };
  today: string;
  clock: ClockState;
  shifts: { id: string; day: string; start: string; end: string; break_min: number; role: string; station: string; note: string; outlet: string; outlet_name: string; paid_min: number; swap: SwapView | null }[];
  open_shifts: { id: string; day: string; start: string; end: string; role: string; outlet_name: string; asked: boolean; taken: boolean }[];
  offers: SwapView[];
  swaps: SwapView[];
  availability: AvailabilityRow;
  time_off: TimeOff[];
  tips: { run: string; pool: string; from: string; to: string; hours: number; share_minor: number; currency: string }[];
}

export interface LabourToday {
  outlet: string;
  currency: string;
  day: string;
  scheduled_min: number;
  actual_min: number;
  on_now: number;
  late: number;
  sales_minor: number;
  forecast_minor: number;
  target: Target;
  splh_minor: number | null;
  has_shifts: boolean;
  scheduled_cost_minor?: number;
  actual_cost_minor?: number;
  pct_bp?: number | null;
  status: 'good' | 'warn' | 'bad' | 'none';
}

export interface LabourReport {
  outlet: string;
  currency: string;
  from: string;
  to: string;
  target: Target;
  days: { day: string; sales_minor: number; scheduled_min: number; actual_min: number; ot_min: number; splh_minor: number | null; holiday: boolean; future: boolean; scheduled_cost_minor?: number; actual_cost_minor?: number; pct_bp?: number | null; status?: string }[];
  totals: { sales_minor: number; scheduled_min: number; actual_min: number; ot_min: number; splh_minor: number | null; scheduled_cost_minor?: number; actual_cost_minor?: number; pct_bp?: number | null; status?: string };
  by_role: { role: string; actual_min: number }[];
  cost: boolean;
}
