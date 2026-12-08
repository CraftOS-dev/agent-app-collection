/**
 * The register's shapes as its operations answer them
 * (pb_hooks/lib_checks*.js, lib_sales.js, lib_cash.js, lib_days.js).
 */
import type { RegisterFiscal } from '../fiscal/types.ts';
import type { CalcRate, Totals } from '../../lib/calc.ts';
import type { GuestRow } from '../guests/types.ts';

export type CheckMode = 'dine_in' | 'takeaway' | 'delivery' | 'counter' | 'tab' | 'online' | 'qr';
export type LineState = 'held' | 'fired' | 'ready' | 'served' | 'void';

export interface LineDiscount {
  kind: 'pct' | 'amount';
  bp?: number | undefined;
  minor?: number | undefined;
  name?: string | undefined;
  by?: string | undefined;
  approver?: string | undefined;
}

export interface LineMod {
  group: string;
  option: string;
  name: string;
  kitchen_label?: string | undefined;
  delta_minor: number;
}

/** A guest allergy marked on a line, a seat or the whole check: allergen codes of the outlet's list and a note. */
export interface Allergy {
  codes: string[];
  note: string;
}

export interface CheckLine {
  id: string;
  item: string;
  name: string;
  qty: number;
  unit_minor: number;
  mods: LineMod[];
  seat: number;
  course: string;
  state: LineState;
  hold: boolean;
  fired_at: string;
  fire_at: string;
  note: string;
  tax_class: string;
  prep_min: number;
  allergens: string[];
  /** The guest's allergy (the kitchen shows it in red); null when none is marked. */
  allergy: Allergy | null;
  discount: LineDiscount | null;
  comp: boolean;
  comp_reason: string;
  void_reason: string;
  approver: string;
  added_kind: string;
  totals: { gross: number; comp: number; line_discount: number; check_discount: number; net: number; tax_included: number; tax_added: number } | null;
}

export interface Payment {
  id: string;
  tender: string;
  tender_name: string;
  kind: string;
  amount_minor: number;
  tip_minor: number;
  tendered_minor: number;
  change_minor: number;
  rounding_minor: number;
  ref: string;
  status: 'ok' | 'void';
  staff_name: string;
  at: string;
}

export interface MoneyState {
  total: number;
  rounding: number;
  due: number;
  paid: number;
  balance: number;
  tips: number;
}

export interface CheckSummary {
  id: string;
  outlet: string;
  number: number;
  day: string;
  mode: CheckMode;
  status: 'open' | 'paid' | 'void' | 'merged';
  table: string;
  table_label: string;
  covers: number;
  name: string;
  label: string;
  staff: string;
  staff_name: string;
  source: string;
  opened_at: string;
  first_sent_at: string;
  printed_at: string;
  closed_at: string;
  version: number;
  training: boolean;
  agent_draft: boolean;
  sale: string;
  note: string;
  discounts: LineDiscount[];
  service_charge: { waived?: boolean | undefined };
  split: { even?: number | undefined };
  /** Allergies marked on the whole check ('all', with `guest` when it came from the guest on the check) or on a seat ('2'). */
  allergies: Record<string, (Allergy & { guest?: string | undefined }) | undefined>;
  /** The guest on the check (guests module) and the booking it was seated from ('' when none). */
  guest: string;
  booking: string;
  total_minor: number;
  balance_minor: number;
  paid_minor: number;
  counts: { lines: number; held: number; fired: number; ready: number };
}

export interface CheckView extends CheckSummary {
  /** The guest on the check as the guests module shows them (name, visits, VIP, allergies, points), or null. */
  guest_profile: GuestRow | null;
  lines: CheckLine[];
  totals: Totals & { money?: MoneyState | undefined };
  payments: Payment[];
  money: MoneyState;
  courses: { fired: number; total: number };
}

export interface Tender {
  code: string;
  name: string;
  kind: 'cash' | 'card' | 'wallet' | 'qr' | 'voucher' | 'account' | 'other' | 'platform';
  active?: boolean | undefined;
}

export interface MenuCategory {
  id: string;
  name: string;
  icon?: string | undefined;
  sort?: number | undefined;
  course?: string | undefined;
}

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  prices?: Record<string, number> | undefined;
  price_minor?: number | undefined;
  /** Its modifier groups, in order. */
  groups?: string[] | undefined;
  /** It has a group with a minimum: the modifiers open before it is added. */
  required?: boolean | undefined;
  course?: string | undefined;
  allergens?: string[] | undefined;
  photo?: string | undefined;
  favourite?: boolean | undefined;
  tax_class?: string | undefined;
  /** The price before an open price window. */
  base_minor?: number | undefined;
  eighty_six?: { until: string } | null | undefined;
}

export interface ModifierGroup {
  id: string;
  name: string;
  min: number;
  max: number;
  free?: number | undefined;
}

export interface ModifierOption {
  id: string;
  group: string;
  name: string;
  delta_minor: number;
  default?: boolean | undefined;
}

export interface MenuGrid {
  categories: MenuCategory[];
  items: MenuItem[];
  groups: ModifierGroup[];
  options: ModifierOption[];
  eighty_six: { item: string; option?: string | undefined; until?: string | undefined }[];
}

