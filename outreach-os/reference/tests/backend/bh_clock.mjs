// The bug hunt's clock e2e (ported from SCR/bug-hunt/e2e/clock.mjs): paste mode, plan first, review on,
// attachments, replies, bounce, auto, opt-out, a paused outreach fires nothing, double click guard,
// a stalled request fired again once, competitor screen, export. Every request the simulated agent
// answers is checked first (no wasted run, no duplicate pending request).
//   node reference/tests/backend/bh_clock.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { boot, check, summary, PORT, DAY } from './harness.mjs';
import { mk, wait } from './bh_common.mjs';

const t = await boot({ name: 'bh_clock' });
const { api, mock } = t;
const H = mk(t);
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const floor = () => wait(10700);
let off = 0;
const advance = async (ms) => {
  off += ms;
  await t.clock(off);
};
const out = {};
const audits = [];
const wasted = [];
const dups = [];
async function sim(opts) {
  for (const r of H.reqs().filter((r) => r.status === 'pending')) {
    const a = await H.audit(r);
    audits.push({ trigger: r.trigger, useful: a.useful, detail: a.detail });
    if (!a.useful) wasted.push(r.trigger + ' ' + a.detail);
  }
  for (const d of H.duplicates()) dups.push(d);
  return simulate({ port: PORT, app: t.dir }, opts || {});
}
const fired = (trigger, oid) => H.reqs().filter((r) => r.trigger === trigger && (!oid || r.params.outreach_id === oid));
const sha = (b) => createHash('sha256').update(b).digest('hex');

