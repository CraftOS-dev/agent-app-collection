/// <reference path="../pb_data/types.d.ts" />
/**
 * Checks: the open orders of a restaurant (BUILD_SPEC 2.2, phase1-contract 3).
 *
 * A check belongs to an outlet and a trading day, has a daily order number,
 * a mode (dine_in, takeaway, delivery, counter, tab, online, qr), optionally
 * a table, covers and a name, and an owner (the staff member who opened it).
 * Its lines are priced through the menu (lib_menu.lineSnapshot) and carry a
 * seat (0 = shared) and a course. A line is `held` until it is sent to the
 * kitchen (`hold` true keeps it back from Send), then `fired`, `ready`,
 * `served`, or `void`. Every write re-prices the check on the server
 * (lib_calc) and bumps its `version`; a write that names an older
 * expected_version is refused as `stale` with the current check.
 *
 * Contract other modules call (phase1-contract 3):
 *   create(ctx, { outlet, mode, table?, covers?, name?, channel?, source, external_ref?, lines? }) -> check
 *   addLines(ctx, checkId, lines, expectedVersion) -> check
 *   fire(ctx, checkId, { lines?, course? }) -> { check, fired }      emits check.fired { check, lines }
 *   linesReady(app, lineIds, at)                                     the kitchen: items done
 *   linesServed(app, lineIds, at)                                    the kitchen: ready food served
 *   linesUnready(app, lineIds)                                       the kitchen: food back to cooking (recall)
 *   closeWithPayments(ctx, checkId, payments, expectedVersion) -> { check, sale }   (lib_checks_money)
 *   open(app, outletId) -> [checks]
 *
 * Events: check.opened { check }, check.fired { check, lines } (lines carry
 * fire_at: fire by prep time, the kitchen shows a paced item until then),
 * check.voided { check, lines, whole } (a line void or the whole check),
 * check.closed { check, sale }; from lib_checks_ops: check.moved,
 * check.transferred, check.merged, check.split, check.allergy (see
 * events_register.js for their payloads).
 */

const MODES = ['dine_in', 'takeaway', 'delivery', 'counter', 'tab', 'online', 'qr'];
const SOURCES = ['register', 'booking', 'channel', 'agent', 'qr', 'online'];
const LIVE = "state != 'void'";

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/* ----------------------------------------------------------- references */

function ref(app, id) {
  const util = u();
  const r = String(id || '').trim();
  if (r === '') throw util.fail(400, 'Give the check id.', 'missing_param', { param: 'check' });
  const rec = util.byId(app, 'checks', r);
  if (rec === null) throw util.fail(404, 'No check ' + r + '. Run checks.list to see the open checks.', 'not_found', { check: r });
  return rec;
}

/** The check a caller may touch: in their outlets. */
function seen(ctx, id) {
  const rec = ref(ctx.app, id);
  L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
  return rec;
}

/** An open check the caller may change, at the version they saw. */
function editable(ctx, id, expected) {
  const util = u();
  const rec = seen(ctx, id);
  if (rec.getString('status') !== 'open') throw util.fail(409, 'Check ' + rec.getInt('number') + ' is ' + statusWord(rec.getString('status')) + '.', 'check_closed', { status: rec.getString('status') });
  expectVersion(ctx.app, rec, expected);
  if (ctx.isAgent && !rec.getBool('agent_draft')) throw util.fail(403, 'Your AI agent changes only the open checks it drafted (source agent, not yet sent). A person changes this one. ' + L('lib_auth').handOff(ctx.op), 'agent_not_permitted');
  return rec;
}

function statusWord(s) {
  return s === 'paid' ? 'paid and closed' : s === 'void' ? 'voided' : s === 'merged' ? 'merged into another check' : s;
}

/** Refuse a write made on an older copy of the check. */
function expectVersion(app, rec, expected) {
  if (expected === null || expected === undefined || expected === '') return;
  const n = Number(expected);
  if (!Number.isFinite(n) || n === rec.getInt('version')) return;
  throw u().fail(409, 'This check changed on another screen. It is shown again as it is now.', 'stale', { version: rec.getInt('version'), check: view(app, rec) });
}

function lineRef(app, rec, id) {
  const util = u();
  const l = util.byId(app, 'check_lines', String(id || ''));
  if (l === null || l.getString('check') !== rec.id) throw util.fail(404, 'No line ' + id + ' on this check.', 'not_found', { line: id });
  return l;
}

/* ---------------------------------------------------------------- who */

/** Who acts: { staff, name, kind }. */
function actor(ctx) {
  if (ctx.isAgent) return { staff: '', name: 'Your AI agent', kind: 'agent' };
  return { staff: ctx.staffId || '', name: ctx.name || '', kind: ctx.actor || 'system' };
}

/** A person in training mode: their checks and sales never count. */
function training(ctx) {
  if (ctx.staff) return ctx.staff.getBool('training');
  if (ctx.staffId) {
    const s = u().byId(ctx.app, 'staff', ctx.staffId);
    return s !== null && s.getBool('training');
  }
  return false;
}

/* --------------------------------------------------------------- views */

