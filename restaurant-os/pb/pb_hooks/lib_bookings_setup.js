/// <reference path="../pb_data/types.d.ts" />
/**
 * What shapes the booking book of an outlet (cat_bookings_setup.js): booking
 * shifts (days, first and last seating, slot, pacing, turn times, the largest
 * party taken online, online or phone only), blocks (closed hours or tables
 * held on a day), and the booking settings (policies: late and no-show
 * grace, reminder hours, message channels, cancel window, deposit policy,
 * slow-shift threshold; the public page and remote waitlist).
 *
 * New outlets start with no shifts; "Lunch and Dinner" makes the two usual
 * ones in one step (every day, 15-minute slots, 10 covers a slot, turns
 * 75/90/120/150 minutes), each editable after.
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

const SLOTS = [15, 30, 60];
const DEFAULTS = [
  { name: 'Lunch', from: '11:30', to: '14:00' },
  { name: 'Dinner', from: '17:30', to: '21:30' },
];

function audit(ctx, collection, id, outlet, summary, extra) {
  ctx.auditInfo = Object.assign({ collection: collection, record: id, outlet: outlet, summary: summary }, extra || {});
}

/* --------------------------------------------------------------- shifts */

function shiftRef(ctx, id) {
  const util = u();
  const r = util.byId(ctx.app, 'booking_shifts', String(id || '').trim());
  if (r === null) throw util.fail(404, 'No booking shift ' + String(id || '') + '. Run booking-shifts.list to see them.', 'not_found', { param: 'shift' });
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

function daysOf(p) {
  const util = u();
  const list = util.list(p, 'days');
  if (list === undefined) return undefined;
  const out = [];
  for (const d of list) {
    const n = Number(d);
    if (!Number.isInteger(n) || n < 1 || n > 7) throw util.fail(400, 'days are weekdays 1 (Monday) to 7 (Sunday).', 'invalid_param', { param: 'days' });
    if (out.indexOf(n) < 0) out.push(n);
  }
  if (out.length === 0) throw util.fail(400, 'Pick at least one day.', 'invalid_param', { param: 'days' });
  return out.sort((a, b) => a - b);
}

function pacingOf(p, from, to) {
  const util = u();
  if (!util.has(p, 'pacing')) return undefined;
  const raw = util.obj(p, 'pacing');
  const out = { default_covers: null, per_slot: {} };
  const d = raw.default_covers;
  if (d !== null && d !== undefined && d !== '') {
    const n = Number(d);
    if (!Number.isInteger(n) || n < 0 || n > 999) throw util.fail(400, 'pacing.default_covers is a whole number from 0 to 999 (empty: no cap).', 'invalid_param', { param: 'pacing' });
    out.default_covers = n;
  }
  const per = raw.per_slot && typeof raw.per_slot === 'object' ? raw.per_slot : {};
  for (const k of Object.keys(per)) {
    if (!util.isTime(k)) throw util.fail(400, 'pacing.per_slot keys are times HH:MM.', 'invalid_param', { param: 'pacing' });
    if (from && to && !inShift(k, from, to)) continue;
    const v = per[k];
    if (v === null || v === '') continue;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 999) throw util.fail(400, 'pacing.per_slot values are whole numbers from 0 to 999.', 'invalid_param', { param: 'pacing' });
    out.per_slot[k] = n;
  }
  return out;
}

function turnOf(p) {
  const util = u();
  if (!util.has(p, 'turn')) return undefined;
  const raw = util.obj(p, 'turn');
  const out = {};
  for (const b of B().BANDS) {
    const v = raw[b] === undefined || raw[b] === null || raw[b] === '' ? B().DEFAULT_TURN[b] : Number(raw[b]);
    if (!Number.isInteger(v) || v < 15 || v > 480) throw util.fail(400, 'turn.' + b + ' is minutes from 15 to 480.', 'invalid_param', { param: 'turn' });
    out[b] = v;
  }
  for (const k of Object.keys(raw)) if (B().BANDS.indexOf(k) < 0) throw util.fail(400, 'turn takes ' + B().BANDS.join(', ') + '.', 'invalid_param', { param: 'turn' });
  return out;
}

