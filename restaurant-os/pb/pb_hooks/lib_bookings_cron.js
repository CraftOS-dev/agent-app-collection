/// <reference path="../pb_data/types.d.ts" />
/**
 * Bookings' plain-code timekeeping (cron_bookings.js; never a trigger, never
 * your AI agent) and the guest messages it sends through lib_messaging
 * (purpose transactional, which needs no consent):
 *
 *   every minute  confirmations of new bookings, reminders at the outlet's
 *                 hours before (24 and 2 by default; a booking made after a
 *                 reminder's moment skips it), late marks and prompts to the
 *                 host at the grace, no-show prompts after it, the waitlist's
 *                 "you are on the list" and "your table is ready" texts that
 *                 did not go at once
 *   every hour    slow shifts: each shift a day or two ahead is measured once,
 *                 when it comes within 48 hours, and one booked under the
 *                 outlet's threshold is written through lib_reach.noteSlowShift
 *
 * Exactly once: every send and prompt first claims its key in the record's
 * `reminders` (inside a transaction that reads the record again), then acts.
 * Each job takes `nowMs` so a test can run it at any moment.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function B() {
  return L('lib_bookings');
}

/* -------------------------------------------------------------- claims */

/** Mark `key` done on a record's reminders, once: true when this call claimed it (`also` may change the record, or answer false to leave it). */
function claim(app, collection, id, key, info, also) {
  let won = false;
  app.runInTransaction((t) => {
    const r = u().byId(t, collection, id);
    if (r === null) return;
    const rem = u().jsonOf(r, 'reminders', {}) || {};
    if (rem[key]) return;
    rem[key] = Object.assign({ at: u().nowIso() }, info || {});
    r.set('reminders', rem);
    if (also && also(r) === false) return;
    t.save(r);
    won = true;
  });
  return won;
}

function note(app, collection, id, key, info) {
  const r = u().byId(app, collection, id);
  if (r === null) return;
  const rem = u().jsonOf(r, 'reminders', {}) || {};
  rem[key] = Object.assign({}, rem[key] || {}, info);
  r.set('reminders', rem);
  app.save(r);
}

/* ------------------------------------------------------------ messages */

function link(app, path) {
  const base = L('lib_bookings_setup').linkBase(app);
  return base === '' ? '' : base + path;
}

/** Try the outlet's channels in order (a channel with no provider set up, or no address, passes to the next). */
function send(app, outletId, guest, phone, email, msg) {
  const pol = B().settingsOf(app, outletId).policies;
  let last = null;
  for (const ch of pol.channels) {
    const to = ch === 'email' ? email : phone;
    if (!to) continue;
    const m = L('lib_messaging').send(app, Object.assign({ outlet: outletId, guest: guest || undefined, channel: ch, to: to, purpose: 'transactional' }, msg));
    const status = m && typeof m.getString === 'function' ? m.getString('status') : m ? m.status : '';
    const error = m && typeof m.getString === 'function' ? m.getString('error') : m ? m.error : '';
    const id = m && m.id ? m.id : '';
    last = { channel: ch, status: status, message: id };
    const code = String(error || '').split(':')[0];
    if (status === 'blocked' && (code === 'no_provider' || code === 'no_address')) continue;
    return last;
  }
  return last === null ? { skipped: 'no_contact' } : last;
}

const BOOKING_TEMPLATES = { confirm: 'booking_confirmed', cancelled: 'booking_cancelled', changed: 'booking_confirmed', reminder: 'booking_reminder' };

/**
 * Send one message of a booking, once (key: confirm, h24, h2, cancelled, changed:<day>T<time>).
 * Answers what went, or null when it went before or the booking no longer needs it.
 */
