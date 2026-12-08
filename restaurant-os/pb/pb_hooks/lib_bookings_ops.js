/// <reference path="../pb_data/types.d.ts" />
/**
 * Booking operations (cat_bookings_core.js): the day (timeline, list, waitlist,
 * pacing, prompts) in one read, availability, create, move, seat, walk-ins,
 * confirm, cancel, no-show, put back, deposits, and the week for Home.
 *
 * Every write runs in one transaction that reads the day again, so two hosts
 * (or a host and the public page) can never give one table to two parties.
 * Seating opens the check through the register (lib_checks.create, source
 * booking); the booking finishes when that check closes (lib_bookings.onCheckClosed).
 * Messages to the guest go out after the write, through plain code
 * (lib_bookings_cron.deliverBooking), never through your AI agent.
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

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PEOPLE_SOURCES = ['phone', 'walk_in', 'google', 'other'];
const DEPOSIT = ['none', 'requested', 'taken', 'refunded', 'forfeited'];

/* -------------------------------------------------------------- helpers */

function tx(ctx, fn) {
  let out;
  ctx.app.runInTransaction((t) => {
    out = fn(L('lib_auth').withApp(ctx, t), t);
  });
  return out;
}

function ref(ctx, id) {
  const util = u();
  const r = util.byId(ctx.app, 'bookings', String(id || '').trim());
  if (r === null) throw util.fail(404, 'No booking ' + String(id || '') + '. Run bookings.day or bookings.list to see them.', 'not_found', { param: 'booking' });
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

function audit(ctx, r, summary, extra) {
  ctx.auditInfo = Object.assign({ collection: 'bookings', record: r ? r.id : '', summary: summary, outlet: r ? r.getString('outlet') : '' }, extra || {});
}

function words(r) {
  return r.getString('name') + ', ' + r.getInt('party') + ', ' + r.getString('day') + ' ' + r.getString('time');
}

function phoneOf(p) {
  const util = u();
  const v = util.squash(util.text(p, 'phone', 40, ''));
  if (v !== '' && v.replace(/[^0-9]/g, '').length < 5) throw util.fail(400, 'phone looks too short.', 'invalid_param', { param: 'phone' });
  return v;
}

function emailOf(p) {
  const util = u();
  const v = util.text(p, 'email', 160, '').toLowerCase();
  if (v !== '' && !EMAIL.test(v)) throw util.fail(400, 'email is not an email address.', 'invalid_param', { param: 'email' });
  return v;
}

function timeOf(p, name, required) {
  const util = u();
  const v = util.str(p, name, '');
  if (v === '') {
    if (required) throw util.fail(400, name + ' is required, e.g. 19:30.', 'missing_param', { param: name });
    return '';
  }
  if (!util.isTime(v)) throw util.fail(400, name + ' is a time HH:MM, e.g. 19:30.', 'invalid_param', { param: name });
  return v;
}

function partyOf(p, required) {
  const util = u();
  const v = util.int(p, 'party', null, 1, 500);
  if (v === null && required) throw util.fail(400, 'party is required: how many guests.', 'missing_param', { param: 'party' });
  return v;
}

function tablesParam(p) {
  const util = u();
  const list = util.list(p, 'tables');
  if (list === undefined) {
    const one = util.str(p, 'table', '');
    return one !== '' ? [one] : undefined;
  }
  const out = [];
  for (const x of list) {
    if (typeof x !== 'string' || x.trim() === '') throw util.fail(400, 'tables is a list of table ids.', 'invalid_param', { param: 'tables' });
    if (out.indexOf(x.trim()) < 0) out.push(x.trim());
  }
  if (out.length > 6) throw util.fail(400, 'At most 6 tables for one party.', 'invalid_param', { param: 'tables' });
  return out;
}

function allergiesOf(p) {
  const util = u();
  if (!util.has(p, 'allergies')) return undefined;
  const raw = util.obj(p, 'allergies');
  const codes = Array.isArray(raw.codes) ? raw.codes.filter((c) => typeof c === 'string' && /^[a-z0-9_-]{1,30}$/.test(c)).slice(0, 30) : [];
  return { codes: codes, note: util.clip(util.squash(String(raw.note || '')), 300) };
}

function occasionOf(p) {
  return u().oneOf(p, 'occasion', B().OCCASIONS, '');
}

function outletOf(ctx, p) {
  return L('lib_outlets').outletOf(ctx, p);
}

/** Today on the outlet's calendar (bookings use calendar days). */
function todayOf(app, outletId) {
  return B().nowAt(app, outletId).day;
}

function depositFor(app, outlet, policies, party, shift) {
  const d = policies.deposit || {};
  if (!d.on || party < (Number(d.min_party) || 0) || !(Number(d.amount_minor) > 0)) return { status: 'none' };
  if (Array.isArray(d.shifts) && d.shifts.length > 0 && shift && d.shifts.indexOf(shift.id) < 0) return { status: 'none' };
  const amount = d.per === 'booking' ? Number(d.amount_minor) : Number(d.amount_minor) * party;
  return { status: 'requested', policy: d.per === 'booking' ? 'per_booking' : 'per_person', amount_minor: Math.round(amount), currency: outlet.getString('currency') };
}

/** The guest record of a booking: the one given, or found or made by phone and email (guests module). */
function guestFor(ctx, outletId, p) {
  const util = u();
  if (p.guest) {
    if (util.byId(ctx.app, 'guests', p.guest) === null) throw util.fail(404, 'No guest ' + p.guest + '.', 'not_found', { param: 'guest' });
    return p.guest;
  }
  if (p.phone === '' && p.email === '') return '';
  const g = L('lib_guests').upsert(ctx, { name: p.name, phone: p.phone, email: p.email, outlet: outletId, source: 'booking' });
  return g && g.id ? g.id : '';
}

/**
 * A booking's allergies kept on its guest's profile (the guest agreed to it: keep_allergies).
 * Codes are added to the profile's (never taken off), a note joins the one there. Answers true
 * when the profile changed.
 */
function keepAllergies(app, guestId, allergies) {
  const util = u();
  if (!guestId || !allergies || ((allergies.codes || []).length === 0 && (allergies.note || '') === '')) return false;
  const g = util.byId(app, 'guests', guestId);
  if (g === null) return false;
  const cur = util.jsonOf(g, 'allergies', { codes: [], note: '' }) || { codes: [], note: '' };
  const codes = (cur.codes || []).slice();
  for (const c of allergies.codes || []) if (codes.indexOf(c) < 0) codes.push(c);
  const notes = [String(cur.note || '').trim(), String(allergies.note || '').trim()].filter((x, i, all) => x !== '' && all.indexOf(x) === i);
  const next = { codes: codes, note: util.clip(notes.join('; '), 300) };
  if (JSON.stringify(next.codes) === JSON.stringify(cur.codes || []) && next.note === String(cur.note || '')) return false;
  g.set('allergies', next);
  app.save(g);
  L('lib_guests').retag(app, g);
  return true;
}

/* --------------------------------------------------------------- create */

/**
 * Make a booking (people, your AI agent, the public page). input: { outlet (record), day, time, party,
 * name, phone, email, guest, tables, force, mode, source, note, occasion, allergies, keep_allergies, consent }.
 * keep_allergies: the guest agreed that their allergies stay on their profile for later visits.
 */
function create(ctx, input) {
  const util = u();
  const outlet = input.outlet;
  let id = '';
  let kept = false;
  tx(ctx, (c, t) => {
    const cx = B().dayContext(t, outlet.id, input.day);
    const placed = B().place(cx, { time: input.time, party: input.party, tables: input.tables, mode: input.mode, force: input.force });
    const guest = guestFor(c, outlet.id, input);
    const r = util.newRecord(t, 'bookings');
    r.set('outlet', outlet.id);
    r.set('guest', guest);
    r.set('name', input.name);
    r.set('phone', input.phone);
    r.set('email', input.email);
    r.set('party', input.party);
    r.set('day', input.day);
    r.set('time', input.time);
    r.set('end', placed.end);
    r.set('shift', placed.shift.id);
    r.set('tables', placed.tables);
    r.set('status', 'booked');
    r.set('source', input.source);
    r.set('note', input.note || '');
    r.set('occasion', input.occasion || '');
    r.set('allergies', input.allergies || { codes: [], note: '' });
    r.set('deposit', depositFor(t, outlet, cx.settings.policies, input.party, placed.shift));
    r.set('reminders', {});
    r.set('agent_asks', {});
    r.set('offer', null);
    r.set('consent', input.consent || {});
    r.set('token', util.token(28));
    r.set('starts_at', new Date(B().instant(t, outlet.id, input.day, B().svcIn(cx.night, input.time))).toISOString());
    r.set('ends_at', new Date(B().instant(t, outlet.id, input.day, B().svcIn(cx.night, input.time) + placed.turn)).toISOString());
    r.set('by_name', util.clip(c.isAgent ? 'Your AI agent' : c.name || (input.source === 'online' ? 'Online' : ''), 120));
    r.set('status_at', util.nowIso());
    t.save(r);
    id = r.id;
    if (input.keep_allergies === true && keepAllergies(t, guest, input.allergies)) kept = true;
    L('lib_events').emit(c, 'booking.created', { booking: B().view(t, r, null, false), consent: input.consent || {} });
  });
  try {
    L('lib_bookings_cron').deliverBooking(ctx.app, id, 'confirm');
  } catch (err) {
    console.error('[ro] booking confirmation failed:', err);
  }
  const rec = ctx.app.findRecordById('bookings', id);
  if (kept) L('lib_audit').note(ctx, { collection: 'guests', record: rec.getString('guest'), outlet: outlet.id, summary: 'Allergies of ' + rec.getString('name') + ' kept on their profile, as they agreed when booking' });
  return rec;
}

/** bookings.create */
function createOp(ctx, p) {
  const util = u();
  const outlet = outletOf(ctx, p);
  const day = util.day(p, 'day', '');
  if (day === '') throw util.fail(400, 'day is required, e.g. 2026-11-21.', 'missing_param', { param: 'day' });
  if (day < todayOf(ctx.app, outlet.id)) throw util.fail(409, 'That day has passed.', 'not_available', { reason: 'past' });
  const name = util.squash(util.text(p, 'name', 120, ''));
  if (name === '') throw util.fail(400, 'name is required: the guest the table is booked for.', 'missing_param', { param: 'name' });
  const input = {
    outlet: outlet,
    day: day,
    time: timeOf(p, 'time', true),
    party: partyOf(p, true),
    name: name,
    phone: phoneOf(p),
    email: emailOf(p),
    guest: util.str(p, 'guest', ''),
    tables: tablesParam(p),
    force: ctx.isAgent ? false : util.bool(p, 'force', false),
    mode: ctx.isAgent ? 'agent' : 'in_house',
    source: ctx.isAgent ? 'agent' : util.oneOf(p, 'source', PEOPLE_SOURCES, 'phone'),
    note: util.clip(util.squash(util.text(p, 'note', 1000, '')), 1000),
    occasion: occasionOf(p),
    allergies: allergiesOf(p),
    keep_allergies: util.bool(p, 'keep_allergies', false) === true,
  };
  if (input.source === 'walk_in') throw util.fail(400, 'Seat walk-ins with bookings.walk-in.', 'invalid_param', { param: 'source' });
  const r = create(ctx, input);
  audit(ctx, r, (ctx.isAgent ? 'Your AI agent booked ' : 'Booked ') + words(r));
  if (ctx.isAgent) {
    const asked = util.str(p, 'source', '');
    if (asked !== '' && asked !== 'agent') util.note(ctx, 'source is agent for every booking you make ("' + asked + '" is kept only when a person books); say how the guest reached you in --note.');
    const conf = ((util.jsonOf(r, 'reminders', {}) || {}).confirm || null);
    if (conf && conf.status === 'blocked') {
      const m = conf.message ? util.byId(ctx.app, 'messages', conf.message) : null;
      util.note(ctx, 'The confirmation to the guest was not sent' + (m !== null && m.getString('error') !== '' ? ': ' + m.getString('error') : '') + '. Tell the caller their booking is made.');
    }
  }
  return B().view(ctx.app, r, null, !ctx.isAgent);
}

/** Put back your AI agent's booking (Activity): cancelled, and the guest told, while it is still to come. */
function uncreate(ctx, x) {
  const util = u();
  const id = x.result && x.result.id ? x.result.id : '';
  const r = util.byId(ctx.app, 'bookings', id);
  if (r === null) return { undone: false };
  if (B().WAITING.indexOf(r.getString('status')) < 0) throw util.fail(409, 'This booking is ' + r.getString('status').replace('_', ' ') + ' now.', 'conflict');
  r.set('status', 'cancelled');
  r.set('status_at', util.nowIso());
  ctx.app.save(r);
  try {
    L('lib_bookings_cron').deliverBooking(ctx.app, r.id, 'cancelled');
  } catch (err) {
    console.error('[ro] cancellation message failed:', err);
  }
  return { undone: true };
}

/* ----------------------------------------------------------------- move */

function moveInput(ctx, r, p) {
  const util = u();
  const day = util.day(p, 'day', r.getString('day'));
  const time = timeOf(p, 'time', false) || r.getString('time');
  const party = partyOf(p, false) || r.getInt('party');
  const tables = tablesParam(p);
  return { day: day, time: time, party: party, tables: tables };
}

function isMove(p) {
  const util = u();
  return util.has(p, 'day') || util.has(p, 'time') || util.has(p, 'party') || util.has(p, 'tables') || util.has(p, 'table');
}

/** Move a booking to a day, time, party size or tables (in the caller's transaction). */
function moveIn(c, t, r, mv, force) {
  const util = u();
  const outletId = r.getString('outlet');
  if (B().WAITING.indexOf(r.getString('status')) < 0) throw util.fail(409, 'This booking is ' + r.getString('status').replace('_', ' ') + '; only bookings still to come move.', 'not_movable', { status: r.getString('status') });
  if (mv.day < B().nowAt(t, outletId).day) throw util.fail(409, 'That day has passed.', 'not_available', { reason: 'past' });
  const cx = B().dayContext(t, outletId, mv.day);
  const sameSlot = mv.day === r.getString('day');
  const keep = mv.tables === undefined ? B().tablesList(r) : mv.tables;
  const base = { time: mv.time, party: mv.party, mode: c.isAgent ? 'agent' : 'in_house', exclude: r.id, excludeCovers: sameSlot && r.getString('source') !== 'walk_in' ? r.getInt('party') : 0, force: force };
  let placed;
  if (mv.tables === undefined && keep.length > 0) {
    try {
      placed = B().place(cx, Object.assign({}, base, { tables: keep, force: false }));
    } catch (err) {
      if (err.code !== 'table_taken' && err.code !== 'too_small' && err.code !== 'table_kept') throw err;
      placed = B().place(cx, base);
    }
  } else placed = B().place(cx, Object.assign({}, base, { tables: mv.tables }));
  const moved = mv.day !== r.getString('day') || mv.time !== r.getString('time');
  r.set('day', mv.day);
  r.set('time', mv.time);
  r.set('party', mv.party);
  r.set('end', placed.end);
  r.set('shift', placed.shift.id);
  r.set('tables', placed.tables);
  r.set('starts_at', new Date(B().instant(t, outletId, mv.day, B().svcIn(cx.night, mv.time))).toISOString());
  r.set('ends_at', new Date(B().instant(t, outletId, mv.day, B().svcIn(cx.night, mv.time) + placed.turn)).toISOString());
  if (moved) {
    const rem = util.jsonOf(r, 'reminders', {}) || {};
    const kept = {};
    if (rem.confirm) kept.confirm = rem.confirm;
    r.set('reminders', kept);
    if (r.getString('status') === 'late') r.set('status', 'booked');
  }
  r.set('offer', null);
  t.save(r);
  return moved;
}

function snapshot(r) {
  return { day: r.getString('day'), time: r.getString('time'), party: r.getInt('party'), tables: B().tablesList(r) };
}

/** bookings.update: move (day, time, party, tables) and change the guest's details. */
function updateOp(ctx, p) {
  const util = u();
  const r0 = ref(ctx, util.req(p, 'booking'));
  const before = snapshot(r0);
  let moved = false;
  tx(ctx, (c, t) => {
    const r = t.findRecordById('bookings', r0.id);
    if (isMove(p)) moved = moveIn(c, t, r, moveInput(c, r, p), !c.isAgent && util.bool(p, 'force', false));
    if (util.has(p, 'name')) {
      const n = util.squash(util.text(p, 'name', 120, ''));
      if (n === '') throw util.fail(400, 'name cannot be empty.', 'invalid_param', { param: 'name' });
      r.set('name', n);
    }
    if (util.has(p, 'phone')) r.set('phone', phoneOf(p));
    if (util.has(p, 'email')) r.set('email', emailOf(p));
    if (util.has(p, 'note')) r.set('note', util.clip(util.squash(util.text(p, 'note', 1000, '')), 1000));
    if (util.has(p, 'occasion')) r.set('occasion', occasionOf(p));
    const al = allergiesOf(p);
    if (al !== undefined) r.set('allergies', al);
    t.save(r);
  });
  const r = ctx.app.findRecordById('bookings', r0.id);
  if (moved) {
    try {
      L('lib_bookings_cron').deliverBooking(ctx.app, r.id, 'changed:' + r.getString('day') + 'T' + r.getString('time'));
    } catch (err) {
      console.error('[ro] booking change message failed:', err);
    }
  }
  const after = snapshot(r);
  audit(ctx, r, (moved ? 'Moved ' : 'Changed ') + words(r), { before: before, after: after });
  const out = B().view(ctx.app, r, null, !ctx.isAgent);
  out.undo = { before: before };
  return out;
}

/** Proposal preview of bookings.update (your AI agent moves a booking; a person decides). */
function previewUpdate(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'booking'));
  const labels = B().labelsOf(ctx.app, r.getString('outlet'));
  const tl = (ids) => ids.map((x) => labels[x] || '?').join(' + ') || 'unassigned';
  const fields = [];
  const mv = isMove(p) ? moveInput(ctx, r, p) : null;
  if (mv !== null) {
    if (mv.day !== r.getString('day')) fields.push({ name: 'day', before: r.getString('day'), after: mv.day });
    if (mv.time !== r.getString('time')) fields.push({ name: 'time', before: r.getString('time'), after: mv.time });
    if (mv.party !== r.getInt('party')) fields.push({ name: 'party', before: r.getInt('party'), after: mv.party });
    if (mv.tables !== undefined) fields.push({ name: 'tables', before: tl(B().tablesList(r)), after: tl(mv.tables) });
  }
  for (const k of ['name', 'phone', 'email', 'note', 'occasion']) if (util.has(p, k) && String(p[k]) !== r.getString(k)) fields.push({ name: k, before: r.getString(k), after: String(p[k]) });
  return { label: 'Move the booking of ' + r.getString('name') + ' (' + r.getInt('party') + ')', target: 'bookings:' + r.id, fields: fields, notes: fields.some((f) => f.name === 'day' || f.name === 'time') ? ['Day and time are local time at the outlet.'] : [], risk: 'low' };
}

