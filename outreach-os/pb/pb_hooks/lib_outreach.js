/// <reference path="../pb_data/types.d.ts" />
/**
 * Outreaches: a group of people and what the outreach is about. Status
 * draft (being set up), running (your AI agent prepares, the app sends and
 * follows up), paused (nothing is sent), done (nobody left to contact or
 * follow up), archived.
 *
 * Start is the owner's go-ahead for the whole job: a running outreach runs
 * on its own (lib_autopilot) until it reaches its lead target and nobody is
 * left to work on, runs out of people to find, or is paused.
 */

const STATUSES = ['draft', 'running', 'paused', 'done', 'archived'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** An outreach by id or exact name (case-insensitive); 404 with close matches. */
function ref(app, value) {
  const u = L('lib_util');
  const v = String(value || '').trim();
  if (v === '') throw u.fail(400, 'Choose an outreach.', 'missing_param', { param: 'outreach' });
  const byId = u.byId(app, 'outreaches', v);
  if (byId !== null) return byId;
  const hits = u.rows(app, 'SELECT id FROM outreaches WHERE LOWER(name) = LOWER({:n}) ORDER BY created DESC LIMIT 2', { id: '' }, { n: v });
  if (hits.length === 1) return app.findRecordById('outreaches', hits[0].id);
  if (hits.length > 1) throw u.fail(409, 'Several outreaches are named "' + v + '": use the id.', 'ambiguous', { candidates: hits.map((h) => String(h.id)) });
  const close = u.rows(app, "SELECT id, name FROM outreaches WHERE name LIKE {:q} ESCAPE '\\' ORDER BY created DESC LIMIT 5", { id: '', name: '' }, { q: u.like(v) });
  throw u.fail(404, 'No outreach named "' + v + '".', 'not_found', { param: 'outreach', matches: close.map((r) => ({ id: r.id, name: r.name })) });
}

/** The outreach as screens and your AI agent read it. */
function out(app, o) {
  const u = L('lib_util');
  const A = L('lib_agent');
  const agent = A.view(o);
  const prep = agent.prepare_people || null;
  return {
    id: o.id,
    name: o.getString('name'),
    goal: o.getString('goal'),
    website: o.getString('website'),
    audience: o.getString('audience'),
    status: o.getString('status'),
    started_at: u.iso(o.getString('started_at')),
    created: u.iso(o.getString('created')),
    updated: u.iso(o.getString('updated')),
    agent: agent,
    not_picked_up: !!(prep && prep.stale) || !!(agent.find_people && agent.find_people.stale),
    waiting_for_agent: A.prepareBatch(app, o.id).length,
    autopilot: L('lib_autopilot').view(app, o),
  };
}

function nameFromGoal(goal) {
  const first = String(goal || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '')[0] || '';
  const u = L('lib_util');
  const n = u.squash(first);
  return n.length > 80 ? n.slice(0, 77) + '...' : n;
}

/** outreach.list: every outreach with its counts (status filters; archived only when asked). */
function list(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const status = u.oneOf(p, 'status', STATUSES, '');
  const order = ['running', 'paused', 'draft', 'done', 'archived'];
  // Running first (then paused, drafts, done), the newest first within each.
  const rows = L('lib_home')
    .outreachRows(app, status)
    .map((r, i) => ({ r: r, i: i }))
    .sort((a, b) => order.indexOf(a.r.status) - order.indexOf(b.r.status) || a.i - b.i)
    .map((x) => x.r);
  return { overview: L('lib_home').overview(app), outreaches: rows, total: rows.length };
}

/** outreach.get: the outreach, its flow and step status (the Home blocks scoped to it). */
function get(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = ref(app, u.req(p, 'outreach'));
  const head = out(app, o);
  const set = L('lib_settings').forOutreach(app, o);
  head.sending = { review_before_send: set.review_before_send, followups: set.followups, wait_days: set.wait_days, daily_limit: set.daily_limit, daily_share: set.daily_share, overridden: set.overridden };
  head.sending.review_every_sends = set.review_every_sends;
  head.people = u.count(app, 'SELECT COUNT(*) AS n FROM people WHERE outreach = {:o}', { o: o.id });
  // The change log's latest three (the outreach page; changes.list has them all).
  head.changes = L('lib_changes').latest(app, o.id, 3);
  if (u.bool(p, 'brief', false)) return { outreach: head };
  return Object.assign({ outreach: head }, L('lib_home').build(app, o.id));
}

/**
 * outreach.summary: a chat status answer in short. One outreach (or every
 * one not archived, running first): its state in words, the lead target,
 * the figures, what your AI agent works on now, the next send and what
 * waits for the user.
 */
function summary(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const oref = u.str(p, 'outreach', '');
  let list = [];
  if (oref !== '') list = [ref(app, oref)];
  else {
    const order = ['running', 'paused', 'draft', 'done'];
    list = u
      .findMany(app, 'outreaches', "status != 'archived'", '-created', 0)
      .map((o, i) => ({ o: o, i: i }))
      .sort((a, b) => order.indexOf(a.o.getString('status')) - order.indexOf(b.o.getString('status')) || a.i - b.i)
      .map((x) => x.o);
  }
  const work = L('lib_agent').outstanding(app, oref !== '' ? list[0].id : '');
  const rows = list.map((o) => summaryOf(app, o, work.filter((w) => w.outreach === o.id)));
  return oref !== '' ? { outreach: rows[0] } : { outreaches: rows, total: rows.length };
}

function summaryOf(app, o, work) {
  const u = L('lib_util');
  const C = L('lib_compact');
  const T = L('triggers_outreach');
  const n = (sql) => u.count(app, sql, { o: o.id });
  const ap = L('lib_autopilot').view(app, o);
  const people = n('SELECT COUNT(*) AS n FROM people WHERE outreach = {:o}');
  const f = L('lib_home').figuresOf(app, o.id, people);
  const next = L('lib_autopilot').nextSend(app, o.id);
  const waits = [];
  const add = (count, one, many) => {
    if (count > 0) waits.push(count + ' ' + (count === 1 ? one : many));
  };
  add(n("SELECT COUNT(*) AS n FROM people WHERE outreach = {:o} AND stage = 'review'"), 'person to review', 'people to review');
  add(n("SELECT COUNT(*) AS n FROM emails WHERE outreach = {:o} AND kind = 'answer' AND status = 'draft'"), 'answer to review', 'answers to review');
  add(n("SELECT COUNT(*) AS n FROM replies WHERE outreach = {:o} AND kind = 'human' AND needs_you = TRUE AND handled = FALSE"), 'reply that needs you', 'replies that need you');
  add(n("SELECT COUNT(*) AS n FROM suggestions WHERE outreach = {:o} AND status = 'open'"), 'suggestion to decide', 'suggestions to decide');
  add(n("SELECT COUNT(*) AS n FROM emails WHERE outreach = {:o} AND status = 'failed'"), 'email that failed', 'emails that failed');
  if (ap.state === 'exhausted') waits.push('Keep looking: out of people to find' + (ap.note ? ' (' + ap.note + ')' : ''));
  const gaps = L('lib_brief').gaps(app, o);
  if (gaps.length > 0) waits.push('Brief: add ' + L('lib_brief').gapWords(gaps));
  return C.lean({
    id: o.id,
    name: o.getString('name'),
    status: o.getString('status'),
    state: ap.label,
    leads: ap.kept + ' kept of ' + ap.lead_target,
    figures: f,
    agent_working: work.map((w) => ((T[w.trigger] || {}).label || w.trigger) + (w.count > 0 ? ' (' + w.count + ')' : '') + (w.error ? ': could not, ' + w.error : w.queued ? ': waiting its turn' : '')),
    next_send: next === null ? '' : new Date(next).toISOString(),
    scheduled: n("SELECT COUNT(*) AS n FROM emails WHERE outreach = {:o} AND status = 'scheduled'"),
    waits_for_you: waits,
  });
}

/** outreach.create: from what it is about (the name is its first line unless given). */
function create(ctx, p) {
  const u = L('lib_util');
  const N = L('lib_norm');
  const app = ctx.app;
  const goal = u.text(p, 'goal', 5000, '');
  if (u.squash(goal) === '') throw u.fail(400, 'goal is required: what you are reaching out about (who you are, the offer or the ask, any link).', 'missing_param', { param: 'goal' });
  let name = u.squash(u.text(p, 'name', 200, ''));
  if (name === '') name = nameFromGoal(goal);
  const website = u.text(p, 'website', 500, '');
  const o = u.newRecord(app, 'outreaches');
  o.set('name', name);
  o.set('goal', goal.trim());
  o.set('website', website !== '' ? N.url(website) : '');
  o.set('audience', u.text(p, 'audience', 2000, ''));
  o.set('status', 'draft');
  o.set('agent', {});
  o.set('targeting', L('lib_qualify').defaults());
  // How many leads the autopilot finds (5 to 1000, 50 unless given).
  const target = L('lib_autopilot').targetParam(p);
  o.set('autopilot', Object.assign({}, L('lib_autopilot').DEFAULTS, target !== undefined ? { lead_target: target } : {}));
  app.save(o);
  L('lib_activity').write(ctx, { verb: 'created', outreach: o });
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Created outreach ' + name });
  return { outreach: out(app, o) };
}

/** outreach.update: name, goal, website, audience, lead_target. */
function update(ctx, p) {
  const u = L('lib_util');
  const N = L('lib_norm');
  const app = ctx.app;
  const o = ref(app, u.req(p, 'outreach'));
  const changed = [];
  if (u.has(p, 'name')) {
    const n = u.squash(u.text(p, 'name', 200, ''));
    if (n === '') throw u.fail(400, 'name cannot be empty.', 'invalid_param', { param: 'name' });
    if (n !== o.getString('name')) {
      o.set('name', n);
      changed.push('name');
    }
  }
  if (u.has(p, 'goal')) {
    const g = u.text(p, 'goal', 5000, '');
    if (u.squash(g) === '') throw u.fail(400, 'goal cannot be empty.', 'invalid_param', { param: 'goal' });
    o.set('goal', g.trim());
    changed.push('goal');
  }
  if (u.has(p, 'website')) {
    const w = u.text(p, 'website', 500, '');
    o.set('website', w !== '' ? N.url(w) : '');
    changed.push('website');
  }
  if (u.has(p, 'audience')) {
    o.set('audience', u.text(p, 'audience', 2000, ''));
    changed.push('audience');
  }
  const target = L('lib_autopilot').targetParam(p);
  if (target !== undefined) changed.push('lead_target');
  if (changed.length === 0) throw u.fail(400, 'Nothing to change: give name, goal, website, audience or lead_target.', 'missing_param');
  app.save(o);
  // The autopilot is machinery: written on what is stored (lib_autopilot.patch), never with a save.
  if (target !== undefined) L('lib_autopilot').patch(app, o, { lead_target: target });
  // A new target can mean more people to find: the autopilot looks at once.
  if (target !== undefined && o.getString('status') === 'running') L('lib_agent').tick(ctx);
  if (changed.indexOf('name') >= 0) L('lib_activity').write(ctx, { verb: 'renamed', outreach: o });
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Changed ' + changed.join(', ') + ' of ' + o.getString('name') });
  return { outreach: out(app, o) };
}

function setStatus(ctx, o, status, verb) {
  const u = L('lib_util');
  o.set('status', status);
  if (status === 'running' && o.getString('started_at') === '') o.set('started_at', u.nowIso());
  ctx.app.save(o);
  if (verb) L('lib_activity').write(ctx, { verb: verb, outreach: o });
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: (verb || status) + ': ' + o.getString('name') });
}

