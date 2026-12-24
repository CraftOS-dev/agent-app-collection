/// <reference path="../pb_data/types.d.ts" />
/**
 * Asking your AI agent for one piece of work (BUILD_SPEC 9; the platform's
 * trigger model).
 *
 * Every kind of work that needs your AI agent's judgment is its own job,
 * declared by its module in pb_hooks/jobs_<module>.js (plain data,
 * auto-discovered here and by tools/gen_triggers.mjs, which writes the
 * trigger declarations):
 *
 *   module.exports = [{
 *     job: 'menu_import', param: 'import_id', collection: 'menu_imports', cooldown: 30,
 *     title: 'Read a menu file into draft items',      // Settings and the Inbox show it
 *     record: 'menu file',                             // the record in words
 *     label: 'name',                                   // optional field for the Inbox line
 *     outlet: 'outlet',                                // optional field naming the outlet
 *     automatic: null,                                 // or { key, label, tip }: a Settings switch, off by default
 *     may: 'lib_menu.mayAskImport',                    // optional: (ctx, rec) throws when a person may not Retry
 *     deliver: [{ op: 'items.import', param: 'import' }], // optional: the agent's op that closes the ask;
 *                                                      //   { op, param, via: 'lib_x.fn', hint } when the param names
 *                                                      //   another record: via(ctx, params) -> the job's record id
 *     summary: 'lib_menu_io.askResult',                // optional: (ctx, rec, op, params, answer) -> the
 *                                                      //   line the person reads when the ask closes
 *     first: { op: 'menu-imports.start', param: 'import' }, // the recipe's first op and the param naming the
 *                                                      //   record: when the ask was already closed (by the
 *                                                      //   delivering op, ask-end, a person or the record's own
 *                                                      //   end), it answers already_done so a stale task ends in one call
 *     instruction: 'under 1,000 characters, no dashes',
 *     recipe: ['one-line summary', '1) step', '2) step'],
 *   }];
 *
 * The fire carries the record's id and, when events.json declares them, the
 * person's note and the outlet (an id), so the task payload says what was
 * asked and where. The delivering op takes `result` (lib_catalog adds it):
 * the line the person reads; without it the job's `summary` writes one (cost
 * and margin, totals, the reply, hours and labour), else the op's own text.
 * agent.ask-end closes an ask that needs a person, with the reason they read.
 *
 * The op where a person asks for the work (or an automatic event behind a
 * switch the owner turned on) fires the job with the record's id: one fire,
 * one piece of work. There is no queue of its own and nothing asks again on
 * its own. The ask is remembered on the record (`agent_asks`, keyed by job:
 * { request, asked_at, by, by_name, note, source, ended_at, outcome }) and
 * mirrored in the `asks` collection (one row per job and record) for the
 * Inbox and the counts. Hooks never read the platform's request rows.
 *
 *   ask(ctx or app, rec, job, o)   fire once, unless an ask of that job on that record is open
 *   end(app, rec, job, outcome)    the work arrived; the ask is closed
 *   automatic(app, key)            is an automatic switch on?
 *   agent.retry (op)               a person asks again once an ask ended or went 24 hours unpicked
 *   sendDeferred(app)              the minute job: sends, once, an ask a cooldown held back
 *
 * An ask is open while it is not ended and younger than OPEN_HOURS; after
 * that it is unanswered and only a person's Retry fires again.
 */

const OPEN_HOURS = 24;
const KEY_JOBS = 'ro_jobs_v1';

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function call(ref, a, b) {
  const i = ref.lastIndexOf('.');
  return L(ref.slice(0, i))[ref.slice(i + 1)](a, b);
}

/* ------------------------------------------------------------- registry */

function jobFiles() {
  const out = [];
  for (const f of $os.readDir(__hooks)) {
    const n = f.name();
    if (/^jobs_[a-z0-9_]+\.js$/.test(n)) out.push(n.slice(0, -3));
  }
  out.sort();
  return out;
}

function loadJobs() {
  const out = {};
  for (const f of jobFiles()) {
    const list = require(`${__hooks}/${f}.js`);
    for (const j of Array.isArray(list) ? list : []) {
      if (!j || typeof j.job !== 'string') continue;
      out[j.job] = {
        job: j.job,
        module: f.slice('jobs_'.length),
        param: String(j.param || ''),
        collection: String(j.collection || ''),
        cooldown: Number(j.cooldown || 30),
        title: String(j.title || j.job),
        record: String(j.record || 'record'),
        label: typeof j.label === 'string' ? j.label : '',
        outlet: typeof j.outlet === 'string' ? j.outlet : '',
        automatic: j.automatic && typeof j.automatic.key === 'string' ? { key: j.automatic.key, label: String(j.automatic.label || j.automatic.key), tip: String(j.automatic.tip || '') } : null,
        may: typeof j.may === 'string' ? j.may : '',
        deliver: Array.isArray(j.deliver) ? j.deliver : [],
        summary: typeof j.summary === 'string' ? j.summary : '',
        first: j.first && typeof j.first.op === 'string' && typeof j.first.param === 'string' ? { op: j.first.op, param: j.first.param } : null,
      };
    }
  }
  return out;
}