/** Undo an accepted move: back to the day, time, party and tables it had (if they are still free). */
function undoUpdate(ctx, x) {
  const util = u();
  const b = x.result && x.result.undo ? x.result.undo.before : null;
  if (!b) throw util.fail(409, 'Nothing recorded to put back.', 'conflict');
  const r0 = ref(ctx, x.params.booking);
  tx(ctx, (c, t) => {
    const r = t.findRecordById('bookings', r0.id);
    moveIn(c, t, r, { day: b.day, time: b.time, party: b.party, tables: b.tables }, false);
  });
  return { undone: true };
}

/** bookings.note: the booking's note, occasion and allergies (your AI agent writes these directly; a person can put them back). */
function noteOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'booking'));
  const before = { note: r.getString('note'), occasion: r.getString('occasion'), allergies: util.jsonOf(r, 'allergies', { codes: [], note: '' }) };
  if (util.has(p, 'note')) r.set('note', util.clip(util.squash(util.text(p, 'note', 1000, '')), 1000));
  if (util.has(p, 'occasion')) r.set('occasion', occasionOf(p));
  const al = allergiesOf(p);
  if (al !== undefined) r.set('allergies', al);
  ctx.app.save(r);
  audit(ctx, r, (ctx.isAgent ? 'Your AI agent noted on the booking of ' : 'Noted on the booking of ') + r.getString('name'), { before: before, after: { note: r.getString('note'), occasion: r.getString('occasion'), allergies: util.jsonOf(r, 'allergies', {}) } });
  const out = B().view(ctx.app, r, null, !ctx.isAgent);
  out.undo = { before: before };
  return out;
}

