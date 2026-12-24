/// <reference path="../pb_data/types.d.ts" />
/**
 * Working with your AI agent (SPEC 8; Venture OS lib_agent's model): one
 * trigger per task that needs judgment (triggers_outreach.js), its params
 * naming the records, fired from the action that asks. No job queue in the
 * platform's sense: the ask lives on the record.
 *
 * Each record keeps its asks in its `agent` field:
 *   { <trigger>: { request, at, by, done_at, error, queued_at, batch, extra } }
 *   - queued_at: wanted, not fired yet (the trigger is busy, or the platform
 *     refused the fire: a cooldown or the hourly cap);
 *   - request + at: fired; pending while asked less than 24 hours ago and
 *     neither landed (done_at) nor refused (error); stale after 24 hours
 *     ("Your AI agent has not picked this up", with Retry).
 *
 * The rules (the owner's trigger economy, AUTOPILOT.md):
 *   - Start is the owner's go-ahead for the whole job: a running outreach
 *     works on its own (lib_autopilot: the plan, finding to the lead
 *     target, the reviews) until a stop condition, never stopping to ask.
 *   - The screen comes first (QUALIFY.md): queued people are checked by
 *     qualify_people in batches of 10; only qualified people are prepared
 *     (prepare_people, batches of 5, the highest scores first). Before every
 *     fire, code drops the people on the outreach's competitor and
 *     large-company lists (lib_qualify.sweep), so no run is spent on them.
 *   - Automatic asks: each trigger has at most ONE pending request PER
 *     OUTREACH, so outreaches run at the same time on different steps; the
 *     next fires when it lands, is refused or is marked unable (tick(), run
 *     after every op that can land one and by the minute job). Never asked
 *     again by the app for a record while its ask is pending; never after
 *     24 hours unanswered; a request with no progress 10 minutes after it
 *     was fired is fired again once (lib_autopilot).
 *   - The platform's floor: 10 seconds between fires of one trigger and 30
 *     fires an hour of it. A tick fires at most one request per trigger,
 *     round robin across outreaches (the one asked longest ago first);
 *     what cannot go now waits for the next tick, never dropped.
 *   - A person's ask (Start, Ask your AI agent, Retry, Find people, Ask for
 *     changes, Draft answer) fires at once, over that single-flight lock, at
 *     any time the record's last ask of the trigger is 10 seconds old or more,
 *     whatever its state (a run that died leaves a request pending forever).
 *     The new request REPLACES the old one on the record; when the old one
 *     lands anyway, the results are idempotent. Under 10 seconds (a double
 *     click): 409 in plain words.
 *   - At most 5 records per wake (prepare_people, handle_replies), 10 for the screen.
 *   - Fired from a person's action, a running outreach's autopilot, or a
 *     switch the user left on (prepare_auto, replies_auto); never in demo;
 *     never at boot.
 *   - A fire the platform refused stays queued and the minute job fires it
 *     again, once a minute, for up to a day; then it shows as not asked.
 *   - Hooks never read the platform's request queue; screens follow
 *     a request id with the kit's useAgentRequest.
 *   - The record keeps its current request id. Your AI agent passes the id
 *     it works on (--request) with every result; a result for a request
 *     that was replaced (Retry, fired again) is refused in plain words
 *     ("This ask was replaced by <id>: end here."), so no work is paid twice.
 */

const DAY_MS = 24 * 3600 * 1000;
const BATCH = 5;
/** The platform's floor per trigger: 10 seconds between fires, 30 fires an hour. */
const FIRE_GAP_MS = 10 * 1000;
const FIRES_PER_HOUR = 30;
/** A person may ask again about the same record this long after the last ask (a double click is not a second ask). */
const ASK_GAP_MS = 10 * 1000;
const JUST_ASKED = 'You asked your AI agent about this a few seconds ago. Give it a moment before asking again.';
/** Where each trigger's asks live: find_people on the outreach, or on a target group (Find people for this group). */
const TABLES = { qualify_people: ['outreaches'], prepare_people: ['outreaches'], find_people: ['outreaches', 'groups'], redraft_email: ['people'], handle_replies: ['replies'], plan_outreach: ['outreaches'], review_results: ['outreaches'] };

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/** The declared triggers (triggers_outreach.js). */
function defs() {
  return L('triggers_outreach');
}

function def(name) {
  const d = defs()[String(name || '')];
  if (d === undefined) throw u().fail(400, 'trigger must be one of: ' + Object.keys(defs()).join(', ') + '.', 'invalid_param', { param: 'trigger' });
  return d;
}

/** The triggers in plain words (Settings, app.status): name, label, description, fires, switch. */
function triggersOut() {
  const all = defs();
  return Object.keys(all).map((name) => ({ name: name, label: all[name].label, description: all[name].description, fires: all[name].fires, switch: all[name].switch || '' }));
}

/* --------------------------------------------------------------- state */

function stateMap(rec) {
  if (rec === null || rec === undefined) return {};
  const m = u().jsonOf(rec, 'agent', {});
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
}

/** The record's ask of a trigger, or null. */
function entry(rec, trigger) {
  const e = stateMap(rec)[trigger];
  return e && typeof e === 'object' ? e : null;
}

function ageMs(at) {
  const t = Date.parse(String(at || ''));
  return Number.isFinite(t) ? u().nowMs() - t : Infinity;
}

/** Fired, asked less than 24 hours ago, neither landed nor refused. */
function isPending(e) {
  return !!e && !!e.request && !e.done_at && !e.error && ageMs(e.at) < DAY_MS;
}

/** Fired 24 hours ago or more and never answered. */
function isStale(e) {
  return !!e && !!e.request && !e.done_at && !e.error && ageMs(e.at) >= DAY_MS;
}

/** Wanted and not fired yet. */
function isQueued(e) {
  return !!e && !!e.queued_at && !isPending(e);
}

/** What a screen needs to follow a record's asks: { <trigger>: { request, at, done_at, error, pending, stale, queued } }. */
function view(rec) {
  const m = stateMap(rec);
  const out = {};
  for (const k of Object.keys(m)) {
    const e = m[k];
    if (!e || typeof e !== 'object' || defs()[k] === undefined) continue;
    // sent_at: when the request was really fired (a queued ask has none): screens count "not started" from it.
    out[k] = { request: e.request || '', at: e.at || '', sent_at: e.request ? e.at || '' : '', done_at: e.done_at || '', error: e.error || '', pending: isPending(e), stale: isStale(e), queued: isQueued(e), by: e.by || '', refired: e.refired === true };
  }
  return out;
}

/** The record's asks as stored now (never the copy in hand, which a nested call may have outdated). */
function storedMap(app, rec) {
  const row = u().one(app, 'SELECT agent FROM ' + rec.collection().name + ' WHERE id = {:id}', { agent: '' }, { id: rec.id });
  let m = {};
  try {
    m = row !== null && row.agent ? JSON.parse(row.agent) : {};
  } catch {
    m = {};
  }
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
}

const OBJ = "CASE WHEN json_valid(agent) AND json_type(agent) = 'object' THEN agent ELSE '{}' END";

/**
 * Write one ask of a record (raw SQL: machinery, never an audit row): ONE
 * key of the stored JSON in one statement, so the asks of other triggers
 * written meanwhile (a nested tick) stay (bug hunt B1). The record in hand
 * is brought up to date.
 */
