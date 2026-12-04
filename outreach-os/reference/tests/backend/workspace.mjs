/**
 * The outreach workspace (OUTREACH_PAGE.md, backend): every new op on an
 * empty database first, then target groups, the brief, this outreach's
 * settings overrides (the sender and the preparer honour them), plans and
 * suggestions, the two new asks, results and the CSV export.
 *
 *   node reference/tests/backend/workspace.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { boot, check, summary, openWindow, DAY, PORT, planned } from './harness.mjs';

const t = await boot({ name: 'workspace' });
const { api, mock } = t;
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = (o) => simulate({ port: PORT, app: t.dir }, o || {});
const agent = (name, params) => api.op(name, params, { as: 'agent' });
const fires = async (name) => (await mock.fires()).filter((f) => (f.name || f.trigger) === name);
const DASH = /[\u2013\u2014]/;
/** The params of the platform's request for a fire (the mock records only the request id). */
const paramsOf = (requestId) => {
  const db = t.sql();
  const r = db.prepare('SELECT params FROM agent_requests WHERE id = ?').get(requestId);
  db.close();
  return r ? JSON.parse(r.params || '{}') : null;
};
const fired = async (name, pred) => (await fires(name)).some((f) => pred(paramsOf(f.request_id) || {}));
const plain = (b) => !!b && typeof b.message === 'string' && b.message.length > 0 && !/[a-z]+\.[a-z-]+ --/.test(b.message) && !DASH.test(b.message);
const cooldown = () => new Promise((r) => setTimeout(r, 10500));
let offset = 0;
const advance = async (ms) => {
  offset += ms;
  await t.clock(offset);
};

const SECTIONS = [
  { key: 'goal', title: 'Goal', body: 'Book calls with logistics CTOs.', items: ['20 minute call'] },
  { key: 'audience', title: 'Audience', body: 'CTOs and heads of operations.' },
  { key: 'method', title: 'Method', body: 'Email, three steps, four days apart.' },
  { key: 'messaging', title: 'Messaging', body: 'Lead with audit time saved.' },
  { key: 'risks', title: 'Risks', body: 'Deliverability on new domains; lawful basis in the EU.' },
  { key: 'success', title: 'Success measures', body: 'Reply rate 8 percent, 5 meetings.' },
];