/** Is a time of the clock within a shift's seatings (past midnight for a late shift)? */
function inShift(k, from, to) {
  const m = B().mins(k);
  const f = B().mins(from);
  const t = B().mins(to);
  return t < f ? m >= f || m <= t : m >= f && m <= t;
}

/** The clock a shift takes on its own weekday and, past midnight, on the next one: [[weekday offset, from, to]]. */
function clockOf(from, to) {
  const f = B().mins(from);
  const t = B().mins(to);
  return t < f ? [[0, f, 1439], [1, 0, t]] : [[0, f, t]];
}

/**
 * Refuse a shift that overlaps another active one (a time must belong to one shift), on a shared
 * day and, for a shift past midnight, on the next morning (Friday's 20:00 to 02:00 holds Saturday
 * 00:00 to 02:00).
 */
function noOverlap(app, outletId, id, days, from, to, active) {
  if (!active) return;
  const mine = clockOf(from, to);
  for (const s of B().shiftsOf(app, outletId, false)) {
    if (s.id === id) continue;
    for (const a of mine)
      for (const b of clockOf(s.from, s.to))
        for (const d of days) {
          const day = ((d - 1 + a[0]) % 7) + 1;
          const other = s.days.some((x) => ((x - 1 + b[0]) % 7) + 1 === day);
          if (other && a[1] <= b[2] && b[1] <= a[2]) throw u().fail(409, 'This overlaps ' + s.name + ' (' + s.from + ' to ' + s.to + ').', 'overlap', { shift: s.id });
        }
  }
}

function apply(ctx, r, p, creating) {
  const util = u();
  const app = ctx.app;
  if (creating || util.has(p, 'name')) {
    const name = util.squash(util.text(p, 'name', 60, ''));
    if (name === '') throw util.fail(400, 'name is required, e.g. Dinner.', 'missing_param', { param: 'name' });
    r.set('name', name);
  }
  const from = L('lib_bookings_ops').timeOf(p, 'from', creating) || r.getString('from');
  const to = L('lib_bookings_ops').timeOf(p, 'to', creating) || r.getString('to');
  // A shift may pass midnight (20:00 to 02:00): its night belongs to the same trading day, so its last seating is by the outlet's cutoff.
  const cut = B().cutOf(app, r.getString('outlet'));
  if (B().mins(to) < B().mins(from) && B().mins(to) > cut) throw util.fail(400, 'A shift past midnight has its last seating by the trading day cutoff (' + B().hhmm(cut) + ').', 'invalid_param', { param: 'to' });
  r.set('from', from);
  r.set('to', to);
  const days = daysOf(p);
  if (days !== undefined) r.set('days', days);
  else if (creating) r.set('days', [1, 2, 3, 4, 5, 6, 7]);
  if (util.has(p, 'slot_min') || creating) {
    const s = util.int(p, 'slot_min', 15, 5, 60);
    if (SLOTS.indexOf(s) < 0) throw util.fail(400, 'slot_min is 15, 30 or 60.', 'invalid_param', { param: 'slot_min' });
    r.set('slot_min', s);
  }
  const pacing = pacingOf(p, from, to);
  if (pacing !== undefined) r.set('pacing', pacing);
  else if (creating) r.set('pacing', { default_covers: B().DEFAULT_PACING, per_slot: {} });
  const turn = turnOf(p);
  if (turn !== undefined) r.set('turn', turn);
  else if (creating) r.set('turn', Object.assign({}, B().DEFAULT_TURN));
  if (util.has(p, 'max_party') || creating) r.set('max_party', util.int(p, 'max_party', 8, 0, 200));
  if (util.has(p, 'online') || creating) r.set('online', util.bool(p, 'online', true));
  if (util.has(p, 'active') || creating) r.set('active', util.bool(p, 'active', true));
  const days2 = util.jsonOf(r, 'days', []) || [];
  noOverlap(app, r.getString('outlet'), r.id, days2, r.getString('from'), r.getString('to'), r.getBool('active'));
}

function listOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return { shifts: B().shiftsOf(ctx.app, outlet.id, true), measured: B().measuredTurns(ctx.app, outlet.id, 60), defaults: { turn: B().DEFAULT_TURN, pacing: B().DEFAULT_PACING, slot_min: 15 } };
}

function addOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const r = util.newRecord(ctx.app, 'booking_shifts');
  r.set('outlet', outlet.id);
  r.set('sort', util.count(ctx.app, 'SELECT CAST(COALESCE(MAX(sort), 0) AS INTEGER) AS n FROM booking_shifts WHERE outlet = {:o}', { o: outlet.id }) + 1);
  apply(ctx, r, p, true);
  ctx.app.save(r);
  audit(ctx, 'booking_shifts', r.id, outlet.id, 'Added the booking shift ' + r.getString('name'));
  return B().shiftView(r);
}

/** booking-shifts.defaults: Lunch and Dinner in one step, when the outlet has no shift yet. */
function defaultsOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  if (B().shiftsOf(ctx.app, outlet.id, true).length > 0) throw util.fail(409, 'This outlet has booking shifts already.', 'conflict');
  ctx.app.runInTransaction((t) => {
    DEFAULTS.forEach((d, i) => {
      const r = util.newRecord(t, 'booking_shifts');
      r.set('outlet', outlet.id);
      r.set('name', d.name);
      r.set('days', [1, 2, 3, 4, 5, 6, 7]);
      r.set('from', d.from);
      r.set('to', d.to);
      r.set('slot_min', 15);
      r.set('pacing', { default_covers: B().DEFAULT_PACING, per_slot: {} });
      r.set('turn', Object.assign({}, B().DEFAULT_TURN));
      r.set('max_party', 8);
      r.set('online', true);
      r.set('active', true);
      r.set('sort', i + 1);
      t.save(r);
    });
  });
  audit(ctx, 'booking_shifts', '', outlet.id, 'Added the booking shifts Lunch and Dinner');
  return B().shiftsOf(ctx.app, outlet.id, true);
}

function updateOp(ctx, p) {
  const util = u();
  const r = shiftRef(ctx, util.req(p, 'shift'));
  const before = B().shiftView(r);
  apply(ctx, r, p, false);
  ctx.app.save(r);
  const after = B().shiftView(r);
  audit(ctx, 'booking_shifts', r.id, r.getString('outlet'), 'Changed the booking shift ' + r.getString('name'), { before: before, after: after });
  return after;
}

function deleteOp(ctx, p) {
  const util = u();
  const r = shiftRef(ctx, util.req(p, 'shift'));
  const today = B().nowAt(ctx.app, r.getString('outlet')).day;
  const n = util.count(ctx.app, "SELECT COUNT(*) AS n FROM bookings WHERE shift = {:s} AND day >= {:d} AND status IN ('booked', 'confirmed', 'late')", { s: r.id, d: today });
  if (n > 0) throw util.fail(409, n + (n === 1 ? ' booking still comes' : ' bookings still come') + ' in this shift. Switch it off instead, or move them first.', 'has_bookings', { bookings: n });
  ctx.app.runInTransaction((t) => {
    util.exec(t, "UPDATE bookings SET shift = '' WHERE shift = {:s}", { s: r.id });
    t.delete(t.findRecordById('booking_shifts', r.id));
  });
  audit(ctx, 'booking_shifts', r.id, r.getString('outlet'), 'Deleted the booking shift ' + r.getString('name'));
  return { deleted: r.id };
}

/* --------------------------------------------------------------- blocks */

function blockView(b) {
  return { id: b.id, outlet: b.getString('outlet'), day: b.getString('day'), from: b.getString('from'), to: b.getString('to'), tables: u().jsonOf(b, 'tables', []) || [], reason: b.getString('reason'), by_name: b.getString('by_name') };
}

function blocksOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const from = util.day(p, 'from', B().nowAt(ctx.app, outlet.id).day);
  const to = util.day(p, 'to', util.dayAdd(from, 60));
  return util.findMany(ctx.app, 'booking_blocks', 'outlet = {:o} && day >= {:f} && day <= {:t}', 'day,from', 0, { o: outlet.id, f: from, t: to }).map(blockView);
}

function blockOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const day = util.day(p, 'day', '');
  if (day === '') throw util.fail(400, 'day is required.', 'missing_param', { param: 'day' });
  const from = L('lib_bookings_ops').timeOf(p, 'from', false) || '00:00';
  const to = L('lib_bookings_ops').timeOf(p, 'to', false) || '23:59';
  if (to === from) throw util.fail(400, 'to comes after from (an end before the start runs past midnight).', 'invalid_param', { param: 'to' });
  const tables = L('lib_bookings_ops').tablesParam(p) || [];
  const labels = B().labelsOf(ctx.app, outlet.id);
  for (const t of tables) if (labels[t] === undefined) throw util.fail(404, 'No table ' + t + ' at this outlet.', 'not_found', { param: 'tables' });
  const r = util.newRecord(ctx.app, 'booking_blocks');
  r.set('outlet', outlet.id);
  r.set('day', day);
  r.set('from', from);
  r.set('to', to);
  r.set('tables', tables);
  r.set('reason', util.clip(util.squash(util.text(p, 'reason', 160, '')), 160));
  r.set('by_name', util.clip(ctx.name || '', 120));
  ctx.app.save(r);
  audit(ctx, 'booking_blocks', r.id, outlet.id, 'Blocked ' + (tables.length > 0 ? tables.map((t) => labels[t]).join(', ') : 'bookings') + ' on ' + day + ' ' + from + ' to ' + to);
  return blockView(r);
}

function unblockOp(ctx, p) {
  const util = u();
  const r = util.byId(ctx.app, 'booking_blocks', util.req(p, 'block'));
  if (r === null) throw util.fail(404, 'No block ' + p.block + '.', 'not_found', { param: 'block' });
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  ctx.app.delete(r);
  audit(ctx, 'booking_blocks', r.id, r.getString('outlet'), 'Removed the block on ' + r.getString('day'));
  return { deleted: r.id };
}

/* ------------------------------------------------------------- settings */

function linkBase(app) {
  const base = String(L('lib_settings').row(app).getString('public_base_url') || '').trim();
  return base === '' ? '' : base.replace(/#.*$/, '').replace(/\/?$/, '/');
}

function settingsView(app, outlet) {
  const s = B().settingsOf(app, outlet.id);
  const slug = outlet.getString('public_slug');
  const base = linkBase(app);
  return {
    outlet: outlet.id,
    policies: s.policies,
    public: s.public,
    slug: slug,
    base: base,
    book_path: slug !== '' ? '#/p/book/' + slug : '',
    wait_path: slug !== '' ? '#/p/wait/' + slug : '',
    book_link: slug !== '' && base !== '' ? base + '#/p/book/' + slug : '',
    wait_link: slug !== '' && base !== '' ? base + '#/p/wait/' + slug : '',
    currency: outlet.getString('currency'),
  };
}

function settingsGetOp(ctx, p) {
  return settingsView(ctx.app, L('lib_outlets').outletOf(ctx, p));
}

function intIn(v, name, lo, hi) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < lo || n > hi) throw u().fail(400, name + ' is a whole number from ' + lo + ' to ' + hi + '.', 'invalid_param', { param: name.split('.')[0] });
  return n;
}