function setEntry(app, rec, trigger, e) {
  const coll = rec.collection().name;
  if (e === null) u().exec(app, 'UPDATE ' + coll + ' SET agent = json_remove(' + OBJ + ', {:path}) WHERE id = {:id}', { path: '$.' + trigger, id: rec.id });
  else u().exec(app, 'UPDATE ' + coll + ' SET agent = json_set(' + OBJ + ', {:path}, json({:e})) WHERE id = {:id}', { path: '$.' + trigger, e: JSON.stringify(e), id: rec.id });
  rec.set('agent', storedMap(app, rec));
  L('lib_bus').touch(coll);
}

/** Change some fields of one ask, on what is stored now. */
function patch(app, rec, trigger, changes) {
  const cur = storedMap(app, rec)[trigger];
  setEntry(app, rec, trigger, Object.assign({}, cur && typeof cur === 'object' ? cur : {}, changes));
}

function jsonPath(trigger, key) {
  return "CASE WHEN json_valid(agent) THEN json_extract(agent, '$." + trigger + '.' + key + "') END";
}

/** Ids of the records of one table whose ask of `trigger` is pending. */
function pendingIdsIn(app, trigger, table) {
  const since = new Date(u().nowMs() - DAY_MS).toISOString();
  const sql =
    'SELECT id FROM ' + table +
    ' WHERE COALESCE(' + jsonPath(trigger, 'request') + ", '') != ''" +
    ' AND COALESCE(' + jsonPath(trigger, 'done_at') + ", '') = ''" +
    ' AND COALESCE(' + jsonPath(trigger, 'error') + ", '') = ''" +
    ' AND COALESCE(' + jsonPath(trigger, 'at') + ", '') >= {:since}";
  return u().rows(app, sql, { id: '' }, { since: since }).map((r) => r.id);
}

/** Ids of the records whose ask of `trigger` is pending (app-wide). */
function pendingIds(app, trigger) {
  let out = [];
  for (const table of TABLES[trigger]) out = out.concat(pendingIdsIn(app, trigger, table));
  return out;
}

/** The records waiting to be fired for `trigger`, oldest first: [{ table, id }]. */
function queuedRecs(app, trigger) {
  let all = [];
  for (const table of TABLES[trigger]) {
    const sql = 'SELECT id, ' + jsonPath(trigger, 'queued_at') + ' AS q FROM ' + table + ' WHERE COALESCE(' + jsonPath(trigger, 'queued_at') + ", '') != '' ORDER BY q ASC LIMIT 50";
    all = all.concat(u().rows(app, sql, { id: '', q: '' }).map((r) => ({ table: table, id: r.id, q: r.q })));
  }
  all.sort((a, b) => (a.q < b.q ? -1 : a.q > b.q ? 1 : 0));
  return all.slice(0, 50);
}

/** Ids of the records waiting to be fired for `trigger`, oldest first. */
function queuedIds(app, trigger) {
  return queuedRecs(app, trigger).map((r) => r.id);
}

/** Ids of the records whose ask of `trigger` was fired 24 hours ago or more and never answered. */
function staleIds(app, trigger) {
  const since = new Date(u().nowMs() - DAY_MS).toISOString();
  let out = [];
  for (const table of TABLES[trigger]) {
    const sql =
      'SELECT id FROM ' + table +
      ' WHERE COALESCE(' + jsonPath(trigger, 'request') + ", '') != ''" +
      ' AND COALESCE(' + jsonPath(trigger, 'done_at') + ", '') = ''" +
      ' AND COALESCE(' + jsonPath(trigger, 'error') + ", '') = ''" +
      ' AND COALESCE(' + jsonPath(trigger, 'at') + ", '') < {:since}";
    out = out.concat(u().rows(app, sql, { id: '' }, { since: since }).map((r) => r.id));
  }
  return out;
}

/** A record of a trigger's tables by id (find_people: an outreach or a group), or null. */
function recOf(app, trigger, id) {
  for (const table of TABLES[trigger]) {
    const r = u().byId(app, table, id);
    if (r !== null) return r;
  }
  return null;
}

function demo(app) {
  return L('lib_settings').current(app).demo === true;
}

/* -------------------------------------------------------------- firing */

/** Can a trigger be fired now under the platform's floor (10 s since its last fire, under 30 in the last hour)? */
function canFire(app, name) {
  const st = app.store();
  const now = Date.now();
  const last = Number(st.get('oo_fire_last_' + name) || 0);
  if (now - last < FIRE_GAP_MS) return false;
  const hour = (st.get('oo_fire_hour_' + name) || []).filter((t) => now - t < 3600000);
  return hour.length < FIRES_PER_HOUR;
}

function noteFire(app, name) {
  const st = app.store();
  const now = Date.now();
  st.set('oo_fire_last_' + name, now);
  st.set('oo_fire_hour_' + name, (st.get('oo_fire_hour_' + name) || []).filter((t) => now - t < 3600000).concat([now]));
}

/** Fire through the platform: { ok, id } or { ok: false, code, message }. Under its floor the fire waits (code cooldown). */
function fireRaw(app, name, params) {
  if (!canFire(app, name)) return { ok: false, code: 'cooldown', message: 'waiting for the platform floor' };
  const r = require(`${__hooks}/agent_requests.js`).fire(app, name, params, 'hook');
  if (!r || r.ok !== true) return { ok: false, code: r && r.code ? r.code : 'not_sent', message: r && r.message ? r.message : '' };
  noteFire(app, name);
  return { ok: true, id: r.id };
}

/** A refused fire: kept for the minute job, for up to a day from the first refusal; then it shows as not asked (Retry). */
function refused(app, rec, trigger, r) {
  const e = entry(rec, trigger) || {};
  const since = e.refused_since || u().nowIso();
  if (ageMs(since) >= DAY_MS) {
    patch(app, rec, trigger, { queued_at: '', refused_since: '', error: 'Your AI agent could not be asked for a day (' + (r.code || 'refused') + '). Press Retry.', done_at: '' });
    return;
  }
  const changes = { refused_since: since, last_refusal: r.code || 'refused' };
  if (trigger !== 'prepare_people' && trigger !== 'qualify_people') changes.queued_at = e.queued_at || u().nowIso();
  patch(app, rec, trigger, changes);
}

/* -------------------------------------------------- prepare_people */

function scoreOf(p) {
  const q = L('lib_qualify').recordOf(p);
  return q !== null && Number.isFinite(q.score) ? q.score : -1;
}

function pausedGroups(app, outreachId) {
  const paused = {};
  for (const r of u().rows(app, "SELECT id FROM groups WHERE outreach = {:o} AND status = 'paused'", { id: '' }, { o: outreachId })) paused[r.id] = true;
  return paused;
}

/**
 * People of an outreach to prepare next: those left behind by an ask that
 * is not in flight now (in Research, or in Draft: research saved, emails
 * never saved), then qualified ones, the highest score first. Only people
 * who passed the screen are ever prepared. A person is in flight while
 * their ask is the outreach's current, pending one (anyReplace: as if a
 * person replaced it now).
 */