function lineView(r, lt) {
  const util = u();
  return {
    id: r.id,
    item: r.getString('item'),
    name: r.getString('name'),
    kitchen_name: r.getString('kitchen_name'),
    qty: r.getInt('qty'),
    unit_minor: r.getInt('unit_minor'),
    base_minor: r.getInt('base_minor'),
    mods: util.jsonOf(r, 'mods', []) || [],
    parts: util.jsonOf(r, 'parts', []) || [],
    seat: r.getInt('seat'),
    course: r.getString('course'),
    state: r.getString('state'),
    hold: r.getBool('hold'),
    fired_at: r.getString('fired_at'),
    fire_at: r.getString('fire_at'),
    ready_at: r.getString('ready_at'),
    note: r.getString('note'),
    tax_class: r.getString('tax_class'),
    station: r.getString('station'),
    prep_min: r.getInt('prep_min'),
    allergens: util.jsonOf(r, 'allergens', []) || [],
    allergy: allergyOf(util.jsonOf(r, 'allergy', null)),
    discount: util.jsonOf(r, 'discount', null),
    comp: r.getBool('comp'),
    comp_reason: r.getString('comp_reason'),
    void_reason: r.getString('void_reason'),
    voided_by: r.getString('voided_by'),
    approver: r.getString('approver'),
    price_level: r.getString('price_level'),
    sort: r.getInt('sort'),
    added_by: r.getString('added_by'),
    added_kind: r.getString('added_kind'),
    totals: lt || null,
  };
}

function paymentView(r) {
  return {
    id: r.id,
    tender: r.getString('tender'),
    tender_name: r.getString('tender_name'),
    kind: r.getString('kind'),
    amount_minor: r.getInt('amount_minor'),
    tip_minor: r.getInt('tip_minor'),
    tendered_minor: r.getInt('tendered_minor'),
    change_minor: r.getInt('change_minor'),
    rounding_minor: r.getInt('rounding_minor'),
    ref: r.getString('ref'),
    status: r.getString('status'),
    staff_name: r.getString('staff_name'),
    at: r.getString('at'),
    sale: r.getString('sale'),
  };
}

function lineRecs(app, checkId) {
  return u().findMany(app, 'check_lines', 'check = {:c}', 'sort,created', 0, { c: checkId });
}

function paymentRecs(app, checkId, all) {
  return u().findMany(app, 'payments', 'check = {:c}' + (all ? '' : " && status = 'ok'"), 'at,created', 0, { c: checkId });
}

/** Courses fired out of the courses on the check (the floor's "1 / 4"). */
function courseCount(lines) {
  const all = [];
  const fired = [];
  for (const l of lines) {
    if (l.state === 'void') continue;
    const c = l.course || '';
    if (all.indexOf(c) < 0) all.push(c);
  }
  for (const c of all) {
    const ls = lines.filter((l) => l.state !== 'void' && (l.course || '') === c);
    if (ls.length > 0 && ls.every((l) => l.state !== 'held')) fired.push(c);
  }
  return { fired: fired.length, total: all.length };
}

/** The money of a check: totals plus the payments made. */
function moneyOf(totals, pays) {
  return L('lib_calc').settle(totals || { total_minor: 0 }, pays.map((p) => ({ amount_minor: p.getInt('amount_minor'), tip_minor: p.getInt('tip_minor'), rounding_minor: p.getInt('rounding_minor') })));
}

/** A check with its lines, totals and payments (what the register shows). */
function view(app, rec) {
  const util = u();
  const totals = util.jsonOf(rec, 'totals', null) || emptyTotals();
  const byKey = {};
  for (const lt of totals.lines || []) byKey[lt.key] = lt;
  const lines = lineRecs(app, rec.id).map((r) => lineView(r, byKey[r.id] || null));
  const pays = paymentRecs(app, rec.id, true);
  const ok = pays.filter((p) => p.getString('status') === 'ok');
  const out = summary(rec);
  out.lines = lines;
  out.totals = totals;
  out.payments = pays.map(paymentView);
  out.money = moneyOf(totals, ok);
  out.courses = courseCount(lines);
  out.guest_profile = guestProfile(app, rec.getString('guest'));
  return out;
}

/** The guest on a check as the guests module shows them (name, visits, VIP, allergies, points), or null. */
function guestProfile(app, id) {
  if (!id) return null;
  const g = u().byId(app, 'guests', id);
  return g === null ? null : L('lib_guests').view(g);
}

function emptyTotals() {
  return L('lib_calc').compute({ tax_mode: 'exclusive', rates: [], lines: [], discounts: [], service: null });
}

