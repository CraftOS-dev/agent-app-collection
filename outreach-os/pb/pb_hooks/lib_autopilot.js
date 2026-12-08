/// <reference path="../pb_data/types.d.ts" />
/**
 * Autopilot (AUTOPILOT.md A1): Start is the owner's go-ahead for the whole
 * job. A running outreach works on its own until a stop condition:
 *
 *   1. plan first: no plan yet, plan_outreach is asked (the plan's changes
 *      are applied, logged with undo); finding and preparing wait for it;
 *      people waiting to be prepared and no sample email in the Brief:
 *      plan_outreach is asked for the sample email only (scope
 *      sample_email); preparing waits for it;
 *   2. keep finding: while kept leads (past the screen, not ruled out) and
 *      people waiting for the screen stay under lead_target, find_people
 *      for the group with the fewest kept leads (or the outreach), 25 at
 *      most; after an empty find the next one widens the criteria; after 3
 *      empty finds in a row: exhausted (Keep looking resets it);
 *   3. screen, research, write: the chains in lib_agent;
 *   4. improve: every review_every_sends new sends (and daily while replies
 *      arrive) review_results is asked; its changes are applied;
 *   5. stop: the target reached and nobody left to work on (waiting for
 *      replies, then done), exhausted, or paused. Never because your AI
 *      agent asks.
 *
 * The asks go through lib_agent (one pending per trigger per outreach, the
 * platform's caps). A request with no progress 10 minutes after it was
 * fired is fired again once.
 *
 * outreaches.autopilot: { lead_target, state, since, last_review_at,
 * last_review_sends, empty_finds, note }.
 */

const DEFAULTS = { lead_target: 50, state: '', since: '', last_review_at: '', last_review_sends: 0, empty_finds: 0, note: '' };
const STATES = ['planning', 'finding', 'working', 'waiting_replies', 'done', 'exhausted', 'paused'];
const REFIRE_MS = 10 * 60000;
const DAY_MS = 86400000;
const FIND_MAX = 25;
const EMPTY_LIMIT = 3;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/** The outreach's autopilot, every key present. */
function of(o) {
  return normal((o ? u().jsonOf(o, 'autopilot', {}) : {}) || {});
}

/** An autopilot value with every key present. */
function normal(raw) {
  const a = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const target = Number.isInteger(a.lead_target) && a.lead_target >= 5 && a.lead_target <= 1000 ? a.lead_target : DEFAULTS.lead_target;
  return {
    lead_target: target,
    state: STATES.indexOf(a.state) >= 0 ? a.state : '',
    since: String(a.since || ''),
    last_review_at: String(a.last_review_at || ''),
    last_review_sends: Number.isInteger(a.last_review_sends) ? a.last_review_sends : 0,
    empty_finds: Number.isInteger(a.empty_finds) ? a.empty_finds : 0,
    note: String(a.note || ''),
  };
}

/** Machinery writes to the autopilot (raw SQL: no audit row, no record hooks), on what is stored now (never a stale copy). */
function patch(app, o, changes) {
  const row = u().one(app, 'SELECT autopilot FROM outreaches WHERE id = {:id}', { autopilot: '' }, { id: o.id });
  let stored = {};
  try {
    stored = row !== null && row.autopilot ? JSON.parse(row.autopilot) : {};
  } catch {
    stored = {};
  }
  const next = Object.assign(normal(stored), changes);
  u().exec(app, 'UPDATE outreaches SET autopilot = {:a} WHERE id = {:id}', { a: JSON.stringify(next), id: o.id });
  o.set('autopilot', next);
  L('lib_bus').touch('outreaches');
  return next;
}

/** A lead target from params (5 to 1000), or undefined when absent. */
function targetParam(p) {
  const n = u().num(p, 'lead_target', { whole: true, min: 5, max: 1000 });
  return n === null ? undefined : n;
}

/* ---------------------------------------------------------------- facts */

/** Counts of one outreach: people per stage, kept leads, waiting for the screen, emails sent. */
function counts(app, oid) {
  const R = L('lib_results');
  const out = { stages: {}, kept: 0, in_screen: 0, sent: 0, people: 0 };
  for (const r of u().rows(app, 'SELECT stage, COUNT(*) AS n FROM people WHERE outreach = {:o} GROUP BY stage', { stage: '', n: 0 }, { o: oid })) {
    out.stages[r.stage] = r.n;
    out.people += r.n;
  }
  out.kept = u().count(app, 'SELECT COUNT(*) AS n FROM people WHERE outreach = {:o} AND ' + R.PAST_QUALIFY + " AND stage NOT IN ('not_a_fit','skipped')", { o: oid });
  out.in_screen = (out.stages.queued || 0) + (out.stages.qualifying || 0);
  out.sent = u().count(app, "SELECT COUNT(*) AS n FROM emails WHERE outreach = {:o} AND status = 'sent'", { o: oid });
  return out;
}

