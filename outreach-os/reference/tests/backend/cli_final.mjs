/**
 * The CLI audit findings (final round, 2026-11-17), one check or more each:
 *   1 agent.cannot for every trigger; 2 a replaced request refused on every
 *   result op; 3 people the user gives in chat (--source added); 4 every
 *   invalid field of plans.save in one answer, the values in the recipe;
 *   5 a drop in short (--failed --reason); 6 agent.cannot on a group stops
 *   that group only; 7 attachments idempotent, your AI agent removes its
 *   own; 8 no invented claims (brief gaps flagged for the user); 9 compact
 *   answers (--full true for everything) and outreach.summary; 10
 *   replies.list --since; 11 user-added addresses pass email_ok; 12 a
 *   referral closes as referred; 13 a rewrite drops a step; 14 your AI agent
 *   undoes its own changes; 15 --paths as plain text, bad JSON named; 16
 *   --group by name; 17 a paused group cancels its find and takes nobody;
 *   18 answers without repeats; 19 labels and counts.
 *
 *   node reference/tests/backend/cli_final.mjs
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { boot, check, summary, openWindow, planned, PORT } from './harness.mjs';

const t = await boot({ name: 'cli_final' });
const { api, mock } = t;
const require = createRequire(import.meta.url);
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = (o) => simulate({ port: PORT, app: t.dir }, o || {});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const floor = () => wait(10700);
const ag = (op, params) => api.op(op, params, { as: 'agent' });
const agc = (op, params) => api.call(op, params, { as: 'agent' });
const sql = (q, ...args) => {
  const db = t.sql();
  try {
    return q.trim().toUpperCase().startsWith('SELECT') ? db.prepare(q).all(...args) : db.prepare(q).run(...args);
  } finally {
    db.close();
  }
};
/** Give a record a current ask of a trigger (request id) straight in the scratch database. */
const setAsk = (table, id, trigger, request) => {
  const cur = JSON.parse(sql('SELECT agent FROM ' + table + ' WHERE id = ?', id)[0].agent || '{}');
  cur[trigger] = { request: request, at: new Date().toISOString(), by: 'app', done_at: '', error: '', queued_at: '' };
  sql('UPDATE ' + table + ' SET agent = ? WHERE id = ?', JSON.stringify(cur), id);
};
const ok = (k) => ({ pass: true, reason: 'Passes ' + k, url: 'https://example.com/' + k });
const qualify = { score: 80, checks: { uses_it: ok('uses_it'), reachable: ok('reachable'), no_conflict: ok('no_conflict'), email_ok: ok('email_ok') } };
const replaced = (r, id) => r.status === 409 && r.body.code === 'replaced' && r.body.message === 'This ask was replaced by ' + id + ': end here.';

