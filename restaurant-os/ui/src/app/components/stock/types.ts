/** Answers of the stock operations (pb/pb_hooks/lib_stock_*.js). */
import type { AgentAsk } from '../agent.tsx';

export const STOCK_READS = ['stock_items', 'stock_levels', 'stock_moves', 'supplier_items', 'price_history', 'recipes', 'purchase_orders', 'invoices', 'counts', 'stock_settings', 'transfers', 'waste', 'prep_lists', 'suppliers', 'receipts_in'];

export interface UnitDef {
  name: string;
  to_count: number;
}

export interface StockRow {
  id: string;
  name: string;
  kind: 'ingredient' | 'prep' | 'packaging' | 'drink' | 'other';
  category: string;
  count_unit: string;
  units: UnitDef[];
  density_g_per_ml: number | null;
  yield_pct: number;
  cost_minor: number;
  cost_e4: number;
  storage: string;
  shelf: number;
  allergens: string[];
  active: boolean;
  agent_made: boolean;
  auto86: boolean;
  suppliers: number;
  on_hand: Record<string, number>;
  here: number;
  value_minor: number;
  par: number | null;
  reorder_at: number | null;
  below: boolean;
}

export interface ItemsAnswer {
  outlet: string;
  currency: string;
  items: StockRow[];
  total: number;
  categories: string[];
  storages: string[];
  outlets: { id: string; name: string }[];
}

export interface Move {
  id: string;
  item: string;
  name: string;
  count_unit: string;
  outlet: string;
  kind: string;
  qty: number;
  cost_minor: number;
  ref_collection: string;
  ref_id: string;
  staff: string;
  reason: string;
  at: string;
  day: string;
  reversed_by: string;
  reverses: string;
}

export interface SupplierLink {
  id: string;
  supplier: string;
  supplier_name: string;
  sku: string;
  name: string;
  pack: string;
  pack_to_count: number;
  price_minor: number;
  last_price_minor: number;
  price_changed_at: string;
  preferred: boolean;
}

export interface Suggestion {
  item: string;
  name: string;
  unit: string;
  category: string;
  on_hand: number;
  on_order: number;
  par: number | null;
  reorder_at: number;
  target: number;
  suggest: number;
  packs: number;
  pack: string;
  pack_to_count: number;
  price_minor: number;
  value_minor: number;
  supplier: string;
  supplier_name: string;
  supplier_item: string;
  lead_days: number;
  usage: number;
  why: string;
  in_drafts: { po: string; number: number }[];
}

export interface ItemFull extends StockRow {
  notes: string;
  currency: string;
  cost_text: string;
  unit_choices: string[];
  supplier_links?: undefined;
  cost_history: { at: string; unit_cost_minor: number; unit_cost_e4: number; kind: string }[];
  price_history: { at: string; price_minor: number; prev_minor: number; change_bp: number; pack_to_count: number; supplier: string }[];
  moves: Move[];
  used_in: { recipe: string; kind: string; item: string; stock_item: string; name: string }[];
  recipe?: string | undefined;
  recipe_cost_minor?: number | undefined;
  reorder: Suggestion | null;
  par_all: Record<string, { par: number | null; reorder_at: number | null }>;
}

export interface ItemFullAnswer extends Omit<ItemFull, 'suppliers'> {
  suppliers: SupplierLink[];
}

export interface ReorderGroup {
  supplier: string;
  supplier_name: string;
  lead_days: number;
  lines: Suggestion[];
  total_minor: number;
}

export interface Mover {
  link: string;
  item: string;
  name: string;
  unit: string;
  supplier: string;
  price_minor: number;
  prev_minor: number;
  change_bp: number;
  pack_to_count: number;
  at: string;
}

export interface Overview {
  outlet: string;
  currency: string;
  items: number;
  value_minor: number;
  trend: { day: string; value_minor: number }[];
  reorder: ReorderGroup[];
  below: number;
  movers: Mover[];
  counts: { open: { id: string; name: string; created: string }[]; last: { id: string; name: string; done_at: string } | null };
  orders: { draft: number; approved: number; sent: number; partial: number };
  invoices: { waiting: number; read: number; matched: number; disputed: number };
  transfers_in: number;
}

