/**
 * Home contract v2 (UI review M1, M2, M3, M6, m5, m6, m2):
 *   1. Sent counts only people whose first email went out; approved people waiting are `waiting`.
 *   2. Every next_at / due_at is the real slot: across a weekend and outside the hours in Asia/Tokyo,
 *      after the daily limit and the gap; steps.sent and steps.followup in their v2 shapes.
 *   3. Marking a meeting relabels the latest reply; every Replies bucket agrees with the stage.
 *   4. A person without a name takes the reply's From display name.
 *   5. One feed line per prepare batch (moved counts for the flow); "You approved the answer to".
 *
 *   node reference/tests/backend/home_v2.mjs
 */
import { boot, check, summary, openWindow, HOUR, DAY, PORT, planned } from './harness.mjs';

const t = await boot({ name: 'home_v2' });
const { api, mock } = t;
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = (o) => simulate({ port: PORT, app: t.dir }, o || {});
let offset = 0;
const setClock = async (ms) => {
  offset = ms;
  await t.clock(offset);
};
const at = async (utcMs) => setClock(utcMs - Date.now());
const advance = (ms) => setClock(offset + ms);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const send = async () => (await t.run('send_due')).result;
const iso = (ms) => new Date(ms).toISOString();
const JST = 9 * HOUR;

// The next Saturday (UTC date) after today, and Tokyo wall times around it.
const base = new Date();
const daysToSat = (6 - base.getUTCDay() + 7) % 7 || 7;
const satUtc = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + daysToSat);
const tokyo = (dayOffset, h, m) => satUtc + dayOffset * DAY + h * HOUR + (m || 0) * 60000 - JST;