/** A check without its lines (lists, the floor, the open checks strip). */
function summary(rec) {
  const util = u();
  const totals = util.jsonOf(rec, 'totals', null);
  const money = totals && totals.money ? totals.money : null;
  return {
    id: rec.id,
    outlet: rec.getString('outlet'),
    number: rec.getInt('number'),
    day: rec.getString('day'),
    mode: rec.getString('mode'),
    status: rec.getString('status'),
    table: rec.getString('table'),
    table_label: rec.getString('table_label'),
    covers: rec.getInt('covers'),
    name: rec.getString('name'),
    label: rec.getString('label'),
    staff: rec.getString('staff'),
    staff_name: rec.getString('staff_name'),
    channel: rec.getString('channel'),
    source: rec.getString('source'),
    external_ref: rec.getString('external_ref'),
    opened_at: rec.getString('opened_at'),
    opened_by: rec.getString('opened_by'),
    first_sent_at: rec.getString('first_sent_at'),
    printed_at: rec.getString('printed_at'),
    closed_at: rec.getString('closed_at'),
    version: rec.getInt('version'),
    training: rec.getBool('training'),
    agent_draft: rec.getBool('agent_draft'),
    merged_into: rec.getString('merged_into'),
    split_from: rec.getString('split_from'),
    sale: rec.getString('sale'),
    note: rec.getString('note'),
    discounts: util.jsonOf(rec, 'discounts', []) || [],
    service_charge: util.jsonOf(rec, 'service_charge', {}) || {},
    split: util.jsonOf(rec, 'split', {}) || {},
    allergies: util.jsonOf(rec, 'allergies', {}) || {},
    guest: rec.getString('guest'),
    booking: rec.getString('booking'),
    total_minor: totals ? totals.total_minor : 0,
    balance_minor: money ? money.balance : totals ? totals.total_minor : 0,
    paid_minor: money ? money.paid : 0,
    counts: totals && totals.counts ? totals.counts : { lines: 0, held: 0, fired: 0, ready: 0 },
    device: rec.getString('device'),
  };
}

/* ------------------------------------------------------------- pricing */

function calcLine(r) {
  const util = u();
  return { key: r.id, qty: r.getInt('qty'), unit_minor: r.getInt('unit_minor'), tax_class: r.getString('tax_class'), discount: util.jsonOf(r, 'discount', null), comp: r.getBool('comp') };
}

/**
 * Price the check again from its lines (server authority) and keep the
 * totals, the money state and line counts on it. The caller saves.
 */
function reprice(app, rec, lines, pays) {
  const util = u();
  const ls = lines || lineRecs(app, rec.id);
  const live = ls.filter((r) => r.getString('state') !== 'void');
  const totals = L('lib_calc').price(app, rec.getString('outlet'), {
    mode: rec.getString('mode'),
    day: rec.getString('day'),
    covers: rec.getInt('covers'),
    lines: live.map(calcLine),
    discounts: (util.jsonOf(rec, 'discounts', []) || []).map((d) => ({ kind: d.kind, bp: d.bp, minor: d.minor, name: d.name || '' })),
    service_override: util.jsonOf(rec, 'service_charge', null),
  });
  const ok = (pays || paymentRecs(app, rec.id, false)).filter((p) => p.getString('status') === 'ok');
  totals.money = moneyOf(totals, ok);
  totals.counts = countsOf(live);
  rec.set('totals', totals);
  return totals;
}

function countsOf(live) {
  return {
    lines: live.length,
    held: live.filter((r) => r.getString('state') === 'held').length,
    fired: live.filter((r) => r.getString('state') === 'fired').length,
    ready: live.filter((r) => r.getString('state') === 'ready' || r.getString('state') === 'served').length,
  };
}

/**
 * After lines only moved between states (sent, ready, served, back to
 * cooking): the line counts on the totals, without pricing again, since
 * the money cannot have changed. A check never priced is priced.
 */
function recount(app, rec, lines) {
  const totals = u().jsonOf(rec, 'totals', null);
  if (totals === null || !totals.money) return reprice(app, rec, lines);
  totals.counts = countsOf((lines || lineRecs(app, rec.id)).filter((r) => r.getString('state') !== 'void'));
  rec.set('totals', totals);
  return totals;
}

/** After payments only (the priced lines did not change): the money state on the totals. The caller saves. */
function remoney(rec, totals, pays) {
  totals.money = moneyOf(totals, pays.filter((p) => p.getString('status') === 'ok'));
  rec.set('totals', totals);
  return totals;
}

/** After a change: re-price, bump the version, save. */
function commit(app, rec) {
  reprice(app, rec);
  rec.set('version', rec.getInt('version') + 1);
  app.save(rec);
  return rec;
}

/* -------------------------------------------------------------- labels */

function tableLabel(app, tableId) {
  if (!tableId) return '';
  return String(L('lib_floor').tableLabel(app, tableId) || '');
}

function labelOf(rec) {
  const parts = ['#' + rec.getInt('number')];
  if (rec.getString('table_label') !== '') parts.push(rec.getString('table_label'));
  if (rec.getString('name') !== '') parts.push(rec.getString('name'));
  return parts.join(' ');
}

/* ----------------------------------------------------------- allergies */

/** A stored allergy as { codes, note }, or null when nothing is marked. */
function allergyOf(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const codes = Array.isArray(v.codes) ? v.codes.map((c) => String(c || '')).filter((c) => c !== '') : [];
  const note = typeof v.note === 'string' ? v.note : '';
  return codes.length === 0 && note === '' ? null : { codes: codes, note: note };
}

/** Two allergies as one: the codes of both, the notes joined. */
function mergeAllergy(a, b) {
  const x = allergyOf(a);
  const y = allergyOf(b);
  if (x === null) return y;
  if (y === null) return x;
  const codes = x.codes.slice();
  for (const c of y.codes) if (codes.indexOf(c) < 0) codes.push(c);
  const notes = [x.note, y.note].filter((n, i, all) => n !== '' && all.indexOf(n) === i);
  return { codes: codes, note: notes.join('; ').slice(0, 200) };
}

