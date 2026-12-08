/// <reference path="../pb_data/types.d.ts" />
/**
 * Food safety housekeeping (plain code, run by the kernel's minute job
 * through cron_safety.js; never fires a trigger or asks your AI agent):
 *
 *   markMissed(app, ms)    a live checklist due on a trading day that is over
 *                          and was not signed: its run is marked missed (made
 *                          when nobody opened it); the administrators are told
 *   certNotices(app, ms)   a certificate within the outlet's reminder days of
 *                          its expiry is announced once, an expired one once
 *
 * `ms` is the instant to act at (now by default; tests pass their own).
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function S() {
  return L('lib_safety');
}

const LOOK_BACK = 7;

function markMissed(app, ms) {
  const util = u();
  const C = L('lib_safety_checklists');
  const at = ms === undefined || ms === null ? Date.now() : ms;
  let marked = 0;
  for (const o of util.findMany(app, 'outlets', 'active = true', 'sort,created', 0)) {
    const clk = S().clock(app, o.id, at);
    const first = util.dayAdd(clk.day, -LOOK_BACK);
    const lists = util.findMany(app, 'checklists', "outlet = {:o} && status = 'active'", '', 500, { o: o.id });
    const runs = util.findMany(app, 'checklist_runs', 'outlet = {:o} && day >= {:f} && day < {:t}', '', 5000, { o: o.id, f: first, t: clk.day });
    const have = {};
    for (const r of runs) have[r.getString('checklist') + ':' + r.getString('day')] = r;
    const missed = [];
    app.runInTransaction((tx) => {
      for (const r of runs) {
        if (r.getString('status') !== 'open') continue;
        const x = tx.findRecordById('checklist_runs', r.id);
        x.set('status', 'missed');
        tx.save(x);
        missed.push(x);
      }
      for (const cl of lists) {
        for (let d = first; d < clk.day; d = util.dayAdd(d, 1)) {
          if (!C.scheduled(cl, d) || have[cl.id + ':' + d] !== undefined) continue;
          if (cl.getString('created') !== '' && S().msOf(cl.getString('created')) > S().dueAt(clk, d, C.scheduleOf(cl).due)) continue;
          try {
            missed.push(C.makeRun(tx, cl, d, clk, 'missed', ''));
          } catch (err) {
            // A run made meanwhile for that day (unique checklist and day): leave it.
          }
        }
      }
    });
    for (const r of missed) {
      marked++;
      try {
        L('lib_notify').toAdmins(app, { kind: 'safety_missed', title: r.getString('name') + ' missed (' + r.getString('day') + ')', body: o.getString('name'), link: '#/safety/run/' + r.id, ref: 'missed:' + r.id });
      } catch (err) {
        console.error('[ro] safety missed notice failed:', err);
      }
    }
  }
  return marked;
}

function recipients(app, staffId) {
  const util = u();
  const ids = L('lib_auth')
    .admins(app)
    .map((m) => m.id);
  if (staffId) {
    const s = util.byId(app, 'staff', staffId);
    if (s !== null && s.getString('member') !== '' && ids.indexOf(s.getString('member')) < 0) ids.push(s.getString('member'));
  }
  return ids;
}

function certNotices(app, ms) {
  const util = u();
  const at = ms === undefined || ms === null ? Date.now() : ms;
  const first = util.findOne(app, 'outlets', 'active = true', {});
  if (first === null) return 0;
  let sent = 0;
  const rows = util.findMany(app, 'certificates', "active = true && expires != ''", 'expires', 5000);
  for (const c of rows) {
    const oid = c.getString('outlet') !== '' ? c.getString('outlet') : first.id;
    const today = S().clock(app, oid, at).local.day;
    const remind = S().settingsOf(app, oid).remind_days;
    const exp = c.getString('expires');
    const left = util.daysBetween(today, exp);
    const staff = c.getString('staff') !== '' ? util.byId(app, 'staff', c.getString('staff')) : null;
    const whose = staff !== null ? ' of ' + (staff.getString('display_name') || staff.getString('name')) : '';
    if (left < 0 && c.getString('notice_expired') !== exp) {
      L('lib_notify').notify(app, recipients(app, c.getString('staff')), { kind: 'safety_cert_expired', title: c.getString('name') + whose + ' expired on ' + exp, body: c.getString('number'), link: '#/safety/certificates?certificate=' + c.id, ref: 'cert_expired:' + c.id + ':' + exp });
      c.set('notice_expired', exp);
      if (c.getString('notice_30') !== exp) c.set('notice_30', exp);
      app.save(c);
      sent++;
    } else if (left >= 0 && left <= remind && c.getString('notice_30') !== exp) {
      L('lib_notify').notify(app, recipients(app, c.getString('staff')), { kind: 'safety_cert_soon', title: c.getString('name') + whose + ' expires on ' + exp, body: c.getString('number'), link: '#/safety/certificates?certificate=' + c.id, ref: 'cert_soon:' + c.id + ':' + exp });
      c.set('notice_30', exp);
      app.save(c);
      sent++;
    }
  }
  return sent;
}

module.exports = { markMissed: markMissed, certNotices: certNotices };
