/** Shapes of the packs operations (pb_hooks/lib_packs_ops.js). */
import type { AgentAsk } from '../agent.tsx';

export type PackStatus = 'active' | 'draft' | 'retired';
export type PackLevel = 'country' | 'state' | 'city';
export type Src = number | number[];

export interface Source {
  title: string;
  url?: string | undefined;
  retrieved: string;
  note?: string | undefined;
}

export interface VectorCount {
  passed: number;
  failed: number;
  waiting: number;
  total: number;
}

/** packs.list row */
export interface PackRow {
  id: string;
  code: string;
  name: string;
  country: string;
  region: string;
  level: PackLevel;
  parent: string;
  version: string;
  status: PackStatus;
  effective_from: string;
  effective_to: string;
  domains: string[];
  vectors: VectorCount;
  unknowns: number;
  sources: number;
  built_in: boolean;
  made_by: '' | 'builtin' | 'person' | 'agent';
  made_by_name: string;
  activated_by: string;
  activated_at: string;
  ask: AgentAsk | null;
}

export interface TaxRow {
  key: string;
  class: string;
  class_name?: string | undefined;
  name: string;
  label?: string | undefined;
  rate_bp: number | null;
  mode: string;
  stack_order?: number | undefined;
  compound?: boolean | undefined;
  inclusive?: boolean | null | undefined;
  effective_from?: string | undefined;
  effective_to?: string | undefined;
  src?: Src | undefined;
  code?: string | undefined;
}

export interface InfoItem {
  text: string;
  src?: Src | undefined;
}

export interface ForbiddenItem {
  option: string;
  reason: string;
  from?: string | undefined;
  to?: string | undefined;
  scope?: string[] | null | undefined;
  allow_if?: string | undefined;
  src?: Src | undefined;
}

export interface PackData {
  tax?: { mode?: { value: string; src: Src }; service_taxable?: { value: boolean; src: Src }; rows?: TaxRow[]; info?: InfoItem[] } | undefined;
  fees?: { forbidden?: ForbiddenItem[]; info?: InfoItem[] } | undefined;
  labour?: { jurisdiction?: string; rules?: Record<string, unknown>; src?: Src; min_wage?: MinWage; info?: InfoItem[] } | undefined;
  consent?: (Record<string, unknown> & { info?: InfoItem[] }) | undefined;
  food?: { allergen_list?: string; src?: Src; info?: InfoItem[] } | undefined;
  payments?: { rounding?: { cash_step_minor: number; mode: string; src: Src }; tenders?: { code: string; name: string; kind: string; src: Src }[]; info?: InfoItem[] } | undefined;
  documents?: { legends?: { text: string; src: Src }[]; info?: InfoItem[] } | undefined;
  fiscal?: { required?: boolean; kind?: string; src?: Src; info?: InfoItem[] } | undefined;
}

export interface MinWage {
  amount_minor: number;
  per: 'hour' | 'month' | 'week';
  currency: string;
  from: string;
  label: string;
  src?: Src | undefined;
}

export interface Unknown {
  key: string;
  label: string;
  kind: 'value' | 'confirm' | 'figure';
  type: 'rate_bp' | 'minor' | 'bool' | 'day' | 'text' | 'int';
  path?: string | undefined;
  vector?: string | undefined;
  field?: string | undefined;
  why?: string | undefined;
}

export interface Problem {
  what: string;
  field?: string | undefined;
  expected?: unknown;
  actual?: unknown;
  message?: string | undefined;
}

export interface VectorResult {
  name: string;
  kind: string;
  day: string;
  reference: string;
  status: 'pass' | 'fail' | 'waiting';
  problems: Problem[];
}

export interface Vector {
  name: string;
  kind: 'tax' | 'labour' | 'forbidden' | 'data';
  day: string;
  reference: string;
  source: string;
  input: Record<string, unknown>;
  expect: Record<string, unknown>;
  result: VectorResult | null;
}

