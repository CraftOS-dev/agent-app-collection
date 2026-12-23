/**
 * The screens call the same operations the agent calls (pb_hooks/ops.pb.js),
 * so every rule enforced there holds for both. Each call carries this tab's
 * id (X-NL-Client) so the live signal can tell our own changes from others'.
 */
import { getPbClient } from '../../kit/index.ts';
import { zoneOffset } from './format.ts';
import type {
  Asset,
  Audience,
  Block,
  Channel,
  Check,
  Design,
  FormSettings,
  Growth,
  Home,
  ImportPreview,
  Issue,
  IssueSummary,
  Job,
  Preset,
  Recipient,
  Report,
  Segment,
  SegmentRule,
  Settings,
  Status,
  Subscriber,
  SubscriberList,
  Template,
  TimelineItem,
} from './types.ts';

export const CLIENT_ID = Math.random().toString(36).slice(2, 12);

type Value = string | number | boolean | null | undefined;
type Query = Record<string, Value>;

function clean(params: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) if (v !== undefined) out[k] = v;
  return out;
}

function get<T>(op: string, params: Query = {}, silent = false): Promise<T> {
  const query: Record<string, string> = {};
  for (const [k, v] of Object.entries(clean(params))) if (v !== null) query[k] = String(v);
  return getPbClient().call((pb) => pb.send<T>(`/api/ops/${op}`, { method: 'GET', query, requestKey: null, headers: { 'X-NL-Client': CLIENT_ID } }), { silent });
}

function post<T>(op: string, body: Record<string, unknown> | FormData = {}, silent = false): Promise<T> {
  const b = body instanceof FormData ? body : clean(body);
  return getPbClient().call((pb) => pb.send<T>(`/api/ops/${op}`, { method: 'POST', body: b, requestKey: null, headers: { 'X-NL-Client': CLIENT_ID } }), { silent });
}

export interface IssueFields {
  subject?: string | undefined;
  preheader?: string | undefined;
  blocks?: Block[] | undefined;
  design?: Partial<Record<keyof Design, string | number | null>> | undefined;
  audience?: Audience | undefined;
  from_name?: string | undefined;
  from_email?: string | undefined;
  reply_to?: string | undefined;
  web?: boolean | undefined;
  notes?: string | undefined;
  base_updated?: string | undefined;
}

export interface SubscriberFilter {
  status?: string | undefined;
  tag?: string | undefined;
  segment?: string | undefined;
  search?: string | undefined;
  source?: string | undefined;
  sort?: string | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
}