function sameAllergy(a, b) {
  const x = allergyOf(a);
  const y = allergyOf(b);
  if (x === null || y === null) return x === y;
  return x.note === y.note && x.codes.length === y.codes.length && x.codes.every((c) => y.codes.indexOf(c) >= 0);
}

/** The allergy a line on `seat` carries from the check's marks: the whole check's plus the seat's. */
function seatAllergy(rec, seat) {
  return marksAllergy(u().jsonOf(rec, 'allergies', {}) || {}, seat);
}

function marksAllergy(marks, seat) {
  return mergeAllergy(marks.all, seat > 0 ? marks[String(seat)] : null);
}

/**
 * The allergy a guest's profile brings to a check: the codes of the outlet's
 * allergen list (a code of another list goes into the note as it is), plus
 * `extra` (a booking's allergies). Null when there is none.
 */
function guestAllergy(app, outletId, guestRec, extra) {
  const util = u();
  const raw = guestRec ? util.jsonOf(guestRec, 'allergies', {}) || {} : {};
  const row = util.one(app, 'SELECT allergen_list FROM outlets WHERE id = {:o}', { allergen_list: '' }, { o: outletId });
  const known = L('lib_countries')
    .allergens(row !== null && row.allergen_list !== '' ? row.allergen_list : 'eu14')
    .map((a) => a.code);
  const codes = [];
  const other = [];
  for (const c of Array.isArray(raw.codes) ? raw.codes : []) {
    const code = String(c || '').trim();
    if (code === '') continue;
    if (known.indexOf(code) >= 0) {
      if (codes.indexOf(code) < 0) codes.push(code);
    } else if (other.indexOf(code) < 0) other.push(code);
  }
  const note = [util.squash(String(raw.note || ''))].concat(other).filter((x) => x !== '').join(', ').slice(0, 120);
  return mergeAllergy(allergyOf({ codes: codes, note: note }), allergyOf(extra));
}

/**
 * Put a guest on an open check (guestId '' takes them off), inside the
 * caller's transaction; the caller commits (lib_checks.commit) and tells the
 * kitchen (allergyEvent). The guest's allergies (and `extra`, a booking's)
 * become the whole-check mark, tagged with the guest so it leaves with them;
 * a whole-check mark a person set stays and takes the guest's codes as well.
 * Every line follows. Answers the lines whose allergy changed.
 */
function putGuest(app, rec, guestId, extra) {
  const util = u();
  const id = String(guestId || '');
  const before = Object.assign({}, util.jsonOf(rec, 'allergies', {}) || {});
  const marks = Object.assign({}, before);
  const cur = marks.all && typeof marks.all === 'object' ? marks.all : null;
  const auto = cur !== null && typeof cur.guest === 'string' ? cur.guest : null;
  let next = auto !== null && auto !== id ? null : cur;
  const g = id !== '' ? util.byId(app, 'guests', id) : null;
  const theirs = g !== null || extra ? guestAllergy(app, rec.getString('outlet'), g, extra) : null;
  if (theirs !== null) next = next === null || auto === id ? Object.assign({}, theirs, { guest: id }) : mergeAllergy(next, theirs);
  else if (auto === id) next = null;
  if (next === null) delete marks.all;
  else marks.all = next;
  rec.set('guest', id);
  rec.set('allergies', marks);
  if (rec.isNew()) return [];
  const changed = [];
  for (const l of lineRecs(app, rec.id)) {
    if (l.getString('state') === 'void') continue;
    const has = allergyOf(util.jsonOf(l, 'allergy', null));
    const was = marksAllergy(before, l.getInt('seat'));
    const now = marksAllergy(marks, l.getInt('seat'));
    // A line that carried only the check's marks follows them; one with its own mark keeps it.
    const want = sameAllergy(has, was) ? now : mergeAllergy(has, now);
    if (sameAllergy(has, want)) continue;
    l.set('allergy', want);
    app.save(l);
    changed.push(l);
  }
  return changed;
}

/** Tell the kitchen about allergies changed on lines already sent (check.allergy), after the commit. */
function allergyEvent(ctx, rec, changed) {
  const sent = (changed || []).filter((l) => l.getString('state') !== 'held');
  if (sent.length > 0) L('lib_events').emit(ctx, 'check.allergy', { check: summary(rec), lines: sent.map((l) => lineView(l, null)) });
}

/**
 * Read an allergy from params: codes (a list of the outlet's allergen codes,
 * allergens.list) and note (free text, e.g. "no sesame oil"). Both empty
 * clears the mark (answers null).
 */
function readAllergy(app, outletId, p) {
  const util = u();
  const raw = util.list(p, 'codes') || [];
  const row = util.one(app, 'SELECT allergen_list FROM outlets WHERE id = {:o}', { allergen_list: '' }, { o: outletId });
  const known = L('lib_countries')
    .allergens(row !== null && row.allergen_list !== '' ? row.allergen_list : 'eu14')
    .map((a) => a.code);
  const codes = [];
  for (const c of raw) {
    const code = String(c || '').trim();
    if (code === '') continue;
    if (known.indexOf(code) < 0) throw util.fail(400, 'Unknown allergen ' + code + '. The allergens of this outlet: ' + known.join(', ') + ' (allergens.list).', 'invalid_param', { param: 'codes' });
    if (codes.indexOf(code) < 0) codes.push(code);
  }
  const note = util.squash(util.text(p, 'note', 120, '') || '');
  return allergyOf({ codes: codes, note: note });
}