function readPolicies(cur, raw) {
  const util = u();
  const out = Object.assign({}, cur);
  const has = (k) => raw[k] !== undefined && raw[k] !== null;
  if (has('late_after_min')) out.late_after_min = intIn(raw.late_after_min, 'policies.late_after_min', 5, 120);
  if (has('no_show_after_min')) out.no_show_after_min = intIn(raw.no_show_after_min, 'policies.no_show_after_min', 10, 240);
  if (out.no_show_after_min <= out.late_after_min) throw util.fail(400, 'The no-show prompt comes after the late mark.', 'invalid_param', { param: 'policies' });
  if (has('reminder_hours')) {
    if (!Array.isArray(raw.reminder_hours) || raw.reminder_hours.length > 3) throw util.fail(400, 'policies.reminder_hours is a list of up to 3 hours, e.g. [24, 2].', 'invalid_param', { param: 'policies' });
    const hs = [];
    for (const h of raw.reminder_hours) {
      const n = intIn(h, 'policies.reminder_hours', 1, 72);
      if (hs.indexOf(n) < 0) hs.push(n);
    }
    out.reminder_hours = hs.sort((a, b) => b - a);
  }
  if (has('confirmation')) out.confirmation = raw.confirmation === true;
  if (has('channels')) {
    if (!Array.isArray(raw.channels) || raw.channels.length === 0) throw util.fail(400, 'policies.channels lists whatsapp, sms and email in the order to try.', 'invalid_param', { param: 'policies' });
    const cs = [];
    for (const c of raw.channels) {
      if (B().CHANNELS.indexOf(c) < 0) throw util.fail(400, 'policies.channels are whatsapp, sms, email.', 'invalid_param', { param: 'policies' });
      if (cs.indexOf(c) < 0) cs.push(c);
    }
    out.channels = cs;
  }
  if (has('cancel_hours')) out.cancel_hours = intIn(raw.cancel_hours, 'policies.cancel_hours', 0, 168);
  if (has('slow_fill_pct')) out.slow_fill_pct = intIn(raw.slow_fill_pct, 'policies.slow_fill_pct', 0, 100);
  if (has('deposit')) {
    const d = raw.deposit && typeof raw.deposit === 'object' ? raw.deposit : {};
    const dep = Object.assign({}, cur.deposit || {});
    if (d.on !== undefined) dep.on = d.on === true;
    if (d.min_party !== undefined) dep.min_party = intIn(d.min_party, 'policies.deposit.min_party', 1, 100);
    if (d.amount_minor !== undefined) dep.amount_minor = intIn(d.amount_minor, 'policies.deposit.amount_minor', 0, 100000000);
    if (d.per !== undefined) {
      if (d.per !== 'person' && d.per !== 'booking') throw util.fail(400, 'policies.deposit.per is person or booking.', 'invalid_param', { param: 'policies' });
      dep.per = d.per;
    }
    if (dep.on && !(dep.amount_minor > 0)) throw util.fail(400, 'Give the deposit amount.', 'invalid_param', { param: 'policies' });
    out.deposit = dep;
  }
  return out;
}

function readPublic(cur, raw) {
  const util = u();
  const out = Object.assign({}, cur);
  const has = (k) => raw[k] !== undefined && raw[k] !== null;
  if (has('on')) out.on = raw.on === true;
  if (has('waitlist')) out.waitlist = raw.waitlist === true;
  if (has('lead_min')) out.lead_min = intIn(raw.lead_min, 'public.lead_min', 0, 2880);
  if (has('days_ahead')) out.days_ahead = intIn(raw.days_ahead, 'public.days_ahead', 1, 365);
  if (has('note')) out.note = util.clip(util.squash(String(raw.note)), 500);
  return out;
}

function settingsSaveOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const cur = B().settingsOf(ctx.app, outlet.id);
  const pol = util.has(p, 'policies') ? readPolicies(cur.policies, util.obj(p, 'policies')) : cur.policies;
  const pub = util.has(p, 'public') ? readPublic(cur.public, util.obj(p, 'public')) : cur.public;
  const rec = B().settingsRec(ctx.app, outlet.id);
  rec.set('policies', pol);
  rec.set('public', pub);
  ctx.app.save(rec);
  audit(ctx, 'booking_settings', rec.id, outlet.id, 'Changed the booking settings', { before: { policies: cur.policies, public: cur.public }, after: { policies: pol, public: pub } });
  return settingsView(ctx.app, outlet);
}

module.exports = { DEFAULTS: DEFAULTS, listOp: listOp, addOp: addOp, defaultsOp: defaultsOp, updateOp: updateOp, deleteOp: deleteOp, blocksOp: blocksOp, blockOp: blockOp, unblockOp: unblockOp, settingsGetOp: settingsGetOp, settingsSaveOp: settingsSaveOp, settingsView: settingsView, linkBase: linkBase };