/** Every declared job, by name. */
function jobs() {
  return u().shared(KEY_JOBS, loadJobs);
}

function def(job) {
  const t = jobs()[job];
  if (t === undefined) throw u().fail(400, 'Unknown job ' + job + '. Jobs: ' + Object.keys(jobs()).join(', '), 'invalid_param', { param: 'job' });
  return t;
}

/** Boot: the job registry into the app store. */
function warm(app) {
  u().sharedReset(app, KEY_JOBS);
  return Object.keys(jobs()).length;
}

/* ---------------------------------------------------------- automatic */

/** The automatic switches the jobs declare: { key: { label, tip, job } }. */
function automaticDefs() {
  const out = {};
  const all = jobs();
  for (const k of Object.keys(all)) {
    const a = all[k].automatic;
    if (a !== null) out[a.key] = { label: a.label, tip: a.tip, job: k };
  }
  return out;
}

/** The owner's switches: { key: bool } (unset keys are off). */
function automaticOf(app, settingsRec) {
  const raw = u().jsonOf(settingsRec, 'automation', {}) || {};
  const out = {};
  for (const k of Object.keys(automaticDefs())) out[k] = raw[k] === true;
  return out;
}

function automaticList(app, settingsRec) {
  const on = automaticOf(app, settingsRec);
  const defs = automaticDefs();
  return Object.keys(defs).map((k) => ({ key: k, label: defs[k].label, tip: defs[k].tip, job: defs[k].job, on: on[k] }));
}

/** Is an automatic switch on? */
function automatic(app, key) {
  return automaticOf(app, L('lib_settings').row(app))[key] === true;
}

/* ---------------------------------------------------------------- asks */

function asksOf(rec) {
  const a = u().jsonOf(rec, 'agent_asks', {});
  return a !== null && typeof a === 'object' && !Array.isArray(a) ? a : {};
}

/** The stored ask of a job on a record, or null. */
function stateOf(rec, job) {
  const a = asksOf(rec)[job];
  return a !== undefined && a !== null && typeof a === 'object' ? a : null;
}

function ageHours(iso) {
  const ms = Date.parse(String(iso || '').replace(' ', 'T'));
  return isNaN(ms) ? 1e9 : (Date.now() - ms) / 3600000;
}

/** Open: asked, not ended, and younger than OPEN_HOURS. */
function isOpen(a) {
  return a !== null && (a.ended_at || '') === '' && ageHours(a.asked_at) < OPEN_HOURS;
}

/** What screens show about an ask (null when your AI agent was never asked about this record). */
function view(rec, job) {
  const a = stateOf(rec, job);
  if (a === null) return null;
  return {
    job: job,
    record: rec.id,
    request: a.request || '',
    asked_at: a.asked_at || '',
    by_name: a.by_name || '',
    note: a.note || '',
    outlet: a.outlet || '',
    source: a.source || 'person',
    ended_at: a.ended_at || '',
    outcome: a.outcome || '',
    result: a.result || '',
    waiting: (a.request || '') === '' && (a.ended_at || '') === '',
    // A waiting ask (held back by the cooldown): when the minute job sends it.
    starts_at: (a.request || '') === '' && (a.ended_at || '') === '' ? a.send_after || '' : '',
    open: isOpen(a),
    unanswered: (a.ended_at || '') === '' && !isOpen(a),
    can_retry: !isOpen(a),
  };
}

/** The first open ask among jobs on a record, as a view (null when none). */
function openView(rec, jobNames) {
  for (const t of jobNames) {
    const a = stateOf(rec, t);
    if (isOpen(a)) return view(rec, t);
  }
  return null;
}

function labelOf(t, rec) {
  if (t.label !== '') {
    const v = rec.getString(t.label);
    if (v !== '') return u().clip(u().squash(v), 200);
  }
  return t.title;
}

/** Keep the record's ask and its mirror row in `asks` together. */
function store(app, rec, job, a) {
  const util = u();
  const t = def(job);
  const all = asksOf(rec);
  all[job] = a;
  rec.set('agent_asks', all);
  app.save(rec);
  let row = util.findOne(app, 'asks', 'job = {:j} && collection = {:c} && record = {:r}', { j: job, c: t.collection, r: rec.id });
  if (row === null) {
    row = util.newRecord(app, 'asks');
    row.set('job', job);
    row.set('collection', t.collection);
    row.set('record', rec.id);
  }
  row.set('label', labelOf(t, rec));
  row.set('outlet', a.outlet || (t.outlet !== '' ? rec.getString(t.outlet) : ''));
  row.set('request', a.request || '');
  row.set('asked_at', a.asked_at || '');
  row.set('by', a.by || '');
  row.set('by_name', a.by_name || '');
  row.set('source', a.source || '');
  row.set('note', util.clip(a.note || '', 2000));
  row.set('ended_at', a.ended_at || '');
  row.set('outcome', a.outcome || '');
  row.set('result', util.clip(a.result || '', 2000));
  app.save(row);
}