function deliverBooking(app, id, key) {
  const util = u();
  const r = util.byId(app, 'bookings', id);
  if (r === null) return null;
  const st = r.getString('status');
  const kind = key === 'confirm' ? 'confirm' : key === 'cancelled' ? 'cancelled' : key.indexOf('changed:') === 0 ? 'changed' : 'reminder';
  if (kind === 'cancelled' ? st !== 'cancelled' : st !== 'booked' && st !== 'confirmed') return null;
  if (r.getString('source') === 'walk_in') return null;
  const outletId = r.getString('outlet');
  const phone = r.getString('phone');
  const email = r.getString('email');
  if (kind === 'confirm' && !B().settingsOf(app, outletId).policies.confirmation) {
    claim(app, 'bookings', id, key, { skipped: 'off' });
    return null;
  }
  if (phone === '' && email === '') {
    claim(app, 'bookings', id, key, { skipped: 'no_contact' });
    return null;
  }
  if (!claim(app, 'bookings', id, key, {})) return null;
  const o = util.byId(app, 'outlets', outletId);
  const vars = {
    name: r.getString('name'),
    first_name: r.getString('name').split(' ')[0],
    party: r.getInt('party'),
    day: Number.isNaN(B().msOf(r.getString('starts_at'))) ? r.getString('day') : util.localAt(util.zoneOf(app, outletId), B().msOf(r.getString('starts_at'))).day,
    time: r.getString('time'),
    outlet: o ? o.getString('name') : '',
    phone: o ? o.getString('phone') : '',
    link: r.getString('token') !== '' ? link(app, '#/p/booking/' + r.getString('token')) : '',
    hours: kind === 'reminder' ? Number(key.slice(1)) || 0 : 0,
  };
  let out;
  try {
    out = send(app, outletId, r.getString('guest'), phone, email, { template: BOOKING_TEMPLATES[kind], vars: vars, ref_collection: 'bookings', ref_id: id });
  } catch (err) {
    out = { error: String((err && err.message) || err).slice(0, 200) };
    console.error('[ro] booking message ' + key + ' failed:', err);
  }
  note(app, 'bookings', id, key, out);
  return out;
}

/** Send one waitlist text, once (key: joined, ready). */
function deliverWait(app, id, key) {
  const util = u();
  const w = util.byId(app, 'waitlist', id);
  if (w === null) return null;
  const st = w.getString('status');
  if (key === 'ready' ? st !== 'notified' : st !== 'waiting') return null;
  if (w.getString('phone') === '') {
    claim(app, 'waitlist', id, key, { skipped: 'no_contact' });
    return null;
  }
  if (!claim(app, 'waitlist', id, key, {})) return null;
  const o = util.byId(app, 'outlets', w.getString('outlet'));
  const vars = {
    name: w.getString('name'),
    first_name: w.getString('name').split(' ')[0],
    party: w.getInt('party'),
    quote: w.getInt('quote_min'),
    outlet: o ? o.getString('name') : '',
    link: link(app, '#/p/wait/status/' + w.getString('token')),
  };
  let out;
  try {
    out = send(app, w.getString('outlet'), w.getString('guest'), w.getString('phone'), '', { template: key === 'ready' ? 'table_ready' : 'waitlist_joined', vars: vars, ref_collection: 'waitlist', ref_id: id });
  } catch (err) {
    out = { error: String((err && err.message) || err).slice(0, 200) };
    console.error('[ro] waitlist message ' + key + ' failed:', err);
  }
  note(app, 'waitlist', id, key, out);
  return out;
}

/* ------------------------------------------------------------- prompts */

/** Members who run bookings at an outlet (bookings edit or more, the outlet in their outlets). */
function hostsOf(app, outletId) {
  const util = u();
  const auth = L('lib_auth');
  const roles = util.findMany(app, 'roles', '1=1', '', 0).filter((r) => auth.rank(auth.levelsOfRole(r).bookings) >= auth.rank('edit'));
  const out = [];
  for (const m of util.findMany(app, 'members', "status = 'active'", '', 0)) {
    if (!roles.some((r) => r.id === m.getString('role'))) continue;
    const outs = util.jsonOf(m, 'outlets', []) || [];
    const owner = roles.some((r) => r.id === m.getString('role') && r.getString('code') === 'owner');
    if (!owner && outs.length > 0 && outs.indexOf(outletId) < 0) continue;
    out.push(m.id);
  }
  return out;
}

