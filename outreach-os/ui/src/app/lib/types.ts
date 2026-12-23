/**
 * The shapes the screens read (BUILD_SPEC sections 3 and 9, as the
 * operations answer them). Nothing here is computed from free text.
 */

export type ColumnKey = 'added' | 'qualify' | 'research' | 'draft' | 'review' | 'sent' | 'followup' | 'replied' | 'interested';
export type OutcomeKey = 'not_a_fit' | 'no_reply' | 'not_interested' | 'later' | 'bounced' | 'opted_out' | 'skipped' | 'stopped';

export type Stage =
  | 'queued'
  | 'qualifying'
  | 'qualified'
  | 'not_a_fit'
  | 'researching'
  | 'drafting'
  | 'review'
  | 'scheduled'
  | 'contacted'
  | 'following_up'
  | 'replied'
  | 'interested'
  | 'meeting'
  | 'not_interested'
  | 'later'
  | 'no_reply'
  | 'bounced'
  | 'opted_out'
  | 'skipped'
  | 'stopped';

export type OutreachStatus = 'draft' | 'running' | 'paused' | 'done' | 'archived';

export type ReplyLabel = 'interested' | 'question' | 'meeting' | 'referral' | 'not_now' | 'not_interested' | 'unsubscribe' | 'other';
export type ReplyKind = 'human' | 'auto_reply' | 'bounce';
export type EmailStatus = 'draft' | 'waiting' | 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled';

/* ------------------------------------------------------------------ flow */

export interface FlowColumn {
  key: ColumnKey;
  label: string;
  /** People in this column now (Sent: contacted only). */
  now: number;
  /** People who ever reached it (its milestone is set). */
  reached: number;
  /** Sent only: people approved whose first email is still scheduled (they have not reached Sent yet). */
  waiting?: number | undefined;
}

export interface FlowLink {
  from: string;
  to: string;
  count: number;
}

export interface FlowOutcome {
  key: OutcomeKey;
  label: string;
  count: number;
  from: { column: ColumnKey; count: number }[];
}

export interface FlowData {
  /** The columns shown (Review only while review is on or anyone is in it). */
  columns: FlowColumn[];
  /** Between consecutive columns: people who reached both. */
  flows: FlowLink[];
  /** Bands that jump a column (a reply to the first email skips Follow-up). */
  skips: FlowLink[];
  outcomes: FlowOutcome[];
  /** Moves of the last 24 hours, by band (outcome keys as `to`). */
  moved_24h: FlowLink[];
}

/* ------------------------------------------------------------------ home */

/** The status of every step (contract v2: every next_at and due_at is the real send slot). */
export interface Steps {
  /** People waiting for research. */
  added: { queued: number };
  /** The screen: people being checked now, kept, dropped (Not a fit), and people never checked. */
  qualify?: { working: number; queued?: number | undefined; kept: number; dropped: number; not_checked: number } | undefined;
  research: { working: number; queued: number };
  draft: { working: number };
  /** People with drafts to review, and answers to replies to review. */
  review: { people: number; answers: number };
  /** Emails sent today, the daily limit, emails queued, the next real slot (null: none can be given), whether the window is open now, why sending holds ('' none; zone, mail, days, hours, limit, gap). */
  sent: { today: number; limit: number; queued: number; next_at: string | null; window_open: boolean; hold: string };
  /** People with a follow-up still to go, the first one's real slot, due today and tomorrow. */
  followup: { waiting: number; next_due_at: string | null; due_today: number; due_tomorrow: number };
  replied: { needs_you: number; new_today: number; reading: number };
  interested: { now: number; week: number; meetings: number };
}

export interface Totals {
  people: number;
  active: number;
  sent: number;
  sent_today: number;
  replies: number;
  /** Percent, one decimal, of people contacted. */
  reply_rate: number;
  contacted: number;
  interested: number;
  meetings: number;
}