/** Put a note change back (Activity). */
function unnote(ctx, x) {
  const before = x.result && x.result.undo ? x.result.undo.before : null;
  if (!before) throw u().fail(409, 'Nothing recorded to put back.', 'conflict');
  const r = ref(ctx, x.params.booking);
  r.set('note', before.note);
  r.set('occasion', before.occasion);
  r.set('allergies', before.allergies);
  ctx.app.save(r);
  return { undone: true };
}

/* ------------------------------------------------------------------ seat */

/** The words the check carries: allergies, the occasion and the booking note. */
function checkNote(app, outletId, r) {
  const util = u();
  const al = util.jsonOf(r, 'allergies', { codes: [], note: '' }) || { codes: [], note: '' };
  const parts = [];
  if ((al.codes || []).length > 0 || al.note) {
    let names = al.codes || [];
    try {
      const o = util.byId(app, 'outlets', outletId);
      const list = L('lib_countries').allergens(o ? o.getString('allergen_list') : '') || [];
      const by = {};
      for (const a of list) by[a.code] = a.name;
      names = names.map((c) => by[c] || c);
    } catch {
      names = al.codes || [];
    }
    parts.push('Allergies: ' + names.concat(al.note ? [al.note] : []).join(', '));
  }
  if (r.getString('occasion') !== '') parts.push(r.getString('occasion').charAt(0).toUpperCase() + r.getString('occasion').slice(1));
  if (r.getString('note') !== '') parts.push(r.getString('note'));
  return parts.join('. ');
}