/** What events.json declares for a job: its payload and how often it may be asked for. */
function eventOf(job) {
  return require(`${__hooks}/../../events.json`).events.find((ev) => ev.type === job) || {};
}

/**
 * Fire the job once with the record's id and, when events.json declares
 * them (tools/gen_triggers.mjs writes them as optional params), the person's
 * note and the outlet, so the task payload says what was asked and where.
 */
function fireParams(job, rec, a) {
  const params = {};
  params[def(job).param] = rec.id;
  const declared = eventOf(job).payload || {};
  const note = a ? u().squash(String(a.note || '')) : '';
  const outlet = a ? String(a.outlet || '') : '';
  // Optional params are left out when empty; a declaration that requires them gets "none".
  if (declared.note !== undefined && (note !== '' || declared.note.required)) params.note = note !== '' ? u().clip(note, 1000) : 'none';
  if (declared.outlet !== undefined && (outlet !== '' || declared.outlet.required)) params.outlet = outlet !== '' ? outlet : 'none';
  return params;
}

function fireOnce(app, job, rec, a) {
  return require(`${__hooks}/agent_requests.js`).fire(app, job, fireParams(job, rec, a), 'hook');
}

/** How long, in ms, before a job may be asked for again (0: now), as the platform counts it. */
function waitFor(app, job) {
  const ev = eventOf(job);
  const hour = 60 * 60 * 1000;
  const since = new Date(Date.now() - hour).toISOString().replace('T', ' ');
  const asked = u()
    .rows(app, 'SELECT created FROM agent_requests WHERE [[trigger]] = {:j} AND created > {:since} ORDER BY created DESC', { created: '' }, { j: job, since: since })
    .map((r) => Date.parse(r.created.replace(' ', 'T')));
  let free = 0;
  if (asked.length > 0) free = asked[0] + (ev.cooldownSeconds || 0) * 1000;
  if (ev.perHour > 0 && asked.length >= ev.perHour) free = Math.max(free, asked[ev.perHour - 1] + hour);
  return Math.max(0, free - Date.now());
}

/**
 * When an ask the cooldown (or the hourly cap) held back goes out: after the wait,
 * the minute job sends one ask per job per minute, oldest first, after the ones
 * already waiting.
 */
function sendAfter(app, job, rec) {
  const wait = waitFor(app, job);
  let ahead = 0;
  try {
    ahead = u().count(app, "SELECT COUNT(*) AS n FROM asks WHERE job = {:j} AND request = '' AND ended_at = '' AND record != {:r}", { j: job, r: rec.id });
  } catch {
    ahead = 0;
  }
  const at = Date.now() + wait;
  // The minute job runs at the start of each minute.
  const tick = Math.ceil(at / 60000) * 60000 + ahead * 60000;
  return new Date(tick).toISOString();
}

/** What a person's click on "ask your AI agent" did, in words (the op answers it as agent_ask). */
function answerOf(state, a, t) {
  if (state === 'already') return { state: 'already', asked_at: a.asked_at || '', message: 'Your AI agent is already on it' + (a.by_name ? ' (asked by ' + a.by_name + ')' : '') + '.' };
  if (state === 'queued') {
    const secs = Math.max(1, Math.round((Date.parse(a.send_after) - Date.now()) / 1000));
    const when = secs < 120 ? secs + ' seconds' : Math.ceil(secs / 60) + ' minutes';
    return { state: 'queued', starts_at: a.send_after, starts_in_s: secs, message: 'Queued: your AI agent was asked for this kind of work (' + t.title.toLowerCase() + ') a moment ago, so this one starts in about ' + when + '.' };
  }
  return { state: 'asked', message: 'Sent to your AI agent.' };
}

/** The outlet an ask is about: given, the record's outlet field, else the asking person's current outlet. */
function outletFor(ctx, t, rec, given) {
  if (given) return String(given);
  if (t.outlet !== '') {
    const v = rec.getString(t.outlet);
    if (v !== '') return v;
  }
  if (ctx === null) return '';
  try {
    const o = L('lib_outlets').pick(ctx, '');
    return o ? o.id : '';
  } catch {
    return '';
  }
}

function refusedWords(code, message) {
  if (code === 'cooldown') return 'Your AI agent was asked for this kind of work a moment ago. Try again in a few seconds.';
  if (code === 'rate_capped') return 'Your AI agent was asked for this kind of work many times this hour. Try again later.';
  return 'Your AI agent could not be asked right now' + (message ? ': ' + message : '.');
}