try {
  /* ------------------------------------------------------- empty database */
  console.log('workspace: empty database');
  await api.op('setup.init', { timezone: 'UTC' });
  const o = (await api.op('outreach.create', { goal: 'Logistics CTOs\nWe help logistics teams write site reports in two minutes.' })).outreach;
  const gl = await api.op('groups.list', { outreach: o.id });
  check('groups.list empty: no groups, Ungrouped all zero', gl.groups.length === 0 && gl.ungrouped.people === 0 && gl.ungrouped.reply_rate === 0, gl);
  const bg = await api.op('brief.get', { outreach: o.id });
  check('brief.get defaults: language auto, length short, empty lists, the goal', bg.brief.language === 'auto' && bg.brief.length === 'short' && bg.brief.proof_points.length === 0 && bg.brief.goal.indexOf('Logistics CTOs') === 0 && bg.brief.words.first === 120, bg.brief);
  const sg = await api.op('outreach.settings-get', { outreach: o.id });
  check('settings-get: nine rows (review every N emails too), none changed, global values shown', sg.rows.length === 9 && sg.rows.some((r) => r.key === 'review_every_sends' && r.value === 20) && sg.rows.every((r) => r.overridden === false) && sg.rows.find((r) => r.key === 'daily_share').value === 25, sg.rows);
  const pl = await api.op('plans.list', { outreach: o.id });
  check('plans.list empty, results not ready (0 of 10)', pl.plans.length === 0 && pl.results_ready.ready === false && pl.results_ready.sent === 0 && pl.open_suggestions === 0, pl);
  const pg = await api.op('plans.get', { outreach: o.id });
  check('plans.get with no plan: null', pg.plan === null && pg.suggestions.length === 0, pg);
  const sl = await api.op('suggestions.list', { outreach: o.id });
  check('suggestions.list empty with zero counts', sl.suggestions.length === 0 && sl.counts.open === 0, sl);
  const rg = await api.op('results.get', { outreach: o.id });
  check('results.get empty: empty, next action add, every series present', rg.empty === true && rg.next_action.kind === 'add' && rg.daily.length === 30 && rg.funnel.length === 8 && rg.by_step.length === 0 && rg.heatmap.cells.length === 0 && rg.outcomes.length === 9 && rg.figures.median_first_reply_hours === null, rg);
  for (const r of ['14', '90', 'all']) {
    const x = await api.op('results.get', { outreach: o.id, range: r });
    check('results.get range ' + r + ' draws its days', r === 'all' ? x.daily.length >= 1 : x.daily.length === Number(r), x.daily.length);
  }
  const ex0 = await api.op('results.export', { outreach: o.id, kind: 'people' });
  check('results.export on an empty outreach: header only, file written', ex0.rows === 0 && existsSync(ex0.path) && ex0.csv.charCodeAt(0) === 0xfeff && ex0.csv.indexOf('Name,Email,Company') === 1, ex0);
  const ex0e = await api.op('results.export', { outreach: o.id, kind: 'emails' });
  check('emails export on an empty outreach: header only', ex0e.rows === 0 && ex0e.filename.indexOf('_emails_') > 0, ex0e.filename);
  const el = await api.op('emails.list', { outreach: o.id, by: 'person' });
  check('emails.list by person on an empty outreach', el.people.length === 0 && el.counts.review === 0 && el.counts.all === 0, el);
  const rr = await api.call('results.request', { outreach: o.id });
  check('results.request before 10 sends: 409 in plain words', rr.status === 409 && rr.body.code === 'too_early' && /10 emails/.test(rr.body.message) && plain(rr.body), rr.body);
  const pr = await api.call('plans.request', { outreach: o.id });
  check('plans.request fires plan_outreach with the outreach id', pr.status === 200 && pr.body.agent && pr.body.agent.pending === true && (await fired('plan_outreach', (x) => x.outreach_id === o.id)), pr.body);
  const prAgain = await api.call('plans.request', { outreach: o.id });
  check('plans.request again within 10 s: 409 just asked', prAgain.status === 409 && prAgain.body.code === 'just_asked' && plain(prAgain.body), prAgain.body);
  const prDenied = await api.call('plans.request', { outreach: o.id }, { as: 'agent' });
  check('plans.request is for people', prDenied.status === 403, prDenied.body);
  const home0 = await api.op('outreach.get', { outreach: o.id });
  check('the plan ask shows on the outreach and in agent.pending (station plan)', !!home0.outreach.agent.plan_outreach && home0.agent.pending.some((x) => x.trigger === 'plan_outreach' && x.station === 'plan'), home0.agent.pending);

  /* -------------------------------------------------------- target groups */
  console.log('workspace: target groups');
  const bad = await api.call('groups.create', { outreach: o.id, name: 'X', criteria: { titles: ['CTO'] } });
  check('an unknown criteria key: 400 naming the allowed keys', bad.status === 400 && plain(bad.body) && /roles/.test(bad.body.message), bad.body);
  const badSen = await api.call('groups.create', { outreach: o.id, name: 'X', criteria: { seniority: ['boss'] } });
  check('seniority outside its list: 400 listing it', badSen.status === 400 && /owner, c_level, vp/.test(badSen.body.message), badSen.body);
  const badSize = await api.call('groups.create', { outreach: o.id, name: 'X', criteria: { company_size: { min: 500, max: 50 } } });
  check('company size min above max: 400', badSize.status === 400 && plain(badSize.body), badSize.body);
  const g1 = (await api.op('groups.create', { outreach: o.id, name: 'CTOs', criteria: { roles: ['CTO', 'VP Engineering'], seniority: ['vp', 'c_level'], company_size: { min: 200, max: 2000 }, locations: ['Germany'], signals: ['hiring'], lawful_basis: [{ market: 'EU', note: 'Legitimate interest' }] }, angle: 'Audit time saved per site', target: 30 })).group;
  check('group created: criteria kept in order, a color, created by you, active', g1.criteria.roles.length === 2 && g1.criteria.seniority.join(',') === 'c_level,vp' && g1.criteria.company_size.max === 2000 && g1.color !== '' && g1.created_by === 'you' && g1.status === 'active', g1);
  const dup = await api.call('groups.create', { outreach: o.id, name: 'ctos' });
  check('the same name twice (any case): 409', dup.status === 409 && plain(dup.body), dup.body);
  const g2 = (await api.op('groups.create', { outreach: o.id, name: 'Operations heads', criteria: { roles: ['Head of Operations'] } })).group;
  check('the second group gets the next color', g2.color !== g1.color, [g1.color, g2.color]);
  const g1u = (await api.op('groups.update', { group: g1.id, angle: 'Hours saved on audits', target: 40 })).group;
  check('groups.update changes the angle and the target', g1u.angle === 'Hours saved on audits' && g1u.target === 40 && g1u.criteria.roles.length === 2, g1u);
  const g3 = (await api.op('groups.duplicate', { group: g1.id })).group;
  check('duplicate: criteria and angle under "(copy)", no people', g3.name === 'CTOs (copy)' && g3.criteria.roles.length === 2 && g3.angle === g1u.angle && g3.figures.people === 0, g3);
  const add = await api.op('people.add', { outreach: o.id, group: g1.id, text: 'Aiko Tanaka <aiko@kestrel.example>\nBo Chen <bo@cargo.example>' });
  await api.op('people.add', { outreach: o.id, group: g2.id, text: 'Cara Diaz <cara@ops.example>' });
  const add3 = await api.op('people.add', { outreach: o.id, text: 'Dan Eze <dan@haul.example>' });
  const gl1 = await api.op('groups.list', { outreach: o.id });
  check('figures per group and for Ungrouped', gl1.groups.find((g) => g.id === g1.id).figures.people === 2 && gl1.groups.find((g) => g.id === g2.id).figures.people === 1 && gl1.ungrouped.people === 1, gl1.groups.map((g) => g.figures));
  const lg = await api.op('people.list', { outreach: o.id, group: g1.id });
  check('people.list --group filters; rows carry the group', lg.total === 2 && lg.people.every((p) => p.group === g1.id), lg.people.map((p) => p.group));
  check('people.list --group ungrouped', (await api.op('people.list', { outreach: o.id, group: 'ungrouped' })).total === 1);
  const ls = await api.op('people.list', { outreach: o.id, sort: 'name' });
  check('people.list --sort name', ls.people.map((p) => p.name).join(',') === 'Aiko Tanaka,Bo Chen,Cara Diaz,Dan Eze', ls.people.map((p) => p.name));
  const mv = await api.op('people.set-group', { people: [add3.people[0]], group: g2.id });
  check('set-group moves one person (JSON list)', mv.moved === 1 && mv.group === g2.id, mv);
  const mv0 = await api.op('people.set-group', { people: add3.people[0], group: 'ungrouped' });
  check('set-group to ungrouped (comma form)', mv0.moved === 1 && (await api.op('groups.list', { outreach: o.id })).ungrouped.people === 1, mv0);
  const delFull = await api.call('groups.delete', { group: g1.id });
  check('deleting a group with people: 409 in plain words', delFull.status === 409 && delFull.body.code === 'not_empty' && plain(delFull.body), delFull.body);
  check('deleting an empty group works', (await api.call('groups.delete', { group: g3.id })).status === 200);
  check('groups.delete is for people', (await api.call('groups.delete', { group: g2.id }, { as: 'agent' })).status === 403);
  const pg1 = await api.op('people.get', { person: add.people[0] });
  check('people.get hands your AI agent the brief and the group (angle, criteria in words)', pg1.group && pg1.group.angle === 'Hours saved on audits' && pg1.group.criteria.some((l) => l.indexOf('Roles or titles: CTO') === 0) && pg1.brief.length === 'short' && pg1.brief.words.first === 120, { group: pg1.group, brief: pg1.brief });
  const other = (await api.op('outreach.create', { goal: 'Other outreach' })).outreach;
  await planned(api, other.id);
  const elsewhere = (await api.op('groups.create', { outreach: other.id, name: 'Elsewhere' })).group;
  const cross = await api.call('people.set-group', { people: add.people[0], group: elsewhere.id });
  check("another outreach's group is refused", cross.status === 400 && plain(cross.body), cross.body);
  const feed = (await api.op('activity.list', { outreach: o.id })).activity.map((a) => a.text);
  check('the feed says what happened to groups', feed.some((x) => x === 'Added the group CTOs to ' + o.name) && feed.some((x) => x.indexOf('Moved 1 person to Operations heads') === 0) && feed.some((x) => x === 'Deleted the group CTOs (copy)'), feed.slice(0, 8));

  /* --------------------------------------- pause a group, find for a group */
  console.log('workspace: pause a group, find for a group');
  // A find waits for the plan (bug hunt B5): this outreach has one before its first find (the plan section below adds versions 2 and up).
  await planned(api, o.id);
  await api.op('groups.pause', { group: g1.id });
  check('pausing twice: 409', (await api.call('groups.pause', { group: g1.id })).status === 409);
  const fPaused = await api.call('people.find', { group: g1.id });
  check('find for a paused group: 409 in plain words', fPaused.status === 409 && plain(fPaused.body), fPaused.body);
  const fg = await api.op('people.find', { group: g2.id, count: 4 });
  check('find for a group starts the draft; the ask lives on the group', fg.started === true && fg.group === g2.id && fg.agent && fg.agent.pending === true, fg);
  check('find_people fired with outreach_id, group_id and count', await fired('find_people', (x) => x.group_id === g2.id && x.outreach_id === o.id && x.count === 4), await mock.fires());
  check('the screen (qualify_people) left out the paused group', await fired('qualify_people', (x) => x.outreach_id === o.id && !x.person_ids.split(',').some((id) => add.people.includes(id))), await mock.fires());
  const gg = await api.op('groups.get', { group: g2.id });
  check('groups.get: the find ask and the criteria in words', gg.group.agent.find_people.pending === true && gg.group.criteria_text[0] === 'Roles or titles: Head of Operations', gg.group);
  const pend = (await api.op('outreach.get', { outreach: o.id })).agent.pending;
  check('agent.pending lists the group find with its group (station added)', pend.some((x) => x.trigger === 'find_people' && x.group === g2.id && x.station === 'added'), pend);
  const doneFind = await sim({ only: (r) => r.trigger === 'find_people' });
  check('your AI agent finds people into the group', doneFind.length === 1 && doneFind[0].ok, doneFind);
  const gg2 = await api.op('groups.get', { group: g2.id });
  const fe2 = gg2.group.agent.find_people;
  check('found people sit in the group; the ask landed (the autopilot may ask for more toward the lead target)', gg2.group.figures.people === 5 && (fe2.done_at !== '' || fe2.by === 'app'), [gg2.group.figures, fe2]);
  const cannot = await api.call('agent.cannot', { trigger: 'find_people', record: g2.id, reason: 'No public team pages' }, { as: 'agent' });
  check('agent.cannot takes a group id for find_people', cannot.status === 200 && (await api.op('groups.get', { group: g2.id })).group.agent.find_people.error === 'No public team pages', cannot.body);
  await api.op('groups.resume', { group: g1.id });
  check('resume: active again', (await api.op('groups.get', { group: g1.id })).group.status === 'active');

  /* -------------------------------------------------------------- brief */
  console.log('workspace: brief');
  const bt = await api.call('brief.update', { outreach: o.id, tone: 'loud' });
  check('a tone outside the list: 400', bt.status === 400 && plain(bt.body), bt.body);
  const bl = await api.call('brief.update', { outreach: o.id, never_say: Array.from({ length: 21 }, (_, i) => 'word ' + i) });
  check('too many never_say items: 400', bl.status === 400 && plain(bl.body), bl.body);
  const bu = await api.op('brief.update', { outreach: o.id, offer: 'Reports in two minutes', proof_points: ['Kestrel uses it', 'Kestrel uses it', 'Two minutes a report'], tone: 'direct', length: 'medium', must_mention: ['Works offline'], sender_name: 'Maya at Fieldnote', signature: 'Maya\nFieldnote' });
  check('brief.update keeps the fields, drops a repeated item, medium words', bu.brief.offer === 'Reports in two minutes' && bu.brief.proof_points.length === 2 && bu.brief.tone === 'direct' && bu.brief.words.first === 180 && bu.brief.sender_name === 'Maya at Fieldnote' && bu.brief.updated_at !== '' && bu.brief.filled >= 4, bu.brief);
  const pg2 = await api.op('people.get', { person: add.people[0] });
  check('people.get carries the brief (set fields only)', pg2.brief.offer === 'Reports in two minutes' && pg2.brief.tone === 'direct' && pg2.brief.words.first === 180 && pg2.brief.sender_name === undefined, pg2.brief);
  check('the feed: Changed the brief', (await api.op('activity.list', { outreach: o.id })).activity.some((a) => a.verb === 'brief_changed' && a.text.indexOf('Changed the brief of ' + o.name) === 0));

  /* ---------------------------------------- this outreach's settings, sending */
  console.log("workspace: this outreach's settings");
  await openWindow(api);
  const s1 = (await api.op('outreach.create', { goal: 'Overrides one' })).outreach;
  await planned(api, s1.id);
  const s2 = (await api.op('outreach.create', { goal: 'Overrides two' })).outreach;
  await planned(api, s2.id);
  const up = await api.op('outreach.settings-update', { outreach: s1.id, review_before_send: false, followups: 1, wait_days: 2, daily_share: 1, stop_company_on_reply: false });
  const row = (v, k) => v.rows.find((r) => r.key === k);
  check('settings-update: changed rows with the global value beside', row(up, 'followups').overridden && row(up, 'followups').value === 1 && row(up, 'followups').global === 2 && row(up, 'daily_share').value === 1 && row(up, 'review_before_send').value === false && !row(up, 'send_days').overridden, up.rows);
  const gs = await api.op('settings.get', {});
  check('the global settings stay', gs.followups === 2 && gs.review_before_send === true && gs.wait_days === 4, gs);
  const half = await api.call('outreach.settings-update', { outreach: s1.id, send_start: '10:00' });
  check('send_start without send_end: 400 in plain words', half.status === 400 && plain(half.body), half.body);
  check('settings-update is for people', (await api.call('outreach.settings-update', { outreach: s1.id, followups: 3 }, { as: 'agent' })).status === 403);
  const nothingReset = await api.call('outreach.settings-reset', { outreach: s2.id });
  check('reset with nothing changed: 409', nothingReset.status === 409 && plain(nothingReset.body), nothingReset.body);
  await api.op('people.add', { outreach: s1.id, text: 'Eve One <eve@acme.example>\nFay Two <fay@acme.example>' });
  await api.op('people.add', { outreach: s2.id, text: 'Gus Three <gus@three.example>' });
  // The platform refuses a second fire of one trigger within 10 seconds (its cooldown); a refused ask is fired again by the minute job.
  await cooldown();
  await api.op('outreach.start', { outreach: s1.id });
  await api.op('outreach.start', { outreach: s2.id });
  await cooldown();
  await t.run('agent');
  // The screen first (everyone kept); then the research, after the platform cooldown.
  await sim({ only: (r) => r.trigger === 'qualify_people' && [s1.id, s2.id].includes((r.params || {}).outreach_id) });
  await cooldown();
  await t.run('agent');
  // After the screen the research is an automatic ask: one pending at a time, so s1 and s2 go in turn.
  const sims = [];
  for (let i = 0; i < 3 && sims.length < 2; i++) {
    for (const x of await sim({ only: (r) => r.trigger === 'prepare_people' && [s1.id, s2.id].includes((r.params || {}).outreach_id) })) sims.push(x);
    if (sims.length < 2) {
      await cooldown();
      await t.run('agent');
    }
  }
  check('prepare_people asks for 2 emails a person in s1 (1 follow-up) and 3 in s2', (await fired('prepare_people', (x) => x.outreach_id === s1.id && x.steps === 2)) && (await fired('prepare_people', (x) => x.outreach_id === s2.id && x.steps === 3)), await mock.fires());
  check('your AI agent prepared both, one after the other', sims.length === 2 && sims.every((x) => x.ok), sims);
  const eve = await api.op('people.get', { person: 'eve@acme.example' });
  check('review off for s1: scheduled straight away, 2 steps', eve.person.stage === 'scheduled' && eve.emails.filter((e) => e.kind === 'step').length === 2 && eve.steps_to_write === 2 && eve.wait_days === 2, { stage: eve.person.stage, emails: eve.emails.length });
  const gus = await api.op('people.get', { person: 'gus@three.example' });
  check('s2 keeps the global review: Gus waits in Review with 3 steps', gus.person.stage === 'review' && gus.emails.length === 3, gus.person.stage);
  await api.op('emails.approve', { person: gus.person.id });
  const r1 = (await t.run('send_due')).result;
  check('the sender sends s1 first (oldest due)', !!r1.sent, r1);
  const firstTo = (await mock.sent()).slice(-1)[0];
  check('the From carries the global sender name for s1', /^"?[^"]*"? ?<?/.test(firstTo.from) && firstTo.from.indexOf('Maya at Fieldnote') < 0, firstTo.from);
  await advance(2 * 60000);
  const r2 = (await t.run('send_due')).result;
  const s1Today = (await mock.sent()).filter((m) => /acme\.example/.test(m.to)).length;
  check("s1's daily share of 1 holds its second person; s2 sends", !!r2.sent && s1Today === 1 && (await mock.sent()).some((m) => m.to.indexOf('gus@three.example') >= 0), { r2, s1Today });
  await advance(2 * 60000);
  const r3 = (await t.run('send_due')).result;
  check('then the sender holds: share', r3.held === 'share', r3);
  const g1o = await api.op('outreach.get', { outreach: s1.id });
  check("s1's page: hold share, limit 1", g1o.steps.sent.hold === 'share' && g1o.steps.sent.limit === 1 && g1o.outreach.sending.daily_share === 1, g1o.steps.sent);
  const fay = await api.op('people.get', { person: 'fay@acme.example' });
  check("the waiting person's slot is tomorrow (share full today)", fay.person.next_at !== '' && new Date(fay.person.next_at).getTime() > Date.now() + offset + 60000, fay.person.next_at);
  const eve2 = await api.op('people.get', { person: 'eve@acme.example' });
  const due1 = eve2.emails.find((e) => e.step === 1);
  const waitMs = new Date(due1.due_at).getTime() - new Date(eve2.emails.find((e) => e.step === 0).sent_at).getTime();
  check("the follow-up waits s1's 2 days, not the global 4", due1.status === 'scheduled' && waitMs > 1.9 * DAY && waitMs < 2.2 * DAY, { due: due1.due_at, waitMs });
  // A reply from Eve: with stop the company off for s1, Fay (same company) goes on.
  const thread = (await mock.sent()).find((m) => m.to.indexOf('eve@acme.example') >= 0).threadId;
  await mock.inbox({ thread_id: thread, from: 'eve@acme.example', from_name: 'Eve One', kind: 'human', body: 'Tell me more. #label=interested', hours_ago: -(offset / 3600000) - 0.05 });
  await t.run('sweep');
  const fay2 = await api.op('people.get', { person: 'fay@acme.example' });
  check("stop the company off for s1: Eve's colleague is not stopped", (await api.op('people.get', { person: 'eve@acme.example' })).person.stage === 'replied' && fay2.person.stage === 'scheduled', fay2.person.stage);
  // Send days: s2 never sends today; its follow-up waits; reset brings it back.
  await advance(5 * DAY);
  const wd = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(Date.now() + offset).getUTCDay()];
  const notToday = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].filter((d) => d !== wd);
  await api.op('outreach.settings-update', { outreach: s2.id, send_days: notToday });
  check("s2's page: hold days", (await api.op('outreach.get', { outreach: s2.id })).steps.sent.hold === 'days');
  for (let i = 0; i < 3; i++) {
    await advance(2 * 60000);
    await t.run('send_due');
  }
  const gus2 = await api.op('people.get', { person: 'gus@three.example' });
  check("s2's follow-up waits outside its send days; s1 sent Fay on the new day", gus2.emails.find((e) => e.step === 1).status === 'scheduled' && (await api.op('people.get', { person: 'fay@acme.example' })).person.stage === 'contacted', gus2.emails.map((e) => e.status));
  const rs = await api.op('outreach.settings-reset', { outreach: s2.id, key: 'send_days' });
  check('reset one key: back to the global', !row(rs, 'send_days').overridden && rs.overrides.send_days === undefined, rs.rows);
  await advance(2 * 60000);
  await t.run('send_due');
  check('after the reset the follow-up goes', (await api.op('people.get', { person: 'gus@three.example' })).emails.find((e) => e.step === 1).status === 'sent');
  const s3 = (await api.op('outreach.create', { goal: 'No automatic prepare' })).outreach;
  await planned(api, s3.id);
  await api.op('outreach.settings-update', { outreach: s3.id, prepare_auto: false });
  await api.op('people.add', { outreach: s3.id, text: 'Hal Four <hal@four.example>' });
  const before = (await fires('prepare_people')).length;
  await api.op('outreach.start', { outreach: s3.id });
  await t.run('agent');
  check('prepare automatically off for s3: Start asks nothing', (await fires('prepare_people')).length === before && !(await api.op('outreach.get', { outreach: s3.id, brief: true })).outreach.agent.prepare_people);
  const all = await api.op('outreach.settings-reset', { outreach: s1.id });
  check('reset every key', all.rows.every((r) => !r.overridden) && Object.keys(all.overrides).length === 0, all.rows);

  /* ------------------------------------------------- plans and suggestions */
  console.log('workspace: plans and suggestions');
  // Paused, a plan waits as suggestions for the person (a running outreach applies it at once: autopilot.mjs).
  await api.op('outreach.pause', { outreach: o.id });
  const short = await api.call('plans.save', { outreach: o.id, kind: 'plan', sections: SECTIONS.slice(0, 3) }, { as: 'agent' });
  check('a plan without every section: 400 naming the missing ones', short.status === 400 && short.body.code === 'missing_sections' && /messaging, risks, success/.test(short.body.message), short.body);
  const badType = await api.call('plans.save', { outreach: o.id, sections: SECTIONS, suggestions: [{ reason: 'x', action: { type: 'send_now' } }] }, { as: 'agent' });
  check('an unknown action type: 400 listing the types', badType.status === 400 && /setting, brief, add_group, pause_group, redraft_group/.test(badType.body.message), badType.body);
  const badVal = await api.call('plans.save', { outreach: o.id, sections: SECTIONS, suggestions: [{ reason: 'x', action: { type: 'setting', key: 'followups', value: 9 } }] }, { as: 'agent' });
  check('a setting value out of range: 400', badVal.status === 400 && plain(badVal.body), badVal.body);
  const badGroup = await api.call('plans.save', { outreach: o.id, sections: SECTIONS, suggestions: [{ reason: 'x', action: { type: 'pause_group', group: 'Nobody' } }] }, { as: 'agent' });
  check('a group the outreach does not have: 400', badGroup.status === 400 && plain(badGroup.body), badGroup.body);
  check('nothing was saved by the refused calls', (await api.op('plans.list', { outreach: o.id })).plans.length === 1);
  const doneP = await sim({ only: (r) => r.trigger === 'plan_outreach' });
  check('your AI agent writes the plan (plan_outreach)', doneP.length === 1 && doneP[0].ok, doneP);
  const pl1 = await api.op('plans.list', { outreach: o.id });
  check('plans.list: version 2, the ask landed', pl1.plans.length === 2 && pl1.plans[0].version === 2 && pl1.plans[0].kind === 'plan' && pl1.plans[0].sections === 6 && pl1.agent.plan_outreach.done_at !== '' && pl1.open_suggestions === 2, pl1);
  const pv1 = await api.op('plans.get', { outreach: o.id });
  check('plans.get: sections, 2 suggestions with plain action words, 1 suggested group', pv1.plan.sections.length === 6 && pv1.suggestions.length === 2 && pv1.suggestions[0].action_text === 'Set Days between emails to 3' && pv1.groups.length === 1 && pv1.groups[0].status === 'suggested' && pv1.groups[0].created_by === 'agent' && pv1.latest === true, pv1);
  const sgId = pv1.groups[0].id;
  check('find for a suggested group: 409', (await api.call('people.find', { group: sgId })).status === 409);
  check('moving people into a suggested group: 409', (await api.call('people.set-group', { people: add.people[0], group: sgId })).status === 409);
  check('groups.accept is for people', (await api.call('groups.accept', { group: sgId }, { as: 'agent' })).status === 403);
  check('accept: the suggested group becomes active', (await api.op('groups.accept', { group: sgId })).group.status === 'active');
  check('the feed: Your AI agent wrote a plan', (await api.op('activity.list', { outreach: o.id })).activity.some((a) => a.text === 'Your AI agent wrote a plan for ' + o.name));
  const sWait = pv1.suggestions.find((x) => x.action.type === 'setting');
  const sBrief = pv1.suggestions.find((x) => x.action.type === 'brief');
  check('suggestions.apply is for people', (await api.call('suggestions.apply', { suggestion: sWait.id }, { as: 'agent' })).status === 403);
  const ap = await api.op('suggestions.apply', { suggestion: sWait.id });
  check('apply a setting: the outreach override changes; applied by you', ap.suggestion.status === 'applied' && ap.suggestion.decided_by === 'you' && ap.suggestion.decided_at !== '' && ap.changed.settings.overrides.wait_days === 3, ap);
  check('apply twice: 409', (await api.call('suggestions.apply', { suggestion: sWait.id })).status === 409);
  const ds = await api.op('suggestions.dismiss', { suggestion: sBrief.id });
  check('dismiss: listed as dismissed, the brief untouched', ds.suggestion.status === 'dismissed' && (await api.op('brief.get', { outreach: o.id })).brief.must_mention.join() === 'Works offline', ds);
  // Every action type, from a plan the test saves as your AI agent.
  const typed = await agent('plans.save', {
    outreach: o.id,
    kind: 'plan',
    sections: SECTIONS,
    groups: [{ name: 'CTOs', criteria: {} }],
    suggestions: [
      { reason: 'Warmer tone', figures: { replies: 0 }, action: { type: 'brief', field: 'tone', value: 'warm' } },
      { reason: 'Agencies reply more', action: { type: 'add_group', group: { name: 'Agencies', criteria: { industries: ['Logistics agencies'] }, angle: 'Client reports', target: 10 } } },
      { reason: 'Operations heads are quiet', action: { type: 'pause_group', group: 'Operations heads' } },
      { reason: 'CTOs want numbers', action: { type: 'redraft_group', group: g1.id, instruction: 'Lead with hours saved' } },
      { reason: 'Mornings', action: { type: 'setting', key: 'send_window', value: { start: '08:00', end: '11:00' } } },
    ],
  });
  check('plans.save: version 3; a group name the outreach has is skipped with the reason', typed.version === 3 && typed.groups.length === 0 && typed.groups_skipped[0].name === 'CTOs' && typed.suggestions.length === 5, typed);
  const sl2 = (await api.op('suggestions.list', { outreach: o.id })).suggestions;
  const byType = (ty) => sl2.find((x) => x.action.type === ty && x.status === 'open');
  check('suggestions.list: open first, decided ones kept', sl2[0].status === 'open' && sl2.some((x) => x.status === 'applied') && sl2.some((x) => x.status === 'dismissed'), sl2.map((x) => x.status));
  await api.op('suggestions.apply', { suggestion: byType('brief').id });
  check('apply a brief field', (await api.op('brief.get', { outreach: o.id })).brief.tone === 'warm');
  const ag = await api.op('suggestions.apply', { suggestion: byType('add_group').id });
  check('apply add_group: a new active group with its criteria', ag.changed.group.name === 'Agencies' && ag.changed.group.status === 'active' && ag.changed.group.criteria.industries[0] === 'Logistics agencies', ag.changed);
  await api.op('suggestions.apply', { suggestion: byType('pause_group').id });
  check('apply pause_group', (await api.op('groups.get', { group: g2.id })).group.status === 'paused');
  const sw = await api.op('suggestions.apply', { suggestion: byType('setting').id });
  check('apply send_window: the outreach sends 08:00 to 11:00', sw.changed.settings.overrides.send_start === '08:00' && sw.changed.settings.overrides.send_end === '11:00', sw.changed.settings.overrides);
  await api.op('outreach.settings-reset', { outreach: o.id, key: 'send_window' });
  await api.op('groups.resume', { group: g2.id });
  await api.op('outreach.resume', { outreach: o.id });
  // The rewrite asks need people in Review in the group: let the prepare chain run.
  for (let i = 0; i < 8; i++) {
    const c = (await api.op('people.list', { outreach: o.id })).counts;
    if (c.added + c.qualify + c.research + c.draft === 0) break;
    await cooldown();
    await t.run('agent');
    await sim({ only: (r) => r.trigger === 'prepare_people' || r.trigger === 'qualify_people' });
  }
  check('both CTOs wait in Review', (await api.op('people.list', { outreach: o.id, group: g1.id, column: 'review' })).total === 2);
  await cooldown();
  const rd = await api.op('suggestions.apply', { suggestion: byType('redraft_group').id });
  check('apply redraft_group: one ask now, the other waits its turn', rd.changed.people.length === 2 && rd.changed.agent.pending === true && /\(2 people\)$/.test(rd.suggestion.result), rd);
  const queuedR = (await api.op('people.get', { person: rd.changed.people[1] })).person.agent.redraft_email;
  check('the second rewrite is queued, not fired', queuedR && queuedR.queued === true && queuedR.request === '', queuedR);
  await sim({ only: (r) => r.trigger === 'redraft_email' });
  await cooldown();
  await t.run('agent');
  const secondR = (await api.op('people.get', { person: rd.changed.people[1] })).person.agent.redraft_email;
  check('when the first lands, the next is asked', secondR.request !== '' && secondR.pending === true, secondR);
  await sim({ only: (r) => r.trigger === 'redraft_email' });

  /* ------------------------------------------------------- the Emails tab */
  console.log('workspace: emails by person, approve, send, results');
  const ep = await api.op('emails.list', { outreach: o.id, by: 'person', status: 'review' });
  check('emails.list by person, Review: each person with a 3 step day line (0, 3, 6)', ep.people.length >= 2 && ep.people.every((x) => x.emails.filter((e) => e.kind === 'step').map((e) => e.day).join(',') === '0,3,6') && ep.counts.review === ep.total && ep.wait_days === 3, ep.people.map((x) => x.emails.map((e) => e.day)));
  const epg = await api.op('emails.list', { outreach: o.id, by: 'person', group: g1.id });
  check('emails.list by person --group', epg.people.every((x) => x.person.group === g1.id) && epg.total === 2, epg.total);
  const aa = await api.op('emails.approve-all', { outreach: o.id, group: g1.id });
  check('approve-all --group approves only that group', aa.approved === 2 && (await api.op('people.list', { outreach: o.id, group: g1.id, column: 'scheduled' })).total === 2, aa);
  const rest = (await api.op('emails.list', { outreach: o.id, by: 'person', status: 'review' })).people.map((x) => x.person.id);
  const aa2 = await api.op('emails.approve-all', { outreach: o.id, people: rest.slice(0, 1) });
  check('approve-all --people approves only those', aa2.approved === 1, aa2);
  await api.op('emails.approve-all', { outreach: o.id });
  // Send every first email of the outreach.
  for (let i = 0; i < 20; i++) {
    await advance(3 * 60000);
    const r = (await t.run('send_due')).result;
    if (!r.sent) break;
  }
  const sentO = (await api.op('people.list', { outreach: o.id, column: 'sent' })).total;
  check('the first emails went out', sentO >= 5, sentO);
  const ept = await api.op('emails.list', { outreach: o.id, by: 'person', status: 'sent' });
  check('emails.list by person, Sent: the first email on day 0 with its sent time', ept.total === sentO && ept.people.every((x) => x.emails[0].status === 'sent' && x.emails[0].day === 0 && x.emails[0].sent_at !== ''), ept.counts);
  // Two replies, after the first email.
  const sentMail = await mock.sent();
  const threadOf = (email) => sentMail.find((m) => m.to.indexOf(email) >= 0).threadId;
  await advance(5 * 3600000);
  await mock.inbox({ thread_id: threadOf('aiko@kestrel.example'), from: 'aiko@kestrel.example', from_name: 'Aiko Tanaka', kind: 'human', body: 'Yes please. #label=interested', hours_ago: -(offset / 3600000) - 0.05 });
  await mock.inbox({ thread_id: threadOf('cara@ops.example'), from: 'cara@ops.example', from_name: 'Cara Diaz', kind: 'human', body: 'Not for us. #label=not_interested', hours_ago: -(offset / 3600000) - 0.05 });
  await t.run('sweep');
  await cooldown();
  await t.run('agent');
  await sim({ only: (r) => r.trigger === 'handle_replies' });
  // The follow-ups after the outreach's 3 days.
  await advance(4 * DAY);
  for (let i = 0; i < 20; i++) {
    await advance(3 * 60000);
    const r = (await t.run('send_due')).result;
    if (!r.sent) break;
  }
  const db = t.sql();
  const sentCount = db.prepare("SELECT COUNT(*) AS n FROM emails WHERE outreach = ? AND status = 'sent'").get(o.id).n;
  const contacted = db.prepare("SELECT COUNT(*) AS n FROM people WHERE outreach = ? AND first_sent_at != ''").get(o.id).n;
  const peopleN = db.prepare('SELECT COUNT(*) AS n FROM people WHERE outreach = ?').get(o.id).n;
  db.close();
  check('at least 10 emails sent in the outreach', sentCount >= 10, sentCount);

  /* --------------------------------------------------------------- results */
  const res = await api.op('results.get', { outreach: o.id, range: 'all' });
  const f = res.figures;
  check('results figures match the database', f.emails_sent === sentCount && f.contacted === contacted && f.people === peopleN && f.replied_people === 2 && f.reply_rate === Math.round((2 * 1000) / contacted) / 10 && res.empty === false && res.next_action === null, f);
  check('positive rate and the median time to the first reply', f.interested === 1 && f.positive_rate === Math.round(1000 / contacted) / 10 && f.median_first_reply_hours > 4 && f.median_first_reply_hours < 7, f);
  check('funnel from Added to Meeting, each with the rate from the step before', res.funnel.map((x) => x.key).join() === 'added,qualified,researched,approved,contacted,replied,interested,meeting' && res.funnel[0].rate === null && res.funnel[4].count === contacted && res.funnel[5].count === 2 && res.funnel[5].rate === Math.round((2 * 1000) / contacted) / 10, res.funnel);
  check('daily: every send and reply counted once, cumulative reply rate at the end', res.daily.reduce((a, d) => a + d.sent, 0) === sentCount && res.daily.reduce((a, d) => a + d.replies, 0) === 2 && res.daily[res.daily.length - 1].cumulative_reply_rate === f.reply_rate, res.daily.filter((d) => d.sent || d.replies));
  check('by step: both replies came after the first email', res.by_step[0].step === 0 && res.by_step[0].replied === 2 && res.by_step[0].sent === contacted && (res.by_step[1] || { replied: 0 }).replied === 0, res.by_step);
  const bg1 = res.by_group.find((x) => x.group === g1.id);
  const bg2 = res.by_group.find((x) => x.group === g2.id);
  check('by group: CTOs 1 of 2, Operations heads 1 reply, Ungrouped last', bg1.replied === 1 && bg1.contacted === 2 && bg1.rate === 50 && bg2.replied === 1 && res.by_group[res.by_group.length - 1].name === 'Ungrouped', res.by_group);
  check('by label: interested 1, not interested 1', res.by_label.find((x) => x.label === 'interested').count === 1 && res.by_label.find((x) => x.label === 'not_interested').count === 1, res.by_label);
  const cells = res.heatmap.cells;
  check('heatmap: cells by weekday and hour hold every step email', cells.reduce((a, c) => a + c.sent, 0) === sentCount && cells.reduce((a, c) => a + c.replied, 0) === 2 && cells.every((c) => c.weekday >= 0 && c.weekday <= 6 && c.hour >= 0 && c.hour <= 23) && res.heatmap.max_rate > 0, cells);
  check('outcomes: not interested 1', res.outcomes.find((x) => x.key === 'not_interested').count === 1 && res.outcomes.length === 9, res.outcomes);
  const res14 = await api.op('results.get', { outreach: o.id, range: '14' });
  check('range 14: 14 days, the same figures', res14.daily.length === 14 && res14.figures.emails_sent === sentCount, res14.daily.length);

  /* ---------------------------------------------------------------- export */
  await api.op('people.add', { outreach: o.id, text: '"=HYPERLINK(""http://x"")" <formula@sheet.example>' });
  const xp = await api.op('results.export', { outreach: o.id, kind: 'people' });
  const lines = readFileSync(xp.path, 'utf8').replace(/^﻿/, '').trim().split(/\r\n/);
  check('people CSV: one row a person with group, stage, emails sent and replied', xp.rows === peopleN + 1 && lines.length === peopleN + 2 && lines.some((l) => /^Aiko Tanaka,aiko@kestrel\.example,.*,CTOs,interested,\d+,(high|medium),keep,\d+,yes,interested,/.test(l)), lines.slice(0, 3));
  check('a cell a spreadsheet would run as a formula is quoted', lines.some((l) => l.indexOf("'=HYPERLINK") >= 0), lines.filter((l) => /HYPERLINK/.test(l)));
  const xe = await api.op('results.export', { outreach: o.id, kind: 'emails' });
  check('emails CSV: the replied email is marked', xe.rows >= sentCount && xe.csv.split('\r\n').some((l) => l.indexOf('aiko@kestrel.example') >= 0 && l.indexOf('first email') >= 0 && /,sent,[^,]*,yes,/.test(l)), xe.csv.split('\r\n').slice(0, 3));

  /* ------------------------------------------------------ results analysis */
  // The autopilot asked for a review already (a day with replies); a person's ask replaces it.
  await cooldown();
  const rq = await api.op('results.request', { outreach: o.id });
  check('results.request after 10 sends fires review_results', rq.agent.pending === true && (await fired('review_results', (x) => x.outreach_id === o.id)), rq);
  const doneR = await sim({ only: (r) => r.id === rq.agent.request });
  check('your AI agent saves the results analysis', doneR.length === 1 && doneR[0].ok, doneR);
  const pr3 = await api.op('plans.get', { outreach: o.id, kind: 'results' });
  check('plans.get --kind results: the analysis with the figures it rests on', pr3.plan.kind === 'results' && pr3.plan.version === 4 && pr3.plan.sections.find((x) => x.key === 'works').body.indexOf(String(f.reply_rate)) >= 0 && pr3.suggestions[0].figures.sent === sentCount, pr3);
  const old = await api.op('plans.get', { outreach: o.id, plan: pv1.plan.id });
  check('an older version opens read only (latest false)', old.plan.version === 2 && old.latest === false, old.latest);
  check('the feed: analysed', (await api.op('activity.list', { outreach: o.id })).activity.some((a) => a.verb === 'analysed'));

  /* -------------------------------------------------------- people.bulk */
  console.log('workspace: bulk');
  const b = (await api.op('outreach.create', { goal: 'Bulk' })).outreach;
  await planned(api, b.id);
  const bp = (await api.op('people.add', { outreach: b.id, text: 'a1@bulk.example\na2@bulk.example\na3@bulk.example' })).people;
  check('people.bulk is for people', (await api.call('people.bulk', { people: bp, action: 'stop' }, { as: 'agent' })).status === 403);
  const rm = await api.op('people.bulk', { people: bp.slice(0, 1), action: 'remove' });
  check('bulk remove before anything was sent', rm.done.length === 1 && rm.skipped.length === 0, rm);
  await cooldown();
  const rsch = await api.op('people.bulk', { people: bp.slice(1), action: 'research' });
  check('bulk research on a draft starts it', rsch.done.length === 2 && (await api.op('outreach.get', { outreach: b.id, brief: true })).outreach.status === 'running', rsch);
  const st1 = await api.op('people.bulk', { people: bp.slice(1), action: 'stop' });
  const st2 = await api.op('people.bulk', { people: bp.slice(1), action: 'stop' });
  check('bulk stop, then again: each skipped with the reason', st1.done.length === 2 && st2.done.length === 0 && st2.skipped.length === 2 && st2.skipped.every((x) => /closed already/.test(x.reason)), st2);
  const mixed = await api.call('people.bulk', { people: [bp[1], add.people[0]], action: 'stop' });
  check('people of two outreaches: 400', mixed.status === 400 && plain(mixed.body), mixed.body);
  const noRm = await api.op('people.bulk', { people: [add.people[0]], action: 'remove' });
  check('bulk remove of someone emailed: skipped with the reason', noRm.done.length === 0 && /stop them instead/.test(noRm.skipped[0].reason), noRm);
} finally {
  t.stop();
}
summary('workspace');