function hasPlan(app, oid) {
  return u().count(app, "SELECT COUNT(*) AS n FROM plans WHERE outreach = {:o} AND kind = 'plan'", { o: oid }) > 0;
}

/** Does the outreach need the Brief's sample email (none yet, and people qualified waiting to be prepared)? */
function needsSample(app, o) {
  if (L('lib_brief').of(o).sample_email.trim() !== '') return false;
  return u().count(app, "SELECT COUNT(*) AS n FROM people WHERE outreach = {:o} AND stage = 'qualified'", { o: o.id }) > 0;
}

/**
 * Is the outreach waiting for its plan (no plan yet) or its sample email
 * (people to prepare and none written), the plan ask not refused? The
 * preparer waits; finding waits for the plan only.
 */
function planning(app, o) {
  if (o.getString('status') !== 'running') return false;
  const e = L('lib_agent').entry(o, 'plan_outreach');
  if (e && e.error) return false;
  return !hasPlan(app, o.id) || needsSample(app, o);
}

/** The groups finding can use: active, with criteria. */
function findGroups(app, oid) {
  return u()
    .findMany(app, 'groups', "outreach = {:o} && status = 'active'", 'order,created', 0, { o: oid })
    .filter((g) => !blocked(g) && L('lib_groups').criteriaText(u().jsonOf(g, 'criteria', {}) || {}).length > 0);
}

/** Did your AI agent say it cannot find people for this group or outreach (agent.cannot)? Finding there stops until a person asks again. */
function blocked(rec) {
  const e = L('lib_agent').entry(rec, 'find_people');
  return !!(e && e.error);
}

/** Can your AI agent search for this outreach (an audience, or an active group with criteria, not stopped by agent.cannot)? */
function canFind(app, o) {
  return (o.getString('audience').trim() !== '' && !blocked(o)) || findGroups(app, o.id).length > 0;
}

/** Did agent.cannot stop finding somewhere in this outreach (the outreach or one of its groups)? */
function anyBlocked(app, o) {
  return blocked(o) || u().findMany(app, 'groups', "outreach = {:o} && status = 'active'", 'created', 0, { o: o.id }).some(blocked);
}

/** A find of this outreach in flight or waiting to be fired (on the outreach or one of its groups)? */
function findOut(app, o) {
  const A = L('lib_agent');
  const recs = [o].concat(u().findMany(app, 'groups', 'outreach = {:o}', 'created', 0, { o: o.id }));
  return recs.some((r) => {
    const e = A.entry(r, 'find_people');
    // Fired again once and still not picked up after a day: nothing more is asked until a person asks (Not started yet).
    return A.isPending(e) || A.isQueued(e) || A.isStale(e);
  });
}

/** Does the outreach still want people found (under the target, not exhausted, something to search by)? */
function wantsMore(app, o) {
  if (o.getString('status') !== 'running') return false;
  const a = of(o);
  if (a.empty_finds >= EMPTY_LIMIT) return false;
  const c = counts(app, o.id);
  return c.kept + c.in_screen < a.lead_target && canFind(app, o);
}

/** The state of an outreach's autopilot (see the top of the file). */
function stateOf(app, o, c) {
  const st = o.getString('status');
  if (st === 'paused') return 'paused';
  if (st === 'done') return 'done';
  if (st !== 'running') return '';
  const a = of(o);
  if (planning(app, o)) return 'planning';
  const s = c.stages;
  if (c.kept < a.lead_target && (a.empty_finds >= EMPTY_LIMIT || (!canFind(app, o) && anyBlocked(app, o)))) return 'exhausted';
  if (c.kept < a.lead_target && canFind(app, o)) return 'finding';
  const unsent = ['queued', 'qualifying', 'qualified', 'researching', 'drafting', 'review', 'scheduled'].reduce((n, k) => n + (s[k] || 0), 0);
  if (unsent > 0) return 'working';
  if ((s.contacted || 0) + (s.following_up || 0) + (s.replied || 0) + (s.interested || 0) > 0) return 'waiting_replies';
  return 'done';
}