/**
 * Ask your AI agent about one record.
 *   who: a ctx (a person asks: their name is kept) or an app (an automatic source)
 *   o.note       what the person wants (shown to your AI agent on the record and in the task payload)
 *   o.outlet     the outlet it is about (default the record's outlet field, else the person's current outlet)
 *   o.source     'person' (default) or the automatic switch key
 *   o.defer      a cooldown or hourly cap does not fail the call: the minute job sends it once
 *   o.later      inside a transaction (an event): stored now, sent once by the minute job
 *   o.retry      a person asks again (agent.retry): refused while an ask is open
 * Returns { asked: true, request } for a fire, { asked: false, open: true, request } when an ask
 * of the same job on the record is still open (nothing fires), or { asked: false, waiting: true }
 * when it waits for the cooldown (o.defer). A person's ask refused by the cooldown answers 409.
 */
function ask(who, rec, job, o) {
  const util = u();
  const opts = o || {};
  const app = who && who.app ? who.app : who;
  const ctx = who && who.app ? who : null;
  const t = def(job);
  const fresh = app.findRecordById(rec.collection().name, rec.id);
  const prev = stateOf(fresh, job);
  // What the person's click did, for the op's answer (lib_ops adds it as agent_ask).
  const tell = (state, a) => {
    if (ctx !== null) ctx.askAnswer = answerOf(state, a, t);
  };
  if (isOpen(prev)) {
    if (opts.retry === true) throw util.fail(409, 'Your AI agent is already on it. Retry shows after ' + OPEN_HOURS + ' hours without an answer.', 'ask_open', { request: prev.request || '', asked_at: prev.asked_at });
    tell('already', prev);
    return { asked: false, open: true, request: prev.request || '', asked_at: prev.asked_at };
  }
  if (opts.retry === true && prev === null) throw util.fail(409, 'Your AI agent was never asked about this.', 'not_asked');
  const a = {
    request: '',
    asked_at: util.nowIso(),
    by: ctx !== null ? ctx.memberId || ctx.staffId || '' : '',
    by_name: ctx !== null ? ctx.name || '' : '',
    note: opts.note !== undefined ? util.clip(String(opts.note || ''), 2000) : prev !== null && opts.retry === true ? prev.note || '' : '',
    outlet: outletFor(ctx, t, fresh, opts.outlet || (prev !== null && opts.retry === true ? prev.outlet : '')),
    source: opts.source || (ctx !== null ? 'person' : 'automatic'),
    ended_at: '',
    outcome: '',
  };
  if (opts.later === true) {
    store(app, fresh, job, a);
    app.store().set(DEFERRED, true);
    return { asked: false, waiting: true, request: '', asked_at: a.asked_at };
  }
  const fired = fireOnce(app, job, fresh, a);
  if (fired && fired.ok === true) {
    a.request = fired.id;
    store(app, fresh, job, a);
    tell('asked', a);
    return { asked: true, request: fired.id, asked_at: a.asked_at };
  }
  const code = fired && fired.code ? fired.code : 'not_sent';
  if (opts.defer === true && (code === 'cooldown' || code === 'rate_capped' || code === 'fire_failed')) {
    // Held back: the minute job sends it once; the person is told when.
    a.send_after = sendAfter(app, job, fresh);
    store(app, fresh, job, a);
    app.store().set(DEFERRED, true);
    tell('queued', a);
    return { asked: false, waiting: true, queued: true, request: '', asked_at: a.asked_at, starts_at: a.send_after };
  }
  if (code !== 'cooldown' && code !== 'rate_capped') console.error('[ro] could not ask your AI agent (' + job + '): ' + code + ' ' + ((fired && fired.message) || ''));
  throw util.fail(409, refusedWords(code, fired && fired.message), code);
}

/** The work of an ask arrived: close it (outcome done, or another word; result a short line). Quietly nothing when no open ask. */
function end(app, rec, job, outcome, result) {
  const fresh = app.findRecordById(rec.collection().name, rec.id);
  const a = stateOf(fresh, job);
  if (a === null || (a.ended_at || '') !== '') return false;
  a.ended_at = u().nowIso();
  a.outcome = outcome || 'done';
  if (result !== undefined) a.result = u().clip(String(result || ''), 2000);
  store(app, fresh, job, a);
  return true;
}

/** Close every open ask of these jobs on a record (the record was cancelled, deleted or finished). */
function endAll(app, rec, jobNames, outcome) {
  let n = 0;
  for (const t of jobNames) if (end(app, rec, t, outcome)) n++;
  return n;
}

// The op's own words, when a job has no summary of its own: the first of these params given.
const TEXT_PARAMS = ['summary', 'text', 'answer', 'note', 'message', 'reason', 'failed'];

/** The line the person reads when an ask closes: the agent's result, the job's summary, else the op's own text. */
function resultFor(ctx, t, rec, opName, params, o) {
  const util = u();
  const given = o && typeof o.result === 'string' ? util.squash(o.result) : '';
  if (given !== '') return util.clip(given, 2000);
  if (t.summary !== '') {
    try {
      const i = t.summary.lastIndexOf('.');
      const line = L(t.summary.slice(0, i))[t.summary.slice(i + 1)](ctx, ctx.app.findRecordById(rec.collection().name, rec.id), opName, params, o ? o.answer : null);
      if (typeof line === 'string' && util.squash(line) !== '') return util.clip(util.squash(line), 2000);
    } catch (err) {
      console.error('[ro] the summary of ' + t.job + ' failed:', err);
    }
  }
  for (const k of TEXT_PARAMS) if (typeof params[k] === 'string' && util.squash(params[k]) !== '') return util.clip(util.squash(params[k]), 600);
  return '';
}