/**
 * outreach.start (people): the owner's go-ahead for the whole job. The
 * draft runs on its own: the plan first, then finding to the lead target,
 * the screen, research and writing (Prepare people automatically).
 */
function start(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  let o = ref(app, u.req(p, 'outreach'));
  const st = o.getString('status');
  if (st === 'running') throw u.fail(409, o.getString('name') + ' is running already.', 'running');
  if (st === 'paused') throw u.fail(409, o.getString('name') + ' is paused: resume it instead.', 'paused');
  if (st === 'archived') throw u.fail(409, o.getString('name') + ' is archived.', 'archived');
  const target = L('lib_autopilot').targetParam(p);
  if (target !== undefined) L('lib_autopilot').patch(app, o, { lead_target: target });
  const people = u.count(app, 'SELECT COUNT(*) AS n FROM people WHERE outreach = {:o}', { o: o.id });
  const finding = L('lib_agent').entry(o, 'find_people');
  const findWaiting = !!finding && (L('lib_agent').isPending(finding) || L('lib_agent').isQueued(finding));
  // Your AI agent finds people from the outreach's audience (or a group's criteria): one of them, or people, is needed.
  if (people === 0 && !findWaiting && !L('lib_autopilot').canFind(app, o)) throw u.fail(409, 'Add people first, or let your AI agent find them.', 'no_people');
  const agent = begin(ctx, o);
  return { outreach: out(app, app.findRecordById('outreaches', o.id)), agent: agent };
}

