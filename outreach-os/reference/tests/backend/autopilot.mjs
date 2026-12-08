/**
 * The autopilot (AUTOPILOT.md A1 to A3, Checks): two running outreaches
 * progress at the same time on different steps, the fires interleaved;
 * the plan comes first (its brief with the sample email, its groups and
 * suggestions applied, each in the change log); finding goes on to the
 * lead target with no person action; empty finds lead to widening, then
 * "out of people to find" (Keep looking); review_results fires after N
 * sends and its changes are applied and undoable; changes to sending wait
 * for the owner; the platform floor holds (a refused fire goes on a later
 * tick); a request nobody picked up is fired again once after 10 minutes;
 * no instruction lets your AI agent ask whether to continue.
 *
 *   node reference/tests/backend/autopilot.mjs
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boot, check, summary, openWindow, PORT } from './harness.mjs';

const t = await boot({ name: 'autopilot' });
const { api } = t;
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const floor = () => wait(10700);
const NEVER_ASK = 'Never ask the user whether to continue, what to do next or for confirmation: the app decides what comes next. Do the whole task, then report the result in one short line.';

const reqs = () => {
  const db = t.sql();
  try {
    return db
      .prepare('SELECT id, trigger, params, status, created FROM agent_requests ORDER BY created, id')
      .all()
      .map((r) => Object.assign({}, r, { params: JSON.parse(r.params || '{}') }));
  } finally {
    db.close();
  }
};
const fired = (trigger, oid) => reqs().filter((r) => r.trigger === trigger && r.params.outreach_id === oid);
const one = (sql, ...args) => {
  const db = t.sql();
  try {
    return db.prepare(sql).get(...args);
  } finally {
    db.close();
  }
};
const get = async (id) => (await api.op('outreach.get', { outreach: id, brief: true })).outreach;
const tick = () => t.run('agent');
let off = 0;
const clock = async (ms) => {
  off += ms;
  await t.clock(off);
};

// The simulated agent: A's finds bring 4 people at a time, C's finds bring nobody, D is never answered.
let A = null;
let C = null;
let D = null;
let cFrozen = false;
const simOpts = {
  only: (r) => !(D && (r.params || {}).outreach_id === D.id) && !(cFrozen && (r.params || {}).outreach_id === C.id),
  findCount: (p) => (C && p.outreach_id === C.id ? 0 : A && p.outreach_id === A.id ? Math.min(4, Number(p.count)) : Number(p.count)),
  review: (f) => [
    { reason: 'Rival Co staff never buy', figures: {}, action: { type: 'add_competitor', value: 'Rival Co' } },
    { reason: 'Replies come in the morning', figures: { replies: f.replies }, action: { type: 'setting', key: 'send_window', value: { start: '08:00', end: '11:00' } } },
    { reason: 'Questions before calls: offer a sample report', figures: {}, action: { type: 'brief', field: 'call_to_action', value: 'A sample report by email, or a 20 minute call' } },
  ],
};
const sim = () => simulate({ port: PORT, app: t.dir }, simOpts);
/** The asks of an outreach out now (on it, or a find on one of its groups). */
const pendingOf = async (oid) => {
  const o = await get(oid);
  const keys = Object.keys(o.agent).filter((k) => o.agent[k].pending);
  const db = t.sql();
  try {
    for (const g of db.prepare('SELECT agent FROM groups WHERE outreach = ?').all(oid)) {
      const f = JSON.parse(g.agent || '{}').find_people;
      if (f && f.request && !f.done_at && keys.indexOf('find_people') < 0) keys.push('find_people');
    }
  } finally {
    db.close();
  }
  return { o, keys };
};