function prepareBatch(app, outreachId, anyReplace) {
  const o = u().byId(app, 'outreaches', outreachId);
  const oe = o !== null ? entry(o, 'prepare_people') : null;
  const flying = !anyReplace && oe && oe.request && isPending(oe) ? oe.request : '';
  const people = u().findMany(app, 'people', "outreach = {:o} && (stage = 'researching' || stage = 'drafting' || stage = 'qualified')", 'created', 300, { o: outreachId });
  // Only people who passed the screen (or you kept): someone never screened is never prepared, wherever they stand.
  const kept = people.filter((p) => L('lib_qualify').isKept(p));
  const behind = kept.filter((p) => p.getString('stage') !== 'qualified' && !(flying !== '' && (entry(p, 'prepare_people') || {}).request === flying));
  // A paused group's people wait until it is resumed.
  const paused = pausedGroups(app, outreachId);
  const qualified = kept.filter((p) => p.getString('stage') === 'qualified' && !paused[p.getString('group')]);
  qualified.sort((a, b) => scoreOf(b) - scoreOf(a));
  return behind.concat(qualified).slice(0, BATCH);
}

/**
 * People of an outreach to screen next (qualify_people, 10 a wake): those
 * left in Qualifying by an ask not in flight, then people a person asked to
 * check (Check fit: no record yet, not contacted), then queued ones, oldest
 * first.
 */
function qualifyBatch(app, outreachId, anyReplace) {
  const Q = L('lib_qualify');
  const o = u().byId(app, 'outreaches', outreachId);
  const oe = o !== null ? entry(o, 'qualify_people') : null;
  const flying = !anyReplace && oe && oe.request && isPending(oe) ? oe.request : '';
  const inFlightNow = (p) => flying !== '' && (entry(p, 'qualify_people') || {}).request === flying;
  const people = u().findMany(app, 'people', "outreach = {:o} && (stage = 'queued' || stage = 'qualifying')", 'created', 300, { o: outreachId });
  const behind = people.filter((p) => p.getString('stage') === 'qualifying' && !inFlightNow(p));
  const open = Q.uncheckedIds(app, outreachId);
  const asked = (oe && Array.isArray(oe.check_ids) ? oe.check_ids : []).filter((id) => open.indexOf(id) >= 0).map((id) => u().byId(app, 'people', id)).filter((p) => p !== null && p.getString('stage') !== 'queued' && !inFlightNow(p));
  const paused = pausedGroups(app, outreachId);
  const queued = people.filter((p) => p.getString('stage') === 'queued' && !paused[p.getString('group')]);
  return behind.concat(asked, queued).slice(0, Q.BATCH);
}

/** Is your AI agent working on this person now (their screen or prepare ask in flight, or a rewrite pending)? */
function inFlight(app, person) {
  const o = u().byId(app, 'outreaches', person.getString('outreach'));
  for (const t of ['qualify_people', 'prepare_people']) {
    const pe = entry(person, t);
    if (pe && pe.request && !pe.done_at) {
      const oe = o !== null ? entry(o, t) : null;
      if (oe && oe.request === pe.request && isPending(oe)) return true;
    }
  }
  return isPending(entry(person, 'redraft_email'));
}

/** A person's ask waiting to be fired (the platform refused it a moment ago): it goes over the single-flight lock. */
function personQueued(e) {
  return !!e && !!e.queued_at && e.by === 'you';
}

/**
 * Does this running outreach want preparing now? A person's ask (Start,
 * Ask your AI agent, Retry) waiting to be fired always does. Otherwise,
 * automatically: the trigger is free (busy: one is pending app-wide), its
 * own ask is neither pending nor unanswered for 24 hours nor refused, and
 * the switch is on (or a person asked for this outreach earlier).
 */
function wantsPrepare(app, o, auto, busy) {
  if (o.getString('status') !== 'running') return false;
  const e = entry(o, 'prepare_people');
  if (personQueued(e)) return prepareBatch(app, o.id).length > 0;
  if (busy) return false;
  // The preparer waits for the plan (the sample email it writes from).
  if (L('lib_autopilot').planning(app, o)) return false;
  // While this outreach's screen batch is out, wait for it: then the highest scores of the whole batch go first, in full batches.
  if (screening(app, o)) return false;
  if (isPending(e) || isStale(e)) return false;
  if (e && e.error) return false;
  if (!auto && !(e && e.asked)) return false;
  return prepareBatch(app, o.id).length > 0;
}

/** Is the outreach's screen batch out (pending, with people still being checked)? */
function screening(app, o) {
  const e = entry(o, 'qualify_people');
  if (!isPending(e)) return false;
  return (Array.isArray(e.batch) ? e.batch : []).some((id) => {
    const p = u().byId(app, 'people', id);
    return p !== null && p.getString('stage') === 'qualifying';
  });
}

/** Fire prepare_people for one outreach: the next batch moves to Research. */
function firePrepare(ctx, o, by) {
  const app = ctx.app;
  // Code first: people on the outreach's lists are never researched.
  L('lib_qualify').sweep(ctx, o, prepareBatch(app, o.id).map((p) => p.id));
  const batch = prepareBatch(app, o.id);
  if (batch.length === 0) return { ok: false, code: 'nothing' };
  const ids = batch.map((p) => p.id);
  const r = fireRaw(app, 'prepare_people', { outreach_id: o.id, person_ids: ids.join(','), steps: L('lib_settings').forOutreach(app, o).followups + 1 });
  if (!r.ok) {
    refused(app, o, 'prepare_people', r);
    return r;
  }
  const prev = entry(o, 'prepare_people') || {};
  setEntry(app, o, 'prepare_people', { request: r.id, at: u().nowIso(), asked_at: prev.asked_at || '', by: by || '', done_at: '', error: '', queued_at: '', batch: ids, asked: prev.asked === true, replaced: prev.replaced || '' });
  const actx = Object.assign({}, ctx, { actor: 'app', isAgent: false });
  let moved = 0;
  for (const p of batch) {
    setEntry(app, p, 'prepare_people', { request: r.id, at: u().nowIso() });
    if (p.getString('stage') === 'qualified') {
      L('lib_stage').move(actx, p, 'researching', { quiet: true });
      moved++;
    }
  }
  // One feed line for the batch ("Asked your AI agent to research 3 people in ..."); it counts the people it moved.
  L('lib_activity').write(actx, { verb: 'asked', outreach: o, person: batch.length === 1 ? batch[0] : null, count: batch.length, from: moved > 0 ? 'qualified' : '', to: moved > 0 ? 'researching' : '', moved: moved });
  return r;
}