try {
  await api.op('setup.init', { timezone: 'UTC' });
  await openWindow(api, { review_before_send: true, followups: 2, agent: { prepare_auto: true, replies_auto: true } });

  /* ------------------------------------------------ 9. compact answers, the guide, outreach.summary */
  const g0 = await ag('app.guide', {});
  check('app.guide (agent): rules and an op index, no ops list', typeof g0.ops === 'object' && typeof g0.ops.people === 'string' && g0.groups === undefined && JSON.stringify(g0).length < 7000, Object.keys(g0));
  const g1 = await ag('app.guide', { full: true });
  check('app.guide --full true: every op with its params', Array.isArray(g1.groups) && g1.groups.some((g) => g.group === 'people'));
  const gp = await ag('app.guide', { topic: 'plan_outreach' });
  const recipe = JSON.stringify(gp.recipe);
  check('4: the plan recipe spells the criteria values and the action keys', /c_level/.test(recipe) && /new_office/.test(recipe) && /exclude_companies/.test(recipe) && /review_every_sends/.test(recipe) && /big_tech/.test(recipe), gp.recipe.length);
  check('8: the plan recipe says claims only from the goal and the website', /Claims only from the goal and the website/.test(recipe) && /never invent/.test(recipe));
  check('2: the guide tells to pass --request on every save', JSON.stringify(g0.rules).indexOf('--request <its id> on every save') >= 0 && /This ask was replaced by <id>: end here/.test(JSON.stringify(g0.rules)));
  check('app.batch is in the recipes', ['qualify_people', 'prepare_people', 'find_people', 'handle_replies', 'plan_outreach', 'review_results', 'redraft_email'].every((k) => /app\.batch/.test(JSON.stringify(require(join(t.dir, 'pb', 'pb_hooks', 'guide_outreach.js'))[k]))));
  const bad = await agc('app.guide', { topic: 'bogus' });
  check('19: an unknown topic lists every topic', bad.status === 404 && /outreach/.test(bad.body.message) && /plan_outreach/.test(bad.body.message) && /attachments/.test(bad.body.message), bad.body.message);

  const O = (await api.op('outreach.create', { goal: 'Fieldnote for logistics\nSite reports in two minutes.', lead_target: 5 })).outreach;
  const added = await ag('people.add', { outreach: O.id, source: 'added', people: [{ name: 'Aiko Tanaka', email: 'aiko@acme.example', company: 'Acme' }, { name: 'Bo Chen', email: 'bo@cargo.example', company: 'Cargo' }, { name: 'Cy Dos', email: 'cy@dos.example', company: 'Dos' }] });
  check('3: people the user gives in chat: --source added adds them (to be screened)', added.added === 3, added);
  const chat = await ag('people.add', { outreach: O.id, people: [{ name: 'Di Eve', email: 'di@eve.example' }] });
  check('3: without --source a find needs a fit check, and the reason says --source added', chat.added === 0 && /--source added/.test(chat.skipped[0].reason), chat.skipped);
  await planned(api, O.id);

  const og = await ag('outreach.get', { outreach: O.id });
  check('9: outreach.get (agent) is compact: no feed, track or other outreaches', og.outreach && og.outreach.id === O.id && og.feed === undefined && og.people === undefined && og.outreaches === undefined && og.steps !== undefined, Object.keys(og));
  const ogFull = await ag('outreach.get', { outreach: O.id, full: true });
  check('9: --full true answers everything', Array.isArray(ogFull.feed) && Array.isArray(ogFull.outreaches));
  const ogYou = await api.op('outreach.get', { outreach: O.id });
  check('9: the screens still get the whole answer', Array.isArray(ogYou.feed) && Array.isArray(ogYou.people));
  const sum1 = await ag('outreach.summary', { outreach: O.id });
  check('9: outreach.summary of one: state, figures, waits', sum1.outreach.id === O.id && typeof sum1.outreach.figures === 'object' && sum1.outreach.status === 'draft' && JSON.stringify(sum1).length < 1200, sum1);
  const sumAll = await ag('outreach.summary', {});
  check('9: outreach.summary of all', Array.isArray(sumAll.outreaches) && sumAll.total === 1, sumAll);

  /* ------------------------------------------------ 11. user-added addresses pass email_ok; 5. a drop in short */
  await api.op('outreach.start', { outreach: O.id });
  const aiko = sql("SELECT id FROM people WHERE email_norm = 'aiko@acme.example'")[0].id;
  const bo = sql("SELECT id FROM people WHERE email_norm = 'bo@cargo.example'")[0].id;
  const cy = sql("SELECT id FROM people WHERE email_norm = 'cy@dos.example'")[0].id;
  const fail = { pass: false, reason: 'No published address found', url: 'https://example.com/none' };
  const k1 = await ag('people.qualify', { person: aiko, verdict: 'keep', score: 80, checks: Object.assign({}, qualify.checks, { email_ok: fail }) });
  check('11: the user gave the address: email_ok passes, the keep goes through', k1.verdict === 'keep' && k1.failed.length === 0 && k1.stage === 'qualified', k1);
  const shortDrop = await ag('people.qualify', { person: bo, verdict: 'drop', failed: 'reachable', reason: 'Public figure swamped with inbound' });
  check('5: --verdict drop --failed --reason rules them out without a score or checks', shortDrop.verdict === 'drop' && shortDrop.stage === 'not_a_fit' && shortDrop.failed.join() === 'reachable', shortDrop);
  const dropBare = await agc('people.qualify', { person: cy, verdict: 'drop' });
  check('5: a drop with nothing says the short form in plain words', dropBare.status === 400 && /--failed/.test(dropBare.body.message) && /--reason/.test(dropBare.body.message), dropBare.body);

  /* ------------------------------------------------ 1. agent.cannot for every trigger */
  const c1 = await agc('agent.cannot', { trigger: 'qualify_people', record: cy, reason: 'Site down all day' });
  check('1: agent.cannot qualify_people (the person: not a fit)', c1.status === 200 && c1.body.dropped === 1, c1.body);
  const c2 = await agc('agent.cannot', { trigger: 'review_results', record: O.id, reason: 'No figures yet' });
  check('1: agent.cannot review_results (the outreach)', c2.status === 200, c2.body);
  const c3 = await agc('agent.cannot', { trigger: 'plan_outreach', record: O.id, reason: 'Website unreachable' });
  check('1: agent.cannot plan_outreach (the outreach)', c3.status === 200, c3.body);

  /* ------------------------------------------------ 2. a replaced request is refused on every result op */
  await floor();
  await t.run('agent');
  const prep = JSON.parse(sql('SELECT agent FROM outreaches WHERE id = ?', O.id)[0].agent).prepare_people;
  check('2: preparing was asked (a request id on the outreach and the person)', !!(prep && prep.request), prep);
  await floor();
  const retry = await api.op('agent.retry', { trigger: 'prepare_people', record: O.id });
  const r2 = retry.agent.request;
  check('2: a person asks again: a new request', !!r2 && r2 !== prep.request, retry);
  const facts = [{ text: 'Acme opened a site.', url: 'https://acme.example/a' }, { text: 'Aiko spoke at a meetup.', url: 'https://acme.example/b' }, { text: 'Acme is hiring.', url: 'https://acme.example/c' }];
  const stale = await agc('people.research-save', { person: aiko, request: prep.request, summary: 'Runs ops.', facts: facts, hook: 'New site.' });
  check('2: the old request is refused in plain words: "This ask was replaced by <id>: end here."', replaced(stale, r2), stale.body);
  const fresh = await agc('people.research-save', { person: aiko, request: r2, summary: 'Runs ops.', facts: facts, hook: 'New site.' });
  check('2: the current request saves', fresh.status === 200, fresh.body);
  const dStale = await agc('emails.draft-save', { person: aiko, request: prep.request, emails: [{ step: 0, subject: 's', body: 'b' }, { step: 1, body: 'b' }, { step: 2, body: 'b' }] });
  check('2: draft-save with the old request: refused', replaced(dStale, r2), dStale.body);
  const steps = [{ step: 0, subject: 'Site reports at Acme', body: 'Hi Aiko, Acme opened a site. A short call?' }, { step: 1, body: 'One more thought.' }, { step: 2, body: 'Last note.' }];
  const dOk = await agc('emails.draft-save', { person: aiko, request: r2, emails: steps });
  check('2: draft-save with the current request: saved', dOk.status === 200 && dOk.body.stage === 'review', dOk.body);
  // Every other result op, on a record given a current ask in the scratch database.
  setAsk('outreaches', O.id, 'plan_outreach', 'planNOW');
  const keys = ['goal', 'audience', 'method', 'messaging', 'risks', 'success'];
  const pStale = await agc('plans.save', { outreach: O.id, request: 'planOLD', kind: 'plan', sections: keys.map((k) => ({ key: k, body: 'x' })) });
  check('2: plans.save with a replaced request', replaced(pStale, 'planNOW'), pStale.body);
  const bStale = await agc('brief.update', { outreach: O.id, request: 'planOLD', sample_email: 'Hi {first_name}' });
  check('2: brief.update with a replaced request', replaced(bStale, 'planNOW'), bStale.body);
  setAsk('outreaches', O.id, 'find_people', 'findNOW');
  const fdStale = await agc('people.find-done', { outreach: O.id, request: 'findOLD', found: 0 });
  check('2: people.find-done with a replaced request', replaced(fdStale, 'findNOW'), fdStale.body);
  const paStale = await agc('people.add', { outreach: O.id, request: 'findOLD', people: [{ name: 'X Y', email: 'x@y.example', qualify: qualify }] });
  check('2: people.add (found) with a replaced request', replaced(paStale, 'findNOW'), paStale.body);
  const cnStale = await agc('agent.cannot', { trigger: 'find_people', record: O.id, request: 'findOLD', reason: 'x' });
  check('2: agent.cannot with a replaced request', replaced(cnStale, 'findNOW'), cnStale.body);
  setAsk('people', cy, 'qualify_people', 'qualNOW');
  const qStale = await agc('people.qualify', { person: cy, request: 'qualOLD', verdict: 'drop', failed: 'uses_it', reason: 'x' });
  check('2: people.qualify with a replaced request', replaced(qStale, 'qualNOW'), qStale.body);
  sql('UPDATE outreaches SET agent = ? WHERE id = ?', '{}', O.id);

  /* ------------------------------------------------ 13. a rewrite drops a step */
  const rm = await ag('emails.draft-save', { person: aiko, emails: [{ step: 2, remove: true }] });
  const aikoMail = sql("SELECT step, status FROM emails WHERE person = ? AND kind = 'step' ORDER BY step", aiko);
  check('13: {"step":2,"remove":true} cancels the unsent step 2 (step 1 stays)', !rm.emails.some((e) => e.step === 2) && aikoMail.find((e) => e.step === 2).status === 'cancelled' && aikoMail.find((e) => e.step === 1).status !== 'cancelled', aikoMail);
  const rm0 = await agc('emails.draft-save', { person: aiko, emails: [{ step: 0, remove: true }] });
  check('13: the first email cannot be removed', rm0.status === 400 && /first email cannot be removed/.test(rm0.body.message), rm0.body);
  const redraftRecipe = JSON.stringify(require(join(t.dir, 'pb', 'pb_hooks', 'guide_outreach.js')).redraft_email);
  check('13: the redraft recipe: the instruction wins over the brief', /instruction wins/.test(redraftRecipe));

  /* ------------------------------------------------ 9, 18. people.get and replies answers compact */
  const pg = await ag('people.get', { person: aiko });
  check('9/18: people.get (agent): no brief copy, no feed; the emails with their bodies', pg.history === undefined && typeof pg.brief === 'string' && pg.emails.some((e) => e.body) && JSON.stringify(pg).length < 2500, Object.keys(pg));
  const pgFull = await ag('people.get', { person: aiko, full: true });
  check('9: people.get --full true has the brief and the feed', typeof pgFull.brief === 'object' && Array.isArray(pgFull.history));

  /* ------------------------------------------------ 4. every invalid field in one answer */
  const badPlan = await agc('plans.save', {
    outreach: O.id,
    kind: 'plan',
    sections: keys.map((k) => ({ key: k, body: 'x' })),
    groups: [{ name: 'G1', criteria: { seniority: ['boss'], signals: ['rich'], colour: ['red'] } }],
    suggestions: [{ reason: 'x', action: { type: 'setting', key: 'nope', value: 1 } }],
  });
  const errs = (badPlan.body.data || {}).errors || [];
  check('4: one 400 names every field to fix (seniority, signals, an unknown key, the action)', badPlan.status === 400 && errs.length >= 4 && errs.some((m) => /seniority/.test(m)) && errs.some((m) => /signals/.test(m)) && errs.some((m) => /colour/.test(m)) && errs.some((m) => /action\.key/.test(m)), errs);

  /* ------------------------------------------------ 8. claims never invented: gaps go to the user */
  const R = (await api.op('outreach.create', { goal: 'Second outreach with no offer stated', audience: 'Ops leads' })).outreach;
  await ag('plans.save', { outreach: R.id, kind: 'plan', sections: keys.map((k) => ({ key: k, body: 'x' })), brief: { sample_subject: 'For {company}', sample_email: 'Hi {first_name}, {hook}' } });
  await api.op('outreach.start', { outreach: R.id });
  const att = (await api.op('app.home', {})).attention.find((x) => x.kind === 'brief_gap' && x.outreach === R.id);
  check('8: a plan with no offer or proof points: the user is asked to add them (never invented)', !!att && att.fields.join() === 'offer,proof_points,call_to_action' && /^Add the offer, proof points and the call to action to the Brief of /.test(att.text), att);
  const sumR = await ag('outreach.summary', { outreach: R.id });
  check('8: outreach.summary says it too', sumR.outreach.waits_for_you.some((w) => /^Brief: add /.test(w)), sumR.outreach.waits_for_you);

  /* ------------------------------------------------ 6. agent.cannot on a group stops that group only */
  const ga = (await api.op('groups.create', { outreach: R.id, name: 'Fleet managers', criteria: { roles: ['Fleet Manager'] } })).group;
  const gb = (await api.op('groups.create', { outreach: R.id, name: 'Depot leads', criteria: { roles: ['Depot Lead'] } })).group;
  setAsk('groups', ga.id, 'find_people', 'gaFind');
  await ag('agent.cannot', { trigger: 'find_people', record: ga.id, reason: 'No published addresses for fleet managers' });
  const r6 = await ag('outreach.summary', { outreach: R.id });
  check('6: one group stopped: the outreach is not out of people (the other group and the audience go on)', r6.outreach.state !== 'Out of people to find', r6.outreach.state);
  setAsk('groups', gb.id, 'find_people', 'gbFind');
  await ag('agent.cannot', { trigger: 'find_people', record: gb.id, reason: 'Nobody publishes an address' });
  setAsk('outreaches', R.id, 'find_people', 'rFind');
  await ag('agent.cannot', { trigger: 'find_people', record: R.id, reason: 'Nobody publishes an address' });
  const r6b = (await api.op('outreach.get', { outreach: R.id, brief: true })).outreach.autopilot;
  check('6: everything stopped: out of people to find, the reason kept', r6b.state === 'exhausted' && r6b.note === 'Nobody publishes an address', r6b);
  await floor();
  const kl = await api.op('outreach.keep-looking', { outreach: R.id });
  const gaAgent = JSON.parse(sql('SELECT agent FROM groups WHERE id = ?', ga.id)[0].agent).find_people;
  check('6: Keep looking searches the stopped groups again', kl.autopilot.state !== 'exhausted' && !gaAgent.error, [kl.autopilot.state, gaAgent]);

  /* ------------------------------------------------ 16, 17. groups by name; a paused group */
  const byName = await ag('people.add', { outreach: R.id, group: 'depot leads', source: 'added', people: [{ name: 'Ed Fox', email: 'ed@fox.example' }] });
  check('16: --group takes the exact name (any case)', byName.added === 1 && sql('SELECT "group" AS g FROM people WHERE email_norm = ?', 'ed@fox.example')[0].g === gb.id, byName);
  const noName = await agc('people.add', { outreach: R.id, group: 'Depot', source: 'added', people: [{ name: 'Fi Gu', email: 'fi@gu.example' }] });
  check('16: an unknown group name: 404 with the close matches', noName.status === 404 && noName.body.data.matches.some((m) => m.id === gb.id), noName.body);
  setAsk('groups', gb.id, 'find_people', 'gbFind2');
  await api.op('groups.pause', { group: gb.id });
  const gbFind = JSON.parse(sql('SELECT agent FROM groups WHERE id = ?', gb.id)[0].agent).find_people;
  check('17: pausing a group cancels its find', gbFind.cancelled === 'paused' && gbFind.done_at !== '', gbFind);
  const intoPaused = await agc('people.add', { outreach: R.id, group: gb.id, people: [{ name: 'Gi Ho', email: 'gi@ho.example', qualify: qualify }] });
  check('17: people.add into a paused group is refused in plain words', intoPaused.status === 409 && /is paused: nobody is added to it/.test(intoPaused.body.message), intoPaused.body);

  /* ------------------------------------------------ 14. your AI agent undoes its own changes */
  const ch = (await api.op('changes.list', { outreach: R.id })).changes;
  const mine = ch.find((c) => c.by === 'agent' && c.can_undo);
  const u1 = await agc('changes.undo', { change: mine.id });
  check('14: your AI agent undoes its own change', u1.status === 200 && u1.body.change.undone_at !== '', u1.body);
  // A change the user made (a suggestion they applied), straight in the scratch database.
  sql("INSERT INTO changes (id, outreach, at, by, area, kind, ref, summary, before, after, source, undone_at, created, updated) VALUES ('youchange000001', ?, '2026-11-17 00:00:00.000Z', 'you', 'settings', 'settings', '', 'Set followups', ?, ?, 'suggestion', '', '2026-11-17 00:00:00.000Z', '2026-11-17 00:00:00.000Z')", R.id, JSON.stringify({ followups: null }), JSON.stringify({ followups: 1 }));
  const u2 = await agc('changes.undo', { change: 'youchange000001' });
  check('14: a change the user made is theirs to undo', u2.status === 403 && /The user made this change/.test(u2.body.message), u2.body);

  /* ------------------------------------------------ 7, 15. attachments: once, plain paths, your own to remove */
  const dir = join(tmpdir(), 'oo_cli_final');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const pdf = join(dir, 'one pager.pdf');
  writeFileSync(pdf, Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(3000, 65), Buffer.from('\n%%EOF\n')]));
  const a1 = await ag('attachments.add', { outreach: O.id, paths: pdf });
  check('15: --paths takes one plain path', a1.added.length === 1 && a1.attachments[0].added_by === 'agent', a1);
  const a2 = await ag('attachments.add', { outreach: O.id, paths: [pdf] });
  check('7: the same file again is skipped, named', a2.added.length === 0 && a2.skipped.length === 1 && /^Already attached as one pager\.pdf/.test(a2.skipped[0].reason) && a2.attachments.length === 1, a2);
  const winJson = '["' + pdf.replace(/\//g, '\\') + '"]';
  const a3 = await agc('attachments.add', { outreach: O.id, paths: winJson });
  check('15: a Windows path in JSON with single backslashes: the error names the JSON and the fix', a3.status === 400 && /not valid JSON/.test(a3.body.message) && /backslash is written twice/.test(a3.body.message), a3.body);
  const userPdf = (await api.op('attachments.list', { outreach: O.id })).attachments[0];
  sql("UPDATE attachments SET added_by = 'you' WHERE id = ?", userPdf.id);
  const rmUser = await agc('attachments.remove', { attachment: userPdf.id, confirm: true });
  check('7: a file the user attached is theirs to remove', rmUser.status === 403 && /attached by the user/.test(rmUser.body.message), rmUser.body);
  sql("UPDATE attachments SET added_by = 'agent' WHERE id = ?", userPdf.id);
  const rmOwn = await agc('attachments.remove', { attachment: userPdf.id, confirm: true });
  check('7: your AI agent removes a file it attached', rmOwn.status === 200 && rmOwn.body.removed === userPdf.id, rmOwn.body);
  check('19: 0 bytes reads 0 KB', require(join(t.dir, 'pb', 'pb_hooks', 'lib_attachments.js')).sizeText(0) === '0 KB');

  /* ------------------------------------------------ 12, 10, 18. replies: referral closes, --since, compact */
  await api.op('emails.approve', { person: aiko });
  const s1 = await t.run('send_due');
  check('a first email went out', s1.result && !!s1.result.sent, s1.result);
  const first = (await mock.sent()).slice(-1)[0];
  // A message outside the thread first: the sweep counts it in new and human too.
  await mock.inbox({ off_thread: true, from: 'aiko@acme.example', from_name: 'Aiko Tanaka', kind: 'human', body: 'Also: Kim is back Monday.', hours_ago: -0.05 });
  const sw = await t.run('sweep', { off_thread: true });
  check('19: mail.sweep counts what it found off the thread in new and human too', sw.result.off_thread && sw.result.off_thread.found === 1 && sw.result.new === 1 && sw.result.human === 1, sw.result);
  await mock.inbox({ thread_id: first.threadId, from: 'aiko@acme.example', from_name: 'Aiko Tanaka', kind: 'human', body: 'Not me: ask Kim Lee, kim@acme.example. #label=referral', hours_ago: -0.1 });
  await t.run('sweep');
  const reply = sql("SELECT id FROM replies WHERE person = ? AND kind = 'human' AND body LIKE '%Kim Lee%'", aiko)[0].id;
  // The other one, as if it came 10 days ago (for --since).
  sql("UPDATE replies SET received_at = ? WHERE person = ? AND kind = 'human' AND id != ?", new Date(Date.now() - 10 * 86400000).toISOString().replace('T', ' '), aiko, reply);
  setAsk('replies', reply, 'handle_replies', 'repNOW');
  const lStale = await agc('replies.label', { reply: reply, request: 'repOLD', label: 'referral', summary: 'Points to Kim' });
  check('2: replies.label with a replaced request', replaced(lStale, 'repNOW'), lStale.body);
  const lab = await ag('replies.label', { reply: reply, request: 'repNOW', label: 'referral', summary: 'Points to Kim Lee', answer_body: 'Thanks Aiko, I will write to Kim.' });
  const aikoNow = (await api.op('people.get', { person: aiko })).person;
  check('12: a referral closes the person as referred (not interested), the answer waits in Review', lab.stage === 'referred' && aikoNow.stage === 'referred' && aikoNow.milestones.won_at === '' && lab.answer && lab.answer.status === 'draft', [lab, aikoNow.milestones]);
  const res = await api.op('results.get', { outreach: O.id, range: 'all' });
  check('12: results count them as referred, not interested', res.figures.interested === 0 && res.outcomes.some((x) => x.key === 'referred' && x.count === 1), [res.figures.interested, res.outcomes]);
  const rg = await ag('replies.get', { reply: reply });
  check('18: replies.get (agent): the body once, the thread before it, no screen', rg.reply.body.indexOf('Kim Lee') >= 0 && rg.thread.every((m) => m.body === undefined || m.body.indexOf('Kim Lee') < 0) && rg.person.qualify === undefined && JSON.stringify(rg).indexOf('"checks"') < 0, rg);
  const rl7 = await ag('replies.list', { since: '7d' });
  const rlAll = await ag('replies.list', {});
  check('10: replies.list --since 7d leaves out the reply of 10 days ago', rlAll.total === 2 && rl7.total === 1 && rl7.since !== '', [rlAll.total, rl7.total]);
  const rlBad = await agc('replies.list', { since: 'last week' });
  check('10: a since it cannot read: 400 in plain words', rlBad.status === 400 && /7d, 24h/.test(rlBad.body.message), rlBad.body);
  const rlRow = rl7.replies[0];
  check('9: replies.list rows are one line each', rlRow.snippet === undefined && rlRow.thread_id === undefined && typeof rlRow.person === 'string', rlRow);

  /* ------------------------------------------------ 18. results, export, targeting */
  const rc = await ag('results.get', { outreach: O.id });
  check('18: results.get (agent): no daily series, heatmap or flows', rc.daily === undefined && rc.heatmap === undefined && rc.flow === undefined && rc.figures !== undefined, Object.keys(rc));
  const ex = await ag('results.export', { outreach: O.id, kind: 'people' });
  check('18: results.export (agent): the path, not the CSV text', ex.csv === undefined && typeof ex.path === 'string', Object.keys(ex));
  const tg = await ag('targeting.get', { outreach: O.id });
  check('18: targeting.get (agent): the default large company list once, in words', typeof tg.targeting.large_companies === 'string' && tg.targeting.large_default === undefined, tg.targeting);

  /* ------------------------------------------------ 19. labels */
  const trig = JSON.parse(readFileSync(join(t.dir, 'triggers.json'), 'utf8')).triggers;
  check('19: the redraft param says the person (its id)', trig.redraft_email.params.person_id.description === 'The person (its id)' && trig.handle_replies.params.reply_ids.description.indexOf('replies') >= 0, trig.redraft_email.params);
  check('2: every instruction says to pass --request', Object.values(trig).every((x) => x.instruction.indexOf('pass --request <this request id> on every save') >= 0 && x.instruction.length < 1000));
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('cli_final');