/**
 * A draft goes running: the autopilot asks for the plan first (when there
 * is none), then finds people; your AI agent is asked to screen the queued
 * people and to prepare the qualified ones. No checks: start and
 * people.find check first. Answers the first ask fired (the screen, the
 * preparation, the plan, a find), or null.
 */
function begin(ctx, o) {
  const u = L('lib_util');
  const app = ctx.app;
  setStatus(ctx, o, 'running', 'started');
  L('lib_autopilot').patch(app, app.findRecordById('outreaches', o.id), { since: u.nowIso(), empty_finds: 0 });
  // Code first: people on the outreach's lists never reach your AI agent.
  L('lib_qualify').sweep(ctx, app.findRecordById('outreaches', o.id), null);
  const n = (st) => u.count(app, 'SELECT COUNT(*) AS n FROM people WHERE outreach = {:o} AND stage = {:s}', { o: o.id, s: st });
  const A = L('lib_agent');
  const screen = n('queued') > 0;
  const prep = n('qualified') > 0;
  // The screen is asked at once; preparing follows on its own (Prepare people automatically), after the plan and its sample email.
  if (screen) A.wantQualify(ctx, app.findRecordById('outreaches', o.id), 'start', null, true);
  A.tick(ctx);
  const fresh = app.findRecordById('outreaches', o.id);
  const v = A.view(fresh);
  if (screen && v.qualify_people) return v.qualify_people;
  if (prep && v.prepare_people) return v.prepare_people;
  if (v.plan_outreach && !v.plan_outreach.done_at) return v.plan_outreach;
  for (const g of u.findMany(app, 'groups', 'outreach = {:o}', 'order,created', 0, { o: o.id })) {
    const f = A.view(g).find_people;
    if (f && !f.done_at) return f;
  }
  return v.find_people && !v.find_people.done_at ? v.find_people : null;
}

