/** The answers of the safety operations (pb/pb_hooks/lib_safety*.js). */

export type Unit = 'c' | 'f';
export type PointKind = 'fridge' | 'freezer' | 'hot_hold' | 'cooling' | 'delivery' | 'other';
export type PointState = 'ok' | 'idle' | 'due' | 'late' | 'recheck';
export type RunState = 'todo' | 'open' | 'late' | 'done' | 'missed';
export type ChecklistKind = 'opening' | 'closing' | 'cleaning' | 'custom';
export type ItemKind = 'check' | 'temp' | 'number' | 'photo' | 'note';

export interface Annotation {
  text: string;
  by: string;
  by_kind?: string | undefined;
  at: string;
}

export interface TempLog {
  id: string;
  point: string;
  value: number;
  unit: Unit;
  ok: boolean;
  action: string;
  action_code: string;
  staff: string;
  at: string;
  day: string;
  run: string;
  annotations: Annotation[];
  point_name?: string | undefined;
  point_kind?: PointKind | undefined;
  min?: number | null | undefined;
  max?: number | null | undefined;
}

export interface Point {
  id: string;
  name: string;
  kind: PointKind;
  min: number | null;
  max: number | null;
  bounds: 'max' | 'min' | 'both';
  unit: Unit;
  every_min: number;
  active: boolean;
  sort: number;
  note: string;
}

export interface PointNow extends Point {
  last: TempLog | null;
  logs_today: number;
  out_today: number;
  next_due: string;
  state: PointState;
}

export interface Limit {
  min: number | null;
  max: number | null;
  bounds: 'max' | 'min' | 'both';
  verified: boolean;
  src: string;
}

export interface Source {
  key: string;
  title: string;
  url: string;
  retrieved: string;
}

export interface PointsAnswer {
  outlet: string;
  day: string;
  unit: Unit;
  points: PointNow[];
  actions: { cold: string[]; hot: string[]; delivery: string[] };
  defaults: Record<PointKind, { c: Limit; f: Limit }>;
  sources: Source[];
}

export interface TodayRow {
  checklist: string;
  run: string;
  name: string;
  kind: ChecklistKind;
  due: string;
  due_at: string;
  state: RunState;
  late: boolean;
  signed: boolean;
  staff: string;
  done_at: string;
  answered: number;
  total: number;
  problems: number;
}

export interface CertSoon {
  id: string;
  kind: string;
  name: string;
  expires: string;
  staff_name: string;
  days_left: number;
}

export interface Today {
  outlet: string;
  outlet_name: string;
  day: string;
  now: string;
  time: string;
  unit: Unit;
  checklists: TodayRow[];
  points: PointNow[];
  certificates: CertSoon[];
  haccp: { status: 'none' | 'draft' | 'active'; version: number; draft: boolean };
  counts: { checks: number; done: number; due: number; late: number; missed_open: number; temps: number; temps_due: number; temps_late: number; out_today: number; certs_soon: number; certs_expired: number; labels: number };
  configured: boolean;
}

export interface Item {
  id: string;
  text: string;
  kind: ItemKind;
  required: boolean;
  min?: number | null | undefined;
  max?: number | null | undefined;
  unit?: string | undefined;
  point?: string | undefined;
}

export interface Answer {
  value: string | number | null;
  ok: boolean;
  action: string;
  action_code: string;
  note: string;
  by: string;
  by_id: string;
  at: string;
  log?: string | undefined;
  unit?: string | undefined;
}

export interface Run {
  id: string;
  checklist: string;
  outlet: string;
  day: string;
  name: string;
  kind: ChecklistKind;
  due: string;
  due_at: string;
  status: 'open' | 'done' | 'missed';
  state: RunState;
  signed: boolean;
  late: boolean;
  staff: string;
  done_at: string;
  started_by: string;
  started_at: string;
  items: Item[];
  answers: Record<string, Answer>;
  answered: number;
  total: number;
  problems: number;
  annotations: Annotation[];
  points?: Record<string, { id: string; name: string; kind: PointKind; min: number | null; max: number | null; bounds: string; unit: Unit }> | undefined;
  today?: string | undefined;
  editable?: boolean | undefined;
}

export interface Checklist {
  id: string;
  outlet: string;
  name: string;
  kind: ChecklistKind;
  days: number[];
  due: string;
  items: Item[];
  status: 'draft' | 'active' | 'archived';
  active_from: string;
  agent_made: boolean;
  made_by: string;
  note: string;
  sort: number;
  updated: string;
  items_count?: number | undefined;
  runs_30?: number | undefined;
  missed_30?: number | undefined;
  runs?: { id: string; day: string; status: string; signed: boolean; late: boolean; staff: string; done_at: string }[] | undefined;
}

export interface Starter {
  key: string;
  name: string;
  kind: ChecklistKind;
  due: string;
  days: number[];
  items: Omit<Item, 'id' | 'required'>[];
}

