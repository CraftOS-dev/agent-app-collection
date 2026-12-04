/// <reference path="../pb_data/types.d.ts" />
/**
 * The minute job (hooks.pb.js) runs every entry of every pb_hooks/cron_*.js
 * whose five-field schedule matches this minute read in the user's zone:
 *
 *   module.exports = [{ name: 'send_due', schedule: '* * * * *', fn: 'lib_send.sendDue' }];
 *
 * Each job is fn(app), run on its own (one failing job never stops the
 * others); the last run of each is kept in settings.cron for app.status.
 */

let _jobs = null;

/** Every job of every cron_*.js (read once per runtime). */
function jobs() {
  if (_jobs === null) {
    const out = [];
    const files = [];
    for (const f of $os.readDir(__hooks)) {
      const n = f.name();
      if (/^cron_[a-z0-9_]+\.js$/.test(n)) files.push(n);
    }
    files.sort();
    for (const n of files) for (const j of require(`${__hooks}/${n}`)) out.push(j);
    _jobs = out;
  }
  return _jobs;
}

function noteRuns(app, runs) {
  const u = require(`${__hooks}/lib_util.js`);
  const r = u.one(app, 'SELECT id, cron FROM settings ORDER BY created LIMIT 1', { id: '', cron: '' });
  if (r === null) return;
  let v = {};
  try {
    v = JSON.parse(r.cron || '{}') || {};
  } catch {
    v = {};
  }
  for (const k of Object.keys(runs)) v[k] = runs[k];
  u.exec(app, 'UPDATE settings SET cron = {:c} WHERE id = {:id}', { c: JSON.stringify(v), id: r.id });
}

/** Run every job due this minute; answers [{ name, ok, ms, result | error }]. */
function runDue(app) {
  const u = require(`${__hooks}/lib_util.js`);
  if (!app.hasTable('settings')) return [];
  const now = u.nowMs();
  const D = require(`${__hooks}/lib_eng_days.js`);
  const zone = u.zoneOf(app);
  const local = new Date(now + D.offsetMinutes(zone, now) * 60000);
  const ran = [];
  const runs = {};
  for (const j of jobs()) {
    if (!u.cronHit(u.cronParse(j.schedule), local)) continue;
    const t0 = Date.now();
    try {
      const parts = j.fn.split('.');
      const result = require(`${__hooks}/${parts[0]}.js`)[parts[1]](app);
      ran.push({ name: j.name, ok: true, ms: Date.now() - t0, result: result === undefined ? null : result });
    } catch (err) {
      console.error('[oo] cron ' + j.name + ' failed:', err);
      ran.push({ name: j.name, ok: false, ms: Date.now() - t0, error: String((err && err.message) || err) });
    }
    runs[j.name] = new Date(now).toISOString();
  }
  if (Object.keys(runs).length > 0) noteRuns(app, runs);
  return ran;
}

module.exports = { jobs: jobs, runDue: runDue };