export const api = {
  /* app */
  status: (): Promise<Status> => get('app/status', {}, true),
  reportView: (p: { view: string; issue?: string | undefined; subscriber?: string | undefined }): Promise<{ ok: boolean }> => post('app/ui', p, true),
  home: (): Promise<Home> => get('home/get', { tz_offset: String(zoneOffset()) }, true),

  /* subscribers */
  subscribers: (f: SubscriberFilter): Promise<SubscriberList> => get('subscribers/list', f as Query, true),
  subscriber: (subscriber: string): Promise<{ subscriber: Subscriber; timeline: TimelineItem[]; issues: { issue: string; subject: string; status: string; sent_at: string; opened: boolean; clicked: boolean; error: string }[] }> => get('subscribers/get', { subscriber }),
  addSubscriber: (p: { email: string; first_name?: string; last_name?: string; tags?: string[]; fields?: Record<string, string>; notes?: string; consent?: string }): Promise<{ subscriber: Subscriber; created: boolean; note: string }> => post('subscribers/add', p),
  updateSubscriber: (subscriber: string, p: { new_email?: string; first_name?: string; last_name?: string; tags?: string[]; fields?: Record<string, string>; notes?: string; status?: 'subscribed' | 'unsubscribed'; consent?: string; reason?: string }): Promise<{ subscriber: Subscriber }> => post('subscribers/update', { subscriber, ...p }),
  bulk: (p: { action: 'tag' | 'untag' | 'unsubscribe'; tags?: string[]; ids?: string[] } & SubscriberFilter & { everyone?: boolean }): Promise<{ matched: number; changed: number }> => post('subscribers/bulk', p as unknown as Record<string, unknown>),
  deleteSubscribers: (p: { ids?: string[] } & SubscriberFilter & { everyone?: boolean }): Promise<{ deleted: number }> => post('subscribers/delete', p as unknown as Record<string, unknown>),
  markBounced: (subscriber: string, reason: string): Promise<{ subscriber: Subscriber }> => post('subscribers/mark-bounced', { subscriber, reason }),
  importPreview: (p: { csv: string; mapping?: string[]; has_header?: boolean }): Promise<ImportPreview> => post('subscribers/import-preview', p, true),
  importRun: (p: { csv: string; mapping?: string[]; has_header?: boolean; tags?: string[]; consent: boolean; update_existing?: boolean; file_name?: string }): Promise<{ added: number; updated: number; kept_out: number; invalid: number; duplicates: number; already_left: number }> => post('subscribers/import', p),
  exportCsv: (f: SubscriberFilter & { ids?: string }): Promise<{ count: number; file_name: string; csv: string }> => get('subscribers/export', f as Query),
  tags: (): Promise<{ tags: { name: string; count: number }[] }> => get('tags/list', {}, true),
  renameTag: (tag: string, to: string): Promise<{ changed: number }> => post('tags/rename', { tag, to }),
  removeTag: (tag: string): Promise<{ matched: number; changed: number }> => post('tags/remove', { tag }),
  segments: (): Promise<{ segments: Segment[]; fields: Record<string, string[]> }> => get('segments/list', {}, true),
  saveSegment: (p: { segment?: string; name?: string; match?: 'all' | 'any'; rules?: SegmentRule[] }): Promise<{ segment: Segment }> => post('segments/save', p),
  deleteSegment: (segment: string): Promise<{ ok: boolean }> => post('segments/delete', { segment }),
  previewSegment: (p: { match: 'all' | 'any'; rules: SegmentRule[] }): Promise<{ count: number; subscribed: number; sample: { id: string; email: string; name: string; status: string }[] }> => post('segments/preview', p, true),

  /* issues */
  issues: (p: { status?: string; search?: string; kind?: string; limit?: number }): Promise<{ issues: IssueSummary[]; total: number; counts: Record<string, number> }> => get('issues/list', p, true),
  issue: (issue: string): Promise<{ issue: Issue; audience_count: number; jobs: Job[] }> => get('issues/get', { issue }, true),
  createIssue: (p: { template?: string; from_issue?: string; subject?: string; blocks?: Block[] }): Promise<{ issue: Issue }> => post('issues/create', p),
  updateIssue: (issue: string, p: IssueFields, silent = true): Promise<{ issue: Issue }> => post('issues/update', { issue, ...p }, silent),
  duplicateIssue: (issue: string): Promise<{ issue: Issue }> => post('issues/duplicate', { issue }),
  deleteIssue: (issue: string): Promise<{ ok: boolean }> => post('issues/delete', { issue }),
  preview: (issue: string, subscriber?: string): Promise<{ subject: string; preheader: string; person: string; bytes: number; html: string }> => get('issues/preview', { issue, subscriber }, true),
  checks: (issue: string): Promise<{ checks: Check[]; can_send: boolean; audience_count: number }> => get('issues/checks', { issue }, true),
  testIssue: (issue: string, to?: string[]): Promise<{ sent: { to: string; ok: boolean; error: string }[]; agent?: boolean; issue?: IssueSummary }> => post('send/test', { issue, to: to?.join(', ') }),
  schedule: (issue: string, at: string, silent = false): Promise<{ issue: IssueSummary }> => post('send/schedule', { issue, at }, silent),
  unschedule: (issue: string): Promise<{ issue: IssueSummary }> => post('send/unschedule', { issue }),
  send: (issue: string, delaySeconds = 10): Promise<{ issue: IssueSummary; starts_in_seconds: number }> => post('send/now', { issue, delay_seconds: delaySeconds }),
  pause: (issue: string): Promise<{ issue: IssueSummary }> => post('send/pause', { issue }),
  resume: (issue: string): Promise<{ issue: IssueSummary }> => post('send/resume', { issue }),
  stop: (issue: string): Promise<{ issue: IssueSummary }> => post('send/stop', { issue }),
  retryFailed: (issue: string): Promise<{ retried: number; issue: IssueSummary }> => post('send/retry-failed', { issue }),
  report: (issue: string): Promise<Report> => get('issues/report', { issue }, true),
  recipients: (issue: string, p: { filter?: string; search?: string; link?: string; limit?: number; offset?: number }): Promise<{ total: number; recipients: Recipient[] }> => get('issues/recipients', { issue, ...p }, true),
  pump: (): Promise<{ done: { sent: number; failed: number; bounced: number; waiting: string }; issues: IssueSummary[] }> => post('send/pump', {}, true),

  /* templates */
  templates: (): Promise<{ templates: Template[]; total: number }> => get('templates/list', {}, true),
  templatePreview: (template: string): Promise<{ subject: string; html: string }> => get('templates/preview', { template }, true),
  template: (template: string): Promise<{ template: Template }> => get('templates/get', { template }),
  createTemplate: (p: { name?: string; from_issue?: string }): Promise<{ template: Template }> => post('templates/create', p),
  updateTemplate: (template: string, p: { name?: string; about?: string; subject?: string; preheader?: string; blocks?: Block[]; design?: Partial<Record<keyof Design, string | number | null>> }, silent = true): Promise<{ template: Template }> => post('templates/update', { template, ...p }, silent),
  duplicateTemplate: (template: string): Promise<{ template: Template }> => post('templates/duplicate', { template }),
  deleteTemplate: (template: string): Promise<{ ok: boolean }> => post('templates/delete', { template }),
  restoreTemplates: (): Promise<{ restored: number }> => post('templates/restore', {}),

  /* images */
  assets: (): Promise<{ assets: Asset[]; total: number }> => get('assets/list', { limit: 120 }, true),
  upload: (file: Blob, name: string, width: number, height: number, alt = ''): Promise<{ asset: Asset }> => {
    const fd = new FormData();
    fd.append('file', file, name);
    fd.append('name', name);
    fd.append('width', String(width));
    fd.append('height', String(height));
    if (alt) fd.append('alt', alt);
    return post('assets/upload', fd);
  },
  updateAsset: (asset: string, p: { alt?: string; name?: string }): Promise<{ asset: Asset }> => post('assets/update', { asset, ...p }, true),
  deleteAsset: (asset: string): Promise<{ ok: boolean }> => post('assets/delete', { asset }),

  /* sending */
  channel: (): Promise<Channel> => get('channel/get', {}, true),
  presets: (): Promise<{ presets: Preset[]; craftbot: boolean }> => get('channel/presets', {}, true),
  setupChannel: (p: { preset: string; username?: string; password?: string; api_key?: string; from_email?: string; host?: string; port?: number; security?: string; daily_limit?: number; per_minute?: number; test?: boolean }, silent = false): Promise<{ channel: Channel; test?: { ok: boolean; to: string }; asked?: boolean; agent?: boolean; to?: string }> => post('channel/setup', p, silent),
  testChannel: (to?: string, silent = false): Promise<{ ok: boolean; to?: string; agent?: boolean; asked?: boolean }> => post('channel/test', { to }, silent),
  disconnect: (): Promise<{ channel: Channel }> => post('channel/disconnect', {}),

  /* settings and growth */
  settings: (): Promise<{ settings: Settings }> => get('settings/get', {}, true),
  saveSettings: (p: Partial<Omit<Settings, 'brand' | 'form'>> & { brand?: Partial<Design>; form?: Partial<FormSettings> }, silent = false): Promise<{ settings: Settings }> => post('settings/update', p as unknown as Record<string, unknown>, silent),
  checkPublic: (): Promise<{ ok: boolean; error: string; settings: Settings }> => post('settings/check-public', {}),
  tunnelStart: (): Promise<{ settings: Settings }> => post('settings/tunnel-start', {}),
  tunnelStop: (): Promise<{ settings: Settings }> => post('settings/tunnel-stop', {}),
  addressChangeSeen: (): Promise<{ settings: Settings }> => post('settings/update', { address_change_seen: true }, true),
  growth: (): Promise<Growth> => get('growth/get', {}, true),
  welcome: (): Promise<{ issue: Issue }> => post('growth/welcome', {}),

  /* the agent */
  jobs: (status: 'open' | 'all' | 'done' = 'open'): Promise<{ jobs: Job[] }> => get('jobs/list', { status }, true),
  ask: (kind: Job['kind'], issue: string, brief: string): Promise<{ job: Job; already_asked: boolean }> => post('jobs/ask', { kind, issue, brief }),
  retryJob: (job: string): Promise<{ job: Job }> => post('jobs/retry', { job }),
  cancelJob: (job: string): Promise<{ job: Job }> => post('jobs/cancel', { job }),

  /* writing help */
  aiStatus: (): Promise<{ available: boolean }> => get('ai/status', {}, true),
  aiSubjects: (issue: string): Promise<{ subjects: string[]; preheaders: string[] }> => post('ai/subjects', { issue }, true),
  aiRewrite: (text: string, how: string): Promise<{ options: string[] }> => post('ai/rewrite', { text, how }, true),
  aiDraft: (p: { brief: string; tone?: string; length?: 'short' | 'medium' | 'long' }): Promise<{ subject: string; preheader: string; blocks: Block[] }> => post('ai/draft', p, true),
};

/** The words of a refusal (the kit's client throws { status, message, raw }). */
export function errMessage(err: unknown): string {
  const e = err as { message?: string };
  return e.message ?? 'Something went wrong';
}

export function errStatus(err: unknown): number {
  return (err as { status?: number }).status ?? 0;
}

/** The structured details a refusal carries (checks, a conflict's newer issue). */
export function errData<T>(err: unknown): T | null {
  const e = err as { raw?: { response?: { data?: T } } };
  return (e.raw?.response?.data ?? null) as T | null;
}