export interface Life {
  id: string;
  hours: number;
  basis: 'hours' | 'days';
  storage: string;
  note: string;
  agent_made: boolean;
}

export interface Target {
  key: string;
  kind: 'stock_item' | 'recipe';
  id: string;
  name: string;
  type: string;
  storage: string;
  allergens: string[];
  lives: Life[];
}

export interface LocalParts {
  day: string;
  time: string;
  weekday: number;
  offset: number;
}

export interface Label {
  id: string;
  name: string;
  stock_item: string;
  recipe: string;
  made_at: string;
  use_by: string;
  made_local: LocalParts | null;
  use_by_local: LocalParts | null;
  hours: number;
  basis: 'hours' | 'days';
  storage: string;
  qty: string;
  staff: string;
  copies: number;
  allergens: string[];
  /** The codes of `allergens`, in the same order (staff screens name them in the staff language). */
  allergen_codes?: string[] | undefined;
  batch: string;
  expired: boolean;
}

export interface Preview {
  name: string;
  made_at: string;
  use_by: string;
  made_local: LocalParts;
  use_by_local: LocalParts;
  hours: number;
  basis: 'hours' | 'days';
  storage: string;
  allergens: string[];
  allergen_codes?: string[] | undefined;
  over_rule_days: number | null;
}

export interface Hazard {
  kind: 'biological' | 'chemical' | 'physical' | 'allergen';
  text: string;
}

export interface Step {
  id: string;
  step: string;
  ccp: boolean;
  hazards: Hazard[];
  limit: string;
  monitoring: string;
  corrective: string;
  verification: string;
  records: string;
}

export interface Plan {
  id: string;
  outlet: string;
  status: 'draft' | 'active' | 'retired';
  version: number;
  points: Step[];
  made_by: string;
  made_kind: 'agent' | 'person' | 'standard' | '';
  activated_by: string;
  activated_at: string;
  retired_at: string;
  note: string;
  created: string;
  updated: string;
  gaps: { id: string; step: string; missing: string[] }[];
}

export interface CertKind {
  kind: string;
  name: string;
  per: 'staff' | 'premises';
  renew_months: number | null;
  required: boolean | null;
  verified: boolean;
  src: string;
}

export interface Cert {
  id: string;
  outlet: string;
  staff: string;
  staff_name: string;
  kind: string;
  name: string;
  number: string;
  issuer: string;
  issued: string;
  expires: string;
  has_file: boolean;
  note: string;
  active: boolean;
  agent_made: boolean;
  by_name: string;
  state: 'valid' | 'soon' | 'expired' | 'none';
  days_left: number | null;
}

export interface CertsAnswer {
  outlet: string;
  today: string;
  remind_days: number;
  kinds: CertKind[];
  sources: Source[];
  certificates: Cert[];
  missing: { staff: string; staff_name: string; kind: string; name: string }[];
  counts: { total: number; valid: number; soon: number; expired: number; missing: number };
}

export interface MatrixRow {
  item: string;
  name: string;
  category: string;
  category_name: string;
  status: string;
  recipe: boolean;
  recipe_status: string;
  codes: Record<string, 'recipe' | 'manual' | 'both'>;
  contains: string[];
  options: Record<string, string[]>;
  may: string[];
  other: string[];
  checked: { by: string; at: string; note: string; changed: boolean } | null;
}

export interface Matrix {
  outlet: string;
  outlet_name: string;
  list: string;
  allergens: { code: string; name: string; level?: string | undefined }[];
  rows: MatrixRow[];
  counts: { items: number; checked: number; changed: number; no_recipe: number };
}

export interface Records {
  outlet: string;
  outlet_name: string;
  from: string;
  to: string;
  unit: Unit;
  summary: { runs: number; done: number; late: number; missed: number; open: number; problems: number; logs: number; out: number; labels: number; certs_expired: number; certs_soon: number };
  runs: Run[];
  logs: TempLog[];
  labels: { id: string; name: string; made_at: string; use_by: string; staff: string; copies: number; storage: string }[];
  certificates: { id: string; kind: string; name: string; number: string; staff_name: string; issued: string; expires: string; state: Cert['state']; days_left: number | null }[];
  plans: { id: string; status: string; version: number; made_by: string; made_kind: string; activated_by: string; activated_at: string; retired_at: string; created: string }[];
  activity: { id: string; created: string; actor_kind: string; who: string; op: string; collection: string; record: string; summary: string }[];
}

export interface Settings {
  outlet: string;
  unit: Unit;
  grace_min: number;
  recheck_min: number;
  before_open_min: number;
  remind_days: number;
  label_size: '50x30' | '58';
}

export interface Rules {
  country: string;
  known: boolean;
  verified: boolean;
  unit: Unit;
  notes: string[];
  sources: Source[];
  labels: { max_days: number; day_one: string; verified: boolean; src: string } | null;
  certificates: CertKind[];
}