/** outreach.pause: nothing is sent while paused (your AI agent's work in hand still lands). */
function pause(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = ref(app, u.req(p, 'outreach'));
  if (o.getString('status') !== 'running') throw u.fail(409, 'Only a running outreach can be paused (' + o.getString('name') + ' is ' + o.getString('status') + ').', 'not_running');
  setStatus(ctx, o, 'paused', 'paused');
  L('lib_autopilot').patch(app, o, { state: 'paused', since: u.nowIso() });
  return { outreach: out(app, o) };
}

/** outreach.resume (people). */
function resume(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = ref(app, u.req(p, 'outreach'));
  if (o.getString('status') !== 'paused') throw u.fail(409, 'Only a paused outreach can be resumed (' + o.getString('name') + ' is ' + o.getString('status') + ').', 'not_paused');
  setStatus(ctx, o, 'running', 'resumed');
  L('lib_agent').tick(ctx);
  return { outreach: out(app, app.findRecordById('outreaches', o.id)) };
}

/** outreach.archive (people): unsent emails are cancelled and people not yet answered are stopped. */
function archive(ctx, p) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const o = ref(app, u.req(p, 'outreach'));
  if (o.getString('status') === 'archived') throw u.fail(409, o.getString('name') + ' is archived already.', 'archived');
  const people = u.findMany(app, 'people', 'outreach = {:o}', 'created', 0, { o: o.id });
  let stopped = 0;
  for (const person of people) {
    L('lib_emails').cancelUnsent(app, person, 'The outreach was archived', true);
    if (S.ACTIVE.indexOf(person.getString('stage')) >= 0) {
      S.move(ctx, person, 'stopped', { quiet: true, reason: 'The outreach was archived' });
      stopped++;
    }
  }
  setStatus(ctx, o, 'archived', 'archived');
  return { outreach: out(app, o), stopped: stopped };
}