/** Fire qualify_people for one outreach: the next batch of up to 10 is screened. */
function fireQualify(ctx, o, by) {
  const app = ctx.app;
  L('lib_qualify').sweep(ctx, o, qualifyBatch(app, o.id).map((p) => p.id));
  const batch = qualifyBatch(app, o.id);
  if (batch.length === 0) return { ok: false, code: 'nothing' };
  const ids = batch.map((p) => p.id);
  const r = fireRaw(app, 'qualify_people', { outreach_id: o.id, person_ids: ids.join(',') });
  if (!r.ok) {
    refused(app, o, 'qualify_people', r);
    return r;
  }
  const prev = entry(o, 'qualify_people') || {};
  const rest = (Array.isArray(prev.check_ids) ? prev.check_ids : []).filter((id) => ids.indexOf(id) < 0);
  setEntry(app, o, 'qualify_people', { request: r.id, at: u().nowIso(), asked_at: prev.asked_at || '', by: by || '', done_at: '', error: '', queued_at: '', batch: ids, asked: prev.asked === true, replaced: prev.replaced || '', check_ids: rest });
  const actx = Object.assign({}, ctx, { actor: 'app', isAgent: false });
  let moved = 0;
  for (const p of batch) {
    setEntry(app, p, 'qualify_people', { request: r.id, at: u().nowIso() });
    if (p.getString('stage') === 'queued') {
      L('lib_stage').move(actx, p, 'qualifying', { quiet: true });
      moved++;
    }
  }
  L('lib_activity').write(actx, { verb: 'screen_asked', outreach: o, person: batch.length === 1 ? batch[0] : null, count: batch.length, from: moved > 0 ? 'queued' : '', to: moved > 0 ? 'qualifying' : '', moved: moved });
  return r;
}

/** Has the outreach's screen batch landed (every person screened, closed or gone)? Marks it done. */
function checkQualifyLanded(app, o) {
  const e = entry(o, 'qualify_people');
  if (!e || !e.request || e.done_at || e.error) return false;
  const since = Date.parse(String(e.at || '')) || 0;
  for (const id of Array.isArray(e.batch) ? e.batch : []) {
    const p = u().byId(app, 'people', id);
    if (p === null || p.getString('outreach') !== o.id) continue;
    const st = p.getString('stage');
    if (L('lib_stage').isClosed(st)) continue;
    if (st === 'qualifying' || st === 'queued') return false;
    const q = L('lib_qualify').recordOf(p);
    if (q === null || (Date.parse(String(q.at || '')) || 0) < since) return false;
  }
  patch(app, o, 'qualify_people', { done_at: u().nowIso() });
  return true;
}

/** Has the outreach's batch landed (every person left Research and Draft)? Marks it done. */
function checkPrepareLanded(app, o) {
  const e = entry(o, 'prepare_people');
  if (!e || !e.request || e.done_at || e.error) return false;
  const ids = Array.isArray(e.batch) ? e.batch : [];
  for (const id of ids) {
    const p = u().byId(app, 'people', id);
    if (p === null || p.getString('outreach') !== o.id) continue;
    const st = p.getString('stage');
    if (st === 'researching' || st === 'drafting') return false;
  }
  patch(app, o, 'prepare_people', { done_at: u().nowIso() });
  return true;
}

/** After a person's change (screened, research or emails saved, skipped, stopped, removed, cannot): their outreach's batches may have landed. */
function afterPerson(ctx, person) {
  const o = u().byId(ctx.app, 'outreaches', person.getString('outreach'));
  if (o === null) return;
  checkQualifyLanded(ctx.app, o);
  checkPrepareLanded(ctx.app, u().byId(ctx.app, 'outreaches', o.id) || o);
}

/** Does this running outreach want screening now? As wantsPrepare, for the screen. */
function wantsQualify(app, o, auto, busy) {
  if (o.getString('status') !== 'running') return false;
  const e = entry(o, 'qualify_people');
  if (personQueued(e)) return qualifyBatch(app, o.id).length > 0;
  if (busy) return false;
  if (isPending(e) || isStale(e)) return false;
  if (e && e.error) return false;
  if (!auto && !(e && e.asked) && !(e && Array.isArray(e.check_ids) && e.check_ids.length > 0)) return false;
  return qualifyBatch(app, o.id).length > 0;
}

const CHAIN = {
  qualify_people: { wants: wantsQualify, batch: qualifyBatch, fire: fireQualify },
  prepare_people: { wants: wantsPrepare, batch: prepareBatch, fire: firePrepare },
};

function tickPrepare(ctx) {
  return tickChain(ctx, 'prepare_people');
}

/** One chain (qualify_people or prepare_people): one automatic ask app-wide, a person's ask over it. */
function tickChain(ctx, trigger) {
  const app = ctx.app;
  const C = CHAIN[trigger];
  // One pending ask per outreach (wants() checks the outreach's own); a person's ask goes over it. An outreach whose ask nobody picked up in 24 hours stops its own chain.
  const busy = false;
  const running = u().findMany(app, 'outreaches', "status = 'running'", 'created', 200);
  // Prepare automatically (screen and prepare): the outreach's own setting (an override, or the global switch).
  const want = running.filter((o) => C.wants(app, o, L('lib_settings').forOutreach(app, o).agent.prepare_auto === true, busy));
  if (want.length === 0) {
    // Nothing left: clear "asked" on outreaches with no one waiting.
    for (const o of running) {
      const e = entry(o, trigger);
      if (e && e.asked && !isPending(e) && C.batch(app, o.id).length === 0) patch(app, o, trigger, { asked: false });
    }
    return '';
  }
  // A person's ask first (oldest first); then round robin: the outreach asked longest ago (never asked first).
  want.sort((a, b) => {
    const ea = entry(a, trigger) || {};
    const eb = entry(b, trigger) || {};
    const qa = ea.queued_at ? Date.parse(ea.queued_at) : Infinity;
    const qb = eb.queued_at ? Date.parse(eb.queued_at) : Infinity;
    if (qa !== qb) return qa < qb ? -1 : 1;
    const ta = ea.at ? Date.parse(ea.at) : 0;
    const tb = eb.at ? Date.parse(eb.at) : 0;
    return ta - tb;
  });
  const head = entry(want[0], trigger);
  const r = C.fire(ctx, want[0], personQueued(head) ? 'you' : '');
  return r.ok ? r.id : '';
}

/* ---------------------------------------------------- handle_replies */

function tickReplies(ctx) {
  const app = ctx.app;
  const ids = queuedIds(app, 'handle_replies');
  if (ids.length === 0) return '';
  // Labelled meanwhile (you labelled it yourself): nothing to ask.
  for (const id of ids) {
    const r = u().byId(app, 'replies', id);
    if (r !== null && r.getString('label') !== '') patch(app, r, 'handle_replies', { queued_at: '' });
  }
  // A paused outreach's replies wait for Resume (the sweep still records them).
  const paused = {};
  for (const x of u().rows(app, "SELECT id FROM outreaches WHERE status = 'paused'", { id: '' })) paused[x.id] = true;
  const recs = ids.map((id) => u().byId(app, 'replies', id)).filter((r) => r !== null && r.getString('label') === '' && !paused[r.getString('outreach')]);
  // One pending ask per outreach; a person's Draft answer goes over it. The outreach whose reply waits longest goes first, up to 5 of its replies.
  const busy = {};
  for (const id of pendingIds(app, 'handle_replies')) {
    const r = u().byId(app, 'replies', id);
    if (r !== null) busy[r.getString('outreach')] = true;
  }
  const head = recs.find((r) => !busy[r.getString('outreach')] || personQueued(entry(r, 'handle_replies')));
  if (head === undefined) return '';
  const batch = recs.filter((r) => r.getString('outreach') === head.getString('outreach')).slice(0, BATCH);
  if (batch.length === 0) return '';
  const r = fireRaw(app, 'handle_replies', { reply_ids: batch.map((x) => x.id).join(',') });
  if (!r.ok) {
    for (const x of batch) refused(app, x, 'handle_replies', r);
    return '';
  }
  for (const x of batch) {
    const prev = entry(x, 'handle_replies') || {};
    setEntry(app, x, 'handle_replies', { request: r.id, at: u().nowIso(), asked_at: prev.asked_at || '', by: prev.by || '', done_at: '', error: '', queued_at: '', batch: batch.map((y) => y.id), replaced: prev.replaced || '' });
    if (x.getBool('needs_you')) {
      x.set('needs_you', false);
      app.save(x);
    }
  }
  return r.id;
}

