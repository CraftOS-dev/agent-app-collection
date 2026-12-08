/**
 * QA's probes (2026-11-15 findings 1 to 8), extended: a draft in the
 * thread, mail older than the first email, a send whose answer was lost
 * (found in Sent, never sent twice; not found, failed then retried once), a
 * stop while the outcome is unknown, a person left in Draft after 24 hours,
 * the stopped colleague's own reply, a reply in ISO-2022-JP, the gap's
 * slack at the minute job.
 *
 * Messages dropped into the mock inbox carry the harness clock's offset
 * (hours_ago), so they arrive after the first email as real mail would.
 *
 *   node reference/tests/backend/qa_probes.mjs
 */
import { boot, check, summary, openWindow, HOUR, PORT, planned } from './harness.mjs';

const t = await boot({ name: 'qa_probes' });
const { api, mock } = t;
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = (o) => simulate({ port: PORT, app: t.dir }, o || {});
let offset = 0;
const setClock = async (ms) => {
  offset = ms;
  await t.clock(offset);
};
const advance = (ms) => setClock(offset + ms);
const now = () => -(offset / HOUR) - 0.01;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const person = (email) => api.op('people.get', { person: email });
const send = async () => (await t.run('send_due')).result;
const ag = (name, params) => api.op(name, params, { as: 'agent' });
const copiesTo = async (addr) => (await mock.mailbox()).messages.filter((m) => m.labelIds.includes('SENT') && m.headers.some((h) => h.name === 'To' && h.value.indexOf(addr) >= 0)).length;

