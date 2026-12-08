/**
 * Qualification (QUALIFY.md Q5 and the owner's addendum): the screen is
 * enforced in code. The Peter case (a competitor's creator, now at a large
 * AI lab), your AI agent's finds without a passing record, the chains
 * (queued, screened 10 a wake, prepared 5 a wake highest score first), the
 * order by score in Review and in the sender, Keep anyway, Drop, Check fit
 * for people never screened, research that can only drop, drafts and
 * approvals refused for people not kept, targeting, the suggestions, the
 * results figures.
 *
 *   node reference/tests/backend/qualify.mjs
 */
import { boot, check, summary, openWindow, PORT, planned } from './harness.mjs';

const t = await boot({ name: 'qualify' });
const { api, mock } = t;
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = (o) => simulate({ port: PORT, app: t.dir }, o || {});
const agent = (name, params) => api.op(name, params, { as: 'agent' });
const agentCall = (name, params) => api.call(name, params, { as: 'agent' });
const fires = async (name) => (await mock.fires()).filter((f) => !name || f.trigger === name);
const paramsOf = (requestId) => {
  const db = t.sql();
  const r = db.prepare('SELECT params FROM agent_requests WHERE id = ?').get(requestId);
  db.close();
  return r ? JSON.parse(r.params || '{}') : null;
};
const lastFire = async (name) => {
  const f = (await fires(name)).slice(-1)[0];
  return f ? paramsOf(f.request_id) : null;
};
const cooldown = () => new Promise((r) => setTimeout(r, 10500));
const DASH = /[\u2013\u2014]/;
const plain = (b) => !!b && typeof b.message === 'string' && b.message.length > 0 && !DASH.test(b.message);
const pass = (k, why) => ({ pass: true, reason: why || 'Passes ' + k, url: 'https://example.com/' + k });
const fail = (k, why) => ({ pass: false, reason: why || 'Fails ' + k, url: 'https://example.com/' + k });
const checksWith = (failed, reasons) => {
  const c = {};
  for (const k of ['uses_it', 'reachable', 'no_conflict', 'email_ok']) c[k] = failed.includes(k) ? fail(k, (reasons || {})[k]) : pass(k);
  return c;
};
const person = (id) => api.op('people.get', { person: id });

