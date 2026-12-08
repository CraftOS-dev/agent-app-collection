/** What the reach operations answer (pb_hooks/lib_feedback.js, lib_reviews.js, lib_campaigns.js, lib_journeys.js, lib_messaging.js, lib_reach*.js). */
import type { AgentAsk } from '../agent.tsx';
import type { Channel, GuestRow } from '../guests/types.ts';

export interface Feedback {
  id: string;
  outlet: string;
  outlet_name: string;
  guest: string;
  guest_name: string;
  guest_phone: string;
  day: string;
  score: number;
  comment: string;
  answered_at: string;
  low: boolean;
  recovery_status: 'none' | 'drafted' | 'sent' | 'resolved';
  recovery: { message?: string; offer_minor?: number; offer_name?: string; currency?: string; channel?: Channel; by?: string; by_name?: string; sent_at?: string; note?: string; resolved_by?: string };
  table_label: string;
  staff_name: string;
  ask: AgentAsk | null;
  guest_profile?: GuestRow | undefined;
  visit?: { receipt_no: string; total_minor: number; currency: string; lines: { name: string; qty: number }[] } | undefined;
  recovery_cap_minor?: number | null | undefined;
}

export interface FeedbackList {
  from: string;
  to: string;
  low_at: number;
  summary: { answered: number; avg_score: number | null; low: number; asked: number; response_pct: number | null; open_low: number };
  trend: { week: string; count: number; avg: number | null; low: number }[];
  rows: Feedback[];
}

export interface Source {
  id: string;
  outlet: string;
  platform: string;
  name: string;
  public_url: string;
  listing_url: string;
  active: boolean;
  last_synced: string;
  count: number;
  avg: number;
  waiting: number;
  ask: AgentAsk | null;
}

export interface Review {
  id: string;
  source: string;
  source_name: string;
  platform: string;
  author: string;
  rating: number;
  text: string;
  url: string;
  posted_at: string;
  reply_draft: string;
  reply_text: string;
  reply_status: 'none' | 'drafted' | 'approved' | 'posted';
  reply_posted_at: string;
  reply_url: string;
  reply_note: string;
  approved_by: string;
  proposal: string;
  ask_draft: AgentAsk | null;
  ask_post: AgentAsk | null;
}

export interface Audience {
  preset: 'everyone' | 'regulars' | 'first_timers' | 'lapsed' | 'birthdays' | 'vip' | 'happy';
  tags?: string[] | undefined;
  visits_min?: number | undefined;
  visits_max?: number | undefined;
  last_visit_within?: number | undefined;
  last_visit_over?: number | undefined;
  spend_min_minor?: number | undefined;
  outlet_only?: boolean | undefined;
}

export interface Budget {
  cap_minor: number | null;
  spent_minor: number;
  left_minor: number | null;
  currency: string;
}

export interface Estimate {
  matched: number;
  recipients: number;
  blocked_no_consent: number;
  no_address: number;
  recent: number;
  per_message_minor: number | null;
  cost_minor: number | null;
  currency: string;
  segments: number;
  preview: string;
  subject: string;
  problems: { code: string; message: string }[];
  budget: Budget;
  over_budget: boolean;
  ready: boolean;
}

export interface Campaign {
  id: string;
  outlet: string;
  outlet_name: string;
  currency: string;
  name: string;
  channel: Channel;
  audience: Audience;
  subject: string;
  body: string;
  status: 'draft' | 'proposed' | 'scheduled' | 'sending' | 'sent' | 'cancelled';
  schedule_at: string;
  estimate: { recipients?: number; cost_minor?: number | null; currency?: string };
  sent: { queued: number; sent: number; failed: number; blocked: number; cost_minor: number };
  made_by: 'person' | 'agent';
  made_by_name: string;
  slow_shift: string;
  sent_at: string;
  sent_by: string;
  proposal: string;
  ask: AgentAsk | null;
  created: string;
  live?: Estimate | undefined;
}

export interface SlowShift {
  id: string;
  outlet: string;
  outlet_name: string;
  day: string;
  period: string;
  booked_covers: number;
  capacity: number;
  fill_pct: number;
  campaign: string;
  campaign_status: string;
}

export interface Journey {
  id: string;
  key: 'post_visit' | 'first_visit' | 'fourth_visit' | 'birthday' | 'lapsed' | 'rebook' | 'slow_shift';
  active: boolean;
  channel: Channel;
  subject: string;
  template: string;
  /** The words sent while subject and template are empty, in the first outlet's language (each outlet gets its own). */
  default_subject: string;
  default_template: string;
  settings: Record<string, number | boolean>;
  outlets: string[];
  purpose: 'feedback' | 'marketing';
  needs_link: boolean;
  sent_30d: number;
  queued: number;
}

export interface MessagingOutlet {
  id: string;
  name: string;
  country: string;
  currency: string;
  window: { from: string; to: string };
  legal_window: { from: string; to: string; channels: Channel[]; purposes: string[] } | null;
  costs: { sms: number | null; whatsapp_marketing: number | null; whatsapp_utility: number | null };
  default_costs: { sms: number | null; whatsapp_marketing: number | null; whatsapp_utility: number | null };
  rules: { sms_prefix: string; no_links: string[]; opt_out_words: string[]; opt_out_hint: string; basis: string; honour_days: number | null; verified: boolean; sources: { title: string; url: string }[]; notes: string[] };
}

export interface MessagingSettings {
  providers: {
    email: { on: boolean; from_name: string; from_address: string; smtp: { on: boolean; host: string; port: number; username: string; tls: boolean; sender_name: string; sender_address: string }; ready: boolean };
    sms: { provider: 'none' | 'twilio'; account: string; from: string; key_set: boolean; ready: boolean };
    whatsapp: { provider: 'none' | 'meta'; phone_number_id: string; business_id: string; templates: { marketing: { name: string; language: string }; utility: { name: string; language: string } }; key_set: boolean; ready: boolean };
  };
  outlets: MessagingOutlet[];
  options: { low_at: number; gap_days: number };
  budget: Budget;
  public_base_url: string;
}

export interface Lead {
  id: string;
  outlet: string;
  outlet_name: string;
  name: string;
  phone: string;
  email: string;
  day: string;
  guests: number;
  budget_minor: number;
  currency: string;
  note: string;
  status: 'new' | 'quoted' | 'won' | 'lost';
  quote: { lines?: { name: string; qty: number; unit_minor: number; item?: string }[]; total_minor?: number; reply?: string; valid_until?: string; note?: string; by?: string };
  source: string;
  ask: AgentAsk | null;
  created: string;
}

export interface ReachSummary {
  weeks: { week: string; count: number; avg: number | null }[];
  answered_8w: number;
  open_low: number;
  reviews: { platform: string; count: number; avg: number; waiting: number }[];
  has_data: boolean;
}

export const REACH_READS = ['feedback', 'reviews', 'review_sources', 'campaigns', 'messages', 'journeys', 'slow_shifts', 'catering_leads', 'messaging_settings', 'loyalty_programs', 'settings', 'asks', 'proposals'];