/** Your AI agent's request kept on a record (per trigger). */
export interface AgentAsk {
  request: string;
  at: string;
  done_at: string;
  error: string;
  pending: boolean;
  /** Wanted, not fired yet (one request per trigger at a time). */
  queued: boolean;
  /** When it was wanted (while queued), if the server gives it. */
  queued_at?: string | undefined;
  /** When the request actually went out to your AI agent ('' or absent: the app still holds it, Queued). */
  sent_at?: string | undefined;
}

export type AgentAsks = Partial<Record<string, AgentAsk>>;

/** The autopilot of a running outreach (AUTOPILOT.md A1): it plans, finds, screens, writes and sends until its lead target. */
export type AutopilotState = 'planning' | 'finding' | 'working' | 'waiting_replies' | 'done' | 'exhausted' | 'paused';

export interface Autopilot {
  /** Empty when the outreach is not running (a draft, archived). */
  state: AutopilotState | '';
  /** The state in words: "Finding people 12 / 50", "Sending, next Tue 09:00". */
  label: string;
  /** Kept leads it works towards (5 to 1000). */
  lead_target: number;
  /** Kept leads so far (past the screen, not ruled out). */
  kept: number;
  in_screen: number;
  remaining: number;
  /** kept / lead_target, 0 to 100. */
  progress: number;
  empty_finds: number;
  since: string;
  last_review_at: string;
  /** Sends until the next results review; null when reviews are off. */
  next_review_in: number | null;
  note: string;
}

/** An outreach's figures (the overview card): reply rate in percent, one decimal. */
export interface OutreachFigures {
  leads: number;
  /** Past the screen, not ruled out. */
  kept: number;
  contacted: number;
  replied: number;
  interested: number;
  meetings: number;
  reply_rate: number;
}

/** outreach.list: the strip across every outreach (not archived) and the rows, running first. */
export interface OutreachList {
  overview: OutreachFigures & { running: number; total: number };
  outreaches: OutreachRow[];
  total: number;
}

export interface OutreachRow {
  id: string;
  name: string;
  status: OutreachStatus;
  autopilot: Autopilot;
  /** The overview card's figures. */
  figures: OutreachFigures;
  /** The next real send slot ('' when none). */
  next_send_at: string;
  /** Emails sent and replies a day, the last 14 days. */
  spark: { day: string; sent: number; replies: number }[];
  people: number;
  by_column: Partial<Record<ColumnKey, number>>;
  /** Approved people whose first email waits for its slot (not in by_column.sent). */
  scheduled: number;
  closed: number;
  sent: number;
  replied: number;
  interested: number;
  created: string;
  started_at: string;
  not_picked_up: boolean;
  agent: AgentAsks;
}

export interface FeedItem {
  id: string;
  at: string;
  actor: 'you' | 'agent' | 'app';
  verb: string;
  text: string;
  person: string;
  outreach: string;
  from_stage: string;
  to_stage: string;
}

/** One ask of your AI agent in scope that has not landed (TRACK T5), newest first. */
export type AskStation = ColumnKey | 'plan' | 'results';

export interface AgentPending {
  trigger: string;
  outreach: string;
  outreach_name: string;
  /** The group the person is in (empty: none). */
  group?: string | undefined;
  /** The request row to follow ('' while queued). */
  request: string;
  at: string;
  count: number;
  /** People it is about (redraft_email: the person; handle_replies: the reply's person). */
  people: string[];
  /** The track station it sits on; plan and results are the Plan and analysis tab's asks (never on the track). */
  station: AskStation;
  /** A refusal the platform gave. */
  error: string;
  queued: boolean;
  /** When the request actually went out ('' or absent: the app still holds it, Queued). */
  sent_at?: string | undefined;
}

export interface MailState {
  connected: boolean;
  address: string;
  checked_at: string;
  error: string;
}

/** A person on the track (REDESIGN R5): up to 80 active, most recent move first. */
export interface TrackPersonRow {
  id: string;
  name: string;
  company: string;
  column: ColumnKey;
  stage: Stage;
  stage_at: string;
  /** Your AI agent's ask for them is pending. */
  working: boolean;
}