try {
  await api.op('setup.init', { timezone: 'UTC' });
  await api.op('settings.update', { send_start: '00:00', send_end: '23:59', send_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], gap_minutes: 1, review_before_send: true, followups: 1, wait_days: 1, daily_limit: 100, agent: { prepare_auto: true, replies_auto: true } });

  /* ---------------- 1. paste mode, plan first, the sample email before preparing */
  const P = (await api.op('outreach.create', { goal: 'Sell Fieldnote to logistics firms', lead_target: 5 })).outreach;
  const text = 'Aiko Tanaka <aiko@acme.example>, Acme\nBob Stone <bob@globex.example>, Globex\nCara Diaz <cara@initech.example>, Initech\nDan Wu <dan@umbrella.example>, Umbrella';
  const added = await api.op('people.add', { outreach: P.id, text });
  check('paste adds 4 people', added.added === 4, added);
  // attachments: a pdf for the first email, a csv for every email
  const cookie = await (async () => {
    const res = await fetch(t.base + '/', { redirect: 'manual' });
    await res.text();
    return res.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => c.startsWith('a2app_s_')).join('; ');
  })();
  const upload = async (fields, files) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    for (const f of files) fd.append('file', new Blob([f.bytes], { type: f.type }), f.name);
    const res = await fetch(t.base + '/api/ops/attachments/add', { method: 'POST', headers: { cookie }, body: fd });
    return { status: res.status, body: await res.json() };
  };
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(30000), Buffer.from('\n%%EOF\n')]);
  const csv = Buffer.from('a,b\n1,2\n');
  const u1 = await upload({ outreach: P.id }, [{ name: 'Deck.pdf', type: 'application/pdf', bytes: pdf }]);
  const u2 = await upload({ outreach: P.id, attach_to: 'all' }, [{ name: 'prices.csv', type: 'text/csv', bytes: csv }]);
  check('uploads ok (first, all)', u1.status === 200 && u2.status === 200 && u2.body.attachments.find((a) => a.name === 'prices.csv').attach_to === 'all', [u1.body, u2.body]);

  await api.op('outreach.start', { outreach: P.id });
  const r0 = H.reqs().map((r) => r.trigger);
  check('Start: plan fired, prepare not yet', r0.includes('plan_outreach') && !r0.includes('prepare_people'), r0);
  out.startFires = r0;
  // Let the qualify go (it may be queued by the floor), but answer only qualify first: the plan stays out.
  await floor();
  await t.run('agent');
  await sim({ only: (r) => r.trigger === 'qualify_people' });
  await floor();
  await t.run('agent');
  const p1 = await H.get(P.id);
  check('plan out: nobody prepared while planning', fired('prepare_people', P.id).length === 0 && p1.autopilot.state === 'planning', [p1.autopilot, H.reqs().map((r) => r.trigger + ':' + r.status)]);
  await sim({ only: (r) => r.trigger === 'plan_outreach' });
  const brief = (await api.op('brief.get', { outreach: P.id })).brief;
  check('sample email by the agent before preparing', brief.sample_email.includes('{first_name}') && brief.sample_by === 'agent', brief);
  await floor();
  await t.run('agent');
  check('prepare fires after the plan landed', fired('prepare_people', P.id).length === 1, H.reqs().map((r) => r.trigger + ':' + r.status));
  // The plan's find? P has no audience; the plan made a group with criteria -> autopilot may find for the group.
  out.afterPlan = H.reqs().map((r) => r.trigger + ':' + r.status + ':' + JSON.stringify(r.params).slice(0, 80));
  await sim({ only: (r) => r.trigger === 'prepare_people' });
  const rv = await api.op('emails.list', { status: 'review', outreach: P.id });
  check('review on: cards wait in Review, nothing scheduled', rv.cards.length === 4 && H.q("SELECT COUNT(*) AS n FROM emails WHERE outreach = ? AND status = 'scheduled'", P.id)[0].n === 0, rv.cards.map((c) => c.person && c.person.stage));
  out.reviewCard = rv.cards[0];
  const byEmail = (e) => rv.cards.find((c) => c.person.email === e);
  // Review actions: approve Aiko, edit+approve Bob, ask for changes on Cara, skip Dan
  await api.op('emails.approve', { person: byEmail('aiko@acme.example').person.id });
  const bobFirst = byEmail('bob@globex.example').emails ? byEmail('bob@globex.example').emails[0] : null;
  const bobGet = await api.op('people.get', { person: byEmail('bob@globex.example').person.id });
  const bobE0 = bobGet.emails.find((e) => e.kind === 'step' && e.step === 0);
  const ed = await api.call('emails.edit', { email: bobE0.id, subject: 'Edited subject', body: 'Edited body for Bob.' });
  check('edit a draft in review', ed.status === 200, ed.body);
  await api.op('emails.approve', { person: bobGet.person.id });
  const rd = await api.call('emails.redraft', { person: byEmail('cara@initech.example').person.id, instruction: 'Shorter' });
  check('ask for changes fires redraft', rd.status === 200 && fired('redraft_email').length === 1, [rd.status, rd.body]);
  const rd2 = await api.call('emails.redraft', { person: byEmail('cara@initech.example').person.id, instruction: 'Shorter again' });
  check('double click on Ask for changes within 10 s refused (just_asked)', rd2.status === 409 && rd2.body.code === 'just_asked', rd2.body);
  const sk = await api.call('emails.skip', { person: byEmail('dan@umbrella.example').person.id });
  check('skip', sk.status === 200, sk.body);
  await sim({ only: (r) => r.trigger === 'redraft_email' });
  const cara = await api.op('people.get', { person: byEmail('cara@initech.example').person.id });
  check('redraft landed: Cara back in review with the new body', cara.person.stage === 'review' && cara.emails.find((e) => e.step === 0).body.startsWith('Shorter'), cara.emails.map((e) => e.status + ' ' + e.body.slice(0, 20)));
  await api.op('emails.approve', { person: cara.person.id });

  // Sends: 3 first emails (Aiko, Bob, Cara)
  const sends = [];
  for (let k = 0; k < 4; k++) {
    await advance(2 * 60000);
    sends.push((await t.run('send_due')).result);
  }
  const sent = await mock.sent();
  check('3 first emails sent', sent.length === 3, [sends, sent.map((s) => s.to)]);
  const att = (s) => (s.attachments || []).map((a) => a.name + ':' + a.size + ':' + a.sha256.slice(0, 8)).sort();
  const firstAtt = sent.map(att);
  check('first emails carry Deck.pdf and prices.csv (round trip sha)', sent.every((s) => (s.attachments || []).length === 2 && s.attachments.some((a) => a.name === 'Deck.pdf' && a.sha256 === sha(pdf)) && s.attachments.some((a) => a.name === 'prices.csv' && a.sha256 === sha(csv))), firstAtt);
  const bobSent = sent.find((s) => s.to.includes('bob@'));
  check('edited subject/body sent for Bob', bobSent && bobSent.subject === 'Edited subject' && bobSent.body.includes('Edited body for Bob.'), bobSent && [bobSent.subject, bobSent.body.slice(0, 60)]);
  out.firstMime = sent[0];
  delete out.firstMime.raw_bytes;

  // Replies: Aiko replies (interested), Bob bounces, Cara auto-reply.
  const th = (e) => sent.find((s) => s.to.includes(e)).threadId;
  await mock.inbox({ thread_id: th('aiko@'), from: 'aiko@acme.example', from_name: 'Aiko Tanaka', kind: 'human', body: 'Sounds good. #label=interested', hours_ago: -(off / 3600000) - 0.01 });
  await mock.inbox({ thread_id: th('bob@'), kind: 'bounce', from: 'bob@globex.example', hours_ago: -(off / 3600000) - 0.01 });
  await mock.inbox({ thread_id: th('cara@'), from: 'cara@initech.example', kind: 'auto', hours_ago: -(off / 3600000) - 0.01 });
  await advance(60000);
  const sw = await t.run('sweep');
  check('sweep: 1 human, 1 bounce, 1 auto', sw.result && sw.result.human === 1 && sw.result.bounce === 1 && sw.result.auto === 1, sw.result);
  const pa = await api.op('people.get', { person: 'aiko@acme.example' });
  const pb = await api.op('people.get', { person: 'bob@globex.example' });
  const pc = await api.op('people.get', { person: 'cara@initech.example' });
  check('reply stops Aiko follow-ups', pa.person.stage === 'replied' && pa.emails.filter((e) => e.kind === 'step' && e.step > 0).every((e) => e.status === 'cancelled'), pa.emails.map((e) => e.kind + e.step + ':' + e.status));
  check('bounce: Bob bounced, follow-ups cancelled', pb.person.stage === 'bounced' && pb.emails.filter((e) => e.step > 0).every((e) => e.status === 'cancelled'), [pb.person.stage, pb.emails.map((e) => e.step + ':' + e.status)]);
  check('auto-reply: Cara stays contacted, follow-up still scheduled', pc.person.stage === 'contacted' && pc.emails.some((e) => e.step === 1 && e.status === 'scheduled'), [pc.person.stage, pc.emails.map((e) => e.step + ':' + e.status)]);
  check('handle_replies fired once (human only)', fired('handle_replies').length === 1, fired('handle_replies').map((r) => r.params));
  await sim({});
  const pa2 = await api.op('people.get', { person: 'aiko@acme.example' });
  check('Aiko interested after the label', pa2.person.stage === 'interested', pa2.person.stage);
  // Cara's follow-up when it is due (an out-of-office answer moves it later): carries prices.csv only.
  const caraDue = Date.parse(H.q("SELECT e.due_at AS d FROM emails e JOIN people p ON p.id = e.person WHERE p.email_norm = 'cara@initech.example' AND e.step = 1")[0].d.replace(' ', 'T'));
  await advance(Math.max(0, caraDue - (Date.now() + off)) + 5 * 60000);
  let fu = null;
  for (let k = 0; k < 3; k++) {
    const r = (await t.run('send_due')).result;
    if (r && r.step === 1) fu = r;
    await advance(2 * 60000);
  }
  const sent2 = await mock.sent();
  const caraFu = sent2.filter((s) => s.to.includes('cara@'))[1];
  check('follow-up carries only the all-emails file', caraFu && caraFu.attachments && caraFu.attachments.length === 1 && caraFu.attachments[0].name === 'prices.csv', caraFu && att(caraFu));
  const ansSent = sent2.find((s) => s.to.includes('aiko@') && s.in_reply_to);
  out.answer = ansSent ? { att: att(ansSent), subject: ansSent.subject } : 'answer not sent (in review?)';
  // Opt-out: Cara replies to unsubscribe
  await mock.inbox({ thread_id: th('cara@'), from: 'cara@initech.example', from_name: 'Cara Diaz', kind: 'human', body: 'Please remove me from your list. #label=unsubscribe', hours_ago: -(off / 3600000) - 0.01 });
  await advance(60000);
  await t.run('sweep');
  await floor();
  await t.run('agent');
  await sim({});
  const pc2 = await api.op('people.get', { person: 'cara@initech.example' });
  const dnc = (await api.op('dnc.list', {})).entries.map((d) => d.value + ':' + d.reason);
  check('opt-out: Cara opted out, on do-not-contact, no answer drafted', pc2.person.stage === 'opted_out' && dnc.some((d) => d.startsWith('cara@')) && !pc2.emails.some((e) => e.kind === 'answer' && e.status !== 'cancelled'), [pc2.person.stage, dnc, pc2.emails.map((e) => e.kind + ':' + e.status)]);

  /* ---------------- 2. Pause stops fires and sends (P has Aiko's answer and stuff) */
  const pend0 = H.reqs().length;
  await api.op('outreach.pause', { outreach: P.id });
  // a new human reply on Aiko's thread while paused
  await mock.inbox({ thread_id: th('aiko@'), from: 'aiko@acme.example', from_name: 'Aiko Tanaka', kind: 'human', body: 'One more question about pricing. #label=question', hours_ago: -(off / 3600000) - 0.01 });
  await advance(2 * 60000);
  await t.run('sweep');
  await floor();
  await t.run('agent');
  await advance(2 * 60000);
  const sp = await t.run('send_due');
  const pausedFires = H.reqs().slice(pend0).map((r) => r.trigger);
  check('paused: no fires', pausedFires.length === 0, pausedFires);
  check('paused: nothing sent', !(sp.result && sp.result.sent), sp.result);
  await api.op('outreach.resume', { outreach: P.id });
  await floor();
  await t.run('agent');
  out.afterResumeFires = H.reqs().slice(pend0).map((r) => r.trigger);

  /* ---------------- 3. competitor refused by the screen */
  const Q = (await api.op('outreach.create', { goal: 'Sell Fieldnote to fleets', lead_target: 5 })).outreach;
  await api.op('targeting.add-competitor', { outreach: Q.id, value: 'Rival Co' });
  await api.op('targeting.add-competitor', { outreach: Q.id, value: 'rival.example' });
  const qa = await api.op('people.add', { outreach: Q.id, text: 'Ron Rival <ron@rival.example>, Rival Co\nSue Fine <sue@fine.example>, Fine Ltd\nRita R <rita@other.example>, Rival Co' });
  const before = H.reqs().length;
  await floor();
  await api.op('outreach.start', { outreach: Q.id });
  await floor();
  await t.run('agent');
  const qf = H.reqs().slice(before).filter((r) => r.trigger === 'qualify_people');
  const ron = await api.op('people.get', { person: 'ron@rival.example' });
  const rita = await api.op('people.get', { person: 'rita@other.example' });
  check('competitor domain and company dropped by code, never sent to the screen', ron.person.stage === 'not_a_fit' && rita.person.stage === 'not_a_fit' && qf.every((r) => !String(r.params.person_ids).includes(ron.person.id) && !String(r.params.person_ids).includes(rita.person.id)), [ron.person.stage, rita.person.stage, qf.map((r) => r.params)]);
  const sue = await api.op('people.get', { person: 'sue@fine.example' });
  const bad = { uses_it: { pass: true, reason: 'x', url: 'https://e.x' }, reachable: { pass: true, reason: 'x', url: 'https://e.x' }, no_conflict: { pass: false, reason: 'Works at a competitor', url: 'https://e.x' }, email_ok: { pass: true, reason: 'x', url: 'https://e.x' } };
  const kq = await api.call('people.qualify', { person: sue.person.id, verdict: 'keep', score: 90, checks: bad }, { as: 'agent' });
  check('keep with a failed no_conflict refused', kq.status >= 400, kq.body);
  const kq2 = await api.call('people.qualify', { person: sue.person.id, verdict: 'keep', score: 40, checks: Object.assign({}, bad, { no_conflict: { pass: true, reason: 'x', url: 'https://e.x' } }) }, { as: 'agent' });
  check('keep under threshold refused', kq2.status >= 400, kq2.body);
  const fa = await api.call('people.add', { outreach: Q.id, people: [{ name: 'Rob', email: 'rob@rival.example', company: 'Rival Co', qualify: { score: 90, checks: Object.assign({}, bad, { no_conflict: { pass: true, reason: 'x', url: 'https://e.x' } }) } }] }, { as: 'agent' });
  out.agentAddsCompetitor = { status: fa.status, body: fa.body };

  /* ---------------- 4. double click guard on person asks */
  const R = (await api.op('outreach.create', { goal: 'Guard test', audience: 'Ops leads', lead_target: 5 })).outreach;
  await floor();
  const f1 = await api.call('people.find', { outreach: R.id, count: 5 });
  const f2 = await api.call('people.find', { outreach: R.id, count: 5 });
  check('Find people double click: second refused just_asked', f1.status === 200 && f2.status === 409 && f2.body.code === 'just_asked', [f1.status, f1.body && f1.body.message, f2.status, f2.body]);
  const pr1 = await api.call('plans.request', { outreach: R.id });
  const pr2 = await api.call('plans.request', { outreach: R.id });
  check('plans.request double click refused', pr2.status === 409, [pr1.status, pr1.body && pr1.body.code, pr2.status, pr2.body && pr2.body.code]);
  const rf = fired('find_people', R.id).length + fired('plan_outreach', R.id).length;
  out.guardFires = { find: fired('find_people', R.id).map((r) => r.params), plan: fired('plan_outreach', R.id).map((r) => r.params) };

  /* ---------------- 5. stall: a request nobody picks up is fired again once after 10 min (B3); the find waits for the plan (B5) */
  check('the find from a draft waits for the plan (B5): not fired yet, at most the lead target', fired('find_people', R.id).length === 0 && H.q('SELECT agent FROM outreaches WHERE id = ?', R.id).map((x) => JSON.parse(x.agent).find_people.extra.count)[0] === 5, out.guardFires);
  // The plan out (the person's ask may wait out the platform floor first): ticks until it is fired.
  for (let i = 0; i < 3 && !(await H.get(R.id)).agent.plan_outreach.pending; i++) {
    await floor();
    await t.run('agent');
  }
  const nPlan = fired('plan_outreach', R.id).length;
  await floor();
  await advance(11 * 60000);
  // Other outreaches' stalled asks share the platform floor: the fire again may take a tick or two.
  for (let i = 0; i < 3 && fired('plan_outreach', R.id).length === nPlan; i++) {
    await floor();
    await t.run('agent');
  }
  const rr = await H.get(R.id);
  const nPlan2 = fired('plan_outreach', R.id).length;
  await floor();
  await advance(11 * 60000);
  await t.run('agent');
  await floor();
  await t.run('agent');
  const nPlan3 = fired('plan_outreach', R.id).length;
  check('stalled plan fired again once after 10 minutes, then not again', nPlan2 === nPlan + 1 && nPlan3 === nPlan2 && rr.agent.plan_outreach.refired === true, [nPlan, nPlan2, nPlan3, rr.agent.plan_outreach]);
  await floor();
  await advance(25 * 3600000);
  await t.run('agent');
  check('a day later still nothing asked a third time (Not started yet)', fired('plan_outreach', R.id).length === nPlan3 && fired('find_people', R.id).length === 0, [fired('plan_outreach', R.id).length, fired('find_people', R.id).length]);
  out.stall = { nPlan, nPlan2, nPlan3, agent: rr.agent };

  /* ---------------- 6. export vs the screens */
  const ex = await api.op('pipeline.export', { format: 'csv' });
  const exX = await api.op('pipeline.export', { format: 'xlsx' });
  out.export = { csv: ex, xlsx: exX };
  const list = await api.op('outreach.list', {});
  const home = await api.op('app.home', {});
  const resP = await api.op('results.get', { outreach: P.id, range: 'all' });
  out.overview = list.overview;
  out.rowP = list.outreaches.find((r) => r.id === P.id);
  out.homeFig = home.figures || home.kpis || Object.keys(home);
  out.resultsP = resP.figures;
  out.outreachP = (await H.get(P.id));
  check('no request the simulated agent answered was wasted', wasted.length === 0, wasted);
  check('never two pending requests of one trigger for one outreach', dups.length === 0, dups);
} catch (e) {
  check('no exception', false, String(e.stack || e));
} finally {
  mkdirSync(t.dir + '/../', { recursive: true });
  writeFileSync(t.dir + '/../bh_clock_out.json', JSON.stringify({ out, audits, reqs: H.reqs() }, null, 1));
  if (!process.env.KEEP) t.stop();
}
summary('bh_clock');
