/**
 * Preview with sample data (REDESIGN R2): a busy Home built in the page, so
 * a new user sees what Home looks like while outreaches run. Nothing here is
 * read from or written to the app; every name is made up. Times are laid
 * around the moment the preview opens, so the Today axis has a past and a
 * future.
 */
import { addDays, clockOf, today } from './format.ts';
import type { ColumnKey, FeedItem, FlowColumn, FlowOutcome, HomeView, OutreachRow, Stage, TrackPersonRow } from './types.ts';

/** Emails that failed to send in the sample (Home reads the real count from app.status). */
export const SAMPLE_FAILED = 1;

const PEOPLE: [string, string, ColumnKey, Stage, boolean][] = [
  ['Maya Lindqvist', 'Brightwave Labs', 'added', 'queued', false],
  ['Tomas Ferreira', 'Northfield Studio', 'added', 'queued', false],
  ['Priya Raman', 'Kestrel Health', 'added', 'queued', false],
  ['Jonas Weber', 'Halcyon Freight', 'research', 'researching', true],
  ['Amara Okafor', 'Lumen Grid', 'research', 'researching', true],
  ['Lucas Moreau', 'Pinecrest Data', 'research', 'researching', false],
  ['Hannah Kim', 'Saltmarsh Foods', 'draft', 'drafting', true],
  ['Diego Alvarez', 'Copperline', 'draft', 'drafting', true],
  ['Sofia Rossi', 'Tidewater Labs', 'review', 'review', false],
  ['Ethan Park', 'Quarry Analytics', 'review', 'review', false],
  ['Leila Haddad', 'Fernhill Bio', 'review', 'review', false],
  ['Noah Becker', 'Orchard Cloud', 'review', 'review', false],
  ['Yuki Tanaka', 'Basalt Energy', 'review', 'review', false],
  ['Grace Mensah', 'Juniper Care', 'review', 'review', false],
  ['Oliver Grant', 'Cobalt Ledger', 'sent', 'contacted', false],
  ['Chloe Martin', 'Gridwell', 'sent', 'contacted', false],
  ['Arjun Mehta', 'Corvid Labs', 'sent', 'contacted', false],
  ['Elena Petrova', 'Mosaic Health', 'sent', 'contacted', false],
  ['Samuel Osei', 'Vantage Works', 'sent', 'contacted', false],
  ['Ines Duarte', 'Harbor AI', 'followup', 'following_up', false],
  ['Felix Novak', 'Ridgeway Robotics', 'followup', 'following_up', false],
  ['Mei Chen', 'Lantern Bio', 'followup', 'following_up', false],
  ['Lukas Brandt', 'Westbrook Data', 'followup', 'following_up', false],
  ['Zara Ahmed', 'Summit Foods', 'followup', 'following_up', false],
  ['Henry Walsh', 'Bluebell Systems', 'followup', 'following_up', false],
  ['Nadia Karim', 'Crescent Pay', 'followup', 'following_up', false],
  ['Daniel Costa', 'Ironwood Studio', 'replied', 'replied', false],
  ['Aiko Sato', 'Meridian Labs', 'replied', 'replied', false],
  ['Ruth Adler', 'Clearwater Health', 'replied', 'replied', false],
  ['Victor Lund', 'Aster Energy', 'interested', 'interested', false],
  ['Camila Reyes', 'Sparrow Logistics', 'interested', 'meeting', false],
  ['Ben Okoro', 'Granite Cloud', 'interested', 'interested', false],
  ['Isla Murray', 'Foxglove Labs', 'interested', 'meeting', false],
];

const COUNT: Record<ColumnKey, number> = { added: 4, qualify: 2, research: 3, draft: 2, review: 6, sent: 9, followup: 14, replied: 5, interested: 4 };
const LABEL: Record<ColumnKey, string> = { added: 'Added', qualify: 'Qualify', research: 'Research', draft: 'Draft', review: 'Review', sent: 'Sent', followup: 'Follow-up', replied: 'Replied', interested: 'Interested' };
const REACHED: Record<ColumnKey, number> = { added: 63, qualify: 63, research: 52, draft: 51, review: 49, sent: 47, followup: 33, replied: 15, interested: 4 };

const iso = (n: number): string => new Date(n).toISOString();

