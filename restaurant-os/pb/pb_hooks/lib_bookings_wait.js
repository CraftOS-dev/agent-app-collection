/// <reference path="../pb_data/types.d.ts" />
/**
 * The waitlist (cat_bookings_wait.js): parties waiting for a table today,
 * walk-ins at the stand and guests who joined from the public page.
 *
 * Quotes are suggested by plain code (suggest): for each table that seats
 * the party, the first minute it is free for the party's whole turn (open
 * checks hold their tables for the turn of their covers, bookings for theirs,
 * dirty tables need five minutes), then the parties already waiting take the
 * earliest tables first. A person may quote another number. Accuracy is kept:
 * the first quote against the minutes the party actually waited (actual_min,
 * from the quote to being seated).
 *
 * Seating a party from the list makes a walk-in booking (source walk_in,
 * carrying the quote) and opens its check through the register.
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

const STATUSES = ['waiting', 'notified', 'seated', 'left', 'cancelled'];
const OPEN = ['waiting', 'notified'];

function view(app, w, labels, withToken) {
  const table = w.getString('table');
  let label = '';
  if (table !== '') {
    if (labels && labels[table] !== undefined) label = labels[table];
    else {
      const t = u().byId(app, 'floor_items', table);
      label = t !== null ? t.getString('label') : '';
    }
  }
  const out = {
    id: w.id,
    outlet: w.getString('outlet'),
    guest: w.getString('guest'),
    name: w.getString('name'),
    phone: w.getString('phone'),
    party: w.getInt('party'),
    quote_min: w.getInt('quote_min'),
    first_quote_min: w.getInt('first_quote_min'),
    quoted_at: w.getString('quoted_at'),
    status: w.getString('status'),
    notified_at: w.getString('notified_at'),
    seated_at: w.getString('seated_at'),
    left_at: w.getString('left_at'),
    table: table,
    table_label: label,
    source: w.getString('source'),
    note: w.getString('note'),
    day: w.getString('day'),
    actual_min: w.getInt('actual_min'),
    booking: w.getString('booking'),
    reminders: u().jsonOf(w, 'reminders', {}) || {},
    created: w.getString('created'),
  };
  if (withToken !== false) out.token = w.getString('token');
  return out;
}

function ref(ctx, id) {
  const util = u();
  const w = util.byId(ctx.app, 'waitlist', String(id || '').trim());
  if (w === null) throw util.fail(404, 'No waitlist party ' + String(id || '') + '. Run waitlist.list to see them.', 'not_found', { param: 'entry' });
  L('lib_outlets').mustSee(ctx, w.getString('outlet'));
  return w;
}

function roundUp5(m) {
  return Math.ceil(Math.max(0, m) / 5) * 5;
}

/**
 * The suggested quote for a party now: { quote_min, ready, table, ahead } (quote_min null
 * when no table seats the party; ready when a table is free now and nobody waits ahead).
 */
function suggest(app, outletId, party, nowMs, excludeId) {
  const util = u();
  const now = B().nowAt(app, outletId, nowMs);
  const all = B().shiftsOn(B().shiftsOf(app, outletId, false), now.day);
  let shift = B().shiftAt(all, now.time);
  if (shift === null) shift = all.find((s) => B().startOf(s) > now.min) || all[all.length - 1] || null;
  const turn = B().turnFor(shift ? shift.turn : B().DEFAULT_TURN, party);
  const tables = B()
    .tablesOf(app, outletId)
    .filter((t) => t.seats >= party && (t.seats_min === 0 || t.seats_min <= party));
  if (tables.length === 0) return { quote_min: null, ready: false, table: '', ahead: 0 };
  const occ = B().occupancy(app, outletId, now.day, now, all);
  const manual = {};
  for (const r of util.rows(app, "SELECT id, status FROM floor_items WHERE outlet = {:o} AND kind IN ('table', 'bar_seat')", { id: '', status: '' }, { o: outletId })) manual[r.id] = r.status;
  const frees = [];
  for (const t of tables) {
    if (manual[t.id] === 'blocked') continue;
    let s = now.min + (manual[t.id] === 'dirty' ? 5 : 0);
    for (let i = 0; i < 40; i++) {
      let moved = false;
      for (const iv of occ.by[t.id] || []) {
        if (iv[0] < s + turn && s < iv[1]) {
          s = Math.max(s, iv[1]);
          moved = true;
        }
      }
      if (!moved) break;
    }
    frees.push({ t: t, at: s });
  }
  if (frees.length === 0) return { quote_min: null, ready: false, table: '', ahead: 0 };
  frees.sort((a, b) => a.at - b.at || a.t.seats - b.t.seats);
  const maxSeats = tables.reduce((m, t) => Math.max(m, t.seats), 0);
  const ahead = util.count(app, "SELECT COUNT(*) AS n FROM waitlist WHERE outlet = {:o} AND day = {:d} AND status IN ('waiting', 'notified') AND party <= {:m} AND id != {:x}", { o: outletId, d: now.day, m: maxSeats, x: excludeId || '' });
  const idx = Math.min(ahead, frees.length - 1);
  const at = frees[idx].at + Math.max(0, ahead - idx) * turn;
  const quote = roundUp5(at - now.min);
  const ready = quote === 0 && ahead === 0;
  return { quote_min: quote, ready: ready, table: ready ? frees[0].t.id : '', ahead: ahead };
}