/**
 * The dispatcher, after your AI agent's write succeeded (run or proposed):
 * close the asks it delivered with a line the person can read. o: { result, answer }.
 * Calling the op again after the ask closed (a task claimed again) changes nothing here.
 */
function delivered(ctx, opName, params, o) {
  if (!ctx.isAgent) return 0;
  let n = 0;
  const all = jobs();
  for (const k of Object.keys(all)) {
    for (const d of all[k].deliver) {
      if (!d || d.op !== opName) continue;
      if (d.when !== undefined && (params[d.when] === undefined || params[d.when] === '')) continue;
      // A param that names another record (a live recipe of the dish): `via` finds the job's record.
      let ref = String(params[d.param] || '');
      if (typeof d.via === 'string' && d.via !== '') {
        try {
          ref = String(call(d.via, ctx, params) || '');
        } catch (err) {
          ref = '';
        }
      }
      let rec = u().byId(ctx.app, all[k].collection, ref);
      // A param that names the record another way (a week by any of its days): the record the handler wrote.
      const ai = ctx.auditInfo || {};
      if (rec === null && ai.collection === all[k].collection && ai.record) rec = u().byId(ctx.app, all[k].collection, String(ai.record));
      const st = rec === null ? null : stateOf(rec, k);
      if (st === null) continue;
      if ((st.ended_at || '') === '') {
        if (end(ctx.app, rec, k, 'done', resultFor(ctx, all[k], rec, opName, params, o))) n++;
        continue;
      }
      // The handler closed the ask itself during this call (with a line of its own): the
      // agent's --result, or the job's summary, says it better for the person.
      const given = o && typeof o.result === 'string' && o.result.trim() !== '';
      if (o && o.since && String(st.ended_at) >= o.since && (given || all[k].summary !== '')) {
        const line = resultFor(ctx, all[k], rec, opName, params, o);
        if (line !== '') {
          const fresh = ctx.app.findRecordById(rec.collection().name, rec.id);
          const cur = stateOf(fresh, k);
          cur.result = u().clip(line, 2000);
          store(ctx.app, fresh, k, cur);
          n++;
        }
      }
    }
  }
  return n;
}

/**
 * The first op of a job's recipe, called by your AI agent on a record whose ask
 * of that job was already closed (by the delivering op, agent.ask-end, a person
 * resolving the record, or the record's own end): the closed asks, so a task
 * still in the queue for it ends in one call. The platform keeps that task
 * until it is completed (the trigger library offers the app no way to end it).
 * Returns [{ job, request, outcome, ended_at, result }] (empty when nothing applies).
 */
function alreadyDone(ctx, opName, params) {
  if (!ctx.isAgent) return [];
  const out = [];
  const all = jobs();
  for (const k of Object.keys(all)) {
    const f = all[k].first;
    if (f === null || f.op !== opName) continue;
    const ref = String((params || {})[f.param] || '');
    if (ref === '') continue;
    const rec = u().byId(ctx.app, all[k].collection, ref);
    if (rec === null) continue;
    const a = stateOf(rec, k);
    if (a === null || (a.ended_at || '') === '') continue;
    out.push({ job: k, request: a.request || '', outcome: a.outcome || 'done', ended_at: a.ended_at, result: u().clip(u().squash(String(a.result || '')), 120) });
  }
  return out;
}

/** The note that goes with already_done: which task it ends and how. */
function alreadyDoneNote(list) {
  return list
    .map((x) => 'Already done: the ' + x.job + ' ask here was closed (' + x.outcome + '). A task with request ' + (x.request || '(none)') + ' in its payload ends now: a2app <app> tasks complete <task id> --summary "Already done: ..."')
    .join(' ');
}

/** Ask views inside an answer (one taken before the dispatcher closed the ask), read again. */
function refreshAsks(app, body, depth) {
  const d = depth || 0;
  if (body === null || typeof body !== 'object' || d > 3) return body;
  if (Array.isArray(body)) return body.length <= 50 ? body.map((x) => refreshAsks(app, x, d + 1)) : body;
  if (typeof body.job === 'string' && typeof body.record === 'string' && typeof body.open === 'boolean' && body.asked_at !== undefined) {
    const t = jobs()[body.job];
    const rec = t ? u().byId(app, t.collection, body.record) : null;
    const v = rec !== null ? view(rec, body.job) : null;
    return v !== null ? v : body;
  }
  const out = {};
  for (const k of Object.keys(body)) out[k] = refreshAsks(app, body[k], d + 1);
  return out;
}