/** "Tue 09:00" in the user's zone. */
function dayTime(app, ms) {
  const at = L('lib_eng_days').localAt(u().zoneOf(app), ms);
  return WEEKDAYS[at.weekday] + ' ' + at.time;
}

/** The state in plain words ("Finding people 12 / 50", "Researching 5", "Sending, next Tue 09:00"). */
function label(app, o, state, c) {
  const a = of(o);
  const s = c.stages;
  switch (state) {
    case 'planning':
      return hasPlan(app, o.id) ? 'Writing the sample email' : 'Planning';
    case 'finding':
      return 'Finding people ' + c.kept + ' / ' + a.lead_target;
    case 'exhausted':
      return 'Out of people to find';
    case 'paused':
      return 'Paused';
    case 'done':
      return 'Done';
    case 'waiting_replies':
      return 'Waiting for replies';
    case 'working': {
      if (s.researching) return 'Researching ' + s.researching;
      if (s.drafting) return 'Writing ' + s.drafting;
      if ((s.queued || 0) + (s.qualifying || 0) > 0) return 'Checking fit ' + ((s.queued || 0) + (s.qualifying || 0));
      if (s.qualified) return 'Researching next ' + s.qualified;
      if (s.review) return 'Waiting for your review ' + s.review;
      if (s.scheduled) {
        const next = nextSend(app, o.id);
        return next ? 'Sending, next ' + dayTime(app, next) : 'Sending';
      }
      return 'Working';
    }
    default:
      return '';
  }
}

/** The real slot of the outreach's next scheduled email (ms), or null. */
function nextSend(app, oid) {
  const r = u().one(app, "SELECT COALESCE(MIN(due_at), '') AS d FROM emails WHERE outreach = {:o} AND status = 'scheduled' AND due_at != ''", { d: '' }, { o: oid });
  if (r === null || r.d === '') return null;
  const t = L('lib_send').slotter(app)(u().msOf(r.d), oid);
  return t === null ? null : t;
}

/** What screens show: { state, label, lead_target, kept, in_screen, remaining, progress, empty_finds, since, last_review_at, next_review_in, note }. */
function view(app, o) {
  const a = of(o);
  const c = counts(app, o.id);
  const state = stateOf(app, o, c);
  const every = L('lib_settings').forOutreach(app, o).review_every_sends;
  return {
    state: state,
    label: label(app, o, state, c),
    lead_target: a.lead_target,
    kept: c.kept,
    in_screen: c.in_screen,
    remaining: Math.max(0, a.lead_target - c.kept),
    progress: Math.min(100, Math.round((c.kept * 100) / a.lead_target)),
    empty_finds: a.empty_finds,
    since: u().iso(a.since),
    last_review_at: u().iso(a.last_review_at),
    next_review_in: every > 0 ? Math.max(0, every - (c.sent - a.last_review_sends)) : null,
    note: a.note,
  };
}

/* ------------------------------------------------------------------ loop */

/** Queue an automatic ask on a record (the economy fires it: one pending per trigger per outreach). */
function queue(app, rec, trigger, extra) {
  const A = L('lib_agent');
  const e = A.entry(rec, trigger) || {};
  if (A.isPending(e) || A.isQueued(e)) return false;
  const now = u().nowIso();
  A.setEntry(app, rec, trigger, { request: '', at: '', asked_at: e.asked_at || '', by: 'app', done_at: '', error: '', queued_at: now, extra: extra || {}, replaced: '' });
  return true;
}

/** The group to find for: the active group (with criteria) with the fewest kept leads; null for the whole outreach. */
function findTarget(app, o) {
  const groups = findGroups(app, o.id);
  if (groups.length === 0) return null;
  const R = L('lib_results');
  const kept = {};
  for (const r of u().rows(app, 'SELECT COALESCE("group", \'\') AS g, COUNT(*) AS n FROM people WHERE outreach = {:o} AND ' + R.PAST_QUALIFY + " AND stage NOT IN ('not_a_fit','skipped') GROUP BY g", { g: '', n: 0 }, { o: o.id })) kept[r.g] = r.n;
  groups.sort((a, b) => (kept[a.id] || 0) - (kept[b.id] || 0) || a.getInt('order') - b.getInt('order'));
  return groups[0];
}