export interface CostLine {
  index: number;
  stock_item: string;
  recipe: string;
  name: string;
  qty: number;
  unit: string;
  yield_pct: number;
  note: string;
  qty_count: number | null;
  count_unit: string;
  unit_cost_minor: number;
  unit_cost_e4: number;
  cost_minor: number;
  known: boolean;
  problem: '' | 'no_cost' | 'no_conversion' | 'not_in_stock' | 'gone' | 'loop';
}

export interface CostBlock {
  total_minor: number;
  per_portion_minor: number | null;
  per_unit_minor: number | null;
  portions: number;
  yield_qty: number;
  yield_unit: string;
  known: boolean;
  lines: CostLine[];
  missing: { index: number; name: string; stock_item: string; problem: string }[];
  allergens: string[];
  price_minor: number | null;
  net_minor: number | null;
  margin_bp: number | null;
  food_cost_bp: number | null;
}

export interface RecipeLine {
  stock_item?: string | undefined;
  recipe?: string | undefined;
  name?: string | undefined;
  qty: number;
  unit: string;
  yield_pct?: number | undefined;
  note?: string | undefined;
}

export interface Recipe {
  id: string;
  item: string;
  stock_item: string;
  name: string;
  kind: 'dish' | 'prep' | 'base';
  yield_qty: number;
  yield_unit: string;
  cooking_yield_pct: number;
  lines: RecipeLine[];
  status: 'draft' | 'live';
  agent_made: boolean;
  note: string;
  updated: string;
}

export interface RecipeAnswer {
  kind: 'dish' | 'prep' | 'base';
  name: string;
  item: string;
  stock_item: string;
  recipe: Recipe | null;
  cost: CostBlock | null;
  ask: AgentAsk | null;
  review?: AgentAsk | null | undefined;
  outlet: string;
  currency: string;
  allergen_names: { code: string; name: string }[];
  item_status?: string | undefined;
  menu_allergens?: string[] | undefined;
  count_unit?: string | undefined;
}

export interface DishRow {
  item: string;
  name: string;
  category: string;
  category_name: string;
  item_status: string;
  recipe: string | null;
  status: string;
  agent_made: boolean;
  cost_minor: number | null;
  price_minor: number | null;
  net_minor: number | null;
  margin_bp: number | null;
  known: boolean;
  missing: number;
  allergens: string[];
}

export interface SubRow {
  recipe: string;
  stock_item: string;
  name: string;
  status: string;
  agent_made: boolean;
  yield_qty: number;
  yield_unit: string;
  total_minor: number;
  per_unit_minor: number | null;
  known: boolean;
  missing: number;
}

export interface RecipesList {
  outlet: string;
  currency: string;
  dishes: DishRow[];
  prep: SubRow[];
  base: SubRow[];
  counts: { dishes: number; costed: number; missing: number };
  avg_food_cost_bp: number | null;
}

export interface Supplier {
  id: string;
  name: string;
  contact: string;
  phone: string;
  email: string;
  whatsapp: string;
  order_channel: 'email' | 'whatsapp' | 'portal' | 'phone';
  lead_days: number;
  order_days: number[];
  min_order_minor: number;
  terms: string;
  active: boolean;
  agent_made: boolean;
  notes: string;
  items?: number | undefined;
  open_orders?: number | undefined;
  to_order?: number | undefined;
}

export interface GuideRow {
  id: string;
  item: string;
  item_name: string;
  unit: string;
  category: string;
  sku: string;
  name: string;
  pack: string;
  pack_to_count: number;
  price_minor: number;
  last_price_minor: number;
  price_changed_at: string;
  preferred: boolean;
  on_hand: number;
  par: number | null;
  reorder_at: number | null;
  suggest_packs: number;
  why: string;
}

export interface PoSummary {
  id: string;
  number: number;
  outlet: string;
  supplier: string;
  supplier_name: string;
  status: 'draft' | 'proposed' | 'approved' | 'sent' | 'partial' | 'received' | 'closed' | 'cancelled';
  total_minor: number;
  currency: string;
  lines: number;
  expected: string;
  sent_at: string;
  sent_via: string;
  sent_by: string;
  made_by: string;
  made_kind: string;
  created: string;
}