/**
 * agent.ask-end (your AI agent): close an ask that needs a person instead
 * (a blocked send, a missing setting, a decision that is theirs), with the
 * reason the person reads in the Inbox. The person who asked is notified.
 */
function askEndOp(ctx, p) {
  const util = u();
  if (!ctx.isAgent) throw util.fail(403, 'agent.ask-end is for your AI agent; people close work from the Inbox.', 'not_permitted');
  const t = def(util.req(p, 'job', 'campaign_draft'));
  const rec = util.byId(ctx.app, t.collection, util.req(p, 'record'));
  if (rec === null) throw util.fail(404, 'No ' + t.record + ' ' + util.str(p, 'record', '') + ' (the id in the task payload, ' + t.param + ').', 'not_found', { param: 'record' });
  const reason = util.squash(util.text(p, 'reason', 2000, ''));
  if (reason === '') throw util.fail(400, 'Write the reason the person reads: what blocks it and who can do it.', 'missing_param', { param: 'reason' });
  const a = stateOf(rec, t.job);
  if (a === null) throw util.fail(409, 'Nobody asked you for ' + t.job + ' on this ' + t.record + '.', 'not_asked');
  if ((a.ended_at || '') !== '') return { ask: view(rec, t.job), ended: false, message: 'The ask was already closed (' + (a.outcome || 'done') + ').' };
  end(ctx.app, rec, t.job, 'needs_person', reason);
  if (a.by) {
    try {
      L('lib_notify').notify(ctx.app, [a.by], { kind: 'agent', title: 'Your AI agent needs a person: ' + t.title, body: reason, link: '#/inbox?view=agent', ref: 'ask-end|' + t.job + '|' + rec.id });
    } catch (err) {
      // the asker may be a staff member without a back-office account
    }
  }
  L('lib_audit').note(ctx, { collection: t.collection, record: rec.id, summary: 'Your AI agent closed the ask ' + t.title + ': ' + util.clip(reason, 160) });
  return { ask: view(ctx.app.findRecordById(t.collection, rec.id), t.job), ended: true };
}

/* ----------------------------------------------------- deferred sends */

const DEFERRED = 'ro_agent_deferred';

/**
 * The minute job: an ask the cooldown or the hourly cap held back is sent
 * once, oldest first, one per job per minute. Nothing else ever fires from here.
 */
function sendDeferred(app) {
  const flag = app.store().get(DEFERRED);
  if (flag === false) return 0;
  const util = u();
  let sent = 0;
  let left = false;
  const done = {};
  for (const r of util.rows(app, "SELECT id, job, collection, record FROM asks WHERE request = '' AND ended_at = '' ORDER BY asked_at LIMIT 50", { id: '', job: '', collection: '', record: '' })) {
    if (done[r.job]) {
      left = true;
      continue;
    }
    done[r.job] = true;
    if (jobs()[r.job] === undefined || !app.hasTable(r.collection)) continue;
    const rec = util.byId(app, r.collection, r.record);
    if (rec === null) continue;
    const a = stateOf(rec, r.job);
    if (a === null || (a.request || '') !== '' || (a.ended_at || '') !== '') continue;
    const fired = fireOnce(app, r.job, rec, a);
    if (fired && fired.ok === true) {
      a.request = fired.id;
      store(app, rec, r.job, a);
      sent++;
    } else left = true;
  }
  app.store().set(DEFERRED, left);
  return sent;
}

/* ------------------------------------------------------------- ops */

/** agent.retry: a person asks again, once, after an ask ended or went unanswered for 24 hours. */
function retryOp(ctx, p) {
  const util = u();
  const job = util.req(p, 'job');
  const t = def(job);
  const col = util.str(p, 'collection', '');
  if (col !== '' && col !== t.collection) throw util.fail(400, job + ' is about ' + t.collection + ', not ' + col + '.', 'invalid_param', { param: 'collection' });
  const rec = util.byId(ctx.app, t.collection, util.req(p, 'record'));
  if (rec === null) throw util.fail(404, 'No such ' + t.record + '.', 'not_found');
  if (t.may !== '') call(t.may, ctx, rec);
  else {
    const prev = stateOf(rec, job);
    if (prev !== null && prev.by && prev.by !== ctx.memberId && prev.by !== ctx.staffId && !L('lib_auth').can(ctx, 'admin', 'edit')) throw util.fail(403, 'Only the person who asked (or an administrator) asks again.', 'not_permitted');
  }
  const r = ask(ctx, rec, job, { retry: true, defer: true });
  L('lib_audit').note(ctx, { collection: t.collection, record: rec.id, summary: 'Asked your AI agent again: ' + t.title, after: { job: job, request: r.request } });
  return { ask: view(ctx.app.findRecordById(t.collection, rec.id), job), asked: r.asked === true };
}