/* --------------------------------------------------------------- lines */

/** The unit price of a priced line: the menu's unit price at its level, with the chosen modifiers in it (lib_menu.lineSnapshot). */
function unitOf(snap) {
  return Math.max(0, Math.round(Number(snap.unit_minor) || 0));
}

/** Read one line of a lines param: { item, qty, mods, seat, course, note, hold }. */
function readLine(raw, i) {
  const util = u();
  const at = 'lines[' + i + ']';
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw util.fail(400, at + ' must be an object like {"item":"<menu item id>","qty":1}.', 'invalid_param', { param: 'lines' });
  util.keysOnly(raw, ['item', 'qty', 'mods', 'seat', 'course', 'note', 'hold'], at);
  const item = String(raw.item || '').trim();
  if (item === '') throw util.fail(400, at + '.item is the menu item id or its exact name (menu.grid --q finds it).', 'invalid_param', { param: 'lines' });
  const qty = raw.qty === undefined || raw.qty === null || raw.qty === '' ? 1 : Number(raw.qty);
  if (!Number.isInteger(qty) || qty < 1 || qty > 999) throw util.fail(400, at + '.qty is a whole number from 1 to 999.', 'invalid_param', { param: 'lines' });
  const seat = raw.seat === undefined || raw.seat === null || raw.seat === '' ? null : Number(raw.seat);
  if (seat !== null && (!Number.isInteger(seat) || seat < 0 || seat > 99)) throw util.fail(400, at + '.seat is 0 (shared) to 99.', 'invalid_param', { param: 'lines' });
  const mods = raw.mods === undefined || raw.mods === null ? [] : raw.mods;
  if (!Array.isArray(mods)) throw util.fail(400, at + '.mods is a list like [{"group":"<id>","option":"<id>"}].', 'invalid_param', { param: 'lines' });
  const note = util.squash(String(raw.note || ''));
  if (note.length > 300) throw util.fail(400, at + '.note is at most 300 characters.', 'invalid_param', { param: 'lines' });
  // A choice may be written as its option alone: "Extra pedas" or {"option":"<id or name>"}.
  const choice = (m) => (typeof m === 'string' ? { option: m } : m);
  return { item: item, qty: qty, mods: mods.map(choice).map((m) => ({ group: String((m && m.group) || ''), option: String((m && m.option) || ''), qty: m && m.qty ? Number(m.qty) : 1 })), seat: seat, course: raw.course === undefined || raw.course === null ? null : String(raw.course), note: note, hold: raw.hold === true };
}

const ID = /^[a-z0-9]{15}$/;

/**
 * A line may name its item and its choices instead of giving ids (a phone
 * order read out by name): an exact item name on sale, an option name among
 * the item's modifier groups (a group name or id narrows it). The line is
 * rewritten with the ids; an unknown or ambiguous name is refused with what
 * to do.
 */
function resolveNames(app, line) {
  const util = u();
  if (!ID.test(line.item) || util.byId(app, 'menu_items', line.item) === null) {
    const rows = util.rows(app, "SELECT id FROM menu_items WHERE LOWER(name) = LOWER({:n}) AND status = 'live'", { id: '' }, { n: line.item });
    if (rows.length === 0) throw util.fail(404, 'No item on sale is called "' + util.clip(line.item, 80) + '". menu.grid --q "{words of the name}" finds it.', 'not_found', { param: 'lines', item: line.item });
    if (rows.length > 1) throw util.fail(409, 'More than one item on sale is called "' + util.clip(line.item, 80) + '": give its id (menu.grid --q).', 'ambiguous', { param: 'lines', items: rows.map((r) => r.id) });
    line.item = rows[0].id;
  }
  if (!line.mods.some((m) => (m.option !== '' && !ID.test(m.option)) || (m.group !== '' && !ID.test(m.group)))) return line;
  const it = util.byId(app, 'menu_items', line.item);
  const groupIds = (util.jsonOf(it, 'modifier_groups', []) || []).map(String);
  if (groupIds.length === 0) throw util.fail(400, 'The item has no choices to make; leave mods out.', 'invalid_param', { param: 'lines' });
  const bind = {};
  const marks = groupIds.map((id, i) => {
    bind['g' + i] = id;
    return '{:g' + i + '}';
  });
  const groups = util.rows(app, 'SELECT id, name FROM modifier_groups WHERE id IN (' + marks.join(',') + ')', { id: '', name: '' }, bind);
  const opts = util.rows(app, 'SELECT id, name, [[group]] AS grp FROM modifier_options WHERE [[group]] IN (' + marks.join(',') + ')', { id: '', name: '', grp: '' }, bind);
  for (const m of line.mods) {
    if (m.group !== '' && !ID.test(m.group)) {
      const g = groups.filter((x) => x.name.toLowerCase() === m.group.toLowerCase());
      if (g.length !== 1) throw util.fail(400, 'No choice group "' + util.clip(m.group, 60) + '" on this item. Its groups: ' + groups.map((x) => x.name).join(', ') + '.', 'invalid_param', { param: 'lines' });
      m.group = g[0].id;
    }
    if (m.option === '' || ID.test(m.option)) continue;
    const hit = opts.filter((o) => o.name.toLowerCase() === m.option.toLowerCase() && (m.group === '' || o.grp === m.group));
    if (hit.length === 0) throw util.fail(400, 'No option "' + util.clip(m.option, 60) + '" on this item. Its options: ' + opts.map((o) => o.name).join(', ') + '.', 'invalid_param', { param: 'lines' });
    if (hit.length > 1) throw util.fail(400, 'Two groups offer "' + util.clip(m.option, 60) + '": add its group, e.g. {"group":"Spice level","option":"Mild"}.', 'invalid_param', { param: 'lines' });
    m.option = hit[0].id;
    if (m.group === '') m.group = hit[0].grp;
  }
  return line;
}