/** packs.get */
export interface PackDetail {
  pack: PackRow & { data: PackData; sources: Source[]; unknowns: Unknown[]; gaps: string[]; notes: string; vectors: Vector[] };
  country_name: string;
  currency: string;
  readiness: { ok: boolean; reasons: string[] };
  problems: { path: string; message: string }[];
  vectors: VectorCount;
  versions: PackRow[];
  against: PackRow | null;
  diff: { path: string; before: unknown; after: unknown }[];
  in_use: { outlet: string; name: string; version: string; applied_at: string }[];
  ask: AgentAsk | null;
  ask_on: string;
  can: { activate: boolean; retire: boolean; complete: boolean; discard: boolean; ask: boolean };
}

export interface PlanAdd {
  code: string;
  class: string;
  name: string;
  label: string;
  rate_bp: number;
  mode: string;
  effective_from: string;
  effective_to: string;
}

export interface PlanRow {
  id: string;
  label: string;
  class_code: string;
  rate_bp: number;
  mode: string;
  new_to?: string | undefined;
  effective_from?: string | undefined;
  source: string;
}

export interface LabourSide {
  country: string;
  region: string;
  rules: Record<string, unknown>;
  exists?: boolean | undefined;
}

/** outlet-packs.preview plan */
export interface Plan {
  from: string;
  nothing: boolean;
  tax: { add: PlanAdd[]; end: PlanRow[]; remove: PlanRow[]; same: boolean };
  fields: { field: string; before: unknown; after: unknown; code: string }[];
  tenders: { code: string; name: string; kind: string; from: string }[];
  legends: string[];
  labour: { before: LabourSide; after: LabourSide; code: string } | null;
  notes: string[];
}

export interface ApplyRow {
  id: string;
  outlet: string;
  pack: string;
  code: string;
  version: string;
  from: string;
  applied_at: string;
  applied_by: string;
  status: 'applied' | 'undone';
  undone_at: string;
  undone_by: string;
  note: string;
  counts: { tax_added: number; tax_ended: number; tax_removed: number; fields: number; tenders: number; legends: number; labour: number };
}

export interface LevelView {
  level: PackLevel;
  code: string;
  name: string;
  status: PackStatus | 'none';
  id: string;
  version: string;
  effective_from: string;
  vectors: VectorCount | null;
  sources: number;
  unknowns?: number | undefined;
  applied: { id: string; version: string; applied_at: string; applied_by: string; from: string } | null;
}

export interface RuleForbidden {
  option: string;
  reason: string;
  code: string;
  level: string;
  from: string;
  to: string;
  scope: string[] | null;
  allow_if: string;
  src: Source[];
  state: 'forbidden' | 'partial' | 'allowed' | 'pending';
}

export interface PendingChange {
  day: string;
  kind: 'tax' | 'fee' | 'labour';
  code: string;
  label?: string | undefined;
  class_code?: string | undefined;
  rate_bp?: number | undefined;
  mode?: string | undefined;
  applied?: boolean | undefined;
  option?: string | undefined;
  reason?: string | undefined;
  key?: string | undefined;
  value?: unknown;
}

/** outlet-packs.get */
export interface OutletRulesView {
  outlet: { id: string; name: string; country: string; country_name: string; region: string; city: string; currency: string; tax_mode: string };
  today: string;
  levels: LevelView[];
  cities: { code: string; name: string; status: string }[];
  stack: { code: string; version: string; id: string; level: PackLevel }[];
  domains: { tax?: { rows: (TaxRow & { code: string })[]; mode: string | null; service_taxable: boolean | null } };
  forbidden: RuleForbidden[];
  service: { auto: boolean; rate_bp: number | null; applies: string; label: string; blocked: { option: string; reason: string; code: string } | null };
  confirmations: { fee_disclosed?: { at: string; by_name: string } | undefined };
  needs: string[];
  pending: PendingChange[];
  preview: Plan | null;
  up_to_date: boolean;
  history: ApplyRow[];
  sources: { key: string; title: string; url: string; retrieved: string; code: string }[];
  can: { apply: boolean; settings: boolean };
}