function openCheckOn(app, tableId) {
  return u().findOne(app, 'checks', "table = {:t} && status = 'open'", { t: tableId });
}

/**
 * Seat a booking (in a transaction): open its check on the first table, or take the check already
 * open there. The booking's guest goes on the check with their allergies and the booking's (the
 * whole check's mark, red on the kitchen's tickets).
 */
function seatIn(c, t, r, tables, checkId) {
  const util = u();
  const C = L('lib_checks');
  const outletId = r.getString('outlet');
  const allergy = C.allergyOf(util.jsonOf(r, 'allergies', null));
  let check;
  if (checkId) {
    check = util.byId(t, 'checks', checkId);
    if (check === null || check.getString('outlet') !== outletId || check.getString('status') !== 'open') throw util.fail(409, 'That check is no longer open.', 'check_closed', { param: 'check' });
    if (check.getString('booking') !== '' && check.getString('booking') !== r.id) throw util.fail(409, 'That check belongs to another booking.', 'conflict', { param: 'check' });
    check.set('booking', r.id);
    const changed = C.putGuest(t, check, check.getString('guest') !== '' ? check.getString('guest') : r.getString('guest'), allergy);
    C.commit(t, check);
    C.allergyEvent(c, check, changed);
    const at = check.getString('table');
    if (at !== '' && tables.indexOf(at) < 0) tables = [at].concat(tables.filter((x) => x !== at));
  } else {
    if (tables.length === 0) throw util.fail(400, 'Pick a table to seat ' + r.getString('name') + ' at.', 'missing_param', { param: 'tables' });
    const labels = B().labelsOf(t, outletId);
    for (const id of tables) {
      if (labels[id] === undefined) throw util.fail(404, 'No table ' + id + ' at this outlet.', 'not_found', { param: 'tables' });
      const busy = openCheckOn(t, id);
      if (busy !== null) throw util.fail(409, labels[id] + ' has check ' + busy.getInt('number') + ' open.', 'table_busy', { table: id, label: labels[id], check: busy.id });
    }
    check = C.create(c, { outlet: outletId, mode: 'dine_in', table: tables[0], covers: r.getInt('party'), name: r.getString('name'), guest: r.getString('guest'), booking: r.id, source: 'booking', note: checkNote(t, outletId, r), allergy: allergy });
  }
  r.set('status', 'seated');
  r.set('status_at', util.nowIso());
  r.set('seated_at', util.nowIso());
  r.set('check', check.id);
  r.set('tables', tables);
  r.set('offer', null);
  t.save(r);
  L('lib_events').emit(c, 'booking.seated', { booking: B().view(t, r, null, false), check: L('lib_checks').summary(check) });
  return { id: check.id, number: check.getInt('number'), table: check.getString('table') };
}

