/** The answers of home.today and the reports.* operations (pb_hooks/lib_reports*.js). */

export interface OutletFacts {
  id: string;
  name: string;
  code: string;
  currency: string;
  timezone: string;
  locale: string;
  trading_cutoff: string;
  first_hour: number;
  kitchen: { amber_min: number; red_min: number };
}

export interface Period {
  preset: string;
  from: string;
  to: string;
  days: number;
  today: string;
  week_start: number;
  compare: { from: string; to: string } | null;
}

export interface Totals {
  checks: number;
  covers: number;
  net_minor: number;
  gross_minor: number;
  total_minor: number;
  tax_minor: number;
  discounts_minor: number;
  comps_minor: number;
  service_minor: number;
  tips_minor: number;
  refunds_minor: number;
  refunds: number;
  avg_check_minor: number;
  avg_cover_minor: number;
  voids_minor: number;
  voids: number;
  comps: number;
  discounts: number;
  no_sales: number;
}

export interface SalesRow {
  key: string | number;
  label: string;
  net_minor: number;
  checks: number;
  covers: number;
  qty: number;
  share_bp: number;
  compare_minor: number | null;
  compare_day?: string | undefined;
  kind?: string | undefined;
  count?: number | undefined;
  amount_minor?: number | undefined;
  tips_minor?: number | undefined;
}

export interface SalesFilters {
  hour: number | null;
  weekday: number | null;
  mode: string;
  staff: string;
  tender: string;
  category: string;
  item: string;
}

export interface Filtered {
  net_minor: number;
  checks: number;
  covers: number;
  avg_check_minor: number;
  qty: number;
}

export interface SalesReport {
  outlet: OutletFacts;
  period: Period;
  by: 'hour' | 'day' | 'category' | 'item' | 'staff' | 'mode' | 'tender';
  filters: SalesFilters;
  filter_labels: Record<string, string>;
  totals: Totals;
  compare_totals: Totals | null;
  rows: SalesRow[];
  filtered?: Filtered | undefined;
  compare_filtered?: Filtered | null | undefined;
  stack?: { keys: string[]; rows: { day: string; values: number[] }[] } | undefined;
  heat?: { weekday: number; hour: number; avg_minor: number }[] | undefined;
}

export interface ExceptionRow {
  id: string;
  day: string;
  at: string;
  kind: string;
  label: string;
  amount_minor: number;
  staff: string;
  staff_name: string;
  approver: string;
  reason: string;
  note: string;
  over: boolean;
  check: string;
  sale: string;
}

export interface ExceptionTotals {
  count: number;
  amount_minor: number;
  kinds: Record<string, { count: number; amount_minor: number }>;
}

export interface ExceptionsReport {
  outlet: OutletFacts;
  period: Period;
  filters: { kind: string; staff: string; reason: string; over: boolean };
  filter_labels: Record<string, string>;
  totals: ExceptionTotals;
  compare_totals: ExceptionTotals | null;
  days: { day: string; void: number; comp: number; discount: number; refund: number; count: number }[];
  by_staff: { staff: string; name: string; count: number; amount_minor: number }[];
  by_reason: { reason: string; count: number; amount_minor: number }[];
  rows: ExceptionRow[];
  more: boolean;
}

export interface TaxRate {
  key: string;
  name: string;
  label: string;
  rate_bp: number;
  inclusive: boolean;
  sales: number;
  base_minor: number;
  tax_minor: number;
  share_bp: number;
  compare_minor: number | null;
}

export interface TaxReport {
  outlet: OutletFacts;
  tax_mode: string;
  period: Period;
  rates: TaxRate[];
  totals: { sales_tax_minor: number; refunds_tax_minor: number; refunds: number; net_tax_minor: number; service_minor: number };
  compare_totals: { sales_tax_minor: number; refunds_tax_minor: number; net_tax_minor: number; rates: Record<string, number> } | null;
  days: { day: string; values: number[] }[];
}

export interface ZShift {
  id: string;
  z_number: number;
  day: string;
  device_name: string;
  opened_by_name: string;
  closed_by_name: string;
  opened_at: string;
  closed_at: string;
  float_minor: number;
  expected_minor: number;
  counted_minor: number;
  diff_minor: number;
  blind: boolean;
}

export interface ZTotals {
  shifts: number;
  expected_minor: number;
  counted_minor: number;
  over_minor: number;
  short_minor: number;
  diff_minor: number;
  off: number;
}

export interface ZReport {
  outlet: OutletFacts;
  period: Period;
  totals: ZTotals;
  compare_totals: ZTotals | null;
  shifts: ZShift[];
}

export interface StationTimes {
  station: string;
  name: string;
  tickets: number;
  avg_secs: number;
  median_secs: number;
  p90_secs: number;
  max_secs: number;
  amber: number;
  red: number;
}

export interface KitchenReport {
  outlet: OutletFacts;
  period: Period;
  filters: { station: string };
  filter_labels: Record<string, string>;
  thresholds: { amber_secs: number; red_secs: number };
  totals: StationTimes;
  compare_totals: StationTimes | null;
  stations: StationTimes[];
  hours: { hour: number; tickets: number; avg_secs: number; red: number }[];
}

/* ------------------------------------------------------------------ home */

export interface HomeRow {
  id: string;
  name: string;
  code: string;
  currency: string;
  day: string;
  net_minor: number;
  net_prev_minor: number;
  covers: number;
  covers_prev: number;
  checks: number;
  checks_prev: number;
  week: number[];
}

export interface AgentAskView {
  job: string;
  record: string;
  request: string;
  asked_at: string;
  by_name: string;
  note: string;
  source: string;
  ended_at: string;
  outcome: string;
  result: string;
  waiting: boolean;
  open: boolean;
  unanswered: boolean;
  can_retry?: boolean | undefined;
}

export interface HomeToday {
  outlet: OutletFacts;
  service_style: 'counter' | 'tables' | 'both';
  day: string;
  compare_day: string;
  now_local: string;
  now_hour: number;
  sold_ever: boolean;
  now: {
    net_minor: number;
    net_prev_minor: number;
    covers: number;
    covers_prev: number;
    checks: number;
    checks_prev: number;
    open_checks: number;
    open_checks_prev: number;
    open_total_minor: number;
    ticket_secs: number;
    ticket_secs_prev: number;
    tickets: number;
    tickets_prev: number;
  };
  /** Worked labour today from the time clock; null when the outlet has no punches (no readout). */
  labour: { minor: number; hours: number; pct_bp: number | null } | null;
  hours: { typical_days: number; rows: { hour: number; net_minor: number; checks: number; covers: number; typical_minor: number }[] };
  channels: { mode: string; net_minor: number; checks: number; share_bp: number }[];
  top_items: { item: string; name: string; qty: number; net_minor: number }[];
  tenders: { tender: string; name: string; kind: string; count: number; amount_minor: number; tips_minor: number }[];
  briefing: {
    target: { id: string; day: string; status: 'open' | 'closed' };
    latest: { id: string; day: string; text: string; at: string } | null;
    ask: AgentAskView | null;
    actions: { id: string; title: string; kind: string; to: string }[];
  };
  outlets: HomeRow[];
}