export interface Preset {
  id: string;
  name: string;
  kind: 'pct' | 'amount' | 'comp';
  value: number;
  scope: 'line' | 'check';
}

export interface Shift {
  id: string;
  outlet: string;
  device: string;
  device_name: string;
  opened_by_name: string;
  opened_at: string;
  day: string;
  float: Record<string, number>;
  float_minor: number;
  status: 'open' | 'closed';
  blind: boolean;
  closed_at: string;
  closed_by_name: string;
  z_number: number;
  note: string;
  counted?: Record<string, number> | undefined;
  counted_minor?: number | undefined;
  expected_minor?: number | undefined;
  diff_minor?: number | undefined;
  report?: ShiftReport | null | undefined;
  currency?: string | undefined;
  outlet_name?: string | undefined;
  denominations?: Denomination[] | undefined;
}

export interface ShiftReport {
  float_minor: number;
  tenders: { tender: string; name: string; kind: string; count: number; amount_minor: number; tips_minor: number; rounding_minor: number }[];
  taken_minor: number;
  tips_minor: number;
  checks: number;
  refunds: { tender: string; kind: string; count: number; amount_minor: number }[];
  refunds_minor: number;
  moves: { id: string; kind: 'in' | 'out' | 'drop' | 'no_sale'; amount_minor: number; reason: string; note: string; by_name: string; approver: string; at: string }[];
  /** null in a cashier's X report while drawers close blind (the cash stays unknown to whoever counts it) */
  cash: { float_minor: number; sales_minor: number; in_minor: number; out_minor: number; drops_minor: number; refunds_minor: number; no_sales: number; expected_minor: number } | null;
  expected_minor: number | null;
  counted_minor?: number | undefined;
  diff_minor?: number | undefined;
}

export interface Denomination {
  value_minor: number;
  kind: 'note' | 'coin';
}

export interface TableRef {
  id: string;
  label: string;
  area: string;
  area_name: string;
  seats: number;
  kind: string;
  status: string;
  check: string;
}

export interface Seller {
  id: string;
  name: string;
  colour: number;
  role: string;
}

export interface Reason {
  rule: string;
  code: string;
  label: string;
}

export interface RegisterSettings {
  exception_minor: number;
  agent_auto_fire: boolean;
  pace: boolean;
  blind_close: boolean;
  after_pay: 'ask' | 'print' | 'none';
}

export interface RegisterState {
  outlet: {
    id: string;
    name: string;
    code: string;
    currency: string;
    locale: string;
    timezone: string;
    tax_mode: 'inclusive' | 'exclusive';
    tenders: Tender[];
    tips: { enabled?: boolean | undefined; presets_pct?: number[] | undefined; basis?: 'pre_tax' | 'post_tax' | undefined };
    service_charge: { rate_bp?: number | undefined; applies?: string | undefined; party_min?: number | undefined; taxable?: boolean | null | undefined; label?: string | undefined; blocked?: { option: string; reason: string; code: string } | null | undefined };
    rounding: { cash_step_minor?: number | undefined; mode?: string | undefined };
  };
  rates: { dine_in: CalcRate[]; takeaway: CalcRate[]; delivery: CalcRate[] };
  service_class: string;
  menu: MenuGrid;
  courses: { code: string; name: string; sort: number }[];
  /** The outlet's allergen list (code and name), for marking a guest allergy. */
  allergens: { code: string; name: string }[];
  checks: CheckSummary[];
  tables: TableRef[];
  presets: Preset[];
  staff: Seller[];
  shift: Shift | null;
  day: { id: string; day: string; status: string };
  settings: RegisterSettings;
  me: { kind: string; staff: string; name: string; limits: { discount_pct_max?: number | undefined; comp_minor_max?: number | null | undefined; void_after_fire?: boolean | undefined; refund?: boolean | undefined; cash?: boolean | undefined; reopen?: boolean | undefined; no_sale?: boolean | undefined; price_override?: boolean | undefined }; training: boolean; device: string; device_kind: string; sees_cash: boolean };
  reasons: { void_fired: Reason[]; comp_over: Reason[]; refund: Reason[] };
  can_email: boolean;
  public_base_url: string;
  business_name: string;
  check?: CheckView | undefined;
  /** Fiscal signing (lib_fiscal.registerView): blocked while the law asks for a device and none is connected. */
  fiscal?: RegisterFiscal | undefined;
}

export interface SaleLine {
  key: string;
  item: string;
  name: string;
  qty: number;
  unit_minor: number;
  mods: { name: string; delta_minor: number }[];
  seat: number;
  gross: number;
  comp: number;
  line_discount: number;
  check_discount: number;
  net: number;
  tax_included: number;
  tax_added: number;
  discount: string;
  comp_reason: string;
}

export interface SalePayment {
  id: string;
  tender: string;
  tender_name: string;
  kind: string;
  amount_minor: number;
  tip_minor: number;
  tendered_minor: number;
  change_minor: number;
  rounding_minor: number;
  ref: string;
  at: string;
  staff_name: string;
}