/** bookings.seat */
function seatOp(ctx, p) {
  const util = u();
  const r0 = ref(ctx, util.req(p, 'booking'));
  if (B().WAITING.indexOf(r0.getString('status')) < 0) throw util.fail(409, r0.getString('name') + ' is ' + r0.getString('status').replace('_', ' ') + '.', 'not_seatable', { status: r0.getString('status') });
  const given = tablesParam(p);
  const checkId = util.str(p, 'check', '');
  let check = null;
  tx(ctx, (c, t) => {
    const r = t.findRecordById('bookings', r0.id);
    check = seatIn(c, t, r, given !== undefined ? given : B().tablesList(r), checkId);
  });
  const r = ctx.app.findRecordById('bookings', r0.id);
  audit(ctx, r, 'Seated ' + r.getString('name') + ' (' + r.getInt('party') + ') at ' + B().view(ctx.app, r, null, false).table_labels.join(' + '));
  return { booking: B().view(ctx.app, r, null, true), check: check };
}

/** bookings.dismiss: the check opened on the booking's table is not this party. */
function dismissOp(ctx, p) {
  const r = ref(ctx, u().req(p, 'booking'));
  r.set('offer', null);
  ctx.app.save(r);
  audit(ctx, r, 'Not the party of ' + r.getString('name'));
  return B().view(ctx.app, r, null, true);
}

/**
 * A walk-in seated now (in a transaction): a booking (source walk_in, seated) and its check,
 * so turn times and the timeline see every party. Returns { booking, check }.
 */
function walkInIn(c, t, outletId, w) {
  const util = u();
  if (w.tables.length === 0) throw util.fail(400, 'Pick a table.', 'missing_param', { param: 'tables' });
  const now = B().nowAt(t, outletId);
  const shifts = B().shiftsOn(B().shiftsOf(t, outletId, false), now.day);
  const shift = B().shiftAt(shifts, now.time);
  const turn = B().turnFor(shift ? shift.turn : B().DEFAULT_TURN, w.party);
  const time = B().hhmm(now.min);
  const r = util.newRecord(t, 'bookings');
  r.set('outlet', outletId);
  r.set('guest', w.guest || '');
  r.set('name', w.name || 'Walk-in');
  r.set('phone', w.phone || '');
  r.set('email', '');
  r.set('party', w.party);
  r.set('day', now.day);
  r.set('time', time);
  r.set('end', B().hhmm(now.min + turn));
  r.set('shift', shift ? shift.id : '');
  r.set('tables', []);
  r.set('status', 'booked');
  r.set('source', 'walk_in');
  r.set('note', w.note || '');
  r.set('occasion', '');
  r.set('allergies', { codes: [], note: '' });
  r.set('deposit', { status: 'none' });
  r.set('reminders', { confirm: { at: util.nowIso(), skipped: 'walk_in' } });
  r.set('agent_asks', {});
  r.set('offer', null);
  r.set('consent', {});
  r.set('token', '');
  r.set('starts_at', util.nowIso());
  r.set('ends_at', new Date(now.ms + turn * 60000).toISOString());
  r.set('by_name', util.clip(c.name || '', 120));
  if (w.quote_min !== undefined && w.quote_min !== null) {
    r.set('quote_min', w.quote_min);
    r.set('quoted_at', w.quoted_at || '');
    r.set('ready_at', w.ready_at || '');
  }
  t.save(r);
  const check = seatIn(c, t, r, w.tables, '');
  return { booking: r, check: check };
}

/** bookings.walk-in: seat a walk-in party at a table now. */
function walkInOp(ctx, p) {
  const util = u();
  const outlet = outletOf(ctx, p);
  const party = partyOf(p, true);
  const tables = tablesParam(p) || [];
  let made = null;
  tx(ctx, (c, t) => {
    made = walkInIn(c, t, outlet.id, { party: party, tables: tables, name: util.squash(util.text(p, 'name', 120, '')), phone: phoneOf(p), note: util.clip(util.text(p, 'note', 500, ''), 500) });
  });
  const r = ctx.app.findRecordById('bookings', made.booking.id);
  const v = B().view(ctx.app, r, null, true);
  audit(ctx, r, 'Seated a walk-in of ' + party + ' at ' + v.table_labels.join(' + '));
  return { booking: v, check: made.check };
}

/* ------------------------------------------------------- status changes */

function cancelOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'booking'));
  const st = r.getString('status');
  if (st === 'seated') throw util.fail(409, r.getString('name') + ' is seated; the booking finishes when the check is paid.', 'seated');
  if (B().WAITING.indexOf(st) < 0) throw util.fail(409, 'This booking is already ' + st.replace('_', ' ') + '.', 'conflict', { status: st });
  r.set('status', 'cancelled');
  r.set('status_at', util.nowIso());
  r.set('offer', null);
  const reason = util.clip(util.squash(util.text(p, 'reason', 300, '')), 300);
  if (reason !== '') r.set('note', util.clip((r.getString('note') !== '' ? r.getString('note') + '. ' : '') + 'Cancelled: ' + reason, 1000));
  ctx.app.save(r);
  L('lib_events').emit(ctx, 'booking.cancelled', { booking: B().view(ctx.app, r, null, false) });
  if (util.bool(p, 'notify', true)) {
    try {
      L('lib_bookings_cron').deliverBooking(ctx.app, r.id, 'cancelled');
    } catch (err) {
      console.error('[ro] cancellation message failed:', err);
    }
  }
  audit(ctx, r, 'Cancelled ' + words(r), { before: { status: st }, after: { status: 'cancelled' } });
  return B().view(ctx.app, r, null, true);
}

function noShowOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'booking'));
  const st = r.getString('status');
  if (B().WAITING.indexOf(st) < 0) throw util.fail(409, 'This booking is ' + st.replace('_', ' ') + '.', 'conflict', { status: st });
  if (B().msOf(r.getString('starts_at')) > Date.now()) throw util.fail(409, 'Its time has not come yet.', 'too_early');
  r.set('status', 'no_show');
  r.set('status_at', util.nowIso());
  r.set('offer', null);
  ctx.app.save(r);
  L('lib_events').emit(ctx, 'booking.no_show', { booking: B().view(ctx.app, r, null, false) });
  audit(ctx, r, 'No-show: ' + words(r), { before: { status: st }, after: { status: 'no_show' } });
  return B().view(ctx.app, r, null, true);
}

/** bookings.confirm: the guest said they are coming (a late party still on its way waits again for the no-show prompt). */
function confirmOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'booking'));
  const st = r.getString('status');
  if (st === 'booked') r.set('status', 'confirmed');
  else if (st === 'late') {
    const rem = util.jsonOf(r, 'reminders', {}) || {};
    rem.snooze = { at: util.nowIso() };
    delete rem.no_show;
    r.set('reminders', rem);
  } else if (st !== 'confirmed') throw util.fail(409, 'This booking is ' + st.replace('_', ' ') + '.', 'conflict', { status: st });
  r.set('status_at', util.nowIso());
  ctx.app.save(r);
  audit(ctx, r, (st === 'late' ? 'Still coming: ' : 'Confirmed ') + words(r));
  return B().view(ctx.app, r, null, !ctx.isAgent);
}

/** Put back your AI agent's confirmation (Activity). */
function unconfirm(ctx, x) {
  const r = ref(ctx, x.params.booking);
  if (r.getString('status') !== 'confirmed') return { undone: false };
  r.set('status', 'booked');
  ctx.app.save(r);
  return { undone: true };
}

/** bookings.restore: a booking cancelled or marked a no-show by mistake is booked again (its tables if still free). */
function restoreOp(ctx, p) {
  const util = u();
  const r0 = ref(ctx, util.req(p, 'booking'));
  const st = r0.getString('status');
  if (st !== 'cancelled' && st !== 'no_show') throw util.fail(409, 'Only cancelled bookings and no-shows are put back.', 'conflict', { status: st });
  if (B().msOf(r0.getString('starts_at')) < Date.now() - 3 * 3600000) throw util.fail(409, 'Its time passed too long ago.', 'too_late');
  tx(ctx, (c, t) => {
    const r = t.findRecordById('bookings', r0.id);
    r.set('status', 'booked');
    const outletId = r.getString('outlet');
    const cx = B().dayContext(t, outletId, r.getString('day'));
    let tables = [];
    const keep = B().tablesList(r);
    const sp = B().spanOf(r);
    if (keep.length > 0 && keep.every((x) => B().freeOn(cx.occ, x, sp[0], sp[1], r.id))) tables = keep;
    else {
      const opts = B().options(cx.tables, cx.combos, cx.occ, sp[0], sp[1], r.getInt('party'), 'in_house', r.id);
      tables = opts.length > 0 ? opts[0].map((x) => x.id) : [];
    }
    r.set('tables', tables);
    r.set('status_at', util.nowIso());
    t.save(r);
  });
  const r = ctx.app.findRecordById('bookings', r0.id);
  audit(ctx, r, 'Put back the booking of ' + words(r), { before: { status: st }, after: { status: 'booked' } });
  return B().view(ctx.app, r, null, true);
}

/** bookings.deposit: record a deposit asked, taken, refunded or kept; waiving one asked needs a manager. */
function depositOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'booking'));
  const status = util.oneOf(p, 'status', DEPOSIT, '');
  if (status === '') throw util.fail(400, 'status is one of ' + DEPOSIT.join(', ') + '.', 'missing_param', { param: 'status' });
  const cur = util.jsonOf(r, 'deposit', { status: 'none' }) || { status: 'none' };
  const outlet = util.byId(ctx.app, 'outlets', r.getString('outlet'));
  const currency = outlet ? outlet.getString('currency') : cur.currency || '';
  L('lib_approve').need(ctx, { when: status === 'none' && cur.status === 'requested', outlet: r.getString('outlet') });
  const amount = util.money(p, 'amount', currency, {});
  const next = Object.assign({}, cur, { status: status, currency: currency });
  if (amount !== null) next.amount_minor = amount;
  if (util.has(p, 'ref')) next.ref = util.clip(util.text(p, 'ref', 120, ''), 120);
  next.at = util.nowIso();
  r.set('deposit', next);
  ctx.app.save(r);
  audit(ctx, r, 'Deposit ' + (status === 'none' ? 'waived' : status) + ': ' + r.getString('name'), { before: cur, after: next });
  return B().view(ctx.app, r, null, true);
}

/* ---------------------------------------------------------------- reads */