/** Is a review of the results due (every N sends since the last one, or daily while replies arrive)? */
function reviewDue(app, o, a, c) {
  if (c.sent < L('lib_plans').RESULTS_MIN_SENT) return false;
  const every = L('lib_settings').forOutreach(app, o).review_every_sends;
  if (every > 0 && c.sent - a.last_review_sends >= every) return true;
  // Daily while replies arrive: a day since the last review (or since the start), with replies since then.
  let last = u().msOf(a.last_review_at);
  if (!Number.isFinite(last)) last = u().msOf(o.getString('started_at'));
  if (!Number.isFinite(last) || u().nowMs() - last < DAY_MS) return false;
  return u().count(app, "SELECT COUNT(*) AS n FROM replies WHERE outreach = {:o} AND kind = 'human' AND received_at > {:s}", { o: o.id, s: u().dbTime(last) }) > 0;
}

/** Did a fired ask make progress since it was fired (qualify, prepare and find show it on people)? */
function progressed(app, trigger, rec, e) {
  if (trigger === 'find_people') return addedSince(app, rec, e) > 0;
  const ids = Array.isArray(e.batch) ? e.batch : [];
  for (const id of ids) {
    const p = u().byId(app, 'people', id);
    if (p === null) return true;
    const st = p.getString('stage');
    if (trigger === 'qualify_people' && st !== 'qualifying') return true;
    if (trigger === 'prepare_people' && st !== 'researching') return true;
  }
  return false;
}

/**
 * A request fired 10 minutes ago with no progress is fired again once
 * (then the screens show it as not started). Answers how many were fired again.
 */
function refireStale(ctx, o) {
  const A = L('lib_agent');
  const app = ctx.app;
  const recs = [{ rec: o, triggers: ['qualify_people', 'prepare_people', 'find_people', 'plan_outreach', 'review_results'] }];
  for (const g of u().findMany(app, 'groups', 'outreach = {:o}', 'created', 0, { o: o.id })) recs.push({ rec: g, triggers: ['find_people'] });
  let n = 0;
  for (const x of recs) {
    for (const t of x.triggers) {
      const e = A.entry(x.rec, t);
      if (!A.isPending(e) || e.refired) continue;
      if (u().nowMs() - (Date.parse(String(e.at || '')) || u().nowMs()) < REFIRE_MS) continue;
      if (progressed(app, t, x.rec, e)) continue;
      if (A.refire(ctx, x.rec, t)) n++;
    }
  }
  return n;
}

/**
 * The autopilot's minute (and after every landing): for each running
 * outreach, queue what it needs next (the plan, a find, a review), fire
 * again what nobody picked up, and keep its state. Never in demo. The
 * economy (lib_agent.tick) fires what is queued.
 */
function tick(ctx) {
  const app = ctx.app;
  if (L('lib_settings').current(app).demo) return;
  const A = L('lib_agent');
  for (const o of u().findMany(app, 'outreaches', "status = 'running'", 'created', 200)) {
    const a = of(o);
    const c = counts(app, o.id);
    // 1. Plan first (and the sample email before anyone is prepared).
    const pe = A.entry(o, 'plan_outreach');
    const planFree = !(pe && pe.error) && !A.isPending(pe) && !A.isQueued(pe) && !A.isStale(pe);
    if (!hasPlan(app, o.id)) {
      if (planFree) queue(app, o, 'plan_outreach', { scope: 'all' });
    } else {
      if (planFree && needsSample(app, o)) queue(app, o, 'plan_outreach', { scope: 'sample_email' });
      // 2. Keep finding.
      if (a.empty_finds < EMPTY_LIMIT && c.kept + c.in_screen < a.lead_target && canFind(app, o) && !findOut(app, o)) {
        const g = findTarget(app, o);
        const count = Math.max(1, Math.min(FIND_MAX, a.lead_target - c.kept - c.in_screen));
        queue(app, g || o, 'find_people', { count: count, widen: a.empty_finds > 0, auto: true });
      }
      // 4. Improve.
      const re = A.entry(o, 'review_results');
      if (!A.isPending(re) && !A.isQueued(re) && !A.isStale(re) && reviewDue(app, o, a, c)) {
        if (queue(app, o, 'review_results', { auto: true })) patch(app, o, { last_review_at: u().nowIso(), last_review_sends: c.sent });
      }
    }
    refireStale(ctx, o);
    // The state, kept on the record (its start time for "since").
    const fresh = app.findRecordById('outreaches', o.id);
    const state = stateOf(app, fresh, counts(app, o.id));
    const cur = of(fresh);
    if (state !== cur.state) {
      patch(app, fresh, { state: state, since: u().nowIso() });
      if (state === 'exhausted') L('lib_activity').write(Object.assign({}, ctx, { actor: 'app', isAgent: false }), { verb: 'exhausted', outreach: fresh });
    }
  }
}