/** Today on one axis (REDESIGN R5). */
export interface TodayBlock {
  day: string;
  /** Today's send window (null: not a send day, or no time zone). */
  window: { start_at: string; end_at: string } | null;
  sent: { at: string; person: string; name: string }[];
  scheduled: { at: string; person: string; name: string }[];
  replies: { at: string; person: string; name: string; label: ReplyLabel | '' }[];
}

export interface HomePayload extends FlowData {
  /** app.home only (outreach.get and the sample leave it out). */
  attention?: AttentionItem[] | undefined;
  people: TrackPersonRow[];
  /** People approved whose first email waits for its slot. */
  scheduled_people: { count: number; next_at: string | null };
  totals: Totals;
  steps: Steps;
  outreaches: OutreachRow[];
  daily: { day: string; sent: number; replies: number }[];
  feed: FeedItem[];
  agent: { pending: AgentPending[] };
  mail: MailState;
  settings: { review_before_send: boolean; daily_limit: number; demo: boolean; timezone: string; followups: number; wait_days: number };
}

/** A lead flow (Sankey): sources, the total, the steps, the outcomes and In progress, and the bands between them. */
export interface LeadFlowData {
  nodes: { id: string; label: string; kind: 'source' | 'stage' | 'outcome' | 'progress'; count: number }[];
  links: { source: string; target: string; count: number }[];
}

/** app.home: the payload plus today and whether any outreach exists yet. */
/** What needs the owner beyond the steps (app.home only): an outreach out of people to find, or a brief your AI agent could not fill. */
export interface AttentionItem {
  kind: 'exhausted' | 'brief_gap';
  outreach: string;
  outreach_name: string;
  text: string;
  action: 'keep_looking' | 'open_brief';
  /** brief_gap: the brief fields to add (offer, proof_points, call_to_action). */
  fields?: string[] | undefined;
}

export interface HomeView extends HomePayload {
  today: TodayBlock;
  /** The lead flow by source, and by outreach (every outreach not archived). */
  flow?: LeadFlowData | undefined;
  flow_outreach?: LeadFlowData | undefined;
  /** Outreaches not archived: total, running, stopped (paused or done), draft. */
  outreach_counts?: { total: number; running: number; stopped: number; draft: number } | undefined;
  /** No outreach exists (archived ones count as existing). */
  first_run: boolean;
}

/* -------------------------------------------------------------- outreach */

export interface Outreach {
  id: string;
  name: string;
  goal: string;
  website: string;
  audience: string;
  status: OutreachStatus;
  autopilot: Autopilot;
  started_at: string;
  created: string;
  updated: string;
  agent: AgentAsks;
  /** The server's long-wait flag (screens follow the request row instead). */
  not_picked_up: boolean;
  waiting_for_agent: number;
}

export interface OutreachDetail extends HomePayload {
  outreach: Outreach;
}

/* ---------------------------------------------------------------- people */

/** The four checks every person must pass (QUALIFY.md Q1). */
export type CheckKey = 'uses_it' | 'reachable' | 'no_conflict' | 'email_ok';
export type Band = 'high' | 'medium' | 'low';

export interface FitCheck {
  pass: boolean;
  /** One line. */
  reason: string;
  /** The page it rests on. */
  url?: string | undefined;
}

export interface Qualify {
  verdict: 'keep' | 'drop';
  /** 0 to 100: how likely this person replies and the reply moves the goal (null: none given). */
  score: number | null;
  band: Band | '';
  checks: Partial<Record<CheckKey, FitCheck>>;
  failed: CheckKey[];
  /** The threshold it was judged against. */
  threshold: number | null;
  /** Who screened: your AI agent or you. */
  by: 'agent' | 'you' | 'app' | '';
  /** Ruled out by the app: on the competitor or large-company list. */
  code: boolean;
  /** Why it was dropped, in words. */
  reason: string;
  /** Kept anyway by you. */
  kept_by: string;
  at: string;
}