/** bookings.availability (the public page by slug, or people and your AI agent at an outlet). */
function availabilityOp(ctx, p) {
  const util = u();
  const slug = util.str(p, 'slug', '');
  const day = util.day(p, 'day', '');
  if (day === '') throw util.fail(400, 'day is required, e.g. 2026-11-21.', 'missing_param', { param: 'day' });
  const party = partyOf(p, true);
  if (slug !== '') {
    const outlet = L('lib_bookings_public').outletBySlug(ctx.app, slug);
    const s = B().settingsOf(ctx.app, outlet.id);
    if (!s.public.on) return [];
    if (party > 50) return [];
    return B()
      .availability(ctx.app, outlet.id, { day: day, party: party, mode: 'online' })
      .map((x) => ({ time: x.time, ok: x.ok, shift_name: x.shift_name, next_day: x.next_day }));
  }
  if (ctx.actor === null && !ctx.isAgent) throw util.fail(401, 'Sign in first, or give the slug of a booking page.', 'session_required');
  L('lib_auth').need(ctx, 'bookings', 'view');
  const outlet = outletOf(ctx, p);
  const mode = ctx.isAgent ? 'agent' : util.oneOf(p, 'mode', ['in_house', 'online'], 'in_house');
  return B().availability(ctx.app, outlet.id, { day: day, party: party, from: timeOf(p, 'from', false), to: timeOf(p, 'to', false), mode: mode, exclude: util.str(p, 'exclude', '') });
}

function waitView(app, w, labels, withToken) {
  return L('lib_bookings_wait').view(app, w, labels, withToken);
}

/** bookings.day: one read for the Bookings place and the host stand. */
function dayOp(ctx, p) {
  const util = u();
  const outlet = outletOf(ctx, p);
  const app = ctx.app;
  const now = B().nowAt(app, outlet.id);
  const day = util.day(p, 'day', now.day);
  const cx = B().dayContext(app, outlet.id, day);
  const labels = {};
  for (const t of cx.tables) labels[t.id] = t.label;
  const recs = B().bookingRecs(app, outlet.id, day, B().STATUSES);
  const bookings = recs.map((r) => B().view(app, r, labels, !ctx.isAgent));
  const pol = cx.settings.policies;
  const shifts = cx.shifts.map((s) => {
    const slots = B()
      .slotsOf(s)
      .map((time) => {
        const m = B().svcIn(cx.night, time);
        let booked = 0;
        let seated = 0;
        for (const b of bookings) {
          if (b.source === 'walk_in' || B().COUNTED.indexOf(b.status) < 0) continue;
          const bm = B().svcIn(cx.night, b.time);
          if (bm >= m && bm < m + s.slot_min) {
            booked += b.party;
            if (b.status === 'seated' || b.status === 'finished') seated += b.party;
          }
        }
        return { time: time, pacing: B().pacingAt(s, time), booked: booked, seated: seated };
      });
    return Object.assign({}, s, { slots: slots, capacity: B().capacityOf(s, cx.tables) });
  });
  const blocks = util.findMany(app, 'booking_blocks', 'outlet = {:o} && day = {:d}', 'from', 0, { o: outlet.id, d: day }).map((b) => ({ id: b.id, day: b.getString('day'), from: b.getString('from'), to: b.getString('to'), tables: util.jsonOf(b, 'tables', []) || [], reason: b.getString('reason') }));
  const waitlist = util.findMany(app, 'waitlist', 'outlet = {:o} && day = {:d}', 'created', 0, { o: outlet.id, d: day }).map((w) => waitView(app, w, labels, !ctx.isAgent));
  const counts = { bookings: 0, covers: 0, seated: 0, finished: 0, late: 0, no_show: 0, cancelled: 0, walk_ins: 0, waiting: 0 };
  const prompts = [];
  for (const b of bookings) {
    if (b.status === 'cancelled') counts.cancelled++;
    else if (b.status === 'no_show') counts.no_show++;
    else {
      if (b.source === 'walk_in') counts.walk_ins++;
      else counts.bookings++;
      counts.covers += b.party;
      if (b.status === 'seated') counts.seated += b.party;
      if (b.status === 'finished') counts.finished += b.party;
      if (b.status === 'late') counts.late++;
    }
    if (b.status === 'late') prompts.push({ kind: b.reminders.no_show ? 'no_show' : 'late', booking: b.id });
    if (b.offer && b.offer.check && B().WAITING.indexOf(b.status) >= 0) prompts.push({ kind: 'offer', booking: b.id, check: b.offer.check, number: b.offer.number, table: b.offer.table });
  }
  for (const w of waitlist) if (w.status === 'waiting' || w.status === 'notified') counts.waiting++;
  const areas = [];
  for (const t of cx.tables) if (!areas.some((a) => a.id === t.area)) areas.push({ id: t.area, name: t.area_name });
  return {
    outlet: { id: outlet.id, name: outlet.getString('name'), currency: outlet.getString('currency'), timezone: outlet.getString('timezone'), slug: outlet.getString('public_slug') },
    day: day,
    today: now.day,
    now: util.nowIso(),
    now_min: now.min,
    night_until: cx.night,
    shifts: shifts,
    has_shifts: B().shiftsOf(app, outlet.id, true).length > 0,
    tables: cx.tables.map((t) => ({ id: t.id, label: t.label, area: t.area, area_name: t.area_name, kind: t.kind, seats: t.seats, seats_min: t.seats_min, availability: t.availability, combinable: t.combinable })),
    areas: areas,
    bookings: bookings,
    blocks: blocks,
    waitlist: waitlist,
    counts: counts,
    prompts: prompts,
    settings: { late_after_min: pol.late_after_min, no_show_after_min: pol.no_show_after_min },
  };
}

/** bookings.get */
function getOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'booking'));
  const v = B().view(ctx.app, r, null, !ctx.isAgent);
  v.guest_profile = null;
  if (v.guest !== '') {
    const g = util.byId(ctx.app, 'guests', v.guest);
    if (g !== null) v.guest_profile = { id: g.id, name: g.getString('name'), visits: g.getInt('visits'), no_shows: g.getInt('no_shows'), vip: g.getBool('vip'), notes: g.getString('notes'), allergies: util.jsonOf(g, 'allergies', { codes: [], note: '' }) };
  }
  v.history = L('lib_audit')
    .forRecord(ctx.app, 'bookings', r.id, 20)
    .map((a) => ({ at: a.at, who: a.who, summary: a.summary }));
  return v;
}