/** Add a party to today's list (people at the stand, your AI agent on the phone, the public page). */
function add(ctx, outletId, w) {
  const util = u();
  const app = ctx.app;
  const now = B().nowAt(app, outletId);
  const sug = suggest(app, outletId, w.party, now.ms, '');
  const quote = w.quote_min !== null && w.quote_min !== undefined ? w.quote_min : sug.quote_min !== null ? sug.quote_min : 15;
  let guest = '';
  if (w.phone !== '') {
    const g = L('lib_guests').upsert(ctx, { name: w.name, phone: w.phone, email: '', outlet: outletId, source: 'waitlist' });
    guest = g && g.id ? g.id : '';
  }
  const r = util.newRecord(app, 'waitlist');
  r.set('outlet', outletId);
  r.set('guest', guest);
  r.set('name', w.name);
  r.set('phone', w.phone);
  r.set('party', w.party);
  r.set('quote_min', quote);
  r.set('first_quote_min', quote);
  r.set('quoted_at', util.nowIso());
  r.set('status', 'waiting');
  r.set('source', w.source);
  r.set('note', w.note || '');
  r.set('day', now.day);
  r.set('token', util.token(28));
  r.set('reminders', {});
  r.set('by_name', util.clip(ctx.isAgent ? 'Your AI agent' : ctx.name || (w.source === 'remote' ? 'Online' : ''), 120));
  app.save(r);
  try {
    L('lib_bookings_cron').deliverWait(app, r.id, 'joined');
  } catch (err) {
    console.error('[ro] waitlist message failed:', err);
  }
  return r;
}

/* ------------------------------------------------------------- operations */

function listOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const day = util.day(p, 'day', B().nowAt(ctx.app, outlet.id).day);
  const all = util.bool(p, 'all', false);
  const labels = B().labelsOf(ctx.app, outlet.id);
  return util
    .findMany(ctx.app, 'waitlist', 'outlet = {:o} && day = {:d}' + (all ? '' : " && (status = 'waiting' || status = 'notified')"), 'created', 0, { o: outlet.id, d: day })
    .map((w) => view(ctx.app, w, labels, !ctx.isAgent));
}

function quoteOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const party = util.int(p, 'party', null, 1, 500);
  if (party === null) throw util.fail(400, 'party is required: how many guests.', 'missing_param', { param: 'party' });
  const s = suggest(ctx.app, outlet.id, party, Date.now(), util.str(p, 'entry', ''));
  const labels = B().labelsOf(ctx.app, outlet.id);
  return Object.assign({}, s, { party: party, table_label: s.table !== '' ? labels[s.table] || '' : '' });
}

function addOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const name = util.squash(util.text(p, 'name', 120, ''));
  if (name === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
  const party = util.int(p, 'party', null, 1, 500);
  if (party === null) throw util.fail(400, 'party is required: how many guests.', 'missing_param', { param: 'party' });
  const quote = util.int(p, 'quote_min', null, 0, 600);
  const r = add(ctx, outlet.id, { name: name, phone: L('lib_bookings_ops').phoneOf(p), party: party, quote_min: quote, note: util.clip(util.squash(util.text(p, 'note', 500, '')), 500), source: 'walk_in' });
  ctx.auditInfo = { collection: 'waitlist', record: r.id, outlet: outlet.id, summary: 'Waitlist: ' + name + ', ' + party + ', quoted ' + r.getInt('quote_min') + ' min' };
  return view(ctx.app, r, null, !ctx.isAgent);
}

function updateOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'entry'));
  if (OPEN.indexOf(r.getString('status')) < 0) throw util.fail(409, 'This party is ' + r.getString('status') + '.', 'conflict');
  const before = { quote_min: r.getInt('quote_min'), party: r.getInt('party'), name: r.getString('name'), phone: r.getString('phone') };
  if (util.has(p, 'quote_min')) {
    r.set('quote_min', util.int(p, 'quote_min', 0, 0, 600));
    r.set('quoted_at', util.nowIso());
  }
  if (util.has(p, 'party')) r.set('party', util.int(p, 'party', r.getInt('party'), 1, 500));
  if (util.has(p, 'name')) {
    const n = util.squash(util.text(p, 'name', 120, ''));
    if (n === '') throw util.fail(400, 'name cannot be empty.', 'invalid_param', { param: 'name' });
    r.set('name', n);
  }
  if (util.has(p, 'phone')) r.set('phone', L('lib_bookings_ops').phoneOf(p));
  if (util.has(p, 'note')) r.set('note', util.clip(util.squash(util.text(p, 'note', 500, '')), 500));
  ctx.app.save(r);
  ctx.auditInfo = { collection: 'waitlist', record: r.id, outlet: r.getString('outlet'), summary: 'Waitlist changed: ' + r.getString('name'), before: before, after: { quote_min: r.getInt('quote_min'), party: r.getInt('party'), name: r.getString('name'), phone: r.getString('phone') } };
  return view(ctx.app, r, null, true);
}

/** waitlist.notify: the table is ready; the party gets its text (plain code, at once). */
function notifyOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'entry'));
  if (r.getString('status') !== 'waiting' && r.getString('status') !== 'notified') throw util.fail(409, 'This party is ' + r.getString('status') + '.', 'conflict');
  const table = util.str(p, 'table', '');
  if (table !== '') {
    const t = util.byId(ctx.app, 'floor_items', table);
    if (t === null || t.getString('outlet') !== r.getString('outlet')) throw util.fail(404, 'No table ' + table + ' at this outlet.', 'not_found', { param: 'table' });
    r.set('table', table);
  }
  const again = r.getString('status') === 'notified';
  r.set('status', 'notified');
  r.set('notified_at', util.nowIso());
  if (again) {
    const rem = util.jsonOf(r, 'reminders', {}) || {};
    delete rem.ready;
    r.set('reminders', rem);
  }
  ctx.app.save(r);
  let sent = null;
  try {
    sent = L('lib_bookings_cron').deliverWait(ctx.app, r.id, 'ready');
  } catch (err) {
    console.error('[ro] table ready message failed:', err);
  }
  ctx.auditInfo = { collection: 'waitlist', record: r.id, outlet: r.getString('outlet'), summary: 'Table ready: ' + r.getString('name') };
  const out = view(ctx.app, ctx.app.findRecordById('waitlist', r.id), null, true);
  out.sent = sent;
  return out;
}

/** waitlist.seat: seat the party at tables now (a walk-in booking and its check). */
function seatOp(ctx, p) {
  const util = u();
  const r0 = ref(ctx, util.req(p, 'entry'));
  if (OPEN.indexOf(r0.getString('status')) < 0) throw util.fail(409, 'This party is ' + r0.getString('status') + '.', 'conflict');
  const tables = L('lib_bookings_ops').tablesParam(p) || (r0.getString('table') !== '' ? [r0.getString('table')] : []);
  let made = null;
  L('lib_bookings_ops').tx(ctx, (c, t) => {
    const r = t.findRecordById('waitlist', r0.id);
    made = L('lib_bookings_ops').walkInIn(c, t, r.getString('outlet'), { party: r.getInt('party'), tables: tables, name: r.getString('name'), phone: r.getString('phone'), guest: r.getString('guest'), note: r.getString('note'), quote_min: r.getInt('first_quote_min'), quoted_at: r.getString('quoted_at'), ready_at: r.getString('notified_at') });
    const quoted = B().msOf(r.getString('quoted_at'));
    r.set('status', 'seated');
    r.set('seated_at', util.nowIso());
    r.set('table', tables[0] || '');
    r.set('booking', made.booking.id);
    r.set('actual_min', Number.isNaN(quoted) ? 0 : Math.max(0, Math.round((Date.now() - quoted) / 60000)));
    t.save(r);
  });
  const r = ctx.app.findRecordById('waitlist', r0.id);
  ctx.auditInfo = { collection: 'waitlist', record: r.id, outlet: r.getString('outlet'), summary: 'Seated ' + r.getString('name') + ' (' + r.getInt('party') + ') from the waitlist after ' + r.getInt('actual_min') + ' min, quoted ' + r.getInt('first_quote_min') };
  return { entry: view(ctx.app, r, null, true), booking: B().view(ctx.app, ctx.app.findRecordById('bookings', made.booking.id), null, true), check: made.check };
}

