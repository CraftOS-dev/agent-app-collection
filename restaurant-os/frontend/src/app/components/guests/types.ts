/** What the guests and loyalty operations answer (pb_hooks/lib_guests*.js, lib_loyalty.js). */
import type { AgentAsk } from '../agent.tsx';

export type Channel = 'sms' | 'whatsapp' | 'email';
export type ConsentState = 'granted' | 'revoked' | 'none';
export type Consent = Record<Channel, { marketing: ConsentState; feedback: ConsentState }>;

export interface GuestRow {
  id: string;
  name: string;
  first_name: string;
  phone: string;
  email: string;
  vip: boolean;
  visits: number;
  spend_minor: number;
  currency: string;
  first_visit: string;
  last_visit: string;
  tags: string[];
  auto_tags: string[];
  allergies: { codes: string[]; note: string };
  points: number;
  tier: string;
  consent: Consent;
  deleted: boolean;
  merged_into: string;
}

export interface Offer {
  code: string;
  name: string;
  kind: 'amount' | 'item';
  value_minor?: number | undefined;
  item?: string | undefined;
  item_name?: string | undefined;
  from: string;
  expires: string;
  used_at?: string | undefined;
}

export interface GuestFull extends GuestRow {
  birthday: string;
  anniversary: string;
  language: string;
  diets: string[];
  notes: string;
  no_shows: number;
  outlets: string[];
  last_outlet: string;
  aliases: string[];
  offers: Offer[];
  source: string;
  created: string;
}

export interface Visit {
  id: string;
  day: string;
  outlet: string;
  outlet_name: string;
  covers: number;
  spend_minor: number;
  currency: string;
  items: { item: string; name: string; qty: number }[];
  mode: string;
  table_label: string;
  staff_name: string;
}

export interface ConsentRow {
  id: string;
  channel: Channel;
  purpose: 'marketing' | 'feedback';
  status: 'granted' | 'revoked';
  at: string;
  source: string;
  proof: string;
  wording: string;
  by_name: string;
}

export interface Reward {
  code: string;
  name: string;
  points: number;
  kind: 'amount' | 'item';
  value_minor?: number | undefined;
  item?: string | undefined;
  item_name?: string | undefined;
  can?: boolean | undefined;
}

export interface Program {
  id: string;
  name: string;
  active: boolean;
  earn: 'visit' | 'spend';
  earn_rate: number;
  tiers: { name: string; min_points: number }[];
  rewards: Reward[];
  birthday_reward: { name: string; kind: 'amount' | 'item'; value_minor?: number | undefined; item?: string | undefined; item_name?: string | undefined } | null;
  outlets: string[];
}

export interface Balance {
  guest: string;
  program: Program | null;
  points: number;
  earned: number;
  tier: string;
  next_tier: { name: string; points_needed: number } | null;
  rewards: Reward[];
  offers: Offer[];
  currency: string;
}

export interface Move {
  id: string;
  kind: 'earn' | 'redeem' | 'adjust' | 'expire';
  points: number;
  check: string;
  reason: string;
  reward: string;
  by_name: string;
  value_minor: number;
  currency: string;
  at: string;
}

export interface GuestProfile {
  guest: GuestFull;
  visits: Visit[];
  months: { month: string; visits: number; spend_minor: number }[];
  favourites: { item: string; name: string; qty: number; visits: number }[];
  consent: { current: Consent; history: ConsentRow[] };
  loyalty: Balance;
  moves: Move[];
  feedback: { id: string; day: string; score: number; comment: string; recovery_status: string }[];
  messages: { id: string; channel: Channel; purpose: string; status: string; error: string; body: string; created: string; journey: string; campaign: string }[];
}

export interface GuestList {
  guests: GuestRow[];
  total: number;
  segments: Record<string, number>;
  tags: { tag: string; count: number }[];
}

export type { AgentAsk };

export const GUEST_READS = ['guests', 'guest_visits', 'guest_consents', 'loyalty_moves', 'loyalty_programs', 'feedback', 'messages'];