/* ------------- redraft_email, find_people, plan_outreach, review_results */

/** The outreach a record of an ask belongs to (its id). */
function outreachIdOf(rec) {
  const coll = rec.collection().name;
  return coll === 'outreaches' ? rec.id : rec.getString('outreach');
}

/** Outreaches with a pending ask of a trigger: { outreach id: true }. */
function pendingOutreaches(app, trigger) {
  const out = {};
  for (const table of TABLES[trigger]) {
    for (const id of pendingIdsIn(app, trigger, table)) {
      const rec = u().byId(app, table, id);
      if (rec !== null) out[outreachIdOf(rec)] = true;
    }
  }
  return out;
}

function tickOne(ctx, trigger) {
  const app = ctx.app;
  // One pending ask per trigger per outreach; a person's ask goes over it. The oldest queued first (round robin).
  const busy = pendingOutreaches(app, trigger);
  for (const q of queuedRecs(app, trigger)) {
    const rec = u().byId(app, q.table, q.id);
    if (rec === null) continue;
    const e = entry(rec, trigger) || {};
    if (busy[outreachIdOf(rec)] && !personQueued(e)) continue;
    // A paused outreach fires nothing (a person's ask too waits for Resume); a find waits for the plan.
    const owner = rec.collection().name === 'outreaches' ? rec : u().byId(app, 'outreaches', outreachIdOf(rec));
    if (owner !== null && owner.getString('status') === 'paused') continue;
    if (trigger === 'find_people' && owner !== null && L('lib_autopilot').planning(app, owner)) continue;
    const params = {};
    params[def(trigger).param] = rec.id;
    if (trigger === 'redraft_email') {
      if (rec.getString('stage') !== 'review') {
        patch(app, rec, trigger, { queued_at: '' });
        continue;
      }
      params.instruction = String((e.extra && e.extra.instruction) || '');
    } else if (trigger === 'find_people') {
      const o = q.table === 'groups' ? u().byId(app, 'outreaches', rec.getString('outreach')) : rec;
      if (o === null || ['archived', 'done'].indexOf(o.getString('status')) >= 0) {
        patch(app, rec, trigger, { queued_at: '' });
        continue;
      }
      params.outreach_id = o.id;
      if (q.table === 'groups') params.group_id = rec.id;
      params.count = Number((e.extra && e.extra.count) || 10);
      if (e.extra && e.extra.widen === true) params.widen = true;
    } else if (trigger === 'plan_outreach' || trigger === 'review_results') {
      if (rec.getString('status') === 'archived') {
        patch(app, rec, trigger, { queued_at: '' });
        continue;
      }
      if (trigger === 'plan_outreach' && e.extra && e.extra.scope === 'sample_email') params.scope = 'sample_email';
    }
    const r = fireRaw(app, trigger, params);
    if (!r.ok) {
      refused(app, rec, trigger, r);
      return '';
    }
    const fired = { request: r.id, at: u().nowIso(), asked_at: e.asked_at || '', by: e.by || '', done_at: '', error: '', queued_at: '', extra: e.extra || {}, replaced: e.replaced || '' };
    // A find remembers how many people the outreach had: what it adds is counted from there (empty finds).
    if (trigger === 'find_people') fired.people_at_fire = u().count(app, 'SELECT COUNT(*) AS n FROM people WHERE outreach = {:o}', { o: params.outreach_id });
    setEntry(app, rec, trigger, fired);
    return r.id;
  }
  return '';
}

/**
 * Fire what waits, one request per free trigger (after ops that can land or
 * queue an ask, and from the minute job). Never in demo. Answers the fired
 * request ids by trigger.
 */
function tick(ctx) {
  const app = ctx.app;
  if (demo(app)) return {};
  // The autopilot queues what each running outreach needs next (the plan, a find, a review).
  L('lib_autopilot').tick(ctx);
  const out = {};
  const q = tickChain(ctx, 'qualify_people');
  if (q) out.qualify_people = q;
  const a = tickChain(ctx, 'prepare_people');
  if (a) out.prepare_people = a;
  const b = tickReplies(ctx);
  if (b) out.handle_replies = b;
  const c = tickOne(ctx, 'redraft_email');
  if (c) out.redraft_email = c;
  const d = tickOne(ctx, 'find_people');
  if (d) out.find_people = d;
  for (const t of ['plan_outreach', 'review_results']) {
    const x = tickOne(ctx, t);
    if (x) out[t] = x;
  }
  return out;
}

/** The minute job: tick, and replies whose ask went unanswered for a day go back to Needs you. */
function cronTick(app) {
  let out = {};
  app.runInTransaction((tx) => {
    const ctx = L('lib_ops').appCtx(tx);
    for (const id of staleIds(tx, 'handle_replies')) {
      const r = u().byId(tx, 'replies', id);
      if (r !== null && !r.getBool('needs_you') && r.getString('label') === '' && !r.getBool('handled')) {
        r.set('needs_you', true);
        tx.save(r);
      }
    }
    out = tick(ctx);
  });
  return out;
}

/* ------------------------------------------------------ asking (people) */

/** When the record's last ask of the trigger was made (asked, queued or fired), in ms; 0 when never. */
function lastAskMs(e) {
  if (!e) return 0;
  let last = 0;
  for (const k of ['asked_at', 'queued_at', 'at']) {
    const t = Date.parse(String(e[k] || ''));
    if (Number.isFinite(t) && t > last) last = t;
  }
  return last;
}

/** A person asked about this record less than 10 seconds ago (a double click; an automatic ask never blocks a person). */
function justAsked(e) {
  if (!e || e.by !== 'you') return false;
  const last = lastAskMs(e);
  return last > 0 && u().nowMs() - last < ASK_GAP_MS;
}

/** The request a new ask replaces (fired, neither landed nor refused), or ''. */
function replacing(e) {
  return e && e.request && !e.done_at && !e.error ? e.request : '';
}

/**
 * Ask your AI agent about a record. by 'you' (a person: Find people, Ask
 * for changes, Draft answer, Retry): allowed whenever the last ask is 10
 * seconds old or more, whatever its state; it replaces the old request and
 * fires at once over the single-flight lock (a platform refusal keeps it
 * waiting for the minute job). by 'app' (automatic): queued for tick.
 * Answers the record's ask view.
 */