/** waitlist.remove: the party left or cancelled. */
function removeOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'entry'));
  if (OPEN.indexOf(r.getString('status')) < 0) throw util.fail(409, 'This party is ' + r.getString('status') + '.', 'conflict');
  const status = util.oneOf(p, 'status', ['left', 'cancelled'], 'left');
  r.set('status', status);
  r.set('left_at', util.nowIso());
  ctx.app.save(r);
  ctx.auditInfo = { collection: 'waitlist', record: r.id, outlet: r.getString('outlet'), summary: 'Waitlist ' + status + ': ' + r.getString('name') };
  return view(ctx.app, r, null, true);
}

/** Put back your AI agent's waitlist entry (Activity): taken off the list while still waiting. */
function unadd(ctx, x) {
  const w = u().byId(ctx.app, 'waitlist', x.result && x.result.id ? x.result.id : '');
  if (w === null || OPEN.indexOf(w.getString('status')) < 0) return { undone: false };
  w.set('status', 'cancelled');
  w.set('left_at', u().nowIso());
  ctx.app.save(w);
  return { undone: true };
}

/** Quote accuracy over days: the first quote against the wait (seated parties). */
function accuracy(app, outletId, from, to) {
  const util = u();
  const rows = util.rows(app, "SELECT day, first_quote_min AS q, actual_min AS a FROM waitlist WHERE outlet = {:o} AND day >= {:f} AND day <= {:t} AND status = 'seated'", { day: '', q: 0, a: 0 }, { o: outletId, f: from, t: to });
  if (rows.length === 0) return { n: 0, mean_abs_min: null, within_5_pct: null, bias_min: null, days: [] };
  let abs = 0;
  let bias = 0;
  let within = 0;
  const by = {};
  for (const r of rows) {
    const d = r.a - r.q;
    abs += Math.abs(d);
    bias += d;
    if (Math.abs(d) <= 5) within++;
    if (by[r.day] === undefined) by[r.day] = { day: r.day, n: 0, abs: 0 };
    by[r.day].n++;
    by[r.day].abs += Math.abs(d);
  }
  return {
    n: rows.length,
    mean_abs_min: Math.round((abs / rows.length) * 10) / 10,
    within_5_pct: Math.round((within * 100) / rows.length),
    bias_min: Math.round((bias / rows.length) * 10) / 10,
    days: Object.keys(by)
      .sort()
      .map((k) => ({ day: k, n: by[k].n, mean_abs_min: Math.round((by[k].abs / by[k].n) * 10) / 10 })),
  };
}

/** Where a party stands today: 1 is next. */
function position(app, w) {
  return u().count(app, "SELECT COUNT(*) AS n FROM waitlist WHERE outlet = {:o} AND day = {:d} AND status IN ('waiting', 'notified') AND created <= {:c} AND id != {:x}", { o: w.getString('outlet'), d: w.getString('day'), c: w.getString('created'), x: w.id }) + 1;
}

module.exports = { STATUSES: STATUSES, OPEN: OPEN, view: view, ref: ref, suggest: suggest, add: add, listOp: listOp, quoteOp: quoteOp, addOp: addOp, updateOp: updateOp, notifyOp: notifyOp, seatOp: seatOp, removeOp: removeOp, unadd: unadd, accuracy: accuracy, position: position };