/** An outreach's targeting (QUALIFY.md Q3). */
export interface Targeting {
  outreach: string;
  /** 40 to 90: keep people scoring this or more. */
  threshold: number;
  competitors: { value: string; kind: 'domain' | 'name'; by: 'you' | 'agent'; at: string }[];
  exclude: { competitors: boolean; big_tech: boolean; public_figures: boolean; investors: boolean; press: boolean };
  large_companies: string[];
  /** The seeded large AI labs and big tech domains. */
  large_default?: string[] | undefined;
}

/** The screen's figures (Results, Overview). */
export interface ScreenFigures {
  screened: number;
  kept: number;
  dropped: number;
  not_checked: number;
  /** Percent of screened. */
  keep_rate: number;
  /** People dropped per failed check, or by score, your lists or you; most first (a person can fail several). */
  dropped_by: { key: CheckKey | 'score' | 'code' | 'you'; label: string; count: number }[];
  /** Reply rate per score band of the people contacted (not_checked: contacted before the screen). */
  by_band: { band: Band | 'not_checked'; contacted: number; replied: number; rate: number }[];
}

export interface Research {
  summary: string;
  facts: { text: string; url: string; read_at: string }[];
  hook: string;
  saved_at: string;
}

/** What goes out next for a person (null: nothing waits). */
export interface NextEmail {
  id: string;
  kind: 'step' | 'answer';
  step: number;
  status: EmailStatus;
  at: string;
}

export interface PersonRow {
  id: string;
  outreach: string;
  outreach_name: string;
  /** The group the person is in (empty: none). */
  group?: string | undefined;
  name: string;
  email: string;
  company: string;
  role: string;
  website: string;
  linkedin: string;
  source: string;
  stage: Stage;
  column: string;
  closed_from: string;
  closed_reason: string;
  /** The screen (QUALIFY.md Q1); null: not checked yet. */
  qualify?: Qualify | null | undefined;
  next: NextEmail | null;
  next_at: string;
  stage_at: string;
  last_at: string;
  created: string;
  agent: AgentAsks;
}

export interface Person extends PersonRow {
  notes: string;
  source_url: string;
}

export interface PeopleList {
  people: PersonRow[];
  total: number;
  /** Every tab: the columns, closed, and each outcome. */
  counts: Partial<Record<string, number>>;
  next_cursor: string;
}

export interface Email {
  id: string;
  kind: 'step' | 'answer';
  step: number;
  subject: string;
  body: string;
  status: EmailStatus;
  due_at: string;
  sent_at: string;
  to_email: string;
  /** The reply an answer answers. */
  reply: string;
  written_by: 'agent' | 'you';
  edited: boolean;
  error: string;
  test_sent_at: string;
  created: string;
  /** Review cards: the wait before this follow-up, in business days. */
  wait_days?: number | undefined;
}

export interface Reply {
  id: string;
  person: { id: string; name: string; email: string; company: string; stage: Stage };
  outreach: { id: string; name: string };
  kind: ReplyKind;
  label: ReplyLabel | '';
  summary: string;
  snippet: string;
  subject: string;
  from_email: string;
  from_name: string;
  received_at: string;
  needs_you: boolean;
  handled: boolean;
  answer: { id: string; status: EmailStatus } | null;
  agent: AgentAsks;
  /** replies.get only. */
  body?: string | undefined;
}

export type HistoryItem = FeedItem;

export interface PersonDetail {
  person: Person;
  research: Research;
  outreach: { id: string; name: string; goal: string; website: string; status: OutreachStatus };
  emails: Email[];
  replies: Reply[];
  history: HistoryItem[];
  wait_days: number;
}

/* ---------------------------------------------------------------- review */

export interface ReviewPersonCard {
  type: 'person';
  id: string;
  person: PersonRow;
  research: Research;
  emails: Email[];
  agent: AgentAsks;
}

export interface ReviewAnswerCard {
  type: 'answer';
  id: string;
  person: PersonRow;
  email: Email;
  reply: Reply | null;
}

export type ReviewCard = ReviewPersonCard | ReviewAnswerCard;

export interface ReviewList {
  cards: ReviewCard[];
  total: number;
  failed: { email: Email; person: PersonRow }[];
  scheduled_today: number;
  next_cursor: string;
}

