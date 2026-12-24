/** The answers of the channel operations (pb/pb_hooks/lib_channels*.js). */
import type { AgentAsk } from '../agent.tsx';

export type Provider = 'own' | 'deliverect' | 'otter' | 'urbanpiper' | 'grabfood' | 'webhook' | 'manual';
export type ChannelKind = 'online' | 'qr' | 'delivery';
export type OpenReason = '' | 'off' | 'closed' | 'paused' | 'hours' | 'busy';
export type OrderStatus = 'new' | 'accepted' | 'rejected' | 'preparing' | 'ready' | 'picked_up' | 'delivered' | 'cancelled';
export type PriceLevel = 'default' | 'takeaway' | 'delivery' | 'online';

export interface Hours {
  dow: number;
  open: string;
  close: string;
}

export interface ProviderField {
  key: string;
  label: string;
  where: 'external' | 'credentials';
  required?: boolean | undefined;
  url?: boolean | undefined;
  secret?: boolean | undefined;
  options?: string[] | undefined;
  dflt?: string | undefined;
}

export interface ProviderInfo {
  provider: Provider;
  label: string;
  kinds: ChannelKind[];
  hook: boolean;
  api: boolean;
  secret: 'ours' | 'theirs' | 'none';
  secret_label: string;
  fields: ProviderField[];
  pause: boolean;
  menu: boolean;
  eighty_six: boolean;
  strict: boolean;
}

export interface SyncState {
  menu_at: string;
  menu_status: 'never' | 'published' | 'failed' | 'agent';
  menu_items: number;
  menu_note: string;
  eighty_six_at: string;
  queued: number;
  failed: number;
  manual: { id: string; kind: string; label: string; at: string }[];
  errors: { id: string; kind: string; label: string; error: string; attempts: number; at: string }[];
  state: 'ok' | 'pending' | 'error' | 'manual';
}

export interface Channel {
  id: string;
  outlet: string;
  kind: ChannelKind;
  provider: Provider;
  provider_label: string;
  name: string;
  active: boolean;
  archived: boolean;
  status: 'open' | 'paused' | 'closed';
  open: boolean;
  reason: OpenReason;
  until: string;
  paused_until: string;
  pause_kind: string;
  delay_min: number;
  prep_min: number;
  quote_min: number;
  throttle: { per_15_min: number };
  auto_accept: boolean;
  auto_fire: boolean;
  price_level: PriceLevel;
  menus: string[];
  commission_bp: number;
  order_fee_minor: number;
  hours: Hours[] | null;
  hours_own: boolean;
  external: Record<string, string>;
  has_credentials: boolean;
  has_secret: boolean;
  secret_hint: string;
  secret_kind: 'ours' | 'theirs' | 'none';
  hook: boolean;
  hook_path: string;
  hook_url: string;
  public_path: string;
  public_link: string;
  api: boolean;
  can_pause: boolean;
  tender: string;
  options: { text_guest?: boolean; guest_start?: boolean; print_new?: boolean };
  sync: SyncState;
  today: { orders: number; waiting: number; total_minor: number };
  agent: AgentAsk | null;
  sort: number;
  version: number;
  created: string;
  secret_once?: string | undefined;
  log?: { id: string; kind: string; state: string; label: string; error: string; attempts: number; sent_at: string; at: string }[] | undefined;
  fields?: ProviderField[] | undefined;
}

export interface ChannelList {
  outlet: { id: string; name: string; currency: string; slug: string; hours: Hours[] };
  base: string;
  channels: Channel[];
  tenders: { code: string; name: string; kind: string }[];
  menus: { id: string; name: string }[];
}

export interface StripChannel {
  id: string;
  name: string;
  kind: ChannelKind;
  provider: Provider;
  status: 'open' | 'paused' | 'closed';
  open: boolean;
  reason: OpenReason;
  until: string;
  pause_kind: string;
  delay_min: number;
  quote_min: number;
  orders: number;
  waiting: number;
  version: number;
}

export interface Strip {
  outlet: string;
  now: string;
  channels: StripChannel[];
}

export interface OrderItem {
  ref: string;
  name: string;
  qty: number;
  unit_minor: number | null;
  mods: { name: string; qty: number }[];
  note: string;
  item: string;
  line: string;
  problem: string;
}

export interface CheckInfo {
  id: string;
  number: number;
  status: 'open' | 'paid' | 'void' | 'merged';
  total_minor: number;
  balance_minor: number;
  paid_minor: number;
  counts: { lines: number; held: number; fired: number; ready: number };
  table_label: string;
  mode: string;
  version: number;
  sale: string;
}