try {
  await api.op('setup.init', { timezone: 'UTC' });
  await openWindow(api, { review_before_send: false, followups: 0, daily_limit: 100, agent: { prepare_auto: true, replies_auto: true } });

  /* ------------------------------------------------ 1. the plan first, two at once */
  A = (await api.op('outreach.create', { goal: 'Sell Fieldnote to logistics firms', audience: 'Operations leads at logistics firms in Europe', lead_target: 10 })).outreach;
  const B = (await api.op('outreach.create', { goal: 'Interview retail operations leaders', audience: 'Retail operations leaders in the UK', lead_target: 5 })).outreach;
  check('the lead target is kept (10 and 5; 50 unless given)', A.autopilot.lead_target === 10 && B.autopilot.lead_target === 5 && (await api.op('outreach.create', { goal: 'Default target' })).outreach.autopilot.lead_target === 50, [A.autopilot, B.autopilot]);
  const badTarget = await api.call('outreach.create', { goal: 'Too many', lead_target: 5000 });
  check('a lead target over 1000 is refused in plain words', badTarget.status === 400 && /at most 1000/.test(badTarget.body.message), badTarget.body);
  await api.op('outreach.start', { outreach: A.id });
  check('Start asks for the plan first, nothing found yet', fired('plan_outreach', A.id).length === 1 && fired('find_people', A.id).length === 0, reqs().map((r) => r.trigger));
  const a1 = await get(A.id);
  check('A reads Planning', a1.autopilot.state === 'planning' && a1.autopilot.label === 'Planning', a1.autopilot);
  await api.op('outreach.start', { outreach: B.id });
  const b1 = await get(B.id);
  check('B started inside the floor: its plan waits, queued (never dropped)', fired('plan_outreach', B.id).length === 0 && b1.agent.plan_outreach && b1.agent.plan_outreach.queued === true, b1.agent);
  await floor();
  await tick();
  check('the next tick fires B plan', fired('plan_outreach', B.id).length === 1, reqs().map((r) => r.trigger));

  /* ------------------------------------------------ 2. the plan lands and applies */
  await sim();
  const a2 = await get(A.id);
  const brief = (await api.op('brief.get', { outreach: A.id })).brief;
  check('the plan wrote the sample email first (by your AI agent)', brief.sample_email.indexOf('{first_name}') >= 0 && brief.sample_subject !== '' && brief.sample_by === 'agent', brief);
  const chA = await api.op('changes.list', { outreach: A.id });
  const kinds = chA.changes.map((c) => c.kind).sort().join(',');
  check('the change log has the brief, the group and the two suggestions, all by your AI agent', chA.total === 4 && kinds === 'brief,brief,group_create,settings' && chA.changes.every((c) => c.by === 'agent' && c.can_undo), chA.changes.map((c) => c.kind + ' ' + c.by + ' ' + c.summary));
  const sugA = (await api.op('suggestions.list', { outreach: A.id })).suggestions;
  check('its suggestions applied themselves (nobody asked)', sugA.length === 2 && sugA.every((s) => s.status === 'applied'), sugA.map((s) => s.status));
  const groupsA = (await api.op('groups.list', { outreach: A.id })).groups;
  check('its group is active at once', groupsA.length === 1 && groupsA[0].status === 'active', groupsA);
  check('outreach.get carries the latest 3 changes', Array.isArray(a2.changes) && a2.changes.length === 3, a2.changes);
  check('A finds people for its group, count min(25, remaining)', fired('find_people', A.id).length === 1 && fired('find_people', A.id)[0].params.group_id === groupsA[0].id && fired('find_people', A.id)[0].params.count === 10, fired('find_people', A.id).map((r) => r.params));
  const bFind = one('SELECT agent FROM groups WHERE outreach = ?', B.id);
  const bEntry = JSON.parse(bFind.agent || '{}').find_people || {};
  check('B find refused by the floor stays queued for a later tick', fired('find_people', B.id).length === 0 && !!bEntry.queued_at && bEntry.last_refusal === 'cooldown', bEntry);
  await floor();
  await tick();
  check('B find fires on the next tick', fired('find_people', B.id).length === 1, reqs().map((r) => r.trigger + ' ' + (r.params.outreach_id === A.id ? 'A' : r.params.outreach_id === B.id ? 'B' : '?')));

  /* ------------------------------------------------ 3. to the lead target, in parallel */
  let parallel = false;
  for (let i = 0; i < 12; i++) {
    await sim();
    await floor();
    await tick();
    const pa = await pendingOf(A.id);
    const pb = await pendingOf(B.id);
    if (pa.keys.length > 0 && pb.keys.length > 0 && pa.keys.some((k) => pb.keys.indexOf(k) < 0)) parallel = true;
    if (pa.o.autopilot.kept >= 10 && pa.keys.length === 0 && pb.o.autopilot.kept >= 5 && pb.keys.length === 0) break;
  }
  check('A and B had asks out at the same time on different steps', parallel);
  const finds = fired('find_people', A.id).map((r) => r.params.count);
  check('finding went on to the target with no person action: counts 10, 6, 2', finds.join(',') === '10,6,2', finds);
  const a3 = await get(A.id);
  check('A reached its target: 10 kept, 100 percent', a3.autopilot.kept === 10 && a3.autopilot.progress === 100 && a3.autopilot.remaining === 0, a3.autopilot);
  check('A is past finding: working on the rest', ['working', 'waiting_replies'].indexOf(a3.autopilot.state) >= 0, a3.autopilot);
  check('prepare batches are of 5 at most', fired('prepare_people', A.id).every((r) => r.params.person_ids.split(',').length <= 5), fired('prepare_people', A.id).map((r) => r.params.person_ids.split(',').length));

  /* ------------------------------------------------ 4. empty finds, widening, exhausted */
  C = (await api.op('outreach.create', { goal: 'Find niche buyers', audience: 'Harbour crane inspectors in Iceland', lead_target: 5 })).outreach;
  await floor();
  await api.op('outreach.start', { outreach: C.id });
  for (let i = 0; i < 10; i++) {
    await sim();
    const gc = await get(C.id);
    if (gc.autopilot.state === 'exhausted') break;
    await floor();
    await tick();
  }
  const cFinds = fired('find_people', C.id).map((r) => r.params);
  const c4 = await get(C.id);
  check('three empty finds: out of people to find', c4.autopilot.state === 'exhausted' && c4.autopilot.label === 'Out of people to find' && c4.autopilot.empty_finds === 3, c4.autopilot);
  check('the finds after an empty one ask to widen the criteria', cFinds.length === 3 && cFinds[0].widen === undefined && cFinds[1].widen === true && cFinds[2].widen === true, cFinds);
  const chC = (await api.op('changes.list', { outreach: C.id, area: 'groups' })).changes;
  check('the widened criteria are in the change log (by your AI agent)', chC.filter((c) => c.kind === 'group_update' && c.by === 'agent').length === 2, chC.map((c) => c.kind + ' ' + c.summary));
  const home = await api.op('app.home', {});
  const att = home.attention.find((x) => x.outreach === C.id);
  check('Home: Waiting for you says it in plain words, with Keep looking', !!att && att.text === 'Your AI agent has run out of people to find for ' + C.name && att.action === 'keep_looking', home.attention);
  await floor();
  await tick();
  check('no more finds once out of people', fired('find_people', C.id).length === 3, fired('find_people', C.id).length);
  // From here nobody answers C (its next find is fired again after 10 minutes, below).
  cFrozen = true;
  const kl = await api.op('outreach.keep-looking', { outreach: C.id });
  check('Keep looking starts over and asks again', kl.autopilot.empty_finds === 0 && kl.autopilot.state === 'finding' && fired('find_people', C.id).length === 4, [kl.autopilot, fired('find_people', C.id).length]);
  const klAgent = await api.call('outreach.keep-looking', { outreach: C.id }, { as: 'agent' });
  check('Keep looking is for people only', klAgent.status === 403, klAgent.body);

  /* ------------------------------------------------ 5. review after N sends, applied and undoable */
  await api.op('outreach.settings-update', { outreach: A.id, review_every_sends: 10 });
  const sendLog = [];
  for (let k = 0; k < 20; k++) {
    await clock(3 * 60000);
    sendLog.push((await t.run('send_due')).result);
  }
  const sentA = one("SELECT COUNT(*) AS n FROM emails WHERE outreach = ? AND status = 'sent'", A.id).n;
  check('A sent its 10 first emails', sentA === 10, [sentA, sendLog.slice(0, 3)]);
  await floor();
  await tick();
  const reviews = fired('review_results', A.id);
  const a5 = await get(A.id);
  check('review_results fired after 10 sends (nobody asked)', reviews.length === 1 && a5.autopilot.next_review_in === 10 && a5.autopilot.last_review_at !== '', [reviews.length, a5.autopilot]);
  await sim();
  const sugR = (await api.op('suggestions.list', { outreach: A.id })).suggestions.filter((s) => s.plan !== sugA[0].plan);
  const byType = (ty) => sugR.find((s) => s.action.type === ty);
  check('its changes applied at once: the competitor and the call to action', byType('add_competitor').status === 'applied' && byType('brief').status === 'applied', sugR.map((s) => s.action.type + ' ' + s.status));
  check('a change to sending (the send window) waits for the owner', byType('setting').status === 'open', byType('setting'));
  const tg = (await api.op('targeting.get', { outreach: A.id })).targeting;
  check('the competitor is on the list', tg.competitors.some((c) => c.value === 'Rival Co'), tg.competitors);
  const comp = (await api.op('changes.list', { outreach: A.id, area: 'exclusions' })).changes[0];
  check('the change log row: by your AI agent, undoable', comp && comp.by === 'agent' && comp.can_undo === true && /Rival Co/.test(comp.summary), comp);
  const undo = await api.op('changes.undo', { change: comp.id });
  const tg2 = (await api.op('targeting.get', { outreach: A.id })).targeting;
  check('Undo puts the list back', undo.change.can_undo === false && undo.change.undone_at !== '' && !tg2.competitors.some((c) => c.value === 'Rival Co'), tg2.competitors);
  const again = await api.call('changes.undo', { change: comp.id });
  check('undoing twice is refused in plain words', again.status === 409 && again.body.message === 'This change was undone already.', again.body);
  const groupChange = (await api.op('changes.list', { outreach: A.id, area: 'groups' })).changes.find((c) => c.kind === 'group_create');
  const ug = await api.call('changes.undo', { change: groupChange.id });
  check('a group with people in it is not removed by Undo (pause it instead)', ug.status === 409 && /pause the group instead/.test(ug.body.message), ug.body);
  const sampleChange = (await api.op('changes.list', { outreach: A.id, area: 'brief' })).changes.find((c) => c.after && c.after.sample_email !== undefined);
  await api.op('changes.undo', { change: sampleChange.id });
  const brief2 = (await api.op('brief.get', { outreach: A.id })).brief;
  check('undoing the sample email puts back what was there before', brief2.sample_email === '' && brief2.sample_by === '', brief2);
  const undoAgent = await api.call('changes.undo', { change: groupChange.id }, { as: 'agent' });
  check('your AI agent may undo its own change, under the same rules (the group has people)', undoAgent.status === 409 && undoAgent.body.code === 'not_empty', undoAgent.body);
  const a6 = await get(A.id);
  check('everyone sent and nobody left: waiting for replies', a6.autopilot.state === 'waiting_replies' && a6.autopilot.label === 'Waiting for replies', a6.autopilot);

  /* ------------------------------------------------ 6. fired again once after 10 minutes */
  D = (await api.op('outreach.create', { goal: 'Nobody answers this one', audience: 'Anyone', lead_target: 5 })).outreach;
  await floor();
  await api.op('outreach.start', { outreach: D.id });
  check('D plan fired', fired('plan_outreach', D.id).length === 1);
  await floor();
  await clock(11 * 60000);
  await tick();
  const d1 = await get(D.id);
  check('not picked up in 10 minutes: fired again once', fired('plan_outreach', D.id).length === 2 && d1.agent.plan_outreach.refired === true, [fired('plan_outreach', D.id).length, d1.agent.plan_outreach]);
  await floor();
  await clock(11 * 60000);
  await tick();
  check('only once', fired('plan_outreach', D.id).length === 2, fired('plan_outreach', D.id).length);
  check('a find nobody picked up is fired again too (once)', fired('find_people', C.id).length === 5, fired('find_people', C.id).length);
  // Your AI agent says it cannot find people for the group: that group stops; the outreach's audience goes on (CLI audit item 6).
  const cg = fired('find_people', C.id).slice(-1)[0].params.group_id;
  await api.op('agent.cannot', { trigger: 'find_people', record: cg, reason: 'Out of search credits' }, { as: 'agent' });
  const cc = await get(C.id);
  check('agent.cannot on a group find: that group stops, the outreach is not out of people (its audience)', cc.autopilot.state === 'finding', cc.autopilot);
  await floor();
  await tick();
  const after = fired('find_people', C.id);
  check('the next find is for the outreach audience, not the stopped group', after.length === 6 && !after[5].params.group_id, after.slice(-1).map((r) => r.params));
  // Then on the outreach too: everything stopped, out of people to find, the reason kept; nothing asked again.
  await api.op('agent.cannot', { trigger: 'find_people', record: C.id, reason: 'Out of search credits' }, { as: 'agent' });
  const cc2 = await get(C.id);
  check('agent.cannot on the outreach find too: out of people to find, the reason kept', cc2.autopilot.state === 'exhausted' && cc2.autopilot.note === 'Out of search credits', cc2.autopilot);
  await floor();
  await tick();
  check('no find asked again after a cannot', fired('find_people', C.id).length === 6, fired('find_people', C.id).length);

  /* ------------------------------------------------ 7. the platform floor and the instructions */
  const all = reqs();
  const gaps = [];
  for (const trig of [...new Set(all.map((r) => r.trigger))]) {
    const times = all.filter((r) => r.trigger === trig).map((r) => Date.parse(r.created.replace(' ', 'T')));
    for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] < 9900) gaps.push(trig + ' ' + (times[i] - times[i - 1]) + ' ms');
  }
  check('never two fires of one trigger within 10 seconds', gaps.length === 0, gaps);
  const trig = JSON.parse(readFileSync(join(t.dir, 'triggers.json'), 'utf8')).triggers;
  check('every instruction says never to ask whether to continue', Object.values(trig).every((x) => x.instruction.indexOf(NEVER_ASK) >= 0 && x.instruction.length < 1000), Object.keys(trig).filter((k) => trig[k].instruction.indexOf(NEVER_ASK) < 0));
  const guide = await api.op('app.guide', {}, { as: 'agent' });
  check('the guide says it too', JSON.stringify(guide).indexOf(NEVER_ASK) >= 0);

  /* ------------------------------------------------ 8. the overview data */
  const list = await api.op('outreach.list', {});
  const ov = list.overview;
  check('the overview strip', ov.running === 4 && ov.total === 5 && ov.leads === 15 && ov.kept === 15 && ov.contacted === 15 && ov.reply_rate === 0 && ov.interested === 0 && ov.meetings === 0, ov);
  check('running outreaches first', list.outreaches.slice(0, 4).every((r) => r.status === 'running') && list.outreaches[4].status === 'draft', list.outreaches.map((r) => r.status));
  const rowA = list.outreaches.find((r) => r.id === A.id);
  check('each row: autopilot, figures, 14-day spark, next send', rowA.autopilot.state === 'waiting_replies' && rowA.figures.kept === 10 && rowA.figures.contacted === 10 && rowA.spark.length === 14 && rowA.spark.reduce((n, d) => n + d.sent, 0) === 10 && rowA.next_send_at === '', rowA);
  await api.op('outreach.pause', { outreach: C.id });
  const c8 = await get(C.id);
  check('paused reads Paused', c8.autopilot.state === 'paused' && c8.autopilot.label === 'Paused', c8.autopilot);
  const before = reqs().length;
  await floor();
  await tick();
  check('a paused outreach asks nothing', fired('find_people', C.id).length === 6 && reqs().length === before, [fired('find_people', C.id).length, reqs().length - before]);

  /* ------------------------------------------------ 9. the sample email before anyone is prepared */
  const E = (await api.op('outreach.create', { goal: 'Sample first', lead_target: 5 })).outreach;
  const okc = (k) => ({ pass: true, reason: 'Passes ' + k, url: 'https://example.com/' + k });
  const qualify = { score: 80, checks: { uses_it: okc('uses_it'), reachable: okc('reachable'), no_conflict: okc('no_conflict'), email_ok: okc('email_ok') } };
  await api.op('people.add', { outreach: E.id, people: [{ name: 'Eva One', email: 'eva@one.example', qualify }, { name: 'Ed Two', email: 'ed@two.example', qualify }] }, { as: 'agent' });
  const keys = ['goal', 'audience', 'method', 'messaging', 'risks', 'success'];
  await api.op('plans.save', { outreach: E.id, kind: 'plan', sections: keys.map((k) => ({ key: k, body: 'x' })) }, { as: 'agent' });
  await floor();
  await api.op('outreach.start', { outreach: E.id });
  const e1 = await get(E.id);
  const planAsk = fired('plan_outreach', E.id);
  check('a plan without a sample email: your AI agent is asked for the sample only, nobody prepared yet', planAsk.length === 1 && planAsk[0].params.scope === 'sample_email' && fired('prepare_people', E.id).length === 0 && e1.autopilot.state === 'planning' && e1.autopilot.label === 'Writing the sample email', [planAsk.map((r) => r.params), e1.autopilot]);
  await api.op('brief.update', { outreach: E.id, sample_subject: 'For {company}', sample_email: 'Hi {first_name}, {hook} A short call?' }, { as: 'agent' });
  const e2 = await get(E.id);
  check('the sample saved: the ask lands and the preparer follows it', !!e2.agent.plan_outreach.done_at && fired('prepare_people', E.id).length === 1 && (await api.op('brief.get', { outreach: E.id })).brief.sample_by === 'agent', [e2.agent, fired('prepare_people', E.id).length]);
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('autopilot');