/** bookings.list: bookings over days, by status, by name or phone. */
function listOp(ctx, p) {
  const util = u();
  const outlet = outletOf(ctx, p);
  const today = todayOf(ctx.app, outlet.id);
  const from = util.day(p, 'from', today);
  const to = util.day(p, 'to', util.dayAdd(from, 6));
  if (util.daysBetween(from, to) > 92) throw util.fail(400, 'At most 92 days at a time.', 'invalid_param', { param: 'to' });
  const status = util.oneOf(p, 'status', B().STATUSES, '');
  const q = util.squash(util.str(p, 'q', ''));
  const bind = { o: outlet.id, f: from, t: to };
  let filter = 'outlet = {:o} && day >= {:f} && day <= {:t}';
  if (status !== '') {
    filter += ' && status = {:s}';
    bind.s = status;
  }
  if (q !== '') {
    filter += ' && (name ~ {:q} || phone ~ {:q} || email ~ {:q})';
    bind.q = q;
  }
  const pg = util.page(p, 100, 500);
  const labels = B().labelsOf(ctx.app, outlet.id);
  return util
    .findMany(ctx.app, 'bookings', filter, 'day,time,created', pg.limit, bind)
    .map((r) => B().view(ctx.app, r, labels, !ctx.isAgent));
}

/** bookings.week: Home's next seven days (covers against capacity) and today by shift. */
function weekOp(ctx, p) {
  const util = u();
  const outlet = outletOf(ctx, p);
  const app = ctx.app;
  const now = B().nowAt(app, outlet.id);
  const shifts = B().shiftsOf(app, outlet.id, false);
  const tables = B().tablesOf(app, outlet.id);
  const end = util.dayAdd(now.day, 6);
  const rows = util.rows(app, "SELECT day, time, party, status, source FROM bookings WHERE outlet = {:o} AND day >= {:a} AND day <= {:b} AND status IN ('booked', 'confirmed', 'late', 'seated', 'finished')", { day: '', time: '', party: 0, status: '', source: '' }, { o: outlet.id, a: now.day, b: end });
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = util.dayAdd(now.day, i);
    const on = B().shiftsOn(shifts, d);
    let capacity = 0;
    for (const s of on) capacity += B().capacityOf(s, tables);
    let covers = 0;
    let bookings = 0;
    for (const r of rows) {
      if (r.day !== d || r.source === 'walk_in') continue;
      covers += r.party;
      bookings++;
    }
    days.push({ day: d, covers: covers, bookings: bookings, capacity: capacity });
  }
  const on = B().shiftsOn(shifts, now.day);
  const night = B().nightOf(on);
  const today = on.map((s) => {
    let booked = 0;
    let seated = 0;
    let walkIns = 0;
    for (const r of rows) {
      if (r.day !== now.day) continue;
      const m = B().svcIn(night, r.time);
      if (m < B().startOf(s) || m > B().stopOf(s) + s.slot_min) continue;
      if (r.source === 'walk_in') walkIns += r.party;
      else booked += r.party;
      if (r.status === 'seated' || r.status === 'finished') seated += r.party;
    }
    return { shift: s.id, name: s.name, from: s.from, to: s.to, booked: booked, seated: seated, walk_ins: walkIns, capacity: B().capacityOf(s, tables) };
  });
  return { outlet: outlet.id, today: now.day, has_shifts: shifts.length > 0, days: days, shifts: today };
}

/** bookings.stats: turn times by party size, quote accuracy, no-shows, over a period. */
function statsOp(ctx, p) {
  const util = u();
  const outlet = outletOf(ctx, p);
  const app = ctx.app;
  const today = todayOf(app, outlet.id);
  const from = util.day(p, 'from', util.dayAdd(today, -27));
  const to = util.day(p, 'to', today);
  const turns = B().measuredTurns(app, outlet.id, util.daysBetween(from, today) + 1);
  const st = util.rows(app, "SELECT status, source, COUNT(*) AS n, CAST(COALESCE(SUM(party), 0) AS INTEGER) AS covers FROM bookings WHERE outlet = {:o} AND day >= {:a} AND day <= {:b} GROUP BY status, source", { status: '', source: '', n: 0, covers: 0 }, { o: outlet.id, a: from, b: to });
  const by = { booked: 0, no_show: 0, cancelled: 0, walk_ins: 0, covers: 0 };
  for (const r of st) {
    if (r.source === 'walk_in') {
      by.walk_ins += r.n;
      continue;
    }
    if (r.status === 'no_show') by.no_show += r.n;
    else if (r.status === 'cancelled') by.cancelled += r.n;
    else {
      by.booked += r.n;
      by.covers += r.covers;
    }
  }
  const settled = by.booked + by.no_show;
  return {
    from: from,
    to: to,
    turns: turns,
    bookings: by,
    no_show_pct: settled > 0 ? Math.round((by.no_show * 1000) / settled) / 10 : null,
    quotes: L('lib_bookings_wait').accuracy(app, outlet.id, from, to),
  };
}

module.exports = {
  tx: tx,
  ref: ref,
  create: create,
  createOp: createOp,
  uncreate: uncreate,
  updateOp: updateOp,
  previewUpdate: previewUpdate,
  undoUpdate: undoUpdate,
  noteOp: noteOp,
  unnote: unnote,
  seatIn: seatIn,
  seatOp: seatOp,
  dismissOp: dismissOp,
  walkInIn: walkInIn,
  walkInOp: walkInOp,
  cancelOp: cancelOp,
  noShowOp: noShowOp,
  confirmOp: confirmOp,
  unconfirm: unconfirm,
  restoreOp: restoreOp,
  depositOp: depositOp,
  availabilityOp: availabilityOp,
  dayOp: dayOp,
  getOp: getOp,
  listOp: listOp,
  weekOp: weekOp,
  statsOp: statsOp,
  moveIn: moveIn,
  phoneOf: phoneOf,
  emailOf: emailOf,
  timeOf: timeOf,
  partyOf: partyOf,
  allergiesOf: allergiesOf,
  occasionOf: occasionOf,
  tablesParam: tablesParam,
  todayOf: todayOf,
};