/** agent.triggers: what wakes your AI agent, in plain words, with the automatic switches. */
function triggersOp(ctx) {
  const s = L('lib_settings').row(ctx.app);
  const on = automaticOf(ctx.app, s);
  const all = jobs();
  return {
    jobs: Object.keys(all).map((k) => ({
      job: k,
      module: all[k].module,
      title: all[k].title,
      param: all[k].param,
      collection: all[k].collection,
      record: all[k].record,
      cooldown_seconds: all[k].cooldown,
      // The recipe's first op: it answers already_done when the ask was closed another way.
      first: all[k].first,
      automatic: all[k].automatic ? { key: all[k].automatic.key, label: all[k].automatic.label, tip: all[k].automatic.tip, on: on[all[k].automatic.key] === true } : null,
    })),
    automatic: automaticList(ctx.app, s),
    open_hours: OPEN_HOURS,
  };
}

/** Counts for the shell: asks in flight, and unanswered ones a person may retry. */
function counts(app, sinceIso) {
  const util = u();
  const cut = new Date(Date.now() - OPEN_HOURS * 3600000).toISOString();
  return {
    open: util.count(app, "SELECT COUNT(*) AS n FROM asks WHERE ended_at = '' AND asked_at > {:c}", { c: cut }),
    unanswered: util.count(app, "SELECT COUNT(*) AS n FROM asks WHERE ended_at = '' AND asked_at <= {:c}", { c: cut }),
  };
}

/** Rows of the asks mirror for the Inbox: open, unanswered (Retry) or ended. */
function asksList(app, filter, limit, bind) {
  const util = u();
  const cut = new Date(Date.now() - OPEN_HOURS * 3600000).toISOString();
  const where = filter === 'open' ? "ended_at = '' AND asked_at > {:c}" : filter === 'unanswered' ? "ended_at = '' AND asked_at <= {:c}" : filter === 'ended' ? "ended_at != ''" : '1=1';
  const all = jobs();
  return util
    .rows(app, 'SELECT id, job, collection, record, label, outlet, request, asked_at, by, by_name, source, ended_at, outcome, result FROM asks WHERE ' + where + ' ORDER BY asked_at DESC LIMIT ' + (limit || 50), { id: '', job: '', collection: '', record: '', label: '', outlet: '', request: '', asked_at: '', by: '', by_name: '', source: '', ended_at: '', outcome: '', result: '' }, Object.assign({ c: cut }, bind || {}))
    .map((r) => ({
      id: r.id,
      job: r.job,
      title: all[r.job] ? all[r.job].title : r.job,
      collection: r.collection,
      record: r.record,
      label: r.label,
      outlet: r.outlet,
      request: r.request,
      asked_at: r.asked_at,
      by: r.by,
      by_name: r.by_name,
      source: r.source,
      ended_at: r.ended_at,
      outcome: r.outcome,
      result: r.result,
      open: r.ended_at === '' && ageHours(r.asked_at) < OPEN_HOURS,
      can_retry: !(r.ended_at === '' && ageHours(r.asked_at) < OPEN_HOURS),
    }));
}

/* -------------------------------------------------------- questions */

function questionView(app, q) {
  return {
    id: q.id,
    question: q.getString('question'),
    context: q.getString('context'),
    outlet: q.getString('outlet'),
    status: q.getString('status'),
    answer: q.getString('answer'),
    answered_at: q.getString('answered_at'),
    asked_by: q.getString('asked_by'),
    asked_by_name: q.getString('asked_by_name'),
    ask: view(q, 'question_asked'),
    created: q.getString('created'),
  };
}

function questionRef(app, id) {
  const q = u().byId(app, 'agent_questions', String(id || ''));
  if (q === null) throw u().fail(404, 'No question ' + id + '. Run questions.list.', 'not_found');
  return q;
}

/** Who may ask again about a question: the person who asked, or an administrator. */
function mayAskQuestion(ctx, q) {
  if (ctx.isAgent || (q.getString('asked_by') !== ctx.memberId && !L('lib_auth').can(ctx, 'admin', 'edit'))) throw u().fail(403, 'Only the person who asked (or an administrator) asks again.', 'not_permitted');
}

/** questions.ask: a person asks your AI agent something (one question, one fire). */
function questionAsk(ctx, p) {
  const util = u();
  if (ctx.member === null) throw util.fail(403, 'Questions to your AI agent are asked from the back office.', 'not_permitted');
  const question = util.text(p, 'question', 4000, '');
  if (util.squash(question) === '') throw util.fail(400, 'Write the question for your AI agent.', 'missing_param', { param: 'question' });
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const q = util.newRecord(ctx.app, 'agent_questions');
  q.set('question', question);
  q.set('context', util.text(p, 'context', 300, ''));
  q.set('outlet', outlet ? outlet.id : '');
  q.set('status', 'asked');
  q.set('asked_by', ctx.memberId || '');
  q.set('asked_by_name', ctx.name || '');
  q.set('agent_asks', {});
  ctx.app.save(q);
  const r = ask(ctx, q, 'question_asked', { defer: true });
  L('lib_audit').note(ctx, { collection: 'agent_questions', record: q.id, summary: 'Asked your AI agent: ' + util.clip(util.squash(question), 160), after: { job: 'question_asked', request: r.request } });
  return { question: questionView(ctx.app, ctx.app.findRecordById('agent_questions', q.id)) };
}