function prompt(app, r, kind) {
  const who = r.getString('name') + ' (' + r.getInt('party') + ')';
  const title = kind === 'late' ? who + ' is late for ' + r.getString('time') : 'Mark ' + who + ' at ' + r.getString('time') + ' as a no-show?';
  L('lib_notify').notify(app, hostsOf(app, r.getString('outlet')), {
    kind: kind === 'late' ? 'booking_late' : 'booking_no_show',
    title: title,
    body: '',
    link: '#/bookings?booking=' + r.id,
    ref: 'booking:' + r.id + ':' + kind,
    facts: [
      { type: 'text', key: 'time', label: 'Time', value: r.getString('time') },
      { type: 'number', key: 'party', label: 'Party', value: r.getInt('party') },
    ],
  });
}

/* ---------------------------------------------------------------- jobs */

function rowsDue(app, sql, bind) {
  return u().rows(app, sql, { id: '', outlet: '', starts_at: '', created: '', reminders: '', status: '' }, bind);
}

/** Every minute (cron_bookings.js): messages, reminders, late marks, no-show prompts, waitlist texts. */
function minute(app, nowMs) {
  const util = u();
  const now = nowMs || Date.now();
  const pols = {};
  const pol = (o) => (pols[o] !== undefined ? pols[o] : (pols[o] = B().settingsOf(app, o).policies));
  const out = { confirm: 0, reminders: 0, late: 0, no_show: 0, waitlist: 0 };

  // Confirmations of bookings still to come.
  for (const r of rowsDue(app, "SELECT id, outlet, starts_at, created, reminders, status FROM bookings WHERE status IN ('booked', 'confirmed') AND source != 'walk_in' AND starts_at > {:n} AND json_extract(reminders, '$.confirm') IS NULL LIMIT 300", { n: B().pbDate(now) })) {
    if (deliverBooking(app, r.id, 'confirm') !== null) out.confirm++;
  }

  // Reminders at the outlet's hours before.
  for (const r of rowsDue(app, "SELECT id, outlet, starts_at, created, reminders, status FROM bookings WHERE status IN ('booked', 'confirmed') AND source != 'walk_in' AND starts_at > {:n} AND starts_at <= {:h} LIMIT 2000", { n: B().pbDate(now), h: B().pbDate(now + 73 * 3600000) })) {
    let rem = {};
    try {
      rem = JSON.parse(r.reminders || '{}') || {};
    } catch {
      rem = {};
    }
    const starts = B().msOf(r.starts_at);
    const made = B().msOf(r.created);
    for (const h of pol(r.outlet).reminder_hours) {
      const key = 'h' + h;
      const at = starts - h * 3600000;
      if (rem[key] || at > now) continue;
      if (made > at) claim(app, 'bookings', r.id, key, { skipped: 'booked_after' });
      else if (deliverBooking(app, r.id, key) !== null) out.reminders++;
    }
  }

  // Late marks and no-show prompts.
  for (const r of rowsDue(app, "SELECT id, outlet, starts_at, created, reminders, status FROM bookings WHERE status IN ('booked', 'confirmed', 'late') AND starts_at <= {:n} AND starts_at >= {:old} LIMIT 500", { n: B().pbDate(now - 5 * 60000), old: B().pbDate(now - 12 * 3600000) })) {
    const p = pol(r.outlet);
    const starts = B().msOf(r.starts_at);
    let rem = {};
    try {
      rem = JSON.parse(r.reminders || '{}') || {};
    } catch {
      rem = {};
    }
    if (r.status !== 'late') {
      if (now < starts + p.late_after_min * 60000) continue;
      const won = claim(app, 'bookings', r.id, 'late', {}, (rec) => {
        if (rec.getString('status') !== 'booked' && rec.getString('status') !== 'confirmed') return false;
        rec.set('status', 'late');
        rec.set('status_at', util.nowIso());
        return true;
      });
      if (won) {
        prompt(app, util.byId(app, 'bookings', r.id), 'late');
        out.late++;
      }
      continue;
    }
    const base = rem.snooze && rem.snooze.at ? B().msOf(rem.snooze.at) : starts;
    if (rem.no_show || now < base + (rem.snooze ? p.late_after_min : p.no_show_after_min) * 60000) continue;
    if (now < starts + p.no_show_after_min * 60000) continue;
    if (claim(app, 'bookings', r.id, 'no_show', {})) {
      prompt(app, util.byId(app, 'bookings', r.id), 'no_show');
      out.no_show++;
    }
  }

  // Waitlist texts that did not go at once.
  for (const w of util.rows(app, "SELECT id, status, reminders FROM waitlist WHERE status IN ('waiting', 'notified') AND created >= {:d} LIMIT 300", { id: '', status: '', reminders: '' }, { d: B().pbDate(now - 12 * 3600000) })) {
    let rem = {};
    try {
      rem = JSON.parse(w.reminders || '{}') || {};
    } catch {
      rem = {};
    }
    if (w.status === 'notified' && !rem.ready && deliverWait(app, w.id, 'ready') !== null) out.waitlist++;
    if (w.status === 'waiting' && !rem.joined && deliverWait(app, w.id, 'joined') !== null) out.waitlist++;
  }
  return out;
}