/* --------------------------------------------------------------- replies */

export type ReplyBucket = 'needs_you' | 'interested' | 'meeting' | 'question' | 'later' | 'not_interested' | 'opted_out' | 'auto' | 'bounce' | 'all';

export interface RepliesList {
  replies: Reply[];
  counts: Partial<Record<ReplyBucket, number>>;
  total: number;
  next_cursor: string;
}

export interface ThreadItem {
  /** ours: an email we sent; theirs: a message from them. */
  type: 'ours' | 'theirs';
  id: string;
  kind: string;
  step?: number | undefined;
  label?: ReplyLabel | '' | undefined;
  from_email?: string | undefined;
  from_name?: string | undefined;
  subject: string;
  body: string;
  summary?: string | undefined;
  at: string;
}

export interface ReplyDetail {
  reply: Reply;
  thread: ThreadItem[];
  answers: Email[];
  person: PersonRow;
  research: Research;
  outreach: { id: string; name: string; goal: string; website: string };
}

/* -------------------------------------------------------------- settings */

export type DayCode = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface Settings {
  review_before_send: boolean;
  followups: number;
  wait_days: number;
  daily_limit: number;
  gap_minutes: number;
  send_start: string;
  send_end: string;
  send_days: DayCode[];
  timezone: string;
  stop_company_on_reply: boolean;
  sender_name: string;
  signature: string;
  agent: { prepare_auto: boolean; replies_auto: boolean };
  sweep_minutes: number;
  demo: boolean;
  mail: MailState;
  /** The time zones the server accepts. */
  zones: string[];
}

export interface DncItem {
  id: string;
  value: string;
  kind: 'email' | 'domain';
  reason: string;
  created: string;
}

/* ----------------------------------------------------------------- intake */

export interface PreviewRow {
  row: number;
  name: string;
  email: string;
  company: string;
  role: string;
}

export interface Skipped {
  row: number;
  email: string;
  reason: string;
}

export interface PreviewAnswer {
  added: number;
  people: PreviewRow[];
  skipped: Skipped[];
}

export interface AddAnswer {
  added: number;
  skipped: Skipped[];
  people: string[];
}

/* ----------------------------------------------------------------- status */

export interface AppStatus {
  demo: boolean;
  mail: MailState;
  timezone: string;
  counts: { review: number; answers_to_review: number; replies_need_you: number; failed: number; scheduled: number };
}

/* --------------------------------------------- the outreach page (OUTREACH_PAGE.md) */

export type Seniority = 'owner' | 'c_level' | 'vp' | 'director' | 'manager' | 'staff';
export type Signal = 'hiring' | 'funding' | 'new_office' | 'product_launch' | 'leadership_change' | 'tech_change' | 'none';
export type GroupColor = 'blue' | 'green' | 'amber' | 'violet' | 'rose' | 'teal' | 'orange' | 'slate';

/** Who a group is: every key optional (the server drops empty ones). */
export interface GroupCriteria {
  roles?: string[] | undefined;
  seniority?: Seniority[] | undefined;
  departments?: string[] | undefined;
  industries?: string[] | undefined;
  company_size?: { min?: number | undefined; max?: number | undefined } | undefined;
  locations?: string[] | undefined;
  languages?: string[] | undefined;
  include_keywords?: string[] | undefined;
  exclude_keywords?: string[] | undefined;
  exclude_companies?: string[] | undefined;
  signals?: Signal[] | undefined;
  lawful_basis?: { market: string; note: string }[] | undefined;
}

export interface GroupFigures {
  people: number;
  contacted: number;
  replied: number;
  interested: number;
  meetings: number;
  /** Percent of contacted. */
  reply_rate: number;
}

export interface Group {
  id: string;
  outreach: string;
  name: string;
  criteria: GroupCriteria;
  angle: string;
  target: number;
  status: 'active' | 'paused' | 'suggested';
  color: GroupColor | '';
  order: number;
  created_by: 'you' | 'agent' | '';
  /** The plan that suggested it ('' when made by hand). */
  plan: string;
  figures: GroupFigures;
  /** find_people on this group. */
  agent: AgentAsks;
  created: string;
  updated: string;
}