try {
  await api.op('setup.init', { timezone: 'UTC' });
  await openWindow(api);

  /* ------------------------------------------------- targeting, empty db */
  console.log('qualify: targeting');
  const o = (await api.op('outreach.create', { goal: 'Find people who would use CraftBot and give it a star: https://github.com/CraftOS-dev/CraftBot', audience: 'Developers who run AI agents locally' })).outreach;
  await planned(api, o.id);
  const tg = (await api.op('targeting.get', { outreach: o.id })).targeting;
  check('a new outreach: threshold 60, every exclusion on, the large AI labs and big tech seeded, no competitors', tg.threshold === 60 && Object.values(tg.exclude).every((v) => v === true) && tg.large_companies.includes('openai.com') && tg.large_companies.includes('anthropic.com') && tg.competitors.length === 0, tg);
  const badT = await api.call('targeting.update', { outreach: o.id, threshold: 95 });
  check('a threshold outside 40 to 90: 400', badT.status === 400 && plain(badT.body), badT.body);
  const badX = await api.call('targeting.update', { outreach: o.id, exclude: { celebrities: true } });
  check('an unknown exclusion: 400 listing them', badX.status === 400 && /public_figures/.test(badX.body.message), badX.body);
  check('targeting.update is for people', (await agentCall('targeting.update', { outreach: o.id, threshold: 70 })).status === 403);
  await api.op('targeting.update', { outreach: o.id, competitors: ['openclaw.ai', 'OpenClaw'] });
  const tg2 = (await api.op('targeting.get', { outreach: o.id })).targeting;
  check('competitors: a domain and a name, by you', tg2.competitors.map((c) => c.kind + ':' + c.value + ':' + c.by).join() === 'domain:openclaw.ai:you,name:OpenClaw:you', tg2.competitors);

  /* --------------------------------------------------------- the Peter case */
  console.log('qualify: the Peter case');
  const peter = await api.op('people.add', { outreach: o.id, people: [{ name: 'Peter Steinberger', email: 'peter@openclaw.ai', company: 'OpenClaw / OpenAI', role: 'Creator of OpenClaw' }] });
  const p1 = await person(peter.people[0]);
  check('a competitor domain on the list: ruled out by code at once', peter.not_a_fit === 1 && p1.person.stage === 'not_a_fit' && p1.person.closed_reason === 'Competitor on your list (openclaw.ai)' && p1.person.qualify.code === true, p1.person);
  check('...and nobody was asked', (await fires()).length === 0);
  const add = await api.op('people.add', { outreach: o.id, people: [{ name: 'Peter S', email: 'peter@steipete.example', company: 'OpenClaw / OpenAI', role: 'Creator of OpenClaw' }, { name: 'Lin Bo', email: 'lin@toolsmith.example', company: 'Toolsmith', role: 'Developer' }] });
  const peter2 = add.people[0];
  const lin = add.people[1];
  check('people you add arrive queued (Added)', (await person(peter2)).person.stage === 'queued' && (await person(lin)).person.qualify === null);
  check('0 fires while the outreach is a draft', (await fires()).length === 0);
  const st = await api.op('outreach.start', { outreach: o.id });
  const q1 = await lastFire('qualify_people');
  check('Start asks the screen (qualify_people) for the queued people, not the research', st.agent && st.agent.pending === true && q1 && q1.person_ids.split(',').sort().join() === [peter2, lin].sort().join() && (await fires('prepare_people')).length === 0, { st: st.agent, q1 });
  check('the screened people wait in Qualifying', (await person(peter2)).person.stage === 'qualifying');
  const k1 = await agentCall('people.qualify', { person: peter2, verdict: 'keep', score: 85, checks: checksWith(['no_conflict'], { no_conflict: 'Creator of OpenClaw, a competitor; now at OpenAI' }) });
  check('a keep with no_conflict failed is refused (the Peter case)', k1.status === 400 && k1.body.code === 'keep_refused' && /no_conflict failed/.test(k1.body.message) && /always a drop/.test(k1.body.message) && plain(k1.body), k1.body);
  const k2 = await agentCall('people.qualify', { person: peter2, verdict: 'keep', score: 55, checks: checksWith([]) });
  check('a keep with score 55 under the threshold 60 is refused', k2.status === 400 && k2.body.code === 'keep_refused' && /at least 60/.test(k2.body.message) && /fewer good people/i.test(k2.body.message), k2.body);
  const k3 = await agentCall('people.qualify', { person: peter2, verdict: 'keep', score: 70, checks: { uses_it: pass('uses_it'), reachable: pass('reachable') } });
  check('a screen without all four checks is refused', k3.status === 400 && /email_ok|no_conflict/.test(k3.body.message), k3.body);
  const d1 = await agent('people.qualify', { person: peter2, verdict: 'drop', score: 20, checks: checksWith(['no_conflict', 'reachable'], { no_conflict: 'Creator of OpenClaw, a competitor', reachable: 'Public figure, flooded with inbound' }), competitor: 'openai.com' });
  const pp = await person(peter2);
  check('drop: not a fit from Qualify, the failed checks as the reason', d1.verdict === 'drop' && pp.person.stage === 'not_a_fit' && pp.person.closed_from === 'qualify' && pp.person.closed_reason.indexOf('Failed: Reachable, No conflict') === 0 && pp.person.qualify.failed.join() === 'reachable,no_conflict', pp.person);
  check('the competitor your AI agent named is on the list, marked as its own', (await api.op('targeting.get', { outreach: o.id })).targeting.competitors.some((c) => c.value === 'openai.com' && c.by === 'agent'));
  const rs = await agentCall('people.research-save', { person: peter2, summary: 'Creator of OpenClaw.', facts: [{ text: 'a', url: 'https://x.example/1' }, { text: 'b', url: 'https://x.example/2' }, { text: 'c', url: 'https://x.example/3' }], hook: 'x' });
  check('research for someone not a fit: refused', rs.status === 409, rs.body);
  const ds = await agentCall('emails.draft-save', { person: peter2, emails: [{ step: 0, subject: 'Hi', body: 'Hello' }] });
  check('drafts for someone not a fit: refused (not_qualified)', ds.status === 409 && ds.body.code === 'not_qualified' && plain(ds.body), ds.body);
  const fitOld = await agentCall('people.research-save', { person: lin, summary: 's', facts: [], hook: 'h', fit: 'good' });
  check('research-save no longer takes a fit (only the screen rates)', fitOld.status === 400 || fitOld.status === 409, fitOld.body);
  await agent('people.qualify', { person: lin, verdict: 'keep', score: 78, checks: checksWith([]) });
  const lg = await person(lin);
  check('keep: Qualified (research asked at once) with the score, band and checks, the milestone set', ['qualified', 'researching'].includes(lg.person.stage) && lg.person.score === 78 && lg.person.band === 'high' && lg.person.qualify.checks.uses_it.pass === true && lg.person.milestones.qualified_at !== '', lg.person);
  const again = await agentCall('people.qualify', { person: lin, verdict: 'keep', score: 95, checks: checksWith([]) });
  check('research never rates up: a second keep is refused', again.status === 409 && again.body.code === 'screened_already', again.body);
  check('the screen landed', (await api.op('outreach.get', { outreach: o.id, brief: true })).outreach.agent.qualify_people.done_at !== '');
  const prepFire = await lastFire('prepare_people');
  check('the kept person goes on to research (prepare_people)', prepFire && prepFire.person_ids === lin, prepFire);

  /* ------------------------------------- drop during research, drafts gate */
  console.log('qualify: research can only drop');
  await agent('people.research-save', { person: lin, summary: 'Builds local agents at Toolsmith.', facts: [{ text: 'a', url: 'https://x.example/1' }, { text: 'b', url: 'https://x.example/2' }, { text: 'c', url: 'https://x.example/3' }], hook: 'Runs agents locally' });
  await agent('emails.draft-save', { person: lin, emails: [{ step: 0, subject: 'CraftBot', body: 'Hello Lin.' }, { step: 1, body: 'One more.' }, { step: 2, body: 'Last one.' }] });
  check('a kept person gets drafts', (await person(lin)).person.stage === 'review');
  const dr = await agent('people.qualify', { person: lin, verdict: 'drop', score: 30, checks: checksWith(['no_conflict'], { no_conflict: 'Works at Anthropic since last month' }) });
  const lg2 = await person(lin);
  check('a drop during research cancels the drafts and closes as not a fit', dr.stage === 'not_a_fit' && lg2.person.stage === 'not_a_fit' && lg2.emails.every((e) => e.status === 'cancelled'), lg2.emails.map((e) => e.status));
  const ap = await api.call('emails.approve', { person: lin });
  check('approve refuses someone not a fit', ap.status === 409 && ap.body.code === 'not_a_fit', ap.body);
  // A person with research saved but never screened (as in the live database before the screen): no drafts.
  const legacy = (await api.op('people.add', { outreach: o.id, people: [{ name: 'Peter Legacy', email: 'pl@legacy.example', company: 'OpenClaw / OpenAI', role: 'Creator of OpenClaw' }] })).people[0];
  {
    const db = t.sql();
    db.prepare("UPDATE people SET stage = 'drafting', research = ? WHERE id = ?").run(JSON.stringify({ summary: 'Creator of OpenClaw', facts: [], hook: 'x', fit: 'good' }), legacy);
    db.close();
  }
  const dl = await agentCall('emails.draft-save', { person: legacy, emails: [{ step: 0, subject: 'Hi', body: 'Hello' }, { step: 1, body: 'x' }, { step: 2, body: 'y' }] });
  check('the Peter fixture with research saved (fit "good") still gets no drafts', dl.status === 409 && dl.body.code === 'not_qualified', dl.body);
  const pg = await person(legacy);
  check('research shows no fit of its own; the person reads Not checked', pg.research.fit === undefined && pg.person.qualify === null && pg.person.score === null, pg.research);

  /* --------------------------------------------- your AI agent's finds */
  console.log('qualify: find screens while it finds');
  const f = (await api.op('outreach.create', { goal: 'Second outreach' })).outreach;
  await planned(api, f.id);
  await api.op('targeting.update', { outreach: f.id, competitors: ['openclaw.ai'] });
  const rows = [
    { name: 'No Record', email: 'norec@dev.example' },
    { name: 'Low Score', email: 'low@dev.example', qualify: { score: 55, checks: checksWith([]) } },
    { name: 'Conflict', email: 'conf@dev.example', qualify: { score: 80, checks: checksWith(['no_conflict']) } },
    { name: 'Competitor Staff', email: 'staff@openclaw.ai', qualify: { score: 90, checks: checksWith([]) } },
    { name: 'Big Lab', email: 'someone@openai.com', qualify: { score: 90, checks: checksWith([]) } },
    { name: 'Good One', email: 'good@dev.example', qualify: { score: 82, checks: checksWith([]) } },
  ];
  const fa = await agent('people.add', { outreach: f.id, people: rows });
  const reasons = fa.skipped.map((x) => x.email + ': ' + x.reason);
  check('your AI agent adds only the person who passed', fa.added === 1, fa);
  check('no record: refused', reasons.some((r) => r.indexOf('norec@dev.example: Not added: no fit check') === 0), reasons);
  check('below the threshold: refused', reasons.some((r) => r.indexOf('low@dev.example') === 0 && /at least 60/.test(r)), reasons);
  check('a failed check: refused', reasons.some((r) => r.indexOf('conf@dev.example') === 0 && /no_conflict/.test(r)), reasons);
  check('a competitor domain and a large AI lab domain: refused by code', reasons.some((r) => r.indexOf('staff@openclaw.ai') === 0 && /Competitor/.test(r)) && reasons.some((r) => r.indexOf('someone@openai.com') === 0 && /Large AI lab/.test(r)), reasons);
  const good = await person(fa.people[0]);
  check('the find arrives qualified with its record', good.person.stage === 'qualified' && good.person.score === 82 && good.person.qualify.by === 'agent', good.person);
  const youQ = await api.call('people.add', { outreach: f.id, people: [{ name: 'X', email: 'x@dev.example', qualify: { score: 90, checks: checksWith([]) } }] });
  check('a qualify record from you: 400 (the screen is your AI agent\'s)', youQ.status === 400, youQ.body);
  const ref = await agent('people.add', { outreach: f.id, source: 'referral', people: [{ name: 'Referred', email: 'ref@dev.example' }] });
  check('a referral arrives queued for the screen', ref.added === 1 && (await person(ref.people[0])).person.stage === 'queued');

  /* ------------------------------------------------------------- chains */
  console.log('qualify: chains and order');
  const c = (await api.op('outreach.create', { goal: 'Chains' })).outreach;
  await planned(api, c.id);
  const names = [];
  for (let i = 0; i < 12; i++) names.push('Dev ' + (i + 1) + ' <dev' + (i + 1) + '@chain' + (i + 1) + '.example>');
  const added = await api.op('people.add', { outreach: c.id, text: names.join('\n') });
  check('12 people added to a draft: 0 fires', added.added === 12 && (await fires()).filter((x) => paramsOf(x.request_id).outreach_id === c.id).length === 0);
  await cooldown();
  await api.op('outreach.start', { outreach: c.id });
  const cq = await lastFire('qualify_people');
  check('Start: one screen of 10 (queued, oldest first)', cq.outreach_id === c.id && cq.person_ids.split(',').length === 10, cq);
  const scoreOf = (g) => {
    const n = Number(String(g.email).match(/dev(\d+)@/)[1]);
    return n === 3 ? { verdict: 'drop', score: 40, failed: ['reachable'] } : n === 5 ? { verdict: 'drop', score: 45, failed: ['uses_it'] } : { verdict: 'keep', score: 60 + n * 3 };
  };
  const preBatch = (await fires('prepare_people')).length;
  const forC = (trigger) => (r) => r.trigger === trigger && (r.params || {}).outreach_id === c.id;
  const s1 = await sim({ only: forC('qualify_people'), qualify: scoreOf });
  check('your AI agent screened the batch', s1.length === 1 && s1[0].ok, s1);
  await cooldown();
  await t.run('agent');
  const pf = (await fires('prepare_people')).slice(preBatch);
  const firstPrep = pf.length > 0 ? paramsOf(pf[0].request_id) : null;
  const top3 = ['dev10', 'dev9', 'dev8', 'dev7', 'dev6'];
  const prepEmails = firstPrep ? await Promise.all(firstPrep.person_ids.split(',').map(async (id) => (await person(id)).person.email.split('@')[0])) : [];
  check('qualified people are prepared 5 a wake, the highest scores first', prepEmails.join() === top3.join(), prepEmails);
  const lc = await api.op('people.list', { outreach: c.id });
  check('2 not a fit, the rest kept', lc.counts.not_a_fit === 2, lc.counts);
  const cqs = (await fires('qualify_people')).map((x) => paramsOf(x.request_id)).filter((x) => x.outreach_id === c.id);
  check('the chain screens the 2 left in a second batch of its own', cqs.length === 2 && cqs[1].person_ids.split(',').length === 2, cqs.map((x) => x.person_ids.split(',').length));
  await sim({ only: forC('qualify_people'), qualify: scoreOf });
  // Prepare everyone kept, approve and send: highest score first.
  for (let i = 0; i < 6; i++) {
    await sim({ only: forC('prepare_people') });
    await cooldown();
    await t.run('agent');
    if ((await api.op('people.list', { outreach: c.id })).counts.research + (await api.op('people.list', { outreach: c.id })).counts.qualify === 0) break;
  }
  const rv = await api.op('emails.list', { status: 'review', outreach: c.id });
  const scores = rv.cards.map((x) => x.person.score);
  check('Review is sorted by score', scores.length >= 5 && scores.every((v, i) => i === 0 || scores[i - 1] >= v), scores);
  await api.op('emails.approve-all', { outreach: c.id });
  const r1 = (await t.run('send_due')).result;
  const firstTo = (await mock.sent()).slice(-1)[0].to;
  const best = rv.cards[0].person.email;
  check('the sender sends the highest score first', !!r1.sent && firstTo.indexOf(best) >= 0, { firstTo, best });

  /* -------------------------------------------- Keep anyway, Drop, Check fit */
  console.log('qualify: keep anyway, drop, check fit');
  check('Keep anyway and Drop are for people', (await agentCall('people.keep', { person: p1.person.id })).status === 403 && (await agentCall('people.drop', { person: lin })).status === 403);
  const kp = await api.op('people.keep', { person: p1.person.id });
  check('Keep anyway: the person ruled out by code goes to Qualified, by you (then on to research)', ['qualified', 'researching'].includes(kp.person.stage) && kp.person.qualify.kept_by === 'you', kp.person);
  await api.op('targeting.update', { outreach: o.id, competitors: ['openclaw.ai', 'OpenClaw', 'steipete.example'] });
  check('code never drops a person you kept', (await person(p1.person.id)).person.stage !== 'not_a_fit');
  const qd = (await api.op('people.add', { outreach: o.id, people: [{ name: 'Drop Me', email: 'dropme@x.example' }] })).people[0];
  const dp = await api.op('people.drop', { person: qd });
  check('Drop: not a fit, Dropped by you', dp.person.stage === 'not_a_fit' && dp.person.closed_reason === 'Dropped by you', dp.person);
  check('dropping twice: 409 in plain words', (await api.call('people.drop', { person: qd })).status === 409);
  // People never screened (the live database before the screen): Not checked, then Check fit.
  const legacyA = (await api.op('people.add', { outreach: o.id, people: [{ name: 'Old A', email: 'olda@old.example' }, { name: 'Old B', email: 'oldb@old.example' }] })).people;
  {
    const db = t.sql();
    for (const id of legacyA) {
      db.prepare("UPDATE people SET stage = 'review', research = '{}' WHERE id = ?").run(id);
      db.prepare("INSERT INTO emails (id, person, outreach, kind, step, subject, body, status, written_by, edited, created, updated) VALUES (?, ?, ?, 'step', 0, 'Hi', 'Hello', 'draft', 'agent', 0, '2026-11-16 00:00:00.000Z', '2026-11-16 00:00:00.000Z')").run(id.slice(0, 10) + 'em0001', id, o.id);
    }
    db.close();
  }
  const nc = await api.op('people.list', { outreach: o.id, fit: 'unchecked' });
  check('Not checked: people.list --fit unchecked and the count', nc.people.some((x) => x.id === legacyA[0]) && nc.counts.not_checked >= 2, nc.counts);
  check('the outreach page shows people never checked', (await api.op('outreach.get', { outreach: o.id })).steps.qualify.not_checked >= 2);
  await cooldown();
  const cf = await api.op('people.bulk', { people: legacyA, action: 'check' });
  const cfFire = await lastFire('qualify_people');
  check('Check fit fires qualify_people for them; they stay in Review', cf.asked === 2 && cfFire.person_ids.split(',').sort().join() === legacyA.slice().sort().join() && (await person(legacyA[0])).person.stage === 'review', { cf, cfFire });
  await sim({ only: (r) => r.trigger === 'qualify_people', qualify: (g) => (g.email.indexOf('olda') === 0 ? { verdict: 'drop', score: 30, failed: ['uses_it'] } : { verdict: 'keep', score: 72 }) });
  const oa = await person(legacyA[0]);
  const ob = await person(legacyA[1]);
  check('who fails has their unsent emails cancelled and is not a fit', oa.person.stage === 'not_a_fit' && oa.emails.every((e) => e.status === 'cancelled'), oa.emails.map((e) => e.status));
  check('who passes stays in Review with a score', ob.person.stage === 'review' && ob.person.score === 72 && ob.emails[0].status === 'draft', ob.person.stage);

  /* --------------------------------------------- sender gate, suggestions */
  {
    const db = t.sql();
    db.prepare("INSERT INTO emails (id, person, outreach, kind, step, subject, body, status, due_at, written_by, edited, created, updated) VALUES ('gatetestemail01', ?, ?, 'answer', 0, '', 'Answer', 'scheduled', '2026-01-01 00:00:00.000Z', 'agent', 0, '2026-11-16 00:00:00.000Z', '2026-11-16 00:00:00.000Z')").run(oa.person.id, o.id);
    db.close();
  }
  for (let i = 0; i < 3; i++) await t.run('send_due');
  check('the sender never sends to someone not a fit', !(await mock.sent()).some((m) => m.to.indexOf('olda@old.example') >= 0));
  const plan = await agent('plans.save', {
    outreach: o.id,
    kind: 'plan',
    sections: ['goal', 'audience', 'method', 'messaging', 'risks', 'success'].map((k) => ({ key: k, body: 'x' })),
    suggestions: [
      { reason: 'OpenClaw users are not CraftBot users', action: { type: 'add_competitor', value: 'clawhub.example' } },
      { reason: 'Investors do not star repos', action: { type: 'exclusion', key: 'investors', value: true } },
      { reason: 'Keep only strong fits', action: { type: 'threshold', value: 70 } },
    ],
  });
  const sg = (await api.op('plans.get', { outreach: o.id, plan: plan.plan })).suggestions;
  check('plan suggestions in plain words', sg.map((x) => x.action_text).join(' | ') === 'Rule out the competitor clawhub.example | Exclude investors | Keep people scoring 70+', sg.map((x) => x.action_text));
  // A running outreach applies them at once (AUTOPILOT.md), each in the change log.
  check('a running outreach applies them at once, by your AI agent', sg.every((x) => x.status === 'applied' && x.decided_by === 'agent'), sg.map((x) => x.status + ' ' + x.decided_by));
  const tch = (await api.op('changes.list', { outreach: o.id, area: 'exclusions' })).changes;
  check('the change log: the three from the plan (and the competitor found while screening), by your AI agent, undoable', tch.length === 4 && tch.slice(0, 3).map((x) => x.summary).join(' | ') === 'Set the fit bar: keeps people scoring 70+ | Excluded investors | Ruled out the competitor clawhub.example' && tch.every((x) => x.by === 'agent' && x.can_undo), tch.map((x) => x.summary));
  const tg3 = (await api.op('targeting.get', { outreach: o.id })).targeting;
  check('applied: a competitor, an exclusion, the threshold', tg3.competitors.some((x) => x.value === 'clawhub.example') && tg3.threshold === 70, tg3);
  const badPlan = await agentCall('plans.save', { outreach: o.id, sections: ['goal', 'audience', 'method', 'messaging', 'risks', 'success'].map((k) => ({ key: k, body: 'x' })), suggestions: [{ reason: 'x', action: { type: 'threshold', value: 20 } }] });
  check('a threshold suggestion out of range: 400', badPlan.status === 400, badPlan.body);

  /* ------------------------------------------------------------ results */
  const res = await api.op('results.get', { outreach: c.id, range: 'all' });
  const sc = res.screen;
  check('results: screened, kept, dropped, keep rate', sc.screened === 12 && sc.kept === 10 && sc.dropped === 2 && sc.keep_rate === Math.round((10 * 1000) / 12) / 10, sc);
  check('results: dropped by failed check', sc.dropped_by.find((x) => x.key === 'reachable').count === 1 && sc.dropped_by.find((x) => x.key === 'uses_it').count === 1, sc.dropped_by);
  check('results: reply rate by band (contacted people)', sc.by_band.length === 4 && sc.by_band.find((x) => x.band === 'high').contacted >= 1, sc.by_band);
  check('results: a Qualified step in the funnel and Not a fit in outcomes', res.funnel[1].key === 'qualified' && res.funnel[1].count === 10 && res.outcomes.find((x) => x.key === 'not_a_fit').count === 2, res.funnel);
  const ro = await api.op('results.get', { outreach: o.id });
  check('results: code drops and your drops are their own reasons', ro.screen.dropped_by.some((x) => x.key === 'no_conflict') && ro.screen.dropped_by.some((x) => x.key === 'you'), ro.screen.dropped_by);
  const home = await api.op('app.home');
  check('Home: a Qualify column and step, Not a fit outcome', home.columns.some((x) => x.key === 'qualify') && typeof home.steps.qualify.kept === 'number' && home.outcomes.some((x) => x.key === 'not_a_fit'), home.steps.qualify);
  const feed = (await api.op('activity.list', { outreach: c.id, limit: 100 })).activity.map((a) => a.text);
  check('the feed: asked to check, kept with a score, ruled out', feed.some((x) => x === 'Asked your AI agent to check 10 people in Chains') && feed.some((x) => /^Your AI agent kept Dev \d+ \(Chain\d+\) \(score \d+\)$/.test(x)) && feed.some((x) => x.indexOf('Your AI agent ruled out Dev 3') === 0), feed.filter((x) => /check|kept|ruled/.test(x)).slice(0, 6));
  const pend = (await api.op('outreach.get', { outreach: o.id })).agent.pending;
  check('agent.pending: the screen at the Qualify station', pend.every((x) => x.trigger !== 'qualify_people' || x.station === 'qualify'), pend);
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('qualify');