/** Price one line through the menu; a problem (86, a required choice) refuses it. */
function snapshot(app, rec, line) {
  const util = u();
  resolveNames(app, line);
  const snap = L('lib_menu').lineSnapshot(app, rec.getString('outlet'), line.item, line.mods, { channel: rec.getString('channel'), mode: rec.getString('mode'), at: util.nowIso() });
  const problems = (snap && snap.problems) || [];
  if (problems.length > 0) throw util.fail(409, problems.map((x) => x.message).join(' '), problems[0].code || 'line_problem', { problems: problems, item: line.item });
  return snap;
}

function newLine(app, rec, line, snap, who, sort) {
  const r = u().newRecord(app, 'check_lines');
  r.set('check', rec.id);
  r.set('item', snap.item || line.item);
  r.set('name', u().clip(snap.name || '', 160));
  r.set('kitchen_name', u().clip(snap.kitchen_name || snap.name || '', 160));
  r.set('qty', line.qty);
  r.set('base_minor', Math.round(Number(snap.base_minor !== undefined ? snap.base_minor : snap.unit_minor) || 0));
  r.set('unit_minor', unitOf(snap));
  r.set('mods', snap.mods || []);
  r.set('parts', snap.parts || []);
  r.set('seat', line.seat === null ? 0 : line.seat);
  r.set('course', u().clip(line.course !== null && line.course !== undefined ? line.course : snap.course || '', 40));
  r.set('state', 'held');
  r.set('hold', line.hold === true);
  r.set('note', line.note || '');
  r.set('tax_class', snap.tax_class || '');
  r.set('station', snap.station || '');
  r.set('prep_min', Math.max(0, Math.round(Number(snap.prep_min) || 0)));
  r.set('allergens', snap.allergens || []);
  r.set('allergy', allergyOf(line.allergy));
  r.set('discount', null);
  r.set('comp', false);
  r.set('price_level', u().clip(snap.price_level || '', 20));
  r.set('sort', sort);
  r.set('added_by', u().clip(who.name, 120));
  r.set('added_kind', who.kind);
  app.save(r);
  return r;
}

function nextSort(app, checkId) {
  const r = u().one(app, 'SELECT CAST(COALESCE(MAX(sort), 0) AS INTEGER) AS n FROM check_lines WHERE `check` = {:c}', { n: 0 }, { c: checkId });
  return (r ? r.n : 0) + 10;
}

/* ----------------------------------------------------------------- core */

/**
 * Open a check (inside the caller's transaction when ctx.app is one).
 * p: { outlet, mode, table, covers, name, channel, source, external_ref, guest, booking, note, lines, another,
 *      allergy ({ codes, note }: a booking's allergies, joined with the guest's own on the whole check) }
 */
