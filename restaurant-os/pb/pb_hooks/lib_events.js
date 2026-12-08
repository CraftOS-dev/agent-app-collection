/// <reference path="../pb_data/types.d.ts" />
/**
 * Events between modules, by subscription (BUILD_SPEC 3.4). Each module
 * ships pb_hooks/events_<module>.js, plain data:
 *
 *   module.exports = {
 *     on: { 'check.fired': 'lib_kitchen.onFire', 'outlet.created': ['lib_menu.onOutlet'] },
 *     setup: [{ key: 'menu', label: 'Menu', to: '#/menu', done: 'lib_menu.setupDone' }],
 *   };
 *
 * emit(ctx, name, payload) calls every subscriber of `name` as
 * fn(ctx, payload), each in its own try: errors are logged and returned
 * with the results, never swallowed. A subscriber may answer a value (for
 * example { block: 'reason' } to 'outlet.currency'). setupSteps() lists
 * the setup checklist steps modules add (done(app, outletId) -> bool).
 *
 * Module cron jobs: pb_hooks/cron_<module>.js exports
 * [{ name, schedule: 'm h dom mon dow' (UTC), fn: 'lib_x.fn' }], run by the
 * kernel's minute job (runDue). A cron job never fires a trigger.
 */

let cache = null;

function files(prefix) {
  const out = [];
  const re = new RegExp('^' + prefix + '_[a-z0-9_]+\\.js$');
  for (const f of $os.readDir(__hooks)) {
    const n = f.name();
    if (re.test(n)) out.push(n.slice(0, -3));
  }
  out.sort();
  return out;
}

function load() {
  const on = {};
  const setup = [];
  for (const f of files('events')) {
    const mod = require(`${__hooks}/${f}.js`);
    const m = f.slice('events_'.length);
    for (const ev of Object.keys(mod.on || {})) {
      const list = Array.isArray(mod.on[ev]) ? mod.on[ev] : [mod.on[ev]];
      if (on[ev] === undefined) on[ev] = [];
      for (const fn of list) on[ev].push({ module: m, fn: fn });
    }
    for (const st of mod.setup || []) {
      if (!st || typeof st.key !== 'string' || typeof st.done !== 'string') continue;
      setup.push({ module: m, key: st.key, label: String(st.label || st.key), to: String(st.to || '#/' + m), done: st.done });
    }
  }
  return { on: on, setup: setup };
}

const KEY_REG = 'ro_events_v1';
const KEY_CRON = 'ro_cron_v1';

function reg() {
  if (cache === null) cache = require(`${__hooks}/lib_util.js`).shared(KEY_REG, load);
  return cache;
}

// Subscribers by name, looked up once per runtime (require() costs about 1.6 ms a call).
const fns = {};
const mods = {};

function resolve(fnName) {
  if (fns[fnName] !== undefined) return fns[fnName];
  const parts = String(fnName).split('.');
  if (mods[parts[0]] === undefined) mods[parts[0]] = require(`${__hooks}/${parts[0]}.js`);
  const mod = mods[parts[0]];
  if (typeof mod[parts[1]] !== 'function') throw new Error('subscriber ' + fnName + ' is missing');
  // Called through the module at call time, so the module's own exports stay the one truth.
  const fn = function (a, b) {
    return mod[parts[1]](a, b);
  };
  fns[fnName] = fn;
  return fn;
}

/** Call every subscriber of `name`; returns [{ module, fn, ok, result | error }]. */
function emit(ctx, name, payload) {
  const subs = reg().on[name] || [];
  const out = [];
  for (const s of subs) {
    try {
      const result = resolve(s.fn)(ctx, payload);
      out.push({ module: s.module, fn: s.fn, ok: true, result: result === undefined ? null : result });
    } catch (err) {
      console.error('[ro] event ' + name + ' subscriber ' + s.fn + ' failed:', err);
      out.push({ module: s.module, fn: s.fn, ok: false, error: String((err && err.message) || err) });
    }
  }
  return out;
}

/** The setup steps modules add: [{ module, key, label, to, fn }]. */
function setupSteps() {
  return reg().setup.map((s) => ({ module: s.module, key: s.key, label: s.label, to: s.to, fn: resolve(s.done) }));
}

/** What subscribes to what (for app.status). */
function describe() {
  const r = reg();
  const on = {};
  for (const k of Object.keys(r.on)) on[k] = r.on[k].map((s) => s.fn);
  return { on: on, setup: r.setup.map((s) => s.key) };
}

/* ---------------------------------------------------------------- cron */

let cronCache = null;

function loadCron() {
  const out = [];
  for (const f of files('cron')) {
    const list = require(`${__hooks}/${f}.js`);
    for (const j of Array.isArray(list) ? list : []) out.push({ module: f.slice(5), name: String(j.name || ''), schedule: String(j.schedule || ''), fn: String(j.fn || '') });
  }
  return out;
}

/** Module cron jobs: [{ module, name, schedule, fn }]. */
function cronJobs() {
  if (cronCache === null) cronCache = require(`${__hooks}/lib_util.js`).shared(KEY_CRON, loadCron);
  return cronCache;
}

/** Boot: the subscriptions and cron jobs into the app store. */
function warm(app) {
  const u = require(`${__hooks}/lib_util.js`);
  u.sharedReset(app, KEY_REG);
  u.sharedReset(app, KEY_CRON);
  cache = null;
  cronCache = null;
  return { events: Object.keys(reg().on).length, setup: reg().setup.length, cron: cronJobs().length };
}

/** Run every module cron job whose schedule matches this minute (UTC); each in its own try. */
function runDue(app, ms) {
  const u = require(`${__hooks}/lib_util.js`);
  const ran = [];
  for (const j of cronJobs()) {
    if (!u.cronMatch(j.schedule, ms)) continue;
    const started = Date.now();
    try {
      resolve(j.fn)(app);
      ran.push({ name: j.name, ok: true, ms: Date.now() - started });
    } catch (err) {
      console.error('[ro] cron ' + j.name + ' (' + j.fn + ') failed:', err);
      ran.push({ name: j.name, ok: false, error: String((err && err.message) || err) });
    }
  }
  return ran;
}

module.exports = { warm: warm, files: files, emit: emit, setupSteps: setupSteps, describe: describe, cronJobs: cronJobs, runDue: runDue };