/** outreach.delete (people): only before anything was sent (archive it after that). */
function remove(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = ref(app, u.req(p, 'outreach'));
  const sent = u.count(app, "SELECT COUNT(*) AS n FROM emails WHERE outreach = {:o} AND (status IN ('sent','sending') OR sent_at != '')", { o: o.id });
  if (sent > 0) throw u.fail(409, 'Emails of ' + o.getString('name') + ' were sent already: archive it instead of deleting it.', 'sent_already');
  const name = o.getString('name');
  app.delete(app.findRecordById('outreaches', o.id));
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Deleted outreach ' + name });
  return { deleted: o.id, name: name };
}

/** Mark running outreaches with nobody left to contact or follow up as done (the watcher). */
function settleDone(ctx) {
  const u = L('lib_util');
  const app = ctx.app;
  const S = L('lib_stage');
  const A = L('lib_agent');
  const list = u.findMany(app, 'outreaches', "status = 'running'", 'created', 0);
  let n = 0;
  for (const o of list) {
    const total = u.count(app, 'SELECT COUNT(*) AS n FROM people WHERE outreach = {:o}', { o: o.id });
    if (total === 0) continue;
    const active = u.inList(S.ACTIVE, 's');
    const left = u.count(app, 'SELECT COUNT(*) AS n FROM people WHERE outreach = {:o} AND stage IN (' + active.sql + ')', Object.assign({ o: o.id }, active.bind));
    if (left > 0) continue;
    const f = A.entry(o, 'find_people');
    if (A.isPending(f) || A.isQueued(f)) continue;
    // The autopilot still finds people (under the lead target, not out of people), or waits for the plan.
    const AP = L('lib_autopilot');
    if (AP.wantsMore(app, o) || AP.planning(app, o)) continue;
    const waiting = u.count(app, "SELECT COUNT(*) AS n FROM emails WHERE outreach = {:o} AND status IN ('scheduled','sending','draft')", { o: o.id });
    if (waiting > 0) continue;
    setStatus(ctx, o, 'done', 'done');
    n++;
  }
  return n;
}

/** People added to a done outreach make it run again. */
function reopenIfDone(ctx, o) {
  if (o.getString('status') === 'done') setStatus(ctx, o, 'running', 'resumed');
}

module.exports = { summary: summary, STATUSES: STATUSES, ref: ref, out: out, list: list, get: get, create: create, update: update, start: start, begin: begin, pause: pause, resume: resume, archive: archive, remove: remove, settleDone: settleDone, reopenIfDone: reopenIfDone, nameFromGoal: nameFromGoal };