export interface GroupsList {
  outreach: string;
  groups: Group[];
  ungrouped: GroupFigures;
  total: number;
}

export type Tone = 'warm' | 'direct' | 'formal' | 'casual';

export interface Brief {
  outreach: string;
  goal: string;
  website: string;
  offer: string;
  proof_points: string[];
  call_to_action: string;
  /** '' when none is set. */
  tone: Tone | '';
  /** 'auto' (their language) or a fixed language. */
  language: string;
  length: 'short' | 'medium';
  /** The word limits of the length. */
  words: { first: number; followup: number };
  must_mention: string[];
  never_say: string[];
  /** The sample email every first email follows (placeholders like {first_name} {company} {hook}). */
  sample_subject: string;
  sample_email: string;
  /** Who wrote the sample email last: your AI agent, you, or nobody yet. */
  sample_by: 'agent' | 'you' | '';
  sample_at: string;
  /** This outreach's own; '' uses the global ones. */
  sender_name: string;
  signature: string;
  global: { sender_name: string; signature: string };
  filled: number;
  updated_at: string;
}

export type OutreachSettingKey = 'review_before_send' | 'followups' | 'wait_days' | 'daily_share' | 'send_window' | 'send_days' | 'stop_company_on_reply' | 'prepare_auto' | 'review_every_sends';

export interface OutreachSettingRow {
  key: OutreachSettingKey;
  value: unknown;
  global: unknown;
  overridden: boolean;
}

export interface OutreachSettingValues {
  review_before_send: boolean;
  followups: number;
  wait_days: number;
  /** At most this many emails a day for this outreach; null: the whole daily limit. */
  daily_share: number | null;
  daily_limit: number;
  send_start: string;
  send_end: string;
  send_days: DayCode[];
  timezone: string;
  stop_company_on_reply: boolean;
  prepare_auto: boolean;
  /** Review the results every N new sends (0: never). */
  review_every_sends: number;
}

export interface OutreachSettings {
  outreach: string;
  rows: OutreachSettingRow[];
  overrides: Partial<Omit<OutreachSettingValues, 'daily_limit' | 'timezone'>>;
  effective: OutreachSettingValues;
}

export interface PlanSection {
  key: string;
  title: string;
  body: string;
  items?: string[] | undefined;
}

export type PlanKind = 'plan' | 'results';

export interface Plan {
  id: string;
  outreach: string;
  version: number;
  kind: PlanKind;
  sections: PlanSection[];
  request: string;
  created: string;
}

export interface PlansList {
  outreach: string;
  /** Newest first; sections is their count. */
  plans: { id: string; version: number; kind: PlanKind; sections: number; request: string; created: string }[];
  agent: { plan_outreach: AgentAsk | null; review_results: AgentAsk | null };
  results_ready: { sent: number; needed: number; ready: boolean };
  open_suggestions: number;
}

export type SuggestionAction =
  | { type: 'setting'; key: OutreachSettingKey; value: unknown }
  | { type: 'brief'; field: string; value: unknown }
  | { type: 'add_group'; group: { name: string; criteria: GroupCriteria; angle: string; target: number } }
  | { type: 'pause_group'; group: string }
  | { type: 'redraft_group'; group: string; instruction: string }
  | { type: 'add_competitor'; value: string }
  | { type: 'exclusion'; key: string; value: boolean }
  | { type: 'threshold'; value: number };

export interface Suggestion {
  id: string;
  outreach: string;
  plan: string;
  plan_version: number;
  plan_kind: PlanKind | '';
  reason: string;
  figures: Record<string, string | number>;
  action: SuggestionAction;
  /** The action in plain words. */
  action_text: string;
  status: 'open' | 'applied' | 'dismissed';
  decided_by: 'you' | 'agent' | '';
  decided_at: string;
  result: string;
  created: string;
}

export interface PlanView {
  plan: Plan | null;
  suggestions: Suggestion[];
  groups: Group[];
  latest: boolean;
}