export interface PoLine {
  key: string;
  supplier_item: string;
  stock_item: string;
  name: string;
  sku: string;
  pack: string;
  pack_to_count: number;
  unit: string;
  qty_packs: number;
  price_minor: number;
  reason: string;
  received_packs: number;
}

export interface ReceiptLine {
  key: string;
  stock_item: string;
  name: string;
  ordered: number;
  received: number;
  damaged: number;
  short: number;
  price_minor: number;
  po_price_minor: number;
  issue: string;
  in_stock: number;
  unit: string;
  note: string;
}

export interface Receipt {
  id: string;
  po: string;
  lines: ReceiptLine[];
  credit_request: { lines: { key: string; name: string; issue: string; qty_packs: number; amount_minor: number }[]; total_minor: number; currency: string } | null;
  credit_status: 'none' | 'requested' | 'received' | 'refused';
  staff: string;
  at: string;
  note: string;
}

export interface PoFull extends Omit<PoSummary, 'lines'> {
  supplier_info: Supplier | null;
  lines: PoLine[];
  note: string;
  approved_by: string;
  approved_at: string;
  received_at: string;
  outlet_name: string;
  outlet_address: string;
  receipts: Receipt[];
  ask: AgentAsk | null;
  ceiling_minor: number | null;
}

export interface InvoiceLine {
  key: string;
  name: string;
  sku: string;
  qty: number;
  pack: string;
  price_minor: number;
  amount_minor: number;
  supplier_item: string;
  stock_item: string;
  pack_to_count: number;
}

export interface PriceAlert {
  key: string;
  name: string;
  supplier_item: string;
  stock_item: string;
  old_minor: number;
  new_minor: number;
  change_bp: number;
  pack_to_count: number;
}

export interface InvoiceSummary {
  id: string;
  outlet: string;
  supplier: string;
  supplier_name: string;
  po: string;
  po_number: number | null;
  number: string;
  day: string;
  filename: string;
  has_file: boolean;
  total_minor: number;
  currency: string;
  status: 'waiting' | 'read' | 'matched' | 'disputed' | 'posted' | 'failed';
  lines: number;
  alerts: number;
  by_name: string;
  created: string;
  posted_at: string;
}

export interface InvoiceFull extends Omit<InvoiceSummary, 'lines'> {
  lines: InvoiceLine[];
  price_alerts: PriceAlert[];
  note: string;
  posted_by: string;
  ask: AgentAsk | null;
  effects: { item: string; name: string; cost_before_minor: number | null; cost_after_minor: number | null; margin_before_bp: number | null; margin_after_bp: number | null }[];
  guide: { id: string; item: string; item_name: string; unit: string; sku: string; name: string; pack: string; pack_to_count: number; price_minor: number }[];
}

export interface CountLine {
  stock_item: string;
  name: string;
  storage: string;
  shelf: number;
  count_unit: string;
  units: string[];
  parts: { unit: string; qty: number }[];
  counted: number | null;
  expected?: number | undefined;
  book?: number | undefined;
  diff?: number | undefined;
  cost_e4: number;
  by: string;
  at: string;
}

export interface CountSummary {
  id: string;
  outlet: string;
  name: string;
  status: 'open' | 'done' | 'cancelled';
  blind: boolean;
  areas: string[];
  items: number;
  counted: number;
  started_by: string;
  created: string;
  done_at: string;
  posted_by: string;
  day: string;
}

export interface CountFull extends CountSummary {
  lines: CountLine[];
  hidden: boolean;
  currency: string;
}

export interface WasteEntry {
  id: string;
  stock_item: string;
  menu_item: string;
  name: string;
  qty: number;
  unit: string;
  reason: string;
  cost_minor: number;
  staff: string;
  at: string;
  day: string;
  note: string;
  reversed: boolean;
}

export interface WasteAnswer {
  from: string;
  to: string;
  currency: string;
  total_minor: number;
  entries: WasteEntry[];
  by_reason: { reason: string; cost_minor: number }[];
  by_day: { day: string; cost_minor: number }[];
}

