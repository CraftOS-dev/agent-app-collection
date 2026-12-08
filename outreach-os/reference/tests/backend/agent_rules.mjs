/**
 * Agent rules and the trigger economy (SPEC 8, 11):
 *   - every people-only op is refused for your AI agent with agent_not_permitted, before any param check;
 *   - 0 fires with no person action over 3 minutes of cron runs on a fresh database;
 *   - one pending request per trigger PER OUTREACH (AUTOPILOT.md); batches of at most 5;
 *   - a fire the platform refused (cooldown) is fired again by the minute job;
 *   - no re-ask after 24 hours unanswered: that outreach's chain stops, the others go on (Retry asks
 *     again; a second Retry while pending is refused); a person left in Draft is asked again;
 *   - handle_replies with the switch off (Needs you, Draft answer fires) and on (batches of 5 of one outreach);
 *   - redraft_email, find_people, agent.cannot.
 *
 *   node reference/tests/backend/agent_rules.mjs
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boot, check, summary, openWindow, HOUR, PORT, planned } from './harness.mjs';

const t = await boot({ name: 'agent_rules' });
const { api, mock } = t;
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = (o) => simulate({ port: PORT, app: t.dir }, o || {});
let offset = 0;
const advance = async (ms) => {
  offset += ms;
  await t.clock(offset);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fires = async (trigger) => (await mock.fires()).filter((f) => !trigger || f.trigger === trigger);
const pending = async (trigger) => {
  const r = await fetch(t.base + "/api/collections/agent_requests/records?perPage=100&filter=" + encodeURIComponent("status='pending' && trigger='" + trigger + "'"));
  return (await r.json()).items || [];
};

try {
  // People-only ops are refused for your AI agent, before any param check.
  const ops = JSON.parse(readFileSync(join(t.dir, 'operations.json'), 'utf8')).operations.filter((o) => o.description.indexOf('[People only.]') >= 0);
  const wrong = [];
  for (const op of ops) {
    const r = await api.call(op.name, {}, { as: 'agent' });
    const r2 = await api.call(op.name, { bogus_param: 'x' }, { as: 'agent' });
    if (r.status !== 403 || r.body.code !== 'agent_not_permitted' || r2.body.code !== 'agent_not_permitted') wrong.push([op.name, r.status, r.body.code, r2.body.code]);
  }
  check(ops.length + ' people-only ops refused for the agent (agent_not_permitted first)', ops.length >= 20 && wrong.length === 0, wrong);
  const refusal = await api.call('outreach.start', { outreach: 'x' }, { as: 'agent' });
  check('the refusal names where a person does it', refusal.body.message.indexOf('New outreach or the outreach page, Start') > 0, refusal.body.message);
  const cannot = await api.call('agent.cannot', { trigger: 'prepare_people', record: 'x', reason: 'r' });
  check('an unknown trigger value is refused naming the allowed ones', (await api.call('agent.cannot', { trigger: 'nope', record: 'x', reason: 'r' }, { as: 'agent' })).body.message.indexOf('prepare_people, find_people, redraft_email, handle_replies') > 0);
  void cannot;

  // Fresh database, no person action: three minutes of cron runs fire nothing.
  for (let i = 0; i < 3; i++) {
    await advance(60000);
    await t.run('cron');
  }
  check('0 fires with no person action over 3 minutes of crons', (await fires()).length === 0);
  await api.op('setup.init', { timezone: 'UTC' });
  await openWindow(api);
  const A = (await api.op('outreach.create', { goal: 'Outreach A' })).outreach;
  await planned(api, A.id);
  const B = (await api.op('outreach.create', { goal: 'Outreach B' })).outreach;
  await planned(api, B.id);
  // People your AI agent found, each with its passing screen: they arrive qualified, so Start asks the research (prepare_people) directly. The screen's own chain is in qualify.mjs.
  const ok = (k) => ({ pass: true, reason: 'Passes ' + k, url: 'https://example.com/' + k });
  const found = (emails) => emails.map((e, i) => ({ email: e, name: e.split('@')[0], qualify: { score: 90 - i, checks: { uses_it: ok('uses_it'), reachable: ok('reachable'), no_conflict: ok('no_conflict'), email_ok: ok('email_ok') } } }));
  await api.op('people.add', { outreach: A.id, people: found(['a1@a1.io', 'a2@a2.io', 'a3@a3.io', 'a4@a4.io', 'a5@a5.io', 'a6@a6.io', 'a7@a7.io']) }, { as: 'agent' });
  await api.op('people.add', { outreach: B.id, people: found(['b1@b1.io', 'b2@b2.io']) }, { as: 'agent' });
  for (let i = 0; i < 3; i++) {
    await advance(60000);
    await t.run('cron');
  }
  check('adding people to draft outreaches fires nothing', (await fires()).length === 0);

  // A person's Start fires at once (a batch of at most 5); a second Start goes over the single-flight lock.
  await api.op('outreach.start', { outreach: A.id });
  let pp = await pending('prepare_people');
  check('Start fires prepare_people for A, a batch of at most 5', pp.length === 1 && pp[0].params.person_ids.split(',').length === 5 && pp[0].params.outreach_id === A.id, pp.map((x) => x.params));
  await api.op('outreach.start', { outreach: B.id });
  check("B's Start waits out the platform's 10 s cooldown", (await fires('prepare_people')).length === 1);
  await wait(11000);
  await t.run('cron');
  pp = await pending('prepare_people');
  check("a person's Start goes over the lock: A and B both asked", pp.length === 2 && pp.some((x) => x.params.outreach_id === B.id), pp.map((x) => x.params));
  const status = await api.op('app.status');
  check('app.status shows the pending asks', status.triggers.find((x) => x.name === 'prepare_people').pending === 2, status.triggers);

  // The automatic chain: one pending per outreach. A's batch lands; A's next batch goes while B's ask is still pending.
  await sim({ only: (r) => r.params.outreach_id === A.id });
  await wait(11000);
  for (let i = 0; i < 3; i++) await t.run('cron');
  pp = await pending('prepare_people');
  check("automatic: A's next batch goes while B is pending (outreaches run at the same time)", (await fires('prepare_people')).length === 3 && pp.filter((x) => x.params.outreach_id === A.id).length === 1 && pp.filter((x) => x.params.outreach_id === B.id).length === 1 && (await api.op('outreach.get', { outreach: A.id, brief: true })).outreach.waiting_for_agent === 0, pp.map((x) => x.params));
  await sim({ only: (r) => r.params.outreach_id === A.id });

  // B unanswered for 24 hours: B is never asked again by the app.
  await advance(25 * HOUR);
  for (let i = 0; i < 3; i++) await t.run('cron');
  const f25 = await fires('prepare_people');
  const ob = await api.op('outreach.get', { outreach: B.id });
  check('after 24 hours unanswered: B is not asked again', f25.length === 3, f25.length);
  check('the outreach shows not picked up (and its ask, older than 24 hours, leaves the track list)', ob.outreach.not_picked_up === true && !ob.agent.pending.some((x) => x.trigger === 'prepare_people'), ob.outreach);
  check('A done; B still not asked again by the app', (await fires('prepare_people')).length === 3 && (await api.op('outreach.get', { outreach: A.id })).outreach.waiting_for_agent === 0);

  // A person asks again: at once (past the platform's 10 s floor), replacing the old request; a double click is refused in plain words.
  await wait(11000);
  const oldB = ob.outreach.agent.prepare_people.request;
  const retry = await api.op('agent.retry', { trigger: 'prepare_people', record: B.id });
  check('Retry asks again and replaces the old request', retry.agent && retry.agent.pending === true && retry.agent.request !== oldB && (await fires('prepare_people')).length === 4, retry);
  const again = await api.call('agent.retry', { trigger: 'prepare_people', record: B.id });
  check('a second Retry within 10 s: 409 in plain words', again.status === 409 && again.body.code === 'just_asked' && !/24|\w+\.\w+/.test(again.body.message), again.body);
  await wait(11000);
  const retry2 = await api.op('agent.retry', { trigger: 'prepare_people', record: B.id });
  const ob2 = await api.op('outreach.get', { outreach: B.id, brief: true });
  check('Retry again after 10 s, still unanswered: the new request supersedes it, same people', retry2.agent.request !== retry.agent.request && ob2.outreach.agent.prepare_people.request === retry2.agent.request && (await fires('prepare_people')).length === 5, ob2.outreach.agent);

  // agent.cannot for a person: skipped with the reason; the batch lands.
  const bp = (await pending('prepare_people')).find((x) => x.id === retry2.agent.request);
  const bIds = bp.params.person_ids.split(',');
  check('the new request names the same people', bIds.length === 2, bIds);
  await api.op('agent.cannot', { trigger: 'prepare_people', record: bIds[0], reason: 'No public trace of this person' }, { as: 'agent' });
  const sk = await api.op('people.get', { person: bIds[0] });
  check('agent.cannot: the person is skipped with the reason', sk.person.stage === 'skipped' && sk.person.closed_reason === 'No public trace of this person', sk.person);
  await sim({});
  const dbgA = await api.op('outreach.get', { outreach: A.id });
  check('A prepared to the end', dbgA.outreach.waiting_for_agent === 0, dbgA.outreach.agent);

  // handle_replies: the switch off (Needs you, Draft answer fires), then on (batches of 5 of one outreach).
  await api.op('emails.approve-all', { outreach: A.id });
  await api.op('emails.approve-all', { outreach: B.id });
  const sentTo = [];
  for (let i = 0; i < 12; i++) {
    const r = (await t.run('send_due')).result;
    if (r.sent) sentTo.push(r.sent);
    await advance(2 * 60000);
  }
  check('emails went out', sentTo.length >= 5, sentTo.length);
  await api.op('settings.update', { agent: { replies_auto: false } });
  const p1 = await api.op('people.get', { person: 'a1@a1.io' });
  await mock.inbox({ thread_id: p1.person.thread_id, from: 'a1@a1.io', kind: 'human', body: 'Tell me more #label=question', hours_ago: -(offset / HOUR) });
  await t.run('sweep');
  const r1 = (await api.op('replies.list', { bucket: 'needs_you' })).replies;
  check('switch off: the reply needs you, nothing fired', r1.length === 1 && (await fires('handle_replies')).length === 0, r1.length);
  const d = await api.op('replies.draft', { reply: r1[0].id });
  check('Draft answer fires handle_replies for it', d.agent && d.agent.pending && (await fires('handle_replies')).length === 1, d);
  await sim({});
  const r1b = await api.op('replies.get', { reply: r1[0].id });
  check('labelled question, an answer drafted', r1b.reply.label === 'question' && r1b.answers.length === 1 && r1b.answers[0].status === 'draft', r1b.reply);
  check('a second Draft answer is refused (it has one)', (await api.call('replies.draft', { reply: r1[0].id })).body.code === 'has_answer');

  await api.op('settings.update', { agent: { replies_auto: true } });
  await wait(11000);
  for (const e of ['a2@a2.io', 'a3@a3.io', 'a4@a4.io', 'a5@a5.io', 'a6@a6.io', 'a7@a7.io']) {
    const p = await api.op('people.get', { person: e });
    if (p.person.thread_id) await mock.inbox({ thread_id: p.person.thread_id, from: e, kind: 'human', body: 'Not now #label=not_now', hours_ago: -(offset / HOUR) });
  }
  await t.run('sweep');
  const hp = await pending('handle_replies');
  check('switch on: one pending handle_replies with at most 5 replies', hp.length === 1 && hp[0].params.reply_ids.split(',').length === 5, hp.map((x) => x.params));
  const nf = (await fires('handle_replies')).length;
  await sim({});
  await wait(11000);
  await t.run('cron');
  const hp2 = await pending('handle_replies');
  check('the rest fires after the batch lands', hp2.length === 1 && hp2[0].params.reply_ids.split(',').length === 1 && (await fires('handle_replies')).length === nf + 1, hp2.map((x) => x.params));
  await api.op('agent.cannot', { trigger: 'handle_replies', record: hp2[0].params.reply_ids, reason: 'The reply is an image' }, { as: 'agent' });
  check('agent.cannot on a reply: it needs you', (await api.op('replies.get', { reply: hp2[0].params.reply_ids })).reply.needs_you === true);

  // redraft_email and find_people.
  const C = (await api.op('outreach.create', { goal: 'Outreach C', audience: 'Heads of operations', lead_target: 5 })).outreach;
  await planned(api, C.id);
  await wait(11000);
  const fp = await api.op('people.find', { outreach: C.id, count: 4 });
  check('Find people fires find_people with the count', fp.agent.pending && (await pending('find_people'))[0].params.count === 4, fp);
  await sim({});
  const oc = await api.op('outreach.get', { outreach: C.id });
  check('find-done lands; the people are added, and the autopilot asks for the rest of the lead target (5)', oc.totals.people === 4 && oc.outreach.agent.find_people.by === 'app' && (oc.outreach.agent.find_people.queued || oc.outreach.agent.find_people.pending), oc.outreach.agent);
  check('finding people started the outreach', (await api.op('outreach.get', { outreach: C.id, brief: true })).outreach.status === 'running');
  await wait(11000);
  await t.run('cron');
  await sim({});
  const card = (await api.op('emails.list', { status: 'review', outreach: C.id })).cards[0];
  await wait(11000);
  const rd = await api.op('emails.redraft', { person: card.id, instruction: 'Shorter, and mention the offline mode.' });
  check('Ask for changes fires redraft_email with the instruction', rd.agent.pending && (await pending('redraft_email'))[0].params.instruction === 'Shorter, and mention the offline mode.', rd);
  check('a second Ask for changes while pending is refused', (await api.call('emails.redraft', { person: card.id, instruction: 'x' })).status === 409);
  const inReview = (await api.op('people.list', { outreach: C.id, column: 'review' })).people.length;
  const all = await api.op('emails.approve-all', { outreach: C.id });
  check('approve-all skips the person being rewritten', all.skipped === 1 && all.approved === inReview - 1 && (await api.op('people.get', { person: card.id })).person.stage === 'review', all);
  await sim({});
  const pc = await api.op('people.get', { person: card.id });
  check('redraft lands; the emails are rewritten and stay in Review', pc.person.stage === 'review' && pc.emails[0].body.indexOf('Shorter, as asked.') === 0 && pc.person.agent.redraft_email.done_at !== '', pc.person.agent);
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('agent_rules');