function want(ctx, trigger, rec, extra, by, hold) {
  const app = ctx.app;
  if (demo(app)) throw u().fail(409, 'This is the demo: your AI agent is not asked.', 'demo');
  const e = entry(rec, trigger);
  if (by === 'you' && justAsked(e)) throw u().fail(409, JUST_ASKED, 'just_asked', { trigger: trigger });
  const now = u().nowIso();
  setEntry(app, rec, trigger, { request: '', at: '', asked_at: now, by: by || '', done_at: '', error: '', queued_at: now, extra: extra || {}, replaced: replacing(e) });
  // hold: the caller ticks once after more work (starting a draft).
  if (hold === true) return view(rec)[trigger] || null;
  tick(ctx);
  const fresh = u().byId(app, rec.collection().name, rec.id) || rec;
  return view(fresh)[trigger] || null;
}

/**
 * Prepare an outreach, its people batch by batch, at a person's action:
 * mode 'start' (Start, only with Prepare people automatically on) or 'ask'
 * (Ask your AI agent, Retry: 409 under 10 seconds after the last ask). It
 * replaces the outreach's current request and goes first, over the
 * single-flight lock.
 */
function wantPrepare(ctx, o, mode, hold) {
  const app = ctx.app;
  if (demo(app)) return null;
  const e = entry(o, 'prepare_people') || {};
  if (mode === 'start' && L('lib_settings').forOutreach(app, o).agent.prepare_auto !== true) return null;
  if (mode !== 'start' && justAsked(e)) throw u().fail(409, JUST_ASKED, 'just_asked', { trigger: 'prepare_people' });
  const now = u().nowIso();
  setEntry(app, o, 'prepare_people', Object.assign({}, e, { request: '', replaced: replacing(e), error: '', done_at: '', asked: mode === 'ask' ? true : e.asked === true, asked_at: now, queued_at: now, by: 'you' }));
  // hold: the caller queues another ask too and ticks once (Start).
  if (hold) return null;
  tick(ctx);
  const fresh = u().byId(app, 'outreaches', o.id) || o;
  return view(fresh).prepare_people || null;
}

/**
 * Screen an outreach's people at a person's action: mode 'start' (Start,
 * only with Prepare people automatically on) or 'ask' (Check fit, Retry:
 * 409 under 10 seconds after the last ask). `ids`: people with no record a
 * person asked to check; they go first. It replaces the outreach's current
 * request and goes first, over the single-flight lock.
 */
function wantQualify(ctx, o, mode, ids, hold) {
  const app = ctx.app;
  if (demo(app)) {
    if (mode === 'start') return null;
    throw u().fail(409, 'This is the demo: your AI agent is not asked.', 'demo');
  }
  const e = entry(o, 'qualify_people') || {};
  if (mode === 'start' && L('lib_settings').forOutreach(app, o).agent.prepare_auto !== true) return null;
  if (mode !== 'start' && justAsked(e)) throw u().fail(409, JUST_ASKED, 'just_asked', { trigger: 'qualify_people' });
  const now = u().nowIso();
  const check = (Array.isArray(e.check_ids) ? e.check_ids : []).concat((ids || []).filter((id) => !(e.check_ids || []).includes(id)));
  setEntry(app, o, 'qualify_people', Object.assign({}, e, { request: '', replaced: replacing(e), error: '', done_at: '', asked: mode === 'ask' ? true : e.asked === true, asked_at: now, queued_at: now, by: 'you', check_ids: check }));
  if (hold) return null;
  tick(ctx);
  const fresh = u().byId(app, 'outreaches', o.id) || o;
  return view(fresh).qualify_people || null;
}

/**
 * Fire a pending ask again (no progress 10 minutes after it was fired): the
 * same params, a new request on the record (and on the people of its
 * batch), marked refired so it happens once. Answers whether it fired.
 */
function refire(ctx, rec, trigger) {
  const app = ctx.app;
  const e = entry(rec, trigger) || {};
  const oid = outreachIdOf(rec);
  const params = { outreach_id: oid };
  if (trigger === 'qualify_people' || trigger === 'prepare_people') {
    const ids = (Array.isArray(e.batch) ? e.batch : []).filter((id) => u().byId(app, 'people', id) !== null);
    if (ids.length === 0) return false;
    params.person_ids = ids.join(',');
    if (trigger === 'prepare_people') params.steps = L('lib_settings').forOutreach(app, oid).followups + 1;
  } else if (trigger === 'find_people') {
    if (rec.collection().name === 'groups') params.group_id = rec.id;
    params.count = Number((e.extra && e.extra.count) || 10);
    if (e.extra && e.extra.widen === true) params.widen = true;
  } else if (trigger === 'plan_outreach') {
    if (e.extra && e.extra.scope === 'sample_email') params.scope = 'sample_email';
  } else if (trigger !== 'review_results') return false;
  const r = fireRaw(app, trigger, params);
  if (!r.ok) return false;
  patch(app, rec, trigger, { request: r.id, at: u().nowIso(), refired: true, refired_from: e.request || '' });
  if (Array.isArray(e.batch)) {
    for (const id of e.batch) {
      const p = u().byId(app, 'people', id);
      if (p !== null && (entry(p, trigger) || {}).request === e.request) patch(app, p, trigger, { request: r.id, at: u().nowIso() });
    }
  }
  return true;
}

/* ------------------------------------------------------- landing */

/**
 * The --request your AI agent passes with a result (the request it works
 * on): refused when the record's current ask of the trigger is another
 * request (a person asked again, or it was fired again). Without --request,
 * or on a record with no ask of the trigger, nothing is checked.
 */
function checkRequest(ctx, p, rec, triggers) {
  const req = u().str(p, 'request', '');
  if (req === '' || rec === null || rec === undefined) return;
  let newest = null;
  for (const t of triggers) {
    const e = entry(rec, t);
    if (!e || !e.request) continue;
    if (e.request === req) return;
    if (newest === null || String(e.at || '') > String(newest.at || '')) newest = e;
  }
  if (newest === null) return;
  throw u().fail(409, 'This ask was replaced by ' + newest.request + ': end here.', 'replaced', { request: req, current: newest.request });
}

/** Your AI agent's result landed on the record: its ask is answered. */
function landed(app, trigger, rec) {
  if (rec === null || rec === undefined) return;
  const e = entry(rec, trigger);
  if (e === null || !e.request || e.done_at) return;
  patch(app, rec, trigger, { done_at: u().nowIso(), error: '', queued_at: '' });
}

/* -------------------------------------------------------------- ops */