function questionList(ctx, p) {
  const util = u();
  const where = [];
  const bind = {};
  const status = util.oneOf(p, 'status', ['asked', 'answered', 'cancelled', 'all'], 'all');
  if (status !== 'all') {
    where.push('status = {:s}');
    bind.s = status;
  }
  const all = ctx.isAgent || (L('lib_auth').can(ctx, 'admin', 'view') && util.bool(p, 'everyone', false));
  if (!all) {
    where.push('asked_by = {:m}');
    bind.m = ctx.memberId || '-';
  }
  const pg = util.page(p, 30, 200);
  const w = where.length > 0 ? where.join(' && ') : '1=1';
  const rows = util.findMany(ctx.app, 'agent_questions', w, '-created', pg.limit + pg.offset, bind).slice(pg.offset);
  const sqlWhere = where.length > 0 ? ' WHERE ' + where.join(' AND ') : '';
  return { questions: rows.map((q) => questionView(ctx.app, q)), total: util.count(ctx.app, 'SELECT COUNT(*) AS n FROM agent_questions' + sqlWhere, bind) };
}

function questionGet(ctx, p) {
  const q = questionRef(ctx.app, u().req(p, 'question'));
  if (!ctx.isAgent && q.getString('asked_by') !== ctx.memberId && !L('lib_auth').can(ctx, 'admin', 'view')) throw u().fail(403, 'You cannot see this question.', 'not_permitted');
  return { question: questionView(ctx.app, q) };
}

/** questions.answer (your AI agent): the answer goes to the person who asked. */
function questionAnswer(ctx, p) {
  const util = u();
  if (!ctx.isAgent) throw util.fail(403, 'questions.answer is for your AI agent.', 'not_permitted');
  const q = questionRef(ctx.app, util.req(p, 'question'));
  if (q.getString('status') === 'cancelled') throw util.fail(409, 'The person cancelled this question.', 'conflict');
  const answer = util.text(p, 'answer', 20000, '');
  if (util.squash(answer) === '') throw util.fail(400, 'Write the answer.', 'missing_param', { param: 'answer' });
  q.set('answer', answer);
  q.set('status', 'answered');
  q.set('answered_at', util.nowIso());
  ctx.app.save(q);
  end(ctx.app, q, 'question_asked', 'done', util.clip(util.squash(answer), 300));
  if (q.getString('asked_by') !== '') L('lib_notify').notify(ctx.app, [q.getString('asked_by')], { kind: 'agent', title: 'Your AI agent answered: ' + util.clip(util.squash(q.getString('question')), 120), body: util.clip(answer, 600), link: '#/inbox?view=agent', ref: 'question|' + q.id });
  L('lib_audit').note(ctx, { collection: 'agent_questions', record: q.id, summary: 'Your AI agent answered: ' + util.clip(util.squash(q.getString('question')), 160) });
  return { question: questionView(ctx.app, ctx.app.findRecordById('agent_questions', q.id)) };
}

function questionCancel(ctx, p) {
  const util = u();
  const q = questionRef(ctx.app, util.req(p, 'question'));
  if (q.getString('asked_by') !== ctx.memberId && !L('lib_auth').can(ctx, 'admin', 'edit')) throw util.fail(403, 'Only the person who asked (or an administrator) cancels a question.', 'not_permitted');
  if (q.getString('status') !== 'asked') return { question: questionView(ctx.app, q) };
  q.set('status', 'cancelled');
  ctx.app.save(q);
  end(ctx.app, q, 'question_asked', 'cancelled');
  L('lib_audit').note(ctx, { collection: 'agent_questions', record: q.id, summary: 'Cancelled a question to your AI agent' });
  return { question: questionView(ctx.app, ctx.app.findRecordById('agent_questions', q.id)) };
}

module.exports = {
  OPEN_HOURS: OPEN_HOURS,
  jobs: jobs,
  def: def,
  warm: warm,
  automaticDefs: automaticDefs,
  automaticOf: automaticOf,
  automaticList: automaticList,
  automatic: automatic,
  stateOf: stateOf,
  isOpen: isOpen,
  view: view,
  openView: openView,
  ask: ask,
  end: end,
  endAll: endAll,
  delivered: delivered,
  alreadyDone: alreadyDone,
  alreadyDoneNote: alreadyDoneNote,
  refreshAsks: refreshAsks,
  askEndOp: askEndOp,
  sendDeferred: sendDeferred,
  counts: counts,
  asksList: asksList,
  retryOp: retryOp,
  triggersOp: triggersOp,
  mayAskQuestion: mayAskQuestion,
  questionAsk: questionAsk,
  questionList: questionList,
  questionGet: questionGet,
  questionAnswer: questionAnswer,
  questionCancel: questionCancel,
};