export interface ChannelOrder {
  id: string;
  channel: string;
  channel_name: string;
  provider: Provider | '';
  kind: ChannelKind | '';
  outlet: string;
  external_id: string;
  display_id: string;
  number: number;
  check: CheckInfo | null;
  status: OrderStatus;
  mode: string;
  customer: { name?: string; phone?: string; email?: string; address?: string; note?: string; table?: string };
  items: OrderItem[];
  totals: { currency?: string; subtotal_minor?: number | null; tax_minor?: number | null; delivery_minor?: number | null; fees_minor?: number | null; tip_minor?: number | null; discount_minor?: number | null; total_minor?: number | null };
  total_minor: number;
  currency: string;
  placed_at: string;
  due_at: string;
  asap: boolean;
  prep_min: number;
  ready_at: string;
  age_sec: number;
  events: { at: string; status: string; by: string; source: string; note?: string; ignored?: string }[];
  errors: { code: string; message: string; item?: string }[];
  note: string;
  payment: string;
  delivery: { zone_name?: string; fee_minor?: number; address?: string; postcode?: string };
  reject_reason: string;
  printed_at: string;
  done_at: string;
  day: string;
  auto_fire: boolean;
  tender: string;
}

export interface OrderList {
  outlet: string;
  day: string;
  show: 'live' | 'done' | 'all';
  orders: ChannelOrder[];
  counts: { new: number; accepted: number; preparing: number; ready: number; done: number };
  currency: string;
}

export interface QrCall {
  id: string;
  table: string;
  table_label: string;
  check: string;
  kind: 'server' | 'bill';
  status: 'open' | 'done';
  at: string;
}

export interface Incoming {
  outlet: string;
  now: string;
  orders: ChannelOrder[];
  calls: QrCall[];
  cancelled: ChannelOrder[];
  count: number;
}

export interface Zone {
  id: string;
  name: string;
  kind: 'postcodes' | 'radius';
  postcodes: string[];
  radius_km: number;
  fee_minor: number;
  min_minor: number;
}

export interface OnlinePublic {
  pickup: boolean;
  delivery: boolean;
  zones: Zone[];
  origin: { lat: number; lng: number } | null;
  slot_min: number;
  days_ahead: number;
  slot_max: number;
  scheduled: boolean;
  note: string;
  fee_tax_class: string;
}

export interface OnlineSettings {
  outlet: { id: string; name: string; currency: string; slug: string; hours: Hours[] };
  channel: Channel | null;
  path: string;
  link: string;
  base: string;
  public: OnlinePublic;
  payment: { at_pickup: boolean; cash_on_delivery: boolean };
  tax_classes: { id: string; code: string; name: string }[];
}

export interface QrTable {
  table: string;
  label: string;
  kind: string;
  seats: number;
  area: string;
  token: string;
  active: boolean;
  path: string;
  link: string;
}

export interface QrList {
  outlet: { id: string; name: string };
  base: string;
  channel: Channel | null;
  tables: QrTable[];
  made?: number | undefined;
}

export interface PayoutLine {
  i: number;
  order_ref: string;
  day: string;
  gross_minor: number;
  commission_minor: number;
  fees_minor: number;
  net_minor: number;
  match: string;
  match_by: '' | 'auto' | 'agent' | 'person';
  note: string;
  flag: '' | 'unmatched' | 'duplicate' | 'commission';
  expected_commission_minor?: number | undefined;
  diff_minor?: number | undefined;
  our_total_minor?: number | null | undefined;
  order_status?: string | undefined;
}

export interface Payout {
  id: string;
  channel: string;
  channel_name: string;
  provider: Provider;
  commission_bp: number;
  outlet: string;
  period_from: string;
  period_to: string;
  filename: string;
  currency: string;
  gross_minor: number;
  commission_minor: number;
  fees_minor: number;
  net_minor: number;
  lines_count: number;
  matched: number;
  unmatched: number;
  flagged: number;
  expected_commission_minor: number;
  diff_minor: number;
  disputes: { line: number; reason: string; amount_minor: number; by: string; at: string; order_ref: string }[];
  adjustments: { kind: string; amount_minor: number; note: string; line: number | null; by: string; at: string }[];
  status: 'imported' | 'reconciled' | 'disputed';
  note: string;
  by_name: string;
  created: string;
  agent: AgentAsk | null;
  lines?: PayoutLine[] | undefined;
  mapping?: Record<string, string> | undefined;
  asked?: boolean | undefined;
}

export interface PayoutSummary {
  outlet: string;
  currency: string;
  from: string;
  to: string;
  channels: { channel: string; name: string; provider: Provider; commission_bp: number; gross_minor: number; commission_minor: number; fees_minor: number; net_minor: number; payouts: number; orders: number; sales_minor: number; platform_paid_minor: number; paid_here_minor: number; expected_commission_minor: number }[];
}

/** Every collection a channel screen reads, for live reloads. */
export const CHANNEL_READS = ['channels', 'channel_orders', 'channel_pushes', 'checks', 'kitchen_orders', 'qr_calls', 'online_settings', 'table_qr', 'channel_payouts', 'eighty_six'];