export interface Refund {
  id: string;
  number: number;
  refund_no: string;
  day: string;
  kind: 'lines' | 'full' | 'reopen';
  lines: { key: string; name: string; qty: number; amount_minor: number; tax_minor: number }[];
  amount_minor: number;
  tender: string;
  reason: string;
  staff_name: string;
  approver: string;
  at: string;
}

export interface SaleSummary {
  id: string;
  number: number;
  receipt_no: string;
  check: string;
  day: string;
  mode: string;
  currency: string;
  total_minor: number;
  net_minor: number;
  tax_minor: number;
  tips_minor: number;
  rounding_minor: number;
  paid_minor: number;
  refunded_minor: number;
  covers: number;
  table_label: string;
  staff_name: string;
  training: boolean;
  closed_at: string;
  printed: number;
  tenders: string[];
}

export interface SaleView extends SaleSummary {
  totals: Totals;
  lines: SaleLine[];
  payments: SalePayment[];
  tax: Totals['taxes'];
  discount_minor: number;
  comp_minor: number;
  service_minor: number;
  header: { business: string; outlet: string; code: string; address: string; city: string; phone: string; email: string; tax_id_label: string; tax_id: string; lines: string[]; footer: string[]; legends: string[]; show_tax_breakdown: boolean; currency: string; locale: string; timezone: string };
  hash: string;
  token: string;
  receipt_email: string;
  refunds: Refund[];
  refundable_minor: number;
  copy?: boolean | undefined;
  refund?: Refund | undefined;
}

export interface PayAnswer {
  check: CheckView;
  closed: boolean;
  sale: SaleView | null;
  change_minor: number;
  /** Lines sent to the kitchen by this payment (a paid counter order goes to the kitchen). */
  sent: string[];
  balance_minor: number;
  replayed: boolean;
}

export interface DaySummary {
  day: string;
  sales: number;
  gross_minor: number;
  refunds_minor: number;
  total_minor: number;
  net_minor: number;
  tax_minor: number;
  discounts_minor: number;
  comps_minor: number;
  service_minor: number;
  tips_minor: number;
  rounding_minor: number;
  covers: number;
  avg_check_minor: number;
  modes: { mode: string; count: number; total_minor: number }[];
  tenders: { tender: string; name: string; kind: string; count: number; amount_minor: number; tips_minor: number }[];
  voids: { count: number; amount_minor: number };
  comps: { count: number; amount_minor: number };
  discounts: { count: number; amount_minor: number };
  refunds: { count: number; amount_minor: number };
  no_sales: number;
  reopens: number;
  shifts: { z_number: number; expected_minor: number; counted_minor: number; diff_minor: number }[];
  cash_diff_minor: number;
}

export interface AskView {
  job: string;
  record: string;
  asked_at: string;
  ended_at: string;
  open: boolean;
  can_retry: boolean;
  unanswered: boolean;
  result: string;
}

export interface Blocker {
  kind: 'check' | 'shift';
  id: string;
  number?: number | undefined;
  label?: string | undefined;
  table_label?: string | undefined;
  name?: string | undefined;
  staff_name?: string | undefined;
  total_minor?: number | undefined;
  device_name?: string | undefined;
  opened_by_name?: string | undefined;
  opened_at?: string | undefined;
}

export interface DayView {
  id: string;
  outlet: string;
  outlet_name?: string | undefined;
  currency: string;
  day: string;
  status: 'open' | 'closed';
  opened_at: string;
  closed_at?: string | undefined;
  closed_by?: string | undefined;
  summary: DaySummary | null;
  briefing: string;
  briefing_at?: string | undefined;
  ask: AskView | null;
  blockers?: Blocker[] | undefined;
  earlier_open?: string[] | undefined;
}

export interface ExceptionView {
  id: string;
  outlet: string;
  day: string;
  /** The register's kinds, and the team's (plain code writes missed clock-outs and overtime risks). */
  kind: 'void' | 'comp' | 'discount' | 'refund' | 'no_sale' | 'cash_diff' | 'reopen' | 'missed_clock_out' | 'overtime_risk';
  check: string;
  sale: string;
  shift: string;
  label: string;
  amount_minor: number;
  staff_name: string;
  approver: string;
  reason: string;
  note: string;
  note_by: string;
  note_at: string;
  over: boolean;
  at: string;
  ask: AskView | null;
}

export interface DisplayView {
  business: string;
  outlet: { id: string; name: string; currency: string; locale: string };
  linked: boolean;
  registers?: { id: string; name: string; kind: string }[] | undefined;
  register?: { id: string; name: string } | undefined;
  phase: 'idle' | 'order' | 'pay' | 'done';
  check: {
    id: string;
    number: number;
    label: string;
    status: string;
    lines: { id: string; name: string; qty: number; mods: string[]; comp: boolean; net: number }[];
    totals: { subtotal_minor: number; discounts_minor: number; service_minor: number; service_label: string; tax_added_minor: number; tax_minor: number; total_minor: number };
    money: MoneyState;
  } | null;
  data?: { change_minor?: number | undefined; paid_minor?: number | undefined; tip_minor?: number | undefined; due_minor?: number | undefined } | undefined;
}