function create(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, { outlet: p.outlet || '' });
  // Where the outlet's law asks for a fiscal device and none is connected, no check opens (lib_fiscal).
  L('lib_fiscal').gate(app, outlet.id);
  const table = String(p.table || '').trim();
  let mode = String(p.mode || '').trim() || (table !== '' ? 'dine_in' : 'counter');
  if (MODES.indexOf(mode) < 0) throw util.fail(400, 'mode is one of ' + MODES.join(', ') + '.', 'invalid_param', { param: 'mode' });
  let source = ctx.isAgent ? 'agent' : String(p.source || 'register');
  if (SOURCES.indexOf(source) < 0) throw util.fail(400, 'source is one of ' + SOURCES.join(', ') + '.', 'invalid_param', { param: 'source' });
  let label = '';
  if (table !== '') {
    const t = util.byId(app, 'floor_items', table);
    if (t === null) throw util.fail(404, 'No table ' + table + '. Run floor.live to see the tables.', 'not_found', { param: 'table' });
    const area = util.byId(app, 'areas', t.getString('area'));
    if (area !== null && area.getString('outlet') !== outlet.id) throw util.fail(400, 'That table is at another outlet.', 'invalid_param', { param: 'table' });
    if (p.another !== true) {
      const busy = util.findOne(app, 'checks', "table = {:t} && status = 'open'", { t: table });
      if (busy !== null) throw util.fail(409, 'Table ' + (busy.getString('table_label') || '') + ' already has check ' + busy.getInt('number') + '. Open it, or start another check on the table.', 'table_busy', { check: busy.id, number: busy.getInt('number') });
    }
    label = tableLabel(app, table);
  }
  const covers = p.covers === undefined || p.covers === null || p.covers === '' ? (table !== '' ? 0 : 0) : Number(p.covers);
  if (!Number.isInteger(covers) || covers < 0 || covers > 500) throw util.fail(400, 'covers is a whole number from 0 to 500.', 'invalid_param', { param: 'covers' });
  const day = L('lib_days').current(app, outlet.id);
  const number = util.nextNumber(app, 'order:' + outlet.id + ':' + day.getString('day'));
  const who = actor(ctx);
  const rec = util.newRecord(app, 'checks');
  rec.set('outlet', outlet.id);
  rec.set('number', number);
  rec.set('day', day.getString('day'));
  rec.set('mode', mode);
  rec.set('status', 'open');
  rec.set('table', table);
  rec.set('table_label', util.clip(label, 40));
  rec.set('covers', covers);
  rec.set('name', util.clip(util.squash(String(p.name || '')), 120));
  rec.set('staff', who.staff);
  rec.set('staff_name', util.clip(who.name, 120));
  rec.set('channel', util.clip(String(p.channel || ''), 40));
  rec.set('source', source);
  rec.set('external_ref', util.clip(String(p.external_ref || ''), 120));
  rec.set('booking', util.clip(String(p.booking || ''), 30));
  rec.set('opened_at', util.nowIso());
  rec.set('opened_by', util.clip(who.name, 160));
  rec.set('version', 0);
  rec.set('discounts', []);
  rec.set('service_charge', {});
  rec.set('split', {});
  rec.set('note', util.clip(util.squash(String(p.note || '')), 1000));
  rec.set('device', ctx.deviceId || '');
  rec.set('training', training(ctx));
  rec.set('agent_draft', source === 'agent');
  rec.set('agent_asks', {});
  rec.set('label', util.clip(labelOf(rec), 160));
  rec.set('allergies', {});
  // A guest (or a booking's guest) brings their allergies: the whole check carries them to the kitchen.
  putGuest(app, rec, util.clip(String(p.guest || ''), 30), p.allergy || null);
  reprice(app, rec, [], []);
  app.save(rec);
  const lines = p.lines || [];
  if (lines.length > 0) addLines(ctx, rec.id, lines, null);
  const fresh = app.findRecordById('checks', rec.id);
  L('lib_events').emit(ctx, 'check.opened', { check: summary(fresh) });
  return fresh;
}

/** Add priced lines to an open check (inside the caller's transaction). */
function addLines(ctx, checkId, lines, expectedVersion, o) {
  const util = u();
  const app = ctx.app;
  const opts = o || {};
  const rec = ref(app, checkId);
  if (rec.getString('status') !== 'open') throw util.fail(409, 'Check ' + rec.getInt('number') + ' is ' + statusWord(rec.getString('status')) + '.', 'check_closed');
  expectVersion(app, rec, expectedVersion);
  if (!Array.isArray(lines) || lines.length === 0) throw util.fail(400, 'lines is a list like [{"item":"<menu item id>","qty":1}].', 'missing_param', { param: 'lines' });
  if (lines.length > 100) throw util.fail(400, 'At most 100 lines at a time.', 'invalid_param', { param: 'lines' });
  const who = actor(ctx);
  let sort = nextSort(app, rec.id);
  const added = [];
  lines.forEach((raw, i) => {
    const line = readLine(raw, i);
    if (line.seat === null && opts.seat !== undefined && opts.seat !== null) line.seat = opts.seat;
    if ((line.course === null || line.course === '') && opts.course) line.course = opts.course;
    if (opts.hold === true) line.hold = true;
    line.allergy = seatAllergy(rec, line.seat === null ? 0 : line.seat);
    const snap = snapshot(app, rec, line);
    added.push(newLine(app, rec, line, snap, who, sort).id);
    sort += 10;
  });
  commit(app, rec);
  return { check: rec, added: added };
}

/**
 * Send lines to the kitchen (inside the caller's transaction). Which lines:
 * o.lines (ids), or o.course (every held line of that course, held back or
 * not), or else every held line not held back (Send). Fire by prep time:
 * within a course the longest dish starts now and the others start when
 * they would finish with it (fire_at), when the outlet paces.
 */