/**
 * Every hour: shifts between 24 and 48 hours ahead are measured once (booked covers against
 * the shift's capacity); one under the outlet's threshold becomes a slow-shift record.
 */
function hourly(app, nowMs) {
  const util = u();
  const now = nowMs || Date.now();
  const out = [];
  const outlets = util.rows(app, 'SELECT DISTINCT outlet FROM booking_shifts WHERE active = TRUE', { outlet: '' });
  for (const row of outlets) {
    const outletId = row.outlet;
    const local = B().nowAt(app, outletId, now);
    const shifts = B().shiftsOf(app, outletId, false);
    const tables = B().tablesOf(app, outletId);
    const pol = B().settingsOf(app, outletId).policies;
    for (let i = 0; i <= 3; i++) {
      const day = util.dayAdd(local.day, i);
      for (const s of B().shiftsOn(shifts, day)) {
        const start = B().instant(app, outletId, day, B().startOf(s));
        if (start <= now + 24 * 3600000 || start > now + 48 * 3600000) continue;
        const key = day + '|' + s.id;
        // A shift past midnight takes the times from its first seating on and up to its last (after midnight).
        const span = B().crossing(s) ? '(time >= {:f} OR time <= {:t})' : 'time >= {:f} AND time <= {:t}';
        const booked = util.count(app, "SELECT CAST(COALESCE(SUM(party), 0) AS INTEGER) AS n FROM bookings WHERE outlet = {:o} AND day = {:d} AND " + span + " AND source != 'walk_in' AND status IN ('booked', 'confirmed', 'late', 'seated', 'finished')", { o: outletId, d: day, f: s.from, t: s.to });
        const capacity = B().capacityOf(s, tables);
        const fill = capacity > 0 ? Math.round((booked * 100) / capacity) : 100;
        let won = false;
        app.runInTransaction((t) => {
          const rec = B().settingsRec(t, outletId);
          const checked = util.jsonOf(rec, 'checked', {}) || {};
          if (checked[key]) return;
          checked[key] = { at: util.nowIso(), fill_pct: fill, booked: booked, capacity: capacity };
          const keep = {};
          for (const k of Object.keys(checked)) if (k.slice(0, 10) >= util.dayAdd(local.day, -2)) keep[k] = checked[k];
          rec.set('checked', keep);
          t.save(rec);
          won = true;
        });
        if (!won) continue;
        if (capacity > 0 && fill < pol.slow_fill_pct) {
          L('lib_reach').noteSlowShift(app, { outlet: outletId, day: day, period: s.name, shift: s.id, booked_covers: booked, capacity: capacity, fill_pct: fill });
          out.push({ outlet: outletId, day: day, shift: s.name, fill_pct: fill });
        }
      }
    }
  }
  return out;
}

module.exports = { claim: claim, deliverBooking: deliverBooking, deliverWait: deliverWait, hostsOf: hostsOf, minute: minute, hourly: hourly };