try {
  await api.op('setup.init', { timezone: 'UTC' });
  await openWindow(api, { followups: 1, review_before_send: false, gap_minutes: 1 });
  const A = (await api.op('outreach.create', { goal: 'Probe A\nThe ask.' })).outreach;
  await planned(api, A.id);
  const emails = ['alice@acme.io', 'bob@acme.io', 'carol@beta.io', 'dan@gamma.io', 'eve@delta.io', 'fay@eps.io', 'gus@zeta.io'];
  await api.op('people.add', { outreach: A.id, people: emails.map((e) => ({ email: e, name: e.split('@')[0] })) });
  await api.op('outreach.start', { outreach: A.id });
  // The screen (everyone kept), then three research batches.
  for (let i = 0; i < 4; i++) {
    await sim();
    await wait(11000);
    await t.run('agent');
  }
  // Send four (eve, fay and gus kept for the lost-answer probes).
  for (let i = 0; i < 4; i++) {
    await advance(2 * 60000);
    await send();
  }
  const threadOf = async (e) => (await person(e)).person.thread_id;

  // Finding 2: a Gmail DRAFT the user starts in Carol's thread.
  const ct = await threadOf('carol@beta.io');
  await mock.inbox({ thread_id: ct, from: 'me@outreach.test', from_name: 'Me', kind: 'human', body: 'Hi Carol, (my unfinished draft)', labels: ['DRAFT'], hours_ago: now() });
  await mock.inbox({ thread_id: ct, from: 'me@outreach.test', from_name: 'Me', kind: 'human', body: 'Sent from another device, not labelled', hours_ago: now() });
  await t.run('sweep');
  const carol = await person('carol@beta.io');
  check('P1 a DRAFT (or mail from the connected address) in the thread is not a reply', carol.person.stage !== 'replied' && carol.replies.length === 0, { stage: carol.person.stage, replies: carol.replies.length });

  // Finding 3: Dan wrote to the user 2 days BEFORE the outreach (unrelated mail).
  await mock.inbox({ off_thread: true, from: 'dan@gamma.io', from_name: 'Dan', kind: 'human', subject: 'Lunch next month?', body: 'Are you free for lunch next month?', hours_ago: 48 });
  await mock.inbox({ thread_id: await threadOf('dan@gamma.io'), from: 'dan@gamma.io', kind: 'human', body: 'Old message in the same thread', hours_ago: 47 });
  await t.run('sweep', { off_thread: true });
  const dan = await person('dan@gamma.io');
  check('P2 mail from before the first email is not a reply (search and thread)', dan.person.stage !== 'replied' && dan.replies.length === 0, { stage: dan.person.stage });
  const searches = (await mock.calls()).calls.filter((c) => c.url.indexOf('/messages?q=') >= 0);
  check('P2b the off-thread search asks only for mail after the first email', searches.length > 0 && decodeURIComponent(searches[searches.length - 1].url).indexOf('after:') > 0, searches.slice(-1));

  // Finding 1: Gmail accepted the message but the answer was lost (timeout).
  // (Outreach A is paused while a probe checks, so the next run picks nobody else.)
  await mock.mode('send_after', 'timeout');
  await advance(2 * 60000);
  const r5 = await send();
  await mock.mode('send_after', 'ok');
  await api.op('outreach.pause', { outreach: A.id });
  let eve = await person('eve@delta.io');
  let e0 = eve.emails.find((e) => e.kind === 'step' && e.step === 0);
  check('P3a a lost answer is "unknown", not a plain failure', r5.unknown === e0.id && e0.status === 'sending' && e0.error.indexOf('Unknown result') === 0, { r5, status: e0.status, error: e0.error });
  check('P3b the app sent its own Message-ID', /^<[a-z0-9-]+@outreach\.test>$/.test(e0.message_id), e0.message_id);
  await advance(3 * 60000);
  await send();
  eve = await person('eve@delta.io');
  e0 = eve.emails.find((e) => e.kind === 'step' && e.step === 0);
  check('P3c the next run finds it in Sent: recorded sent, the person contacted', e0.status === 'sent' && eve.person.stage === 'contacted' && eve.person.thread_id !== '', { status: e0.status, stage: eve.person.stage });
  check('P3d Eve gets the first email once', (await copiesTo('eve@delta.io')) === 1);
  await api.op('outreach.resume', { outreach: A.id });

  // Gmail never got it (502 before Gmail): not in Sent after ten minutes, failed; Retry sends it once.
  await mock.mode('send', 'http_error', 'gateway timeout');
  await advance(2 * 60000);
  const r6 = await send();
  await mock.mode('send', 'ok');
  await api.op('outreach.pause', { outreach: A.id });
  check('P6a the answer lost before Gmail is unknown too', !!r6.unknown, r6);
  await advance(3 * 60000);
  await send();
  let fay = await person('fay@eps.io');
  check('P6b not in Sent yet: still being checked (sending)', fay.emails[0].status === 'sending', fay.emails[0].status);
  await advance(9 * 60000);
  await send();
  fay = await person('fay@eps.io');
  check('P6c not in Sent after ten minutes: failed, safe to retry', fay.emails[0].status === 'failed' && fay.emails[0].error.indexOf('Not sent') === 0, fay.emails[0]);
  const rt = await api.op('emails.retry', { email: fay.emails[0].id });
  check('P6d Retry schedules it (Sent was checked)', rt.already_sent === false && rt.email.status === 'scheduled', rt);
  await api.op('outreach.resume', { outreach: A.id });

  // Finding 7: stopped while the outcome is unknown; found in Sent: recorded, the person stays stopped.
  await mock.mode('send_after', 'timeout');
  await advance(2 * 60000);
  const r7 = await send();
  await mock.mode('send_after', 'ok');
  check('P7a Gus is the one in flight', !!r7.unknown && (await person('gus@zeta.io')).emails[0].status === 'sending', r7);
  await api.op('people.stop', { person: 'gus@zeta.io', reason: 'Changed my mind' });
  await advance(3 * 60000);
  await send();
  const gus = await person('gus@zeta.io');
  check('P7b a person stopped meanwhile stays stopped; the email is recorded sent', gus.person.stage === 'stopped' && gus.emails[0].status === 'sent' && gus.emails.find((e) => e.step === 1).status === 'cancelled', { stage: gus.person.stage, emails: gus.emails.map((e) => e.status) });
  for (let i = 0; i < 3 && (await person('fay@eps.io')).person.stage !== 'contacted'; i++) {
    await advance(2 * 60000);
    await send();
  }
  check('P6e Fay gets it exactly once', (await copiesTo('fay@eps.io')) === 1 && (await person('fay@eps.io')).person.stage === 'contacted');

  // Finding 5: company stop, then the stopped colleague replies in their own thread.
  const at = await threadOf('alice@acme.io');
  const bt = await threadOf('bob@acme.io');
  await mock.inbox({ thread_id: at, from: 'alice@acme.io', from_name: 'Alice', kind: 'human', body: 'Interested, tell me more.', hours_ago: now() });
  await t.run('sweep');
  const bob1 = await person('bob@acme.io');
  check('P5a colleague stopped', bob1.person.stage === 'stopped', bob1.person.stage);
  await mock.inbox({ thread_id: bt, from: 'bob@acme.io', from_name: 'Bob', kind: 'human', body: 'I am the right person, actually. Call me.', hours_ago: now() });
  await t.run('sweep');
  const bob2 = await person('bob@acme.io');
  check("P5b the stopped colleague's own reply is seen; Bob replied", bob2.replies.length > 0 && bob2.person.stage === 'replied', { stage: bob2.person.stage, replies: bob2.replies.length });
  check('P5c the reply body comes with people.get', bob2.replies[0].body.indexOf('right person') >= 0);

  // Finding 9: a reply in ISO-2022-JP: Gmail's preview, and the agent is told.
  await mock.inbox({ thread_id: await threadOf('carol@beta.io'), from: 'carol@beta.io', kind: 'human', charset: 'ISO-2022-JP', raw_b64: 'GyRCJDMkcyRLJEEkTxsoQg==', body: 'こんにちは', hours_ago: now() });
  await t.run('sweep');
  const carol2 = await person('carol@beta.io');
  const cr = carol2.replies.find((r) => r.kind === 'human');
  check('P8 an unreadable charset keeps the preview with a note naming it', cr && cr.body.indexOf('iso-2022-jp') > 0 && cr.body.indexOf('こんにちは') > 0, cr && cr.body);

  // Finding 6: the gap allows 5 seconds of slack (the minute job runs on the minute).
  await api.op('settings.update', { gap_minutes: 2 });
  const B0 = (await api.op('outreach.create', { goal: 'Probe gap' })).outreach;
  await planned(api, B0.id);
  await api.op('people.add', { outreach: B0.id, people: [{ email: 'hal@eta.io', name: 'Hal' }, { email: 'ida@theta.io', name: 'Ida' }] });
  await wait(11000);
  await api.op('outreach.start', { outreach: B0.id });
  await sim();
  await sim();
  await advance(3 * 60000);
  const g1 = await send();
  await advance(2 * 60000 - 3000);
  const g2 = await send();
  check('P9 a send 3 seconds short of the gap still goes', !!g1.sent && !!g2.sent, [g1, g2]);

  // Finding 4: research saved, emails never saved: the person is left in Draft; after 24 h Retry asks again.
  const C = (await api.op('outreach.create', { goal: 'Probe C' })).outreach;
  await planned(api, C.id);
  await api.op('people.add', { outreach: C.id, people: [{ email: 'quinn@iota.io', name: 'Quinn' }] });
  await wait(11000);
  await api.op('outreach.start', { outreach: C.id });
  await wait(500);
  await t.run('agent');
  await sim({ only: (r) => r.trigger === 'qualify_people' });
  const q0 = await person('quinn@iota.io');
  check('P4a Quinn asked (researching)', q0.person.stage === 'researching', q0.person.stage);
  await ag('people.research-save', { person: 'quinn@iota.io', summary: 'Quinn runs ops at Iota.', facts: [{ text: 'Iota opened an office.', url: 'https://iota.io/news' }, { text: 'Iota hires.', url: 'https://iota.io/jobs' }, { text: 'Quinn spoke at a meetup.', url: 'https://iota.io/talk' }], hook: 'Office', name: 'Quinn Park', role: 'Head of Operations' });
  const q1 = await person('quinn@iota.io');
  check('P4b research-save sets the name and role it found', q1.person.name === 'Quinn Park' && q1.person.role === 'Head of Operations', q1.person);
  await setClock(offset + 25 * HOUR);
  await wait(11000);
  await t.run('agent');
  const oc = await api.op('outreach.get', { outreach: C.id, brief: true });
  check('P4c left in Draft: counted as waiting, not picked up', oc.outreach.waiting_for_agent === 1 && oc.outreach.not_picked_up === true, oc.outreach);
  const retry = await api.op('agent.retry', { trigger: 'prepare_people', record: C.id });
  check('P4d Retry asks again for the person left in Draft', retry.agent && retry.agent.pending === true, retry);
  await sim();
  check('P4e the emails are written now', (await person('quinn@iota.io')).person.stage === 'scheduled');

  const fires = await mock.fires();
  check('every fire came from a Start, a Retry or a batch landing', fires.every((f) => ['qualify_people', 'prepare_people', 'handle_replies'].includes(f.trigger)), fires.map((f) => f.trigger));
} catch (e) {
  check('no exception', false, String(e && e.stack ? e.stack : e));
} finally {
  t.stop();
}
summary('qa_probes');