function fire(ctx, checkId, o) {
  const util = u();
  const app = ctx.app;
  const opts = o || {};
  // opts.rec and opts.recs: the check and its line records as the caller holds them in this transaction (the check changed, not saved yet).
  const rec = opts.rec || ref(app, checkId);
  if (rec.getString('status') !== 'open') throw util.fail(409, 'Check ' + rec.getInt('number') + ' is ' + statusWord(rec.getString('status')) + '.', 'check_closed');
  const all = opts.recs || lineRecs(app, rec.id);
  let pick;
  if (Array.isArray(opts.lines) && opts.lines.length > 0) {
    pick = all.filter((r) => opts.lines.indexOf(r.id) >= 0);
    if (pick.length !== opts.lines.length) throw util.fail(404, 'Some lines are not on this check.', 'not_found', { param: 'lines' });
    pick = pick.filter((r) => r.getString('state') === 'held');
  } else if (opts.course !== undefined && opts.course !== null && opts.course !== '') {
    pick = all.filter((r) => r.getString('state') === 'held' && r.getString('course') === String(opts.course));
  } else {
    pick = all.filter((r) => r.getString('state') === 'held' && !r.getBool('hold'));
  }
  if (pick.length === 0) return { check: rec, fired: [] };
  const settings = L('lib_days').settingsOf(app, rec.getString('outlet'));
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const byCourse = {};
  for (const r of pick) {
    const c = r.getString('course');
    if (byCourse[c] === undefined) byCourse[c] = 0;
    byCourse[c] = Math.max(byCourse[c], r.getInt('prep_min'));
  }
  for (const r of pick) {
    const delay = settings.pace ? Math.max(0, byCourse[r.getString('course')] - r.getInt('prep_min')) : 0;
    r.set('state', 'fired');
    r.set('hold', false);
    r.set('fired_at', nowIso);
    r.set('fire_at', new Date(now + delay * 60000).toISOString());
    app.save(r);
  }
  if (rec.getString('first_sent_at') === '') rec.set('first_sent_at', nowIso);
  if (rec.getBool('agent_draft') && !ctx.isAgent) rec.set('agent_draft', false);
  // Sending moves lines between states only: the counts change, the money does not.
  recount(app, rec, all);
  rec.set('version', rec.getInt('version') + 1);
  // opts.save false: the caller saves the check right after (a payment that closes it).
  if (opts.save !== false) app.save(rec);
  const fired = pick.map((r) => r.id);
  const fresh = lineRecs(app, rec.id).filter((r) => fired.indexOf(r.id) >= 0);
  L('lib_events').emit(ctx, 'check.fired', { check: summary(rec), lines: fresh.map((r) => lineView(r, null)) });
  return { check: rec, fired: fired };
}

/** The kitchen: these lines are done (state ready). Money does not change, so the version stays. */
function linesReady(app, lineIds, at) {
  const when = at || u().nowIso();
  const touched = {};
  for (const id of lineIds || []) {
    const r = u().byId(app, 'check_lines', String(id));
    if (r === null || r.getString('state') !== 'fired') continue;
    r.set('state', 'ready');
    r.set('ready_at', when);
    app.save(r);
    touched[r.getString('check')] = true;
  }
  for (const id of Object.keys(touched)) {
    const rec = u().byId(app, 'checks', id);
    if (rec === null) continue;
    recount(app, rec);
    app.save(rec);
  }
  return Object.keys(touched).length;
}

/**
 * The kitchen (expo Ready, or bump when the outlet serves on bump): these
 * ready lines are served. Lines in another state are left alone; money does
 * not change, so the version stays. Answers how many lines were served.
 */
function linesServed(app, lineIds, at) {
  const when = at || u().nowIso();
  let n = 0;
  for (const id of lineIds || []) {
    const r = u().byId(app, 'check_lines', String(id));
    if (r === null || r.getString('state') !== 'ready') continue;
    r.set('state', 'served');
    if (r.getString('ready_at') === '') r.set('ready_at', when);
    app.save(r);
    n++;
  }
  return n;
}

/**
 * The kitchen took food back (a recalled ticket, an item ticked by mistake):
 * these ready or served lines are cooking again (state fired). Answers how
 * many lines changed.
 */
function linesUnready(app, lineIds) {
  const touched = {};
  let n = 0;
  for (const id of lineIds || []) {
    const r = u().byId(app, 'check_lines', String(id));
    if (r === null) continue;
    const st = r.getString('state');
    if (st !== 'ready' && st !== 'served') continue;
    r.set('state', 'fired');
    r.set('ready_at', '');
    app.save(r);
    touched[r.getString('check')] = true;
    n++;
  }
  for (const id of Object.keys(touched)) {
    const rec = u().byId(app, 'checks', id);
    if (rec === null) continue;
    recount(app, rec);
    app.save(rec);
  }
  return n;
}

/** Open checks of an outlet, oldest first, with table, staff and totals. */
function open(app, outletId) {
  return u()
    .findMany(app, 'checks', "outlet = {:o} && status = 'open'", 'opened_at', 0, { o: outletId })
    .map(summary);
}

module.exports = {
  MODES: MODES,
  SOURCES: SOURCES,
  LIVE: LIVE,
  ref: ref,
  seen: seen,
  editable: editable,
  expectVersion: expectVersion,
  lineRef: lineRef,
  actor: actor,
  training: training,
  lineView: lineView,
  paymentView: paymentView,
  lineRecs: lineRecs,
  paymentRecs: paymentRecs,
  view: view,
  summary: summary,
  reprice: reprice,
  recount: recount,
  remoney: remoney,
  commit: commit,
  tableLabel: tableLabel,
  labelOf: labelOf,
  unitOf: unitOf,
  readLine: readLine,
  snapshot: snapshot,
  newLine: newLine,
  nextSort: nextSort,
  create: create,
  addLines: addLines,
  fire: fire,
  linesReady: linesReady,
  linesServed: linesServed,
  linesUnready: linesUnready,
  allergyOf: allergyOf,
  mergeAllergy: mergeAllergy,
  sameAllergy: sameAllergy,
  seatAllergy: seatAllergy,
  readAllergy: readAllergy,
  guestAllergy: guestAllergy,
  guestProfile: guestProfile,
  putGuest: putGuest,
  allergyEvent: allergyEvent,
  open: open,
  closeWithPayments: function closeWithPayments(ctx, checkId, payments, expectedVersion) {
    return L('lib_checks_money').closeWithPayments(ctx, checkId, payments, expectedVersion);
  },
};