/** agent.cannot (your AI agent): the item could not be done, and why. */
function opCannot(ctx, p) {
  const util = u();
  const app = ctx.app;
  const name = util.req(p, 'trigger', 'prepare_people');
  const d = def(name);
  const reason = util.squash(util.text(p, 'reason', 1000, ''));
  if (reason === '') throw util.fail(400, 'reason is required: what you saw and what the person can do.', 'missing_param', { param: 'reason' });
  const id = util.req(p, 'record');
  const actx = ctx;
  if (name === 'qualify_people' || name === 'prepare_people') checkRequest(ctx, p, util.byId(app, 'people', id) || util.byId(app, 'outreaches', id), [name]);
  else checkRequest(ctx, p, recOf(app, name, id), [name]);
  if (name === 'qualify_people') {
    let people = [];
    const person = util.byId(app, 'people', id);
    if (person !== null) people = [person];
    else {
      const o = util.byId(app, 'outreaches', id);
      if (o === null) throw util.fail(404, 'No person or outreach ' + id + '. --record is the person id (or the outreach id for the whole batch).', 'not_found', { param: 'record' });
      const e = entry(o, 'qualify_people') || {};
      people = (Array.isArray(e.batch) ? e.batch : []).map((x) => util.byId(app, 'people', x)).filter((x) => x !== null);
    }
    let n = 0;
    for (const x of people) {
      const st = x.getString('stage');
      if (L('lib_stage').isClosed(st) || x.getString('first_sent_at') !== '') continue;
      if (L('lib_qualify').recordOf(x) !== null && st !== 'qualifying') continue;
      // Not checked means not spent on: whoever cannot be checked is not a fit.
      const prev = L('lib_qualify').recordOf(x) || {};
      L('lib_emails').cancelUnsent(app, x, 'Could not be checked', true);
      x.set('qualify', Object.assign({}, prev, { verdict: 'drop', by: 'agent', cannot: true, reason: util.clip('Could not be checked: ' + reason, 300), at: util.nowIso() }));
      app.save(x);
      L('lib_stage').move(actx, x, 'not_a_fit', { verb: 'cannot', reason: 'Could not be checked: ' + reason, task: d.task });
      patch(app, x, 'qualify_people', { error: util.clip(reason, 1000), done_at: util.nowIso() });
      afterPerson(ctx, x);
      n++;
    }
    tick(ctx);
    return { trigger: name, record: id, dropped: n, message: 'Noted: ' + (n === 1 ? 'the person is' : n + ' people are') + ' not a fit, with your reason.' };
  }
  if (name === 'prepare_people') {
    let people = [];
    const person = util.byId(app, 'people', id);
    if (person !== null) people = [person];
    else {
      const o = util.byId(app, 'outreaches', id);
      if (o === null) throw util.fail(404, 'No person or outreach ' + id + '. --record is the person id (or the outreach id for the whole batch).', 'not_found', { param: 'record' });
      const e = entry(o, 'prepare_people') || {};
      people = (Array.isArray(e.batch) ? e.batch : []).map((x) => util.byId(app, 'people', x)).filter((x) => x !== null);
    }
    let n = 0;
    for (const x of people) {
      const st = x.getString('stage');
      if (['queued', 'researching', 'drafting'].indexOf(st) < 0) continue;
      L('lib_emails').cancelUnsent(app, x, 'Your AI agent could not prepare this person');
      L('lib_stage').move(actx, x, 'skipped', { verb: 'cannot', reason: reason, task: d.task });
      patch(app, x, 'prepare_people', { error: util.clip(reason, 1000), done_at: util.nowIso() });
      afterPerson(ctx, x);
      n++;
    }
    tick(ctx);
    return { trigger: name, record: id, skipped: n, message: 'Noted: ' + (n === 1 ? 'the person is' : n + ' people are') + ' skipped with your reason.' };
  }
  const rec = recOf(app, name, id);
  if (rec === null) throw util.fail(404, 'No ' + (name === 'find_people' ? 'group or outreach' : d.cannot.replace(' id', '')) + ' ' + id + '.', 'not_found', { param: 'record' });
  const e = entry(rec, name) || { request: '-', at: util.nowIso() };
  setEntry(app, rec, name, Object.assign({}, e, { error: util.clip(reason, 1000), done_at: util.nowIso(), queued_at: '' }));
  // Your AI agent cannot find people: the autopilot stops finding for that outreach until a person asks again (never re-asks on its own).
  if (name === 'find_people') L('lib_autopilot').cannotFind(ctx, rec, reason);
  if (name === 'handle_replies') {
    rec.set('needs_you', true);
    app.save(rec);
  }
  const person = name === 'redraft_email' ? rec : name === 'handle_replies' ? util.byId(app, 'people', rec.getString('person')) : null;
  L('lib_activity').write(ctx, { verb: 'cannot', outreach: person === null ? outreachOfRec(app, rec) : null, person: person, reason: reason, task: d.task });
  tick(ctx);
  return { trigger: name, record: rec.id, error: reason, message: 'Noted: the person sees why and may ask again.' };
}

/** agent.retry (people): ask your AI agent again (Retry, or Ask your AI agent on an outreach). */
function opRetry(ctx, p) {
  const util = u();
  const app = ctx.app;
  const name = util.req(p, 'trigger', 'prepare_people');
  def(name);
  const id = util.req(p, 'record');
  let out = null;
  if (name === 'qualify_people') {
    let o = util.byId(app, 'outreaches', id);
    if (o === null) {
      const person = util.byId(app, 'people', id);
      if (person !== null) o = util.byId(app, 'outreaches', person.getString('outreach'));
    }
    if (o === null) throw util.fail(404, 'That outreach no longer exists.', 'not_found', { param: 'record' });
    if (o.getString('status') !== 'running') throw util.fail(409, 'Start the outreach first: your AI agent checks people of running outreaches.', 'not_running');
    if (demo(app)) throw util.fail(409, 'This is the demo: your AI agent is not asked.', 'demo');
    if (justAsked(entry(o, 'qualify_people'))) throw util.fail(409, JUST_ASKED, 'just_asked', { trigger: 'qualify_people' });
    if (qualifyBatch(app, o.id, true).length === 0) throw util.fail(409, 'Nobody in this outreach is waiting to be checked.', 'nothing_to_do');
    out = wantQualify(ctx, o, 'ask');
    L('lib_activity').write(ctx, { verb: 'retried', outreach: o });
    return { trigger: name, record: o.id, agent: out };
  }
  if (name === 'prepare_people') {
    let o = util.byId(app, 'outreaches', id);
    if (o === null) {
      const person = util.byId(app, 'people', id);
      if (person !== null) o = util.byId(app, 'outreaches', person.getString('outreach'));
    }
    if (o === null) throw util.fail(404, 'That outreach no longer exists.', 'not_found', { param: 'record' });
    if (o.getString('status') !== 'running') throw util.fail(409, 'Start the outreach first: your AI agent prepares people of running outreaches.', 'not_running');
    if (demo(app)) throw util.fail(409, 'This is the demo: your AI agent is not asked.', 'demo');
    if (justAsked(entry(o, 'prepare_people'))) throw util.fail(409, JUST_ASKED, 'just_asked', { trigger: 'prepare_people' });
    if (prepareBatch(app, o.id, true).length === 0) throw util.fail(409, 'Nobody in this outreach is waiting for your AI agent.', 'nothing_to_do');
    out = wantPrepare(ctx, o, 'ask');
    L('lib_activity').write(ctx, { verb: 'retried', outreach: o });
    return { trigger: name, record: o.id, agent: out };
  }
  const rec = recOf(app, name, id);
  if (rec === null) throw util.fail(404, 'That ' + (name === 'handle_replies' ? 'reply' : name === 'redraft_email' ? 'person' : name === 'find_people' ? 'group or outreach' : 'outreach') + ' no longer exists.', 'not_found', { param: 'record' });
  const e = entry(rec, name) || {};
  if (name === 'handle_replies' && rec.getString('label') !== '') throw util.fail(409, 'This reply is labelled already.', 'done');
  if (name === 'redraft_email' && rec.getString('stage') !== 'review') throw util.fail(409, 'Only emails waiting in Review can be rewritten.', 'not_in_review');
  if (name === 'review_results') L('lib_plans').checkResultsReady(app, rec);
  out = want(ctx, name, rec, e.extra || {}, 'you');
  const person = name === 'redraft_email' ? rec : name === 'handle_replies' ? util.byId(app, 'people', rec.getString('person')) : null;
  L('lib_activity').write(ctx, { verb: 'retried', outreach: person === null ? outreachOfRec(app, rec) : null, person: person });
  return { trigger: name, record: rec.id, agent: out };
}