export interface VarianceItem {
  item: string;
  name: string;
  category: string;
  unit: string;
  opening: number | null;
  closing: number | null;
  received_qty: number;
  theo_qty: number;
  waste_qty: number;
  var_qty: number;
  actual_qty: number;
  theo_minor: number;
  waste_minor: number;
  var_minor: number;
  actual_minor: number;
  cap_bp: number;
  cap_minor: number;
  var_after_cap_minor: number;
  var_pct_bp: number | null;
}

export interface VarianceCategory {
  category: string;
  theo_minor: number;
  waste_minor: number;
  var_minor: number;
  var_after_cap_minor: number;
  actual_minor: number;
  cap_bp: number;
  items: number;
  theo_bp: number | null;
  actual_bp: number | null;
}

export interface CountBrief {
  id: string;
  name: string;
  done_at: string;
  day: string;
}

export interface VarianceAnswer {
  outlet: string;
  currency: string;
  counts: CountBrief[];
  from_count: CountBrief | null;
  to_count: CountBrief | null;
  ready: boolean;
  show?: 'transactions' | 'counted' | 'all' | undefined;
  totals?: { theo_minor: number; waste_minor: number; var_minor: number; var_after_cap_minor: number; actual_minor: number; sales_minor: number; theo_bp: number | null; actual_bp: number | null } | undefined;
  categories?: VarianceCategory[] | undefined;
  items?: VarianceItem[] | undefined;
  top?: VarianceItem[] | undefined;
  bottom?: VarianceItem[] | undefined;
}

export type EngClass = 'star' | 'plowhorse' | 'puzzle' | 'dog';

export interface EngItem {
  item: string;
  name: string;
  qty: number;
  net_minor: number;
  price_minor: number | null;
  cost_minor: number | null;
  cm_minor: number | null;
  known: boolean;
  recipe: string | null;
  ask: AgentAsk | null;
  mix_bp: number;
  popular: boolean;
  profitable: boolean | null;
  class: EngClass | null;
  total_cm_minor: number | null;
}

export interface EngCategory {
  category: string;
  name: string;
  items_offered: number;
  units: number;
  threshold_bp: number;
  avg_cm_minor: number | null;
  items: EngItem[];
  counts: Record<EngClass | 'unknown', number>;
}

export interface EngAnswer {
  outlet: string;
  currency: string;
  from: string;
  to: string;
  categories: EngCategory[];
}

export interface PrepLine {
  stock_item: string;
  name: string;
  unit: string;
  storage: string;
  par: number;
  on_hand: number;
  make: number;
  done: number;
  done_at: string;
  by: string;
  on_hand_now: number;
  recipe: string;
  ingredients: number;
}

export interface PrepAnswer {
  id: string;
  outlet: string;
  day: string;
  saved: boolean;
  made_by?: string | undefined;
  lines: PrepLine[];
}

export interface Transfer {
  id: string;
  number: number;
  from_outlet: string;
  from_name: string;
  to_outlet: string;
  to_name: string;
  status: 'sent' | 'received' | 'cancelled';
  lines: { stock_item: string; name: string; qty: number; unit: string }[];
  value_minor: number;
  sent_by: string;
  sent_at: string;
  received_by: string;
  received_at: string;
  note: string;
}

export interface StockSettings {
  price_alert_bp: number;
  margin_drift_bp: number;
  variance_caps: Record<string, number>;
  refund_return: string[];
  refund_unopened_back: boolean;
  refund_reasons: { code: string; label: string }[];
  units: { code: string; dim: string }[];
  kinds: string[];
  currency: string;
  automatic: { order_draft_below_par: boolean; menu_review_on_margin: boolean };
}

export interface HomeStock {
  outlet: string;
  currency: string;
  items: number;
  food_cost: { since: string; sales_minor: number; theo_minor: number; theo_bp: number | null; last_period: { from: string; to: string; actual_bp: number | null; theo_bp: number | null; var_minor: number; waste_minor: number } | null; has_data: boolean } | null;
  movers: Mover[];
}