export interface SuggestionsList {
  outreach: string;
  suggestions: Suggestion[];
  counts: { open: number; applied: number; dismissed: number };
}

export interface Results {
  outreach: string;
  range: '14' | '30' | '90' | 'all';
  timezone: string;
  /** Nothing sent yet. */
  empty: boolean;
  /** While empty: the one action that moves it on. */
  next_action: { kind: 'add' | 'start' | 'review' | 'research' | 'scheduled'; count: number } | null;
  figures: { people: number; contacted: number; emails_sent: number; replies: number; replied_people: number; reply_rate: number; interested: number; positive_rate: number; meetings: number; bounced: number; bounce_rate: number; opted_out: number; opt_out_rate: number; median_first_reply_hours: number | null };
  /** rate: from the step before (null on the first). */
  funnel: { key: string; label: string; count: number; rate: number | null }[];
  daily: { day: string; sent: number; replies: number; cumulative_reply_rate: number }[];
  by_step: { step: number; label: string; sent: number; replied: number; rate: number }[];
  /** group '' is Ungrouped. */
  by_group: { group: string; name: string; color: GroupColor | ''; status: string; people: number; contacted: number; replied: number; interested: number; meetings: number; rate: number }[];
  by_label: { label: string; count: number }[];
  /** weekday 0 is Monday. */
  heatmap: { cells: { weekday: number; hour: number; sent: number; replied: number; rate: number }[]; max_rate: number; weekdays: string[] };
  outcomes: { key: string; label: string; count: number }[];
  results_ready: { sent: number; needed: number; ready: boolean };
  /** The screen (QUALIFY.md Q4). */
  screen?: ScreenFigures | undefined;
  /** The lead flow by source, and by target group. */
  flow?: LeadFlowData | undefined;
  flow_group?: LeadFlowData | undefined;
}

export interface ResultsExport {
  outreach: string;
  kind: 'people' | 'emails';
  path: string;
  filename: string;
  rows: number;
  csv: string;
  /** The download route of the file (/api/exports/<filename>). */
  url: string;
}

export type EmailsView = 'review' | 'scheduled' | 'sent' | 'failed' | 'writing';

/** emails.list --by person: one person's sequence on a day line. */
export interface EmailsPerson {
  person: PersonRow;
  emails: (Email & { day: number | null })[];
  agent: AgentAsks;
}

export interface EmailsByPerson {
  outreach: string;
  people: EmailsPerson[];
  counts: Record<EmailsView | 'all', number>;
  total: number;
  wait_days: number;
  next_cursor: string;
}

export interface BulkAnswer {
  done: number;
  skipped: { id: string; reason: string }[];
}

/* ------------------------------------------------------------- autopilot */

/** One change your AI agent (or you) made to an outreach's strategy (AUTOPILOT.md A3). */
export interface Change {
  id: string;
  outreach: string;
  at: string;
  by: 'agent' | 'you';
  area: 'groups' | 'exclusions' | 'brief' | 'settings';
  kind: string;
  ref: string;
  summary: string;
  before: unknown;
  after: unknown;
  source: string;
  undone_at: string;
  can_undo: boolean;
}

export interface ChangesList {
  outreach: string;
  changes: Change[];
  total: number;
  next_cursor: string;
}

/** A file sent with an outreach's emails (AUTOPILOT.md A4). */
export interface Attachment {
  id: string;
  outreach: string;
  name: string;
  size: number;
  /** "340 KB", "2.4 MB". */
  size_text: string;
  type: string;
  /** pdf, png, docx... */
  ext: string;
  /** Which emails carry it: the first, every email (first, follow-ups, answers) or answers. */
  attach_to: 'first' | 'all' | 'answers';
  created: string;
}

export interface AttachmentsList {
  outreach: string;
  attachments: Attachment[];
  /** Bytes each kind of email carries. */
  totals: { first: number; followups: number; answers: number; first_text: string; followups_text: string; answers_text: string };
  limits: { file_bytes: number; email_bytes: number; count: number; types: string[] };
}
