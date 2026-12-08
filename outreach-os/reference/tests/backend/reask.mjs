/**
 * Asking your AI agent again (owner order 2026-11-16: a run that died left
 * "wait 24 hours"): a person may ask again any time 10 seconds after the
 * last ask, whatever its state; the new request replaces the old one on the
 * record; a double click under 10 seconds answers 409 in plain words. The
 * automatic asks keep their single-flight lock; a person's ask goes over it.
 * Nothing fires without a person action.
 *
 *   node reference/tests/backend/reask.mjs
 */
import { boot, check, summary, openWindow, HOUR, PORT, planned } from './harness.mjs';

const t = await boot({ name: 'reask' });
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
const plain = (msg) => typeof msg === 'string' && msg.length > 0 && !/24 hours/.test(msg) && !/\b(people|emails|replies|agent|outreach)\.[a-z-]+/.test(msg);

try {
  for (let i = 0; i < 3; i++) {
    await advance(60000);
    await t.run('cron');
  }
  check('a fresh database fires nothing over 3 minutes of crons', (await fires()).length === 0);
  await api.op('setup.init', { timezone: 'UTC' });
  await openWindow(api);

  // find_people: re-ask after 10 s supersedes; a double click is refused in plain words.
  // Lead target 5: the find of 5 below reaches it, so the autopilot asks for nobody more.
  const F = (await api.op('outreach.create', { goal: 'Find test', audience: 'Heads of operations', lead_target: 5 })).outreach;
  await planned(api, F.id);
  const f1 = await api.op('people.find', { outreach: F.id, count: 3 });
  const dbl = await api.call('people.find', { outreach: F.id, count: 3 });
  check('Find people twice within 10 s: 409, plain words', dbl.status === 409 && dbl.body.code === 'just_asked' && plain(dbl.body.message), dbl.body);
  check('one find_people fire so far', (await fires('find_people')).length === 1);
  await wait(11000);
  const f2 = await api.op('people.find', { outreach: F.id, count: 5 });
  const fo = await api.op('outreach.get', { outreach: F.id, brief: true });
  check('Find people again after 10 s (the first still pending): a new request replaces it', f2.agent.request !== f1.agent.request && fo.outreach.agent.find_people.request === f2.agent.request && (await fires('find_people')).length === 2, fo.outreach.agent);
  const fp = await pending('find_people');
  check('the new request carries the new count', fp.some((x) => x.id === f2.agent.request && x.params.count === 5), fp.map((x) => x.params));
  await sim({ only: (r) => r.id === f2.agent.request });
  const fo2 = await api.op('outreach.get', { outreach: F.id, brief: true });
  check('the new request lands', fo2.outreach.agent.find_people.done_at !== '' && fo2.outreach.people === 5, fo2.outreach);
  const late = await api.call('people.find-done', { outreach: F.id, found: 0 }, { as: 'agent' });
  check('the old request landing late changes nothing', late.status === 200 && (await api.op('outreach.get', { outreach: F.id, brief: true })).outreach.agent.find_people.request === f2.agent.request);

  // redraft_email: the same for Ask for changes.
  check('finding people started the outreach', (await api.op('outreach.get', { outreach: F.id, brief: true })).outreach.status === 'running');
  await wait(11000);
  await t.run('cron');
  await sim({ only: (r) => r.trigger === 'prepare_people' });
  await wait(11000);
  await t.run('cron');
  await sim({ only: (r) => r.trigger === 'prepare_people' });
  const card = (await api.op('emails.list', { status: 'review', outreach: F.id })).cards.find((c) => c.type === 'person');
  await wait(11000);
  const r1 = await api.op('emails.redraft', { person: card.id, instruction: 'Shorter.' });
  const r1b = await api.call('emails.redraft', { person: card.id, instruction: 'Shorter still.' });
  check('Ask for changes twice within 10 s: 409, plain words', r1b.status === 409 && r1b.body.code === 'just_asked' && plain(r1b.body.message), r1b.body);
  await wait(11000);
  const r2 = await api.op('emails.redraft', { person: card.id, instruction: 'Mention the offline mode.' });
  const rp = await pending('redraft_email');
  check('Ask for changes again after 10 s: replaces, with the new instruction', r2.agent.request !== r1.agent.request && rp.some((x) => x.id === r2.agent.request && x.params.instruction === 'Mention the offline mode.'), rp.map((x) => x.params));

  // handle_replies: the automatic asks keep one pending at a time; a person's Draft answer goes over it.
  await api.op('emails.approve-all', { outreach: F.id });
  for (let i = 0; i < 6; i++) {
    await t.run('send_due');
    await advance(2 * 60000);
  }
  const sent = await mock.sent();
  check('emails went out', sent.length >= 3, sent.length);
  await mock.inbox({ thread_id: sent[0].threadId, from: sent[0].to.replace(/.*<|>.*/g, ''), kind: 'human', body: 'Interested #label=interested', hours_ago: -(offset / HOUR) });
  await t.run('sweep');
  check('a new reply asks automatically (switch on)', (await fires('handle_replies')).length === 1);
  await wait(11000);
  await mock.inbox({ thread_id: sent[1].threadId, from: sent[1].to.replace(/.*<|>.*/g, ''), kind: 'human', body: 'Question #label=question', hours_ago: -(offset / HOUR) });
  await t.run('sweep');
  for (let i = 0; i < 2; i++) await t.run('cron');
  check('a second reply waits while the first ask is pending (automatic: one at a time)', (await fires('handle_replies')).length === 1);
  const second = (await api.op('replies.list', { bucket: 'all' })).replies.find((r) => r.agent.handle_replies && r.agent.handle_replies.queued);
  const d1 = await api.op('replies.draft', { reply: second.id });
  check("a person's Draft answer goes over the lock at once", d1.agent && d1.agent.pending === true && (await fires('handle_replies')).length === 2, d1);
  const d2 = await api.call('replies.draft', { reply: second.id });
  check('Draft answer twice within 10 s: 409, plain words', d2.status === 409 && d2.body.code === 'just_asked' && plain(d2.body.message), d2.body);
  check('nothing fired without a person action or a new reply', (await fires()).every((f) => ['find_people', 'prepare_people', 'redraft_email', 'handle_replies'].indexOf(f.trigger) >= 0));
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('reask');