/** People the outreach gained since a find was fired (its people_at_fire). */
function addedSince(app, rec, e) {
  const oid = rec.collection().name === 'groups' ? rec.getString('outreach') : rec.id;
  return u().count(app, 'SELECT COUNT(*) AS n FROM people WHERE outreach = {:o}', { o: oid }) - Number((e && e.people_at_fire) || 0);
}

/** A find landed: did it add anyone? Three empty finds in a row and finding stops. */
function findLanded(ctx, rec, e) {
  const app = ctx.app;
  const oid = rec.collection().name === 'groups' ? rec.getString('outreach') : rec.id;
  const o = u().byId(app, 'outreaches', oid);
  if (o === null) return;
  const a = of(o);
  patch(app, o, addedSince(app, rec, e) > 0 ? { empty_finds: 0, note: '' } : { empty_finds: a.empty_finds + 1 });
}

/**
 * Your AI agent said it cannot find people (agent.cannot): for a group,
 * that group stops (the others go on); for the outreach, finding stops.
 * When nothing is left to search: out of people to find, its reason in
 * note, until a person asks again (Keep looking, Find people).
 */
function cannotFind(ctx, rec, reason) {
  const oid = rec.collection().name === 'groups' ? rec.getString('outreach') : rec.id;
  const o = u().byId(ctx.app, 'outreaches', oid);
  if (o === null) return;
  if (!canFind(ctx.app, o)) patch(ctx.app, o, { note: u().clip(u().squash(String(reason || '')), 300) });
}

/** outreach.keep-looking (people): an outreach out of people to find looks again (the empty finds are forgotten). */
function keepLooking(ctx, p) {
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u().req(p, 'outreach'));
  if (o.getString('status') !== 'running') throw u().fail(409, o.getString('name') + ' is ' + o.getString('status') + ': start or resume it first.', 'not_running');
  patch(app, o, { empty_finds: 0, note: '' });
  // What agent.cannot stopped (the outreach, its groups), or a find nobody picked up, is searched again.
  const A = L('lib_agent');
  for (const r of [app.findRecordById('outreaches', o.id)].concat(u().findMany(app, 'groups', 'outreach = {:o}', 'created', 0, { o: o.id }))) {
    if (blocked(r)) A.patch(app, r, 'find_people', { error: '' });
    else if (A.isStale(A.entry(r, 'find_people'))) A.patch(app, r, 'find_people', { done_at: u().nowIso(), not_picked_up: true });
  }
  L('lib_activity').write(ctx, { verb: 'keep_looking', outreach: o });
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Keep looking: ' + o.getString('name') });
  return { outreach: o.id, autopilot: view(app, app.findRecordById('outreaches', o.id)) };
}

/**
 * The outreaches that need the owner (Home's Waiting for you): out of
 * people to find (Keep looking); a Brief your AI agent could not fill from
 * the goal and the website (it never invents claims: the owner adds them).
 */
function attention(app) {
  const out = [];
  for (const o of u().findMany(app, 'outreaches', "status = 'running'", 'created', 200)) {
    const v = view(app, o);
    if (v.state === 'exhausted') out.push({ kind: 'exhausted', outreach: o.id, outreach_name: o.getString('name'), text: 'Your AI agent has run out of people to find for ' + o.getString('name'), action: 'keep_looking' });
    const gaps = L('lib_brief').gaps(app, o);
    if (gaps.length > 0) out.push({ kind: 'brief_gap', outreach: o.id, outreach_name: o.getString('name'), fields: gaps, text: 'Add ' + L('lib_brief').gapWords(gaps) + ' to the Brief of ' + o.getString('name') + ': the goal and the website give none', action: 'open_brief' });
  }
  return out;
}

module.exports = { needsSample: needsSample, cannotFind: cannotFind, nextSend: nextSend, findGroups: findGroups, DEFAULTS: DEFAULTS, STATES: STATES, EMPTY_LIMIT: EMPTY_LIMIT, REFIRE_MS: REFIRE_MS, of: of, patch: patch, targetParam: targetParam, counts: counts, hasPlan: hasPlan, planning: planning, canFind: canFind, wantsMore: wantsMore, stateOf: stateOf, label: label, view: view, tick: tick, findLanded: findLanded, keepLooking: keepLooking, attention: attention, reviewDue: reviewDue };
