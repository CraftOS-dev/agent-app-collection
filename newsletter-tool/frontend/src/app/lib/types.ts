/** The shapes the operations answer with (pb/pb_hooks/lib_*.js). */

export type SubStatus = 'pending' | 'subscribed' | 'unsubscribed' | 'bounced' | 'complained';
export type IssueStatus = 'draft' | 'scheduled' | 'sending' | 'paused' | 'sent' | 'stopped';
export type Align = 'left' | 'center' | 'right';

export interface Side {
  asset: string;
  src: string;
  alt: string;
  link: string;
  heading: string;
  html: string;
  button_label: string;
  button_url: string;
}

export type Block =
  | { id: string; type: 'heading'; text: string; level: 1 | 2 | 3; align?: Align }
  | { id: string; type: 'text'; html: string; align?: Align; size: 'small' | 'normal' | 'large' }
  | { id: string; type: 'image'; asset: string; src: string; alt: string; link: string; width: 'full' | 'wide' | 'half'; align: Align; caption: string }
  | { id: string; type: 'button'; label: string; url: string; align: Align; color: string; text_color: string; full: boolean }
  | { id: string; type: 'quote'; html: string; cite: string }
  | { id: string; type: 'list'; items: string[]; ordered: boolean }
  | { id: string; type: 'divider'; style: 'line' | 'dots' | 'space' }
  | { id: string; type: 'spacer'; height: number }
  | { id: string; type: 'columns'; left: Side; right: Side }
  | { id: string; type: 'social'; links: { network: string; url: string }[]; align: Align }
  | { id: string; type: 'html'; html: string };

export type BlockType = Block['type'];

export interface Design {
  background: string;
  content: string;
  text: string;
  heading: string;
  link: string;
  button: string;
  button_text: string;
  font: 'sans' | 'serif' | 'mono' | 'rounded';
  heading_font: 'sans' | 'serif' | 'mono' | 'rounded';
  width: number;
  radius: number;
  logo: string;
  logo_width: number;
  header: 'none' | 'logo' | 'name' | 'logo_name';
}

export interface Audience {
  mode: 'all' | 'tags' | 'segment';
  tags?: string[];
  segment?: string;
  exclude_tags?: string[];
}

export interface Progress {
  queued: number;
  sent: number;
  failed: number;
  total: number;
}

export interface IssueSummary {
  id: string;
  kind: 'issue' | 'welcome';
  subject: string;
  preheader: string;
  status: IssueStatus;
  audience_text: string;
  scheduled_at: string;
  started_at: string;
  sent_at: string;
  recipients: number;
  sent: number;
  failed: number;
  bounced: number;
  opened: number;
  clicked: number;
  unsubscribed: number;
  complaints: number;
  open_rate: number;
  click_rate: number;
  channel: string;
  legacy: boolean;
  web: boolean;
  by: string;
  error: string;
  wait_until: string;
  tested_at: string;
  updated: string;
  created: string;
  progress?: Progress;
}

export interface Issue extends IssueSummary {
  blocks: Block[];
  design: Partial<Design>;
  design_effective: Design;
  audience: Audience;
  from_name: string;
  from_email: string;
  reply_to: string;
  notes: string;
  template: string;
  slug: string;
}

export interface Job {
  id: string;
  kind: 'draft' | 'review' | 'delivery' | 'test_send' | 'replies' | 'import';
  label: string;
  issue: string;
  brief: string;
  status: 'asked' | 'working' | 'done' | 'failed' | 'not_sent' | 'cancelled';
  stale: boolean;
  note: string;
  result: unknown;
  request: string;
  asked_at: string;
  started_at: string;
  finished_at: string;
}

export interface Check {
  level: 'block' | 'warn';
  code: string;
  text: string;
  block: string;
}

export interface Template {
  id: string;
  name: string;
  about: string;
  subject: string;
  preheader: string;
  builtin: boolean;
  uses: number;
  blocks_count: number;
  updated: string;
  outline?: { type: BlockType; text: string }[];
  blocks?: Block[];
  design?: Partial<Design>;
}

export interface SubscriberRow {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  name: string;
  status: SubStatus;
  tags: string[];
  source: string;
  joined: string;
  last_opened: string;
  last_clicked: string;
  emails_sent: number;
  opens: number;
  clicks: number;
}

export interface Subscriber {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  name: string;
  status: SubStatus;
  tags: string[];
  fields: Record<string, string>;
  source: string;
  consent: string;
  notes: string;
  joined: string;
  confirmed: string;
  unsubscribed: string;
  unsubscribe_reason: string;
  bounced: string;
  bounce_reason: string;
  last_sent: string;
  last_opened: string;
  last_clicked: string;
  emails_sent: number;
  opens: number;
  clicks: number;
}

export interface TimelineItem {
  kind: string;
  label: string;
  issue: string;
  issue_subject: string;
  url: string;
  detail: string;
  by: string;
  at: string;
}

export interface SubscriberList {
  subscribers: SubscriberRow[];
  total: number;
  counts: Record<string, number>;
  tags: { name: string; count: number }[];
  fields: string[];
  sources: { name: string; count: number }[];
}

export interface SegmentRule {
  field: 'tag' | 'status' | 'joined' | 'source' | 'opened' | 'clicked' | 'email' | 'name' | 'field';
  op: string;
  value: string;
  key?: string;
}