/** The outreach a record of an ask belongs to (itself, or a group's outreach). */
function outreachOfRec(app, rec) {
  const coll = rec.collection().name;
  if (coll === 'outreaches') return rec;
  return u().byId(app, 'outreaches', rec.getString('outreach'));
}

/** The station a request belongs to on the track (TRACK T4). */
const STATION = { find_people: 'added', qualify_people: 'qualify', prepare_people: 'research', redraft_email: 'review', handle_replies: 'replied', plan_outreach: 'plan', review_results: 'results' };

/**
 * Your AI agent's asks in scope (TRACK T5), one per request, newest first:
 * every ask made in the last 24 hours that has not landed (a refused one
 * carries its `error`; a person's ask waiting out the platform's cooldown
 * has request '' and `queued`):
 *   { trigger, outreach, outreach_name, request, at, count, people: [ids], station, error, queued }
 * prepare_people sits on Research, or Draft once every person of its batch
 * still in hand has research saved.
 */
function outstanding(app, outreachId) {
  const util = u();
  const since = util.nowMs() - DAY_MS;
  const names = {};
  const outreachOf = (oid) => {
    if (names[oid] === undefined) {
      const o = util.byId(app, 'outreaches', oid);
      names[oid] = { name: o !== null ? o.getString('name') : '', archived: o === null || o.getString('status') === 'archived' };
    }
    return names[oid];
  };
  const nameOf = (oid) => outreachOf(oid).name;
  const askedAt = (e) => {
    const t = Math.max(Date.parse(String(e.at || '')) || 0, Date.parse(String(e.queued_at || '')) || 0);
    return t;
  };
  // Not landed: no done_at, or refused (agent.cannot writes its reason with a done_at).
  const open = (e) => !!e && (!e.done_at || !!e.error) && (!!e.request || !!e.queued_at) && askedAt(e) >= since;
  const byRequest = {};
  const add = (trigger, rec, oid, e, people, count, station) => {
    if (outreachId && oid !== outreachId) return;
    // Home: every outreach that is not archived.
    if (!outreachId && outreachOf(oid).archived) return;
    const key = e.request ? trigger + ':' + e.request : trigger + ':queued:' + rec.id;
    const cur = byRequest[key];
    if (cur !== undefined) {
      for (const p of people) if (cur.people.indexOf(p) < 0) cur.people.push(p);
      cur.count = Math.max(cur.count, cur.people.length);
      return;
    }
    byRequest[key] = { trigger: trigger, outreach: oid, outreach_name: nameOf(oid), request: e.request || '', at: new Date(askedAt(e)).toISOString(), count: count, people: people, station: station, error: e.error || '', queued: !e.request, group: rec.collection().name === 'groups' ? rec.id : '' };
  };
  const scan = (trigger) => {
    let out = [];
    for (const table of TABLES[trigger]) {
      const sql = 'SELECT id FROM ' + table + ' WHERE CASE WHEN json_valid(agent) THEN json_extract(agent, \'$.' + trigger + '\') END IS NOT NULL' + (outreachId ? (table === 'outreaches' ? ' AND id = {:o}' : ' AND outreach = {:o}') : '');
      out = out.concat(util.rows(app, sql, { id: '' }, { o: outreachId || '' }).map((r) => util.byId(app, table, r.id)).filter((r) => r !== null));
    }
    return out;
  };
  for (const rec of scan('find_people')) {
    const e = entry(rec, 'find_people');
    const oid = rec.collection().name === 'groups' ? rec.getString('outreach') : rec.id;
    if (open(e)) add('find_people', rec, oid, e, [], Number((e.extra && e.extra.count) || 0), STATION.find_people);
  }
  for (const t of ['plan_outreach', 'review_results']) {
    for (const o of scan(t)) {
      const e = entry(o, t);
      if (open(e)) add(t, o, o.id, e, [], 0, STATION[t]);
    }
  }
  for (const o of scan('qualify_people')) {
    const e = entry(o, 'qualify_people');
    if (!open(e)) continue;
    const batch = (Array.isArray(e.batch) ? e.batch : []).map((id) => util.byId(app, 'people', id)).filter((p) => p !== null);
    add('qualify_people', o, o.id, e, batch.map((p) => p.id), batch.length, STATION.qualify_people);
  }
  for (const o of scan('prepare_people')) {
    const e = entry(o, 'prepare_people');
    if (!open(e)) continue;
    const batch = (Array.isArray(e.batch) ? e.batch : []).map((id) => util.byId(app, 'people', id)).filter((p) => p !== null);
    const inHand = batch.filter((p) => ['researching', 'drafting'].indexOf(p.getString('stage')) >= 0);
    const station = inHand.length > 0 && inHand.every((p) => p.getString('stage') === 'drafting') ? 'draft' : 'research';
    add('prepare_people', o, o.id, e, batch.map((p) => p.id), batch.length, station);
  }
  for (const p of scan('redraft_email')) {
    const e = entry(p, 'redraft_email');
    if (open(e)) add('redraft_email', p, p.getString('outreach'), e, [p.id], 1, STATION.redraft_email);
  }
  for (const r of scan('handle_replies')) {
    const e = entry(r, 'handle_replies');
    if (open(e)) add('handle_replies', r, r.getString('outreach'), e, [r.getString('person')], 1, STATION.handle_replies);
  }
  const out = Object.keys(byRequest).map((k) => byRequest[k]);
  out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return out;
}

module.exports = {
  checkRequest: checkRequest,
  STATION: STATION,
  DAY_MS: DAY_MS,
  BATCH: BATCH,
  defs: defs,
  def: def,
  triggersOut: triggersOut,
  entry: entry,
  isPending: isPending,
  isStale: isStale,
  isQueued: isQueued,
  view: view,
  setEntry: setEntry,
  patch: patch,
  pendingIds: pendingIds,
  queuedIds: queuedIds,
  refire: refire,
  canFire: canFire,
  pendingOutreaches: pendingOutreaches,
  queuedRecs: queuedRecs,
  recOf: recOf,
  TABLES: TABLES,
  staleIds: staleIds,
  prepareBatch: prepareBatch,
  qualifyBatch: qualifyBatch,
  wantQualify: wantQualify,
  checkQualifyLanded: checkQualifyLanded,
  inFlight: inFlight,
  justAsked: justAsked,
  ASK_GAP_MS: ASK_GAP_MS,
  firePrepare: firePrepare,
  checkPrepareLanded: checkPrepareLanded,
  afterPerson: afterPerson,
  tick: tick,
  cronTick: cronTick,
  want: want,
  wantPrepare: wantPrepare,
  landed: landed,
  opCannot: opCannot,
  opRetry: opRetry,
  outstanding: outstanding,
  STATION: STATION,
};