/** The sample Home, laid around now. */
export function sampleHome(): HomeView {
  const now = Date.now();
  const nowMin = clockOf(now).min;
  const midnight = now - nowMin * 60000;
  const startMin = Math.max(0, Math.min(16 * 60, Math.floor((nowMin - 180) / 60) * 60));
  const endMin = startMin + 8 * 60;
  const at = (min: number): number => midnight + min * 60000;
  const day = today();

  const people: TrackPersonRow[] = PEOPLE.map(([name, company, column, stage, working], i) => ({ id: 'sample' + String(i), name, company, column, stage, stage_at: iso(now - (i * 47 + 5) * 60000), working }));

  const columns: FlowColumn[] = (Object.keys(COUNT) as ColumnKey[]).map((k) => ({ key: k, label: LABEL[k], now: COUNT[k], reached: REACHED[k], ...(k === 'sent' ? { waiting: 3 } : {}) }));
  const outcome = (key: FlowOutcome['key'], label: string, count: number, from: ColumnKey): FlowOutcome => ({ key, label, count, from: [{ column: from, count }] });
  const outcomes: FlowOutcome[] = [outcome('not_a_fit', 'Not a fit', 11, 'qualify'), outcome('skipped', 'Skipped', 2, 'research'), outcome('bounced', 'Bounced', 1, 'sent'), outcome('no_reply', 'No reply', 7, 'followup'), outcome('not_interested', 'Not interested', 3, 'replied'), outcome('later', 'Later', 2, 'replied'), outcome('opted_out', 'Opted out', 1, 'replied')];

  // Today: sent before now, planned after it, three replies.
  const lastSent = Math.min(nowMin, endMin) - 6;
  const sentTimes: number[] = [];
  for (let m = startMin + 12; m <= lastSent; m += 23) sentTimes.push(m);
  const planned: number[] = [];
  for (let m = Math.max(nowMin, startMin) + 17; m <= endMin - 10 && planned.length < 6; m += 31) planned.push(m);
  const pick = (i: number): TrackPersonRow => people[(i * 5 + 14) % people.length] as TrackPersonRow;
  const replyTimes = sentTimes.filter((_, i) => i % 3 === 1).map((m) => m + 9);

  const days: { day: string; sent: number; replies: number }[] = [];
  const sentCurve = [2, 4, 0, 0, 6, 9, 8, 11, 7, 0, 0, 10, 12, sentTimes.length];
  const replyCurve = [0, 0, 0, 0, 1, 1, 2, 1, 2, 0, 0, 2, 3, replyTimes.length];
  for (let i = 0; i < 14; i++) days.push({ day: addDays(day, i - 13), sent: sentCurve[i] ?? 0, replies: replyCurve[i] ?? 0 });

  const row = (id: string, name: string, status: OutreachRow['status'], by: Partial<Record<ColumnKey, number>>, extra: { scheduled: number; closed: number; sent: number; replied: number; interested: number }): OutreachRow => ({
    id,
    name,
    status,
    people: Object.values(by).reduce((a, b) => a + b, 0) + extra.scheduled + extra.closed,
    by_column: by,
    created: iso(now - 20 * 86400000),
    started_at: iso(now - 19 * 86400000),
    not_picked_up: false,
    agent: {},
    autopilot: { state: status === 'running' ? 'working' : status === 'paused' ? 'paused' : '', label: status === 'running' ? 'Waiting for your review ' + String(by.review ?? 0) : status === 'paused' ? 'Paused' : '', lead_target: 50, kept: 30, in_screen: 0, remaining: 20, progress: 60, empty_finds: 0, since: '', last_review_at: '', next_review_in: 20, note: '' },
    figures: { leads: Object.values(by).reduce((a, b) => a + b, 0) + extra.scheduled + extra.closed, kept: 30, contacted: extra.sent, replied: extra.replied, interested: extra.interested, meetings: 0, reply_rate: extra.sent > 0 ? Math.round((extra.replied * 1000) / extra.sent) / 10 : 0 },
    next_send_at: '',
    spark: days,
    ...extra,
  });
  const outreaches: OutreachRow[] = [
    row('sample-o1', 'Seed investors, Q4', 'running', { added: 2, research: 2, draft: 1, review: 4, sent: 5, followup: 8, replied: 3, interested: 2 }, { scheduled: 2, closed: 9, sent: 58, replied: 9, interested: 2 }),
    row('sample-o2', 'Design partners', 'running', { added: 2, research: 1, draft: 1, review: 2, sent: 3, followup: 4, replied: 2, interested: 1 }, { scheduled: 1, closed: 5, sent: 29, replied: 5, interested: 1 }),
    row('sample-o3', 'Podcast guests', 'paused', { sent: 1, followup: 2, interested: 1 }, { scheduled: 0, closed: 2, sent: 9, replied: 1, interested: 1 }),
  ];

  const feedRow = (i: number, verb: string, text: string, actor: FeedItem['actor'], minutesAgo: number, person = ''): FeedItem => ({ id: 'sample-f' + String(i), at: iso(now - minutesAgo * 60000), actor, verb, text, person, outreach: 'sample-o1', from_stage: '', to_stage: '' });
  const feed: FeedItem[] = [
    feedRow(1, 'replied', 'Isla Murray replied: interested in a call next week', 'app', 6, 'sample32'),
    feedRow(2, 'sent', 'Sent the first email to Oliver Grant', 'app', 14, 'sample14'),
    feedRow(3, 'drafted', 'Your AI agent wrote the emails for Yuki Tanaka', 'agent', 21, 'sample12'),
    feedRow(4, 'researched', 'Your AI agent researched Grace Mensah', 'agent', 33, 'sample13'),
    feedRow(5, 'followup_sent', 'Sent follow-up 1 to Felix Novak', 'app', 48, 'sample20'),
    feedRow(6, 'labelled', 'Your AI agent labelled the reply from Daniel Costa: question', 'agent', 61, 'sample26'),
    feedRow(7, 'approved', 'You approved the emails for Chloe Martin', 'you', 75, 'sample15'),
    feedRow(8, 'marked', 'You marked Camila Reyes as meeting booked', 'you', 96, 'sample30'),
    feedRow(9, 'added', 'You added 12 people to Design partners', 'you', 140),
    feedRow(10, 'no_reply', 'Henry Walsh: no reply after 2 follow-ups', 'app', 190, 'sample25'),
    feedRow(11, 'bounced', 'The email to Westbrook Data bounced', 'app', 260, 'sample23'),
    feedRow(12, 'started', 'You started Design partners', 'you', 420),
  ];

  return {
    people,
    scheduled_people: { count: 3, next_at: planned.length > 0 ? iso(at(planned[0] ?? 0)) : iso(at(24 * 60 + 9 * 60)) },
    columns,
    flows: [],
    skips: [],
    outcomes,
    moved_24h: [],
    totals: { people: 63, active: 41, sent: 96, sent_today: sentTimes.length, replies: 15, reply_rate: 31.9, contacted: 47, interested: 4, meetings: 2 },
    steps: {
      added: { queued: 4 },
      qualify: { working: 2, kept: 52, dropped: 11, not_checked: 0 },
      research: { working: 3, queued: 0 },
      draft: { working: 2 },
      review: { people: 6, answers: 1 },
      sent: { today: sentTimes.length, limit: 30, queued: planned.length, next_at: planned.length > 0 ? iso(at(planned[0] ?? 0)) : null, window_open: nowMin >= startMin && nowMin < endMin, hold: '' },
      followup: { waiting: 14, next_due_at: iso(at(24 * 60 + startMin + 30)), due_today: 2, due_tomorrow: 5 },
      replied: { needs_you: 3, new_today: replyTimes.length, reading: 1 },
      interested: { now: 4, week: 2, meetings: 2 },
    },
    outreaches,
    daily: days,
    feed,
    agent: { pending: [] },
    mail: { connected: true, address: 'you@example.com', checked_at: iso(now - 2 * 60000), error: '' },
    settings: { review_before_send: true, daily_limit: 30, demo: false, timezone: '', followups: 2, wait_days: 4 },
    today: {
      day,
      window: { start_at: iso(at(startMin)), end_at: iso(at(endMin)) },
      sent: sentTimes.map((m, i) => ({ at: iso(at(m)), person: pick(i).id, name: pick(i).name })),
      scheduled: planned.map((m, i) => ({ at: iso(at(m)), person: pick(i + 9).id, name: pick(i + 9).name })),
      replies: replyTimes.map((m, i) => ({ at: iso(at(m)), person: pick(i * 2).id, name: pick(i * 2).name, label: (['interested', 'question', 'meeting'] as const)[i % 3] ?? 'other' })),
    },
    first_run: false,
    outreach_counts: { total: 3, running: 2, stopped: 1, draft: 0 },
  };
}