export interface Segment {
  id: string;
  name: string;
  match: 'all' | 'any';
  rules: SegmentRule[];
  updated: string;
  count?: number;
  subscribed?: number;
}

export interface Asset {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
  alt: string;
  created: string;
}

export interface Preset {
  id: string;
  kind: 'smtp' | 'api' | 'agent' | 'craftbot';
  group: 'mailbox' | 'service' | 'custom' | 'agent';
  name: string;
  host: string;
  port: number;
  security: string;
  username_label: string;
  fixed_username: string;
  password_label: string;
  pace_seconds: number;
  daily_limit: number;
  help_url: string;
  note: string;
}

export interface Channel {
  set_up: boolean;
  kind?: Preset['kind'];
  preset?: string;
  name?: string;
  host?: string;
  port?: number;
  security?: string;
  username?: string;
  password_set?: boolean;
  password_hint?: string;
  from_email?: string;
  daily_limit?: number;
  sent_last_24h?: number;
  pace_seconds?: number;
  verified?: boolean;
  verified_at?: string;
  waiting_for_agent?: boolean;
  saved?: Record<string, { host: string; port: number; security: string; username: string; from_email: string; password_set: boolean }>;
  last_error?: string;
  last_error_at?: string;
}

export interface FormSettings {
  heading: string;
  text: string;
  button: string;
  success: string;
  success_direct: string;
  tags: string[];
  ask_name: boolean;
}

export interface Settings {
  sender_name: string;
  sender_email: string;
  reply_to: string;
  newsletter_name: string;
  about: string;
  org_name: string;
  org_address: string;
  footer_note: string;
  brand: Design;
  public_url: string;
  public_ok: boolean;
  public_temporary: boolean;
  public_checked_at: string;
  public_error: string;
  tunnel: Tunnel;
  track_opens: boolean;
  track_clicks: boolean;
  double_opt_in: boolean;
  welcome_on: boolean;
  form: FormSettings;
  auto_check_replies: boolean;
  timezone: string;
}

/** The free web address (a Cloudflare quick tunnel run by the app). */
export interface Tunnel {
  on: boolean;
  phase: 'off' | 'downloading' | 'starting' | 'checking' | 'on' | 'retrying' | 'unreachable' | 'failed';
  url: string;
  bytes: number;
  total: number;
  error: string;
  detail: string;
  reason: string;
  retry_at: string;
  connected: boolean;
  changed_at: string;
  previous: string;
}

export interface Status {
  newsletter: string;
  subscribers: number;
  drafts: number;
  scheduled: number;
  sending: number;
  channel: { set_up: boolean; preset: string; name: string; kind: string; verified: boolean; error: string };
  public_ok: boolean;
  public_temporary: boolean;
  tunnel_busy: boolean;
  ai: boolean;
  agent_seen: string;
  send_due: boolean;
  timezone: string;
  agent_recent: boolean;
  jobs_open: number;
  craftbot: boolean;
}

export interface Figure {
  key: string;
  label: string;
  value: number | null;
  before: number | null;
  unit: 'people' | 'emails' | 'percent';
  lower_is_better?: boolean;
}

export interface Home {
  newsletter: string;
  setup: { key: string; label: string; done: boolean }[];
  setup_done: boolean;
  figures: Figure[];
  counting_clicks: boolean;
  growth: { date: string; subscribers: number }[];
  markers: { id: string; date: string; subject: string; recipients: number }[];
  last_issue: { issue: IssueSummary; average: { issues: number; open_rate: number | null; click_rate: number | null; unsubscribe_rate: number | null } } | null;
  sending: IssueSummary[];
  scheduled: IssueSummary[];
  drafts: IssueSummary[];
  recent: { id: string; email: string; name: string; status: SubStatus; source: string; joined: string }[];
  sources: { source: string; people: number }[];
  jobs: Job[];
  channel: Channel;
  pending: number;
}

export interface Report {
  issue: IssueSummary;
  tracking: { opens: boolean; clicks: boolean };
  links: { url: string; total: number; people: number }[];
  hours: { hour: number; opened: number; clicked: number }[];
  average: { issues: number; open_rate: number | null; click_rate: number | null; unsubscribe_rate: number | null };
}

export interface Recipient {
  id: string;
  subscriber: string;
  email: string;
  name: string;
  status: 'queued' | 'sending' | 'sent' | 'failed' | 'bounced' | 'skipped' | 'recorded';
  error: string;
  sent_at: string;
  opened_at: string;
  clicked_at: string;
  unsubscribed_at: string;
  opens: number;
  clicks: number;
}

export interface Growth {
  public_ok: boolean;
  public_url: string;
  public_temporary: boolean;
  address_changed_at: string;
  signup_url: string;
  archive_url: string;
  embed: string;
  form: FormSettings;
  double_opt_in: boolean;
  can_confirm: boolean;
  welcome_on: boolean;
  welcome: IssueSummary | null;
  pending: number;
  signups_30d: number;
  sources: { source: string; people: number }[];
}

export interface ImportPreview {
  header: string[];
  mapping: string[];
  has_header: boolean;
  rows: number;
  counts: { new: number; update: number; kept_out: number; left: number; invalid: number; duplicate: number };
  sample: { line: number; email: string; first_name: string; last_name: string; tags: string[]; outcome: string }[];
  problems: { line: number; value: string; why?: string }[];
}