try {
  await api.op('setup.init', { timezone: 'Asia/Tokyo' });
  await api.op('settings.update', { review_before_send: false, send_start: '09:00', send_end: '17:00', send_days: ['mon', 'tue', 'wed', 'thu', 'fri'], gap_minutes: 2, daily_limit: 2, followups: 1 });
  await api.op('mail.status');
  const O = (await api.op('outreach.create', { goal: 'Tokyo slots\nThe ask.' })).outreach;
  await planned(api, O.id);
  await api.op('people.add', { outreach: O.id, text: 'Aki Sato <aki@one.jp>\nben@two.jp\nNo Name <nn@three.jp>' });

  // Saturday 12:00 in Tokyo: start, your AI agent writes, review is off.
  await at(tokyo(0, 12));
  await api.op('outreach.start', { outreach: O.id });
  // The screen first: one feed line for the 3 in Qualify; your AI agent keeps them, then the research is asked.
  const screenLine = (await api.op('activity.list', { outreach: O.id })).activity.filter((a) => a.verb === 'screen_asked');
  check('one feed line for the screen of 3', screenLine.length === 1 && screenLine[0].text === 'Asked your AI agent to check 3 people in Tokyo slots' && screenLine[0].moved === 3, screenLine);
  await sim({ only: (r) => r.trigger === 'qualify_people' });
  const feed1 = (await api.op('activity.list', { outreach: O.id })).activity;
  const asked = feed1.filter((a) => a.verb === 'asked');
  check('one feed line for the batch of 3', asked.length === 1 && asked[0].text === 'Asked your AI agent to research 3 people in Tokyo slots' && asked[0].moved === 3, asked);
  const h0 = await api.op('app.home');
  check('track: the 3 people researching, your AI agent working on them', h0.people.length === 3 && h0.people.every((p) => p.column === 'research' && p.stage === 'researching' && p.working === true && p.stage_at !== '') && h0.first_run === false, h0.people);
  check('track people carry a name (the email when they have none)', h0.people.some((p) => p.name === 'ben@two.jp') && h0.people.some((p) => p.name === 'Aki Sato' && p.company === 'One'), h0.people.map((p) => p.name));
  check('moves of the last day count each batch as 3 (Added to Qualify, Qualify to Research)', h0.moved_24h.some((m) => m.from === 'added' && m.to === 'qualify' && m.count === 3) && h0.moved_24h.some((m) => m.from === 'qualify' && m.to === 'research' && m.count === 3), h0.moved_24h);
  await sim({});

  // 1. Scheduled is not Sent.
  const h1 = await api.op('app.home');
  const sent1 = h1.columns.find((c) => c.key === 'sent');
  check('3 scheduled: Sent now 0, waiting 3, reached 0', sent1.now === 0 && sent1.waiting === 3 && sent1.reached === 0, sent1);
  check('the flow into Sent counts nobody yet', h1.flows.find((f) => f.to === 'sent').count === 0, h1.flows);
  check('steps.sent: 3 queued, today 0, limit 2, window closed', h1.steps.sent.queued === 3 && h1.steps.sent.today === 0 && h1.steps.sent.limit === 2 && h1.steps.sent.window_open === false, h1.steps.sent);
  check('steps.review is { people, answers }', h1.steps.review.people === 0 && h1.steps.review.answers === 0 && h1.steps.review.waiting === undefined, h1.steps.review);

  // 2. The real slot: Saturday noon -> Monday 09:00 Tokyo.
  const mon9 = iso(tokyo(2, 9));
  check('next send slot across the weekend: Monday 09:00 Tokyo', h1.steps.sent.next_at === mon9, h1.steps.sent.next_at);
  const pl = await api.op('people.list', { outreach: O.id });
  check('people rows: next and next_at are the real slot', pl.people.every((p) => p.next && p.next.at === mon9 && p.next_at === mon9), pl.people.map((p) => [p.next && p.next.at, p.next_at]));
  const el = await api.op('emails.list', { status: 'scheduled' });
  check('emails.list scheduled items: due_at is the real slot', el.emails.length === 3 && el.emails.every((e) => e.due_at === mon9), el.emails.map((e) => e.due_at));
  check('nothing goes out on Saturday', (await send()).held === 'days');
  check('scheduled people leave the track: { count 3, next_at Monday 09:00 }', h1.people.length === 0 && h1.scheduled_people.count === 3 && h1.scheduled_people.next_at === mon9, { people: h1.people.length, sp: h1.scheduled_people });
  check('today on Saturday: no window, nothing planned', h1.today.window === null && h1.today.scheduled.length === 0 && h1.today.sent.length === 0, h1.today);
  const og1 = await api.op('outreach.get', { outreach: O.id });
  check('outreach.get carries the track too', og1.people.length === 0 && og1.scheduled_people.count === 3 && og1.scheduled_people.next_at === mon9, og1.scheduled_people);

  // Monday 09:00: two go (limit 2, gap 2 minutes), the third waits for Tuesday.
  await at(tokyo(2, 9, 0) + 1000);
  const hMon = await api.op('app.home');
  check("today's window: 09:00 to 17:00 Tokyo", hMon.today.window && hMon.today.window.start_at === mon9 && hMon.today.window.end_at === iso(tokyo(2, 17)), hMon.today.window);
  check("today's plan: 2 sends (the daily limit), 09:01 and 09:03 (the gap)", hMon.today.scheduled.length === 2 && hMon.today.scheduled[0].at === iso(tokyo(2, 9, 1)) && hMon.today.scheduled[1].at === iso(tokyo(2, 9, 3)) && hMon.today.scheduled[0].name !== '', hMon.today.scheduled);
  const s1 = await send();
  const hGap = await api.op('app.home');
  check('after a send, the next slot is the end of the gap (09:02)', !!s1.sent && hGap.steps.sent.next_at === iso(tokyo(2, 9, 2)), hGap.steps.sent.next_at);
  await at(tokyo(2, 9, 2) + 1000);
  const s2 = await send();
  const h2 = await api.op('app.home');
  const sent2 = h2.columns.find((c) => c.key === 'sent');
  check('2 sent: Sent now 2, waiting 1, reached 2', !!s2.sent && sent2.now === 2 && sent2.waiting === 1 && sent2.reached === 2, sent2);
  const tue9 = iso(tokyo(3, 9));
  check('daily limit reached: the next slot is Tuesday 09:00', h2.steps.sent.next_at === tue9 && h2.steps.sent.today === 2, h2.steps.sent);
  check("today: 2 sent, nothing more planned today", h2.today.sent.length === 2 && h2.today.sent.every((x) => x.name !== '' && x.at !== '') && h2.today.scheduled.length === 0, h2.today);
  check('track: the 2 sent people in Sent, 1 still scheduled', h2.people.filter((p) => p.column === 'sent' && p.stage === 'contacted').length === 2 && h2.scheduled_people.count === 1 && h2.scheduled_people.next_at === tue9, { people: h2.people, sp: h2.scheduled_people });
  const tabSched = await api.op('people.list', { outreach: O.id, column: 'scheduled' });
  const tabSent = await api.op('people.list', { outreach: O.id, column: 'sent' });
  check('the waiting person shows Tuesday 09:00 (Scheduled tab)', tabSched.people.length === 1 && tabSched.people[0].stage === 'scheduled' && tabSched.people[0].next_at === tue9, tabSched.people);
  check('tabs match the flow: Sent 2 (contacted only), Scheduled 1', tabSent.people.length === 2 && tabSent.people.every((p) => p.stage === 'contacted') && tabSent.counts.sent === 2 && tabSent.counts.scheduled === 1, tabSent.counts);

  // Outside the hours: Monday 18:30 -> Tuesday 09:00 (and the follow-ups by their real slots).
  await at(tokyo(2, 18, 30));
  const h3 = await api.op('app.home');
  check('outside the hours: next at Tuesday 09:00', h3.steps.sent.next_at === tue9, h3.steps.sent.next_at);
  const fu = h3.steps.followup;
  const fuDue = iso(tokyo(6, 9, 0));
  check('steps.followup: 2 people waiting, next due Friday 09:00 (4 send days after Monday 09:00)', fu.waiting === 2 && fu.next_due_at === fuDue && fu.due_today === 0 && fu.due_tomorrow === 0, fu);
  const aki = await api.op('people.get', { person: 'aki@one.jp' });
  const akiFu = aki.emails.find((e) => e.step === 1);
  check('people.get: the follow-up due_at is its real slot', akiFu.status === 'scheduled' && akiFu.due_at === fuDue, akiFu);

  // 3. Replies and stages agree; 4. the name from the reply.
  await at(tokyo(3, 10));
  await api.op('mail.status');
  const s3 = await send();
  check('Tuesday 10:00: the third person goes', !!s3.sent, s3);
  const sentLog = await mock.sent();
  const nnThread = sentLog.find((x) => x.to.indexOf('nn@three.jp') >= 0);
  const akiThread = sentLog.find((x) => x.to.indexOf('aki@one.jp') >= 0);
  const benThread = sentLog.find((x) => x.to.indexOf('ben@two.jp') >= 0);
  const ago = () => -(offset / HOUR) - 0.01;
  await mock.inbox({ thread_id: akiThread.threadId, from: 'aki@one.jp', from_name: 'Aki Sato', kind: 'human', body: 'Yes, interested. #label=interested', hours_ago: ago() });
  await mock.inbox({ thread_id: benThread.threadId, from: 'ben@two.jp', from_name: 'Ben Ito', kind: 'human', body: 'Happy to talk. #label=interested', hours_ago: ago() });
  await t.run('sweep');
  const ben0 = await api.op('people.get', { person: 'ben@two.jp' });
  check('a person without a name takes the From display name', ben0.person.name === 'Ben Ito', ben0.person.name);
  await sim({});
  await api.op('people.mark', { person: 'aki@one.jp', outcome: 'meeting' });
  const meet = await api.op('replies.list', { bucket: 'meeting' });
  const intr = await api.op('replies.list', { bucket: 'interested' });
  check('Mark as meeting: the reply moves to Meetings', meet.replies.some((r) => r.person.email === 'aki@one.jp') && !intr.replies.some((r) => r.person.email === 'aki@one.jp'), { meet: meet.counts, intr: intr.replies.map((r) => r.person.email) });
  // Your AI agent labels a new reply from Aki "interested": Aki stays meeting, and so does the reply's bucket.
  await wait(11000);
  await mock.inbox({ thread_id: akiThread.threadId, from: 'aki@one.jp', from_name: 'Aki Sato', kind: 'human', body: 'One more thing #label=interested', hours_ago: ago() });
  await t.run('sweep');
  await t.run('agent');
  await sim({});
  const akiNow = await api.op('people.get', { person: 'aki@one.jp' });
  check('the agent never moves a meeting down; its reply is filed under Meetings', akiNow.person.stage === 'meeting' && akiNow.replies.filter((r) => r.kind === 'human').every((r) => r.label === 'meeting'), akiNow.replies.map((r) => r.label));
  await api.op('people.mark', { person: 'ben@two.jp', outcome: 'later' });
  const all = (await api.op('replies.list', { bucket: 'all' })).replies.filter((r) => r.kind === 'human');
  const want = { interested: ['interested', 'question', 'referral'], meeting: ['meeting'], later: ['not_now'], not_interested: ['not_interested'], opted_out: ['unsubscribe'] };
  const latest = {};
  for (const r of all) if (latest[r.person.id] === undefined || r.received_at > latest[r.person.id].received_at) latest[r.person.id] = r;
  const disagree = Object.values(latest).filter((r) => want[r.person.stage] !== undefined && want[r.person.stage].indexOf(r.label) < 0);
  check('every Replies bucket agrees with the person stage', disagree.length === 0, disagree.map((r) => [r.person.email, r.person.stage, r.label]));
  const hR = await api.op('app.home');
  check("today's replies with their labels", hR.today.replies.length >= 3 && hR.today.replies.some((r) => r.name === 'Aki Sato' && r.label === 'meeting') && hR.today.replies.some((r) => r.name === 'Ben Ito' && r.label === 'not_now'), hR.today.replies);
  check('track: meeting shows in the Interested column', hR.people.some((p) => p.name === 'Aki Sato' && p.column === 'interested' && p.stage === 'meeting'), hR.people);

  // 5. Approving an answer.
  await mock.inbox({ thread_id: nnThread.threadId, from: 'nn@three.jp', from_name: 'Nora Nakamura', kind: 'human', body: 'Tell me more #label=question', hours_ago: ago() });
  await t.run('sweep');
  await wait(11000);
  await t.run('agent');
  await sim({});
  const cards = (await api.op('emails.list', { status: 'review' })).cards;
  const card = cards.find((c) => c.type === 'answer' && c.person.email === 'nn@three.jp');
  check('a closed outcome (Later) drops its draft answer', !cards.some((c) => c.type === 'answer' && c.person.email === 'ben@two.jp'), cards.map((c) => c.person.email));
  check('the answer card carries the whole reply body', card && card.reply.body.indexOf('Tell me more') === 0, card && card.reply);
  await api.op('emails.approve', { email: card.email.id });
  const line = (await api.op('activity.list', { person: card.person.id })).activity[0];
  check('approving an answer: "You approved the answer to"', line.verb === 'approved' && line.text.indexOf('You approved the answer to ') === 0, line.text);
  check('the person kept the name given (No Name), not the reply name', (await api.op('people.get', { person: 'nn@three.jp' })).person.name === 'No Name');
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('home_v2');
