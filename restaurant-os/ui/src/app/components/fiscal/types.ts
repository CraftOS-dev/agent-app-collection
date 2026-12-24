/** Shapes of the fiscal operations (pb_hooks/lib_fiscal*.js, lib_einvoices.js). */

export interface FiscalSource {
  title: string;
  url: string;
  retrieved: string;
}

/** register.state.fiscal */
export interface RegisterFiscal {
  blocked: boolean;
  required: boolean;
  kind: string;
  pack: string;
  reason: string;
  sources: FiscalSource[];
  provider: string;
  connected: boolean;
  external: boolean;
  outage_since: string;
  providers: string[];
}

export interface Outage {
  from: string;
  to: string;
  reason: string;
  count: number;
}

/** fiscal.status */
export interface FiscalStatus {
  outlet: { id: string; name: string; country: string; code: string; currency: string };
  required: boolean;
  kind: string;
  pack: string;
  reason: string;
  sources: FiscalSource[];
  country_hint: { kind: string; note_code: string } | null;
  choices: { code: 'fiskaly' | 'myinvois'; name: string; kind: string }[];
  blocked: boolean;
  provider: 'none' | 'fiskaly' | 'myinvois';
  status: 'off' | 'connected' | 'failed';
  env: string;
  config: Record<string, string | number | boolean>;
  has_credentials: boolean;
  connected_at: string;
  connected_by: string;
  external: boolean;
  external_note: string;
  external_by: string;
  external_at: string;
  last_ok_at: string;
  last_error: string;
  last_error_at: string;
  last_step: string;
  last_signature: { tx_number?: string; signature_counter?: string; at?: string; kind?: string };
  outage_since: string;
  outages: Outage[];
  failed: number;
  pending: number;
  connected?: boolean | undefined;
  error?: { step: string; message: string } | undefined;
}

/** What a receipt prints for the law (sales.receipt / sales.public `fiscal`). */
export interface ReceiptFiscal {
  mode?: 'tse' | 'external' | 'einvoice' | undefined;
  nonfiscal?: boolean | undefined;
  status?: 'pending' | 'signed' | 'failed' | undefined;
  reason?: string | undefined;
  failed_at?: string | undefined;
  failed_reason?: string | undefined;
  late?: boolean | undefined;
  tx_number?: string | undefined;
  time_start?: string | undefined;
  time_end?: string | undefined;
  first_order?: string | undefined;
  tss_serial?: string | undefined;
  client_serial?: string | undefined;
  signature_counter?: string | undefined;
  signature?: string | undefined;
  algorithm?: string | undefined;
  public_key?: string | undefined;
  time_format?: string | undefined;
  qr?: string | undefined;
  einvoice?: { path: string; base: string; status: string; link: string } | undefined;
}

export interface JournalRow {
  id: string;
  kind: 'receipt' | 'order' | 'refund' | 'test';
  state: string;
  receipt_type: string;
  receipt_no: string;
  number: string;
  counter: string;
  time_start: string;
  time_end: string;
  training: boolean;
  late: boolean;
  error: string;
  tries: number;
  created: string;
}

export interface EInvoice {
  id: string;
  outlet: string;
  kind: 'invoice' | 'consolidated' | 'refund_note';
  reason: 'requested' | 'over_limit' | 'month' | 'refund';
  status: 'draft' | 'submitted' | 'valid' | 'invalid' | 'cancelled' | 'failed';
  code: string;
  month: string;
  sale: string;
  refund: string;
  original: string;
  receipt_no: string;
  buyer: { name: string; tin: string; id_type: string; id_value: string; email: string; general: boolean } | null;
  totals: { excl_minor?: number; tax_minor?: number; incl_minor?: number; payable_minor?: number; receipts?: number };
  receipts: number;
  lines: { description: string; subtotal_minor: number; receipts: number }[];
  uuid: string;
  link: string;
  env: string;
  submitted_at: string;
  submitted_by: string;
  validated_at: string;
  cancel_until: string;
  can_cancel: boolean;
  cancel_suggested: boolean;
  cancelled_at: string;
  cancel_reason: string;
  errors: { step?: string; code?: string; message: string; field?: string }[];
  due: string;
  created: string;
}

export interface MonthPlan {
  receipts: number;
  totals: { excl_minor: number; tax_minor: number; incl_minor: number; rounding_minor: number; payable_minor: number; receipts: number };
  taxes: { category: string; rate_bp: number; base_minor: number; tax_minor: number }[];
  excluded: number;
  excluded_list: { sale: string; receipt_no: string; why: 'over_limit' | 'own' | 'delivery' | 'refunded'; total_minor: number }[];
  lines: number;
}

export interface MonthRow {
  month: string;
  closed: boolean;
  cutoff: string;
  due: string;
  overdue: boolean;
  document: EInvoice | null;
  plan: MonthPlan | null;
}

/** einvoices.list */
export interface EInvoiceList {
  outlet: string;
  connected: boolean;
  env: string;
  currency: string;
  today: string;
  month: string;
  documents: EInvoice[];
  months: MonthRow[];
  requests?: number | undefined;
}

/** einvoices.request-get */
export interface RequestPage {
  state: 'open' | 'done' | 'consolidated' | 'cutoff' | 'refunded' | 'not_available';
  outlet: { name: string; business: string };
  seller: { name: string; tin: string } | null;
  locale: string;
  /** The outlet's guest language. */
  language?: string | undefined;
  timezone: string;
  currency: string;
  receipt_no: string;
  day: string;
  closed_at: string;
  total_minor: number;
  cutoff: string;
  id_types: string[];
  states: { code: string; name: string }[];
  request: { status: 'waiting' | 'submitted' | 'valid' | 'invalid' | 'cancelled'; code: string; name: string; link: string; errors: { message: string }[] } | null;
}

export interface ChecklistItem {
  area: 'consolidation' | 'einvoices' | 'fiscal' | 'tips' | 'payroll' | 'counts' | 'variance' | 'cash' | 'days' | 'other';
  state: 'done' | 'todo' | 'attention';
  text: string;
}

/** fiscal.period */
export interface Period {
  id: string;
  outlet: string;
  month: string;
  status: 'open' | 'reviewed';
  facts: {
    month: string;
    from: string;
    to: string;
    currency: string;
    sales: { count: number; total_minor: number; refunded_minor: number; tips_minor: number };
    days: { traded: number; open: string[] };
    exceptions: { kind: string; count: number; amount_minor: number }[];
    provider: string;
    external: boolean;
    tse?: { signed: number; unsigned: number; outages: number } | undefined;
    einvoices?: { consolidated: { id: string; code: string; status: string; receipts: number } | null; receipts_to_consolidate: number; payable_minor: number; due: string; cutoff: string; drafts: number; invalid: number; submitted_waiting: number; refund_notes_draft: number; cancel_offers: number; requests: number } | null | undefined;
  };
  checklist: ChecklistItem[];
  summary: string;
  reviewed_at: string;
  reviewed_by: string;
  ask: { open: boolean; waiting: boolean; ended_at: string; outcome: string; result: string; can_retry: boolean; asked_at: string; by_name: string } | null;
  asked?: boolean | undefined;
  already?: boolean | undefined;
}
